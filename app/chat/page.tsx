'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import NextImage from 'next/image'
import { motion, AnimatePresence } from 'framer-motion'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import { Markdown } from '@/components/ui/Markdown'
import { Avatar } from '@/components/ui/Avatar'
import { getTurnstileHeaders } from '@/lib/client/turnstile'

// Standalone AI Career Advisor (opened from the widget header logo). Mirrors
// the ChatGPT layout: collapsible left sidebar with the per-account chat
// history, bare content column, floating rounded composer. Requires the site
// account (username) so chats persist per user across sessions.

type Message = {
  role: 'user' | 'assistant'
  content: string
  /** Server signature of an assistant reply; sent back so the server can trust it. */
  sig?: string
}

type ChatSession = {
  id: string
  title: string
  messages: Message[]
  updatedAt: number
}

const GREETING =
  "Hey! I'm your AI Career Advisor from AI Hunt. I'll help you build your skills, find the right tools and courses, and create a learning plan that actually works for you. What are you looking to achieve?"

const STATE_KEY = 'ai-hunt-state-v4'
const USERNAME_KEY = 'ai-hunt-username'
const MAX_CONTEXT_MESSAGES = 40

function greeting(): ChatSession {
  return { id: 'greet', title: 'New chat', messages: [{ role: 'assistant', content: GREETING }], updatedAt: Date.now() }
}

function sessionsKey(username: string) {
  return `ai-hunt-chat-sessions::${username}`
}

// ---- Documents (ChatGPT-like artifacts) -----------------------------------
// Complete roadmaps the advisor delivers as ```roadmap blocks become
// documents: listed in the sidebar, previewable in a side panel, and
// exportable as PDF. The full markdown lives with the chat message (so the
// advisor keeps its context); the doc list is just the readable copy.
type ChatDoc = { id: string; title: string; body: string; createdAt: number }

type PortfolioMeta = {
  id: string
  slug?: string
  title: string
  fullName: string
  headline: string
  htmlUrl: string | null
  publicId: string
  bytes: number
  hasPhoto: boolean
  createdAt: number
  updatedAt: number
}

const ROADMAP_FENCE = /```roadmap\s*\n([\s\S]*?)(?:```|$)/
const PORTFOLIO_TOKEN_RE = /\[\[portfolio:([^|\]]+)\|([^|\]]+)\|([^\]]*)\]\]/

function extractPortfolioCard(content: string): { id: string; title: string; slug: string } | null {
  const m = PORTFOLIO_TOKEN_RE.exec(content)
  if (!m?.[1] || !m?.[2]) return null
  return {
    id: m[1].trim(),
    title: m[2].trim(),
    slug: (m[3] || '').trim(),
  }
}

function sanitizeIsADevHandle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}

function extractDocBody(content: string): string | null {
  const m = content.match(ROADMAP_FENCE)
  if (!m || !m[1]) return null
  return m[1].trim()
}

function docTitleFrom(body: string): string {
  const line = body.split('\n').find((l) => l.trim().length > 0) || ''
  const title = line.replace(/^#+\s*/, '').trim()
  return title || 'Career roadmap'
}

// Models sometimes write ATS-CV section headings as bold inline text
// (**Summary** content…). ATS docs must parse as real markdown headings,
// so normalize those lines into "## Heading" before the doc is stored.
const ATS_HEADING_RE =
  /^\s*\*\*(Contact Information|Coordonnées|Profil professionnel|Profil|Summary|Professional Summary|Objective|Compétences|Skills|Expériences professionnelles|Work Experience|Experience|Formation|Education|Certifications|Licenses|Projects|Projets|Awards|Langues|Languages|Loisirs|Centres d'intérêt|Intérêts|Hobbies|Hobbies & Interests|Interests|Volunteer Experience|References)\*\*\s*:?\s*(.*)$/i

function normalizeAtsBody(title: string, body: string): string {
  if (!/ats/i.test(title)) return body
  return body
    .split('\n')
    .map((line) => {
      const m = line.match(ATS_HEADING_RE)
      if (!m || !m[1]) return line
      const rest = (m[2] || '').trim()
      return rest ? `## ${m[1]}\n${rest}` : `## ${m[1]}`
    })
    .join('\n')
}

function stripMd(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#+\s*/, '')
    .replace(/\*\*|__/g, '')
    .replace(/`+/g, '')
    .trim()
}

type AtsSection = { title: string; lines: string[] }

function parseAtsSections(body: string): { header: string[]; sections: AtsSection[] } {
  const header: string[] = []
  const sections: AtsSection[] = []
  let cur: AtsSection | null = null
  for (const raw of body.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) {
      if (cur && cur.lines.length > 0 && cur.lines[cur.lines.length - 1] !== '') {
        cur.lines.push('')
      }
      continue
    }
    if (/^#\s/.test(trimmed)) continue
    if (/^##\s/.test(trimmed)) {
      cur = { title: stripMd(trimmed.replace(/^##\s+/, '')), lines: [] }
      sections.push(cur)
      continue
    }
    const line = trimmed.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1').replace(/\*\*|__/g, '')
    if (cur) cur.lines.push(line)
    else header.push(line)
  }
  return { header, sections }
}

const cleanBullet = (l: string) => stripMd(l.replace(/^[-•*]\s+/, ''))

type ContactIconKind = 'pin' | 'phone' | 'mail' | 'link'

type AtsExpItem = {
  role: string
  company: string
  location: string
  dates: string
  bullets: string[]
}

type AtsEduItem = {
  degree: string
  dates: string
  school: string
  details: string[]
}

type ParsedAtsSection =
  | { kind: 'profile'; title: string; paragraphs: string[] }
  | { kind: 'experience'; title: string; items: AtsExpItem[] }
  | { kind: 'education'; title: string; items: AtsEduItem[] }
  | { kind: 'skills'; title: string; items: string[] }
  | { kind: 'languages'; title: string; items: string[] }
  | { kind: 'hobbies'; title: string; items: string[] }

type ParsedAtsCv = {
  name: string
  jobTitle: string
  contacts: { kind: ContactIconKind; text: string; href?: string }[]
  sections: ParsedAtsSection[]
}

const DATE_RE =
  /\b(19|20)\d{2}\b|\b20xx\b|present|current|en cours|aujourd'hui|now|january|february|march|april|may|june|july|august|september|october|november|december|janv?|févr?|fevr?|mars?|avr|apr|mai|juin|jun|juil|jul|août|aout|aug|sept?|oct|nov|déc|dec/i

function isPureDateLine(s: string): boolean {
  const c = stripMd(s)
  if (!c || c.includes('|') || !DATE_RE.test(c)) return false
  const leftover = c
    .replace(
      /\b(19|20)\d{2}\b|\b20xx\b|present|current|en cours|aujourd'hui|now|january|february|march|april|may|june|july|august|september|october|november|december|janv?|févr?|fevr?|mars?|avr|apr|mai|juin|jun|juil|jul|août|aout|aug|sept?|oct|nov|déc|dec|\bto\b|\bà\b/gi,
      ''
    )
    .replace(/[\d\s–—−/.,()-]/g, '')
    .trim()
  return leftover.length === 0
}

function splitRoleAndCompany(raw: string): { role: string; company: string } {
  const s = stripMd(raw)
  const atMatch = s.match(/^(.+?)\s+(?:at|chez|@)\s+(.+)$/i)
  if (atMatch?.[1] && atMatch[2]) {
    return { role: atMatch[1].trim(), company: atMatch[2].trim() }
  }
  const parenMatch = s.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/)
  if (parenMatch?.[1] && parenMatch[2]) {
    return { role: parenMatch[1].trim(), company: parenMatch[2].trim() }
  }
  const cIdx = s.indexOf(', ')
  if (cIdx > 0) {
    return { role: s.slice(0, cIdx).trim(), company: s.slice(cIdx + 2).trim() }
  }
  return { role: s, company: '' }
}

function parseAtsCv(body: string, docTitle: string): ParsedAtsCv {
  const h1Match = body.match(/^#\s+([^\n]+)/m)
  const rawTitle = stripMd(h1Match?.[1] || docTitle || 'PRÉNOM NOM')
  const name = rawTitle.replace(/\s*[—–-]\s*(ATS\s*)?(CV|Resume)\s*$/i, '').trim() || rawTitle

  const { header, sections } = parseAtsSections(body)
  const contactSec = sections.find((s) => /contact|coordonn/i.test(s.title))
  const rawHeaderLines = [...header, ...(contactSec?.lines ?? [])]

  let jobTitle = ''
  let location = ''
  let phone = ''
  let email = ''
  const extraLinks: string[] = []

  for (const rawLine of rawHeaderLines) {
    const cleaned = cleanBullet(rawLine)
    const roleMatch = cleaned.match(
      /^(role|job title|title|target role|intitulé du poste|poste|titre|headline)\s*:\s*(.+)$/i
    )
    if (roleMatch?.[2] && !jobTitle) {
      jobTitle = stripMd(roleMatch[2])
      continue
    }
    for (const seg of cleaned.split('|')) {
      const s = stripMd(seg)
      if (!s) continue
      const rMatch = s.match(
        /^(role|job title|title|target role|intitulé du poste|poste|titre|headline)\s*:\s*(.+)$/i
      )
      if (rMatch?.[2] && !jobTitle) {
        jobTitle = stripMd(rMatch[2])
        continue
      }
      const val = s
        .replace(
          /^(name|full name|nom|address|adresse|city(, ? country)?|city,? country|location|ville|lieu|phone( number)?|tél(éphone)?|tel|mobile|email( address)?|e-mail|mail|courriel|linkedin( profile url)?|github( profile url)?|site|website|portfolio)\s*:\s*/i,
          ''
        )
        .replace(/^mailto:/i, '')
        .trim()
      if (!val || val.toLowerCase() === name.toLowerCase() || val.toLowerCase() === jobTitle.toLowerCase()) continue
      if (val.includes('@') || /\[.*(email|mail).*\]/i.test(val)) {
        if (!email) email = val
      } else if (/(\+?\d[\d\s().-]{6,}\d)|\[.*(phone|tél|tel|numéro).*\]/i.test(val)) {
        if (!phone) phone = val
      } else if (/https?:\/\/|linkedin\.com|github\.com|www\./i.test(val)) {
        extraLinks.push(val.replace(/^https?:\/\/(www\.)?/i, '').replace(/^www\./i, '').replace(/\/$/, ''))
      } else if (!location && (val.includes(',') || /france|maroc|morocco|canada|uk|usa|paris|lyon|casablanca|rabat|\[.*(city|location|ville).*\]/i.test(val))) {
        location = val
      } else if (!jobTitle && !/\d/.test(val)) {
        jobTitle = val
      } else if (!location) {
        location = val
      }
    }
  }

  const parseExpEntryLine = (line: string): Omit<AtsExpItem, 'bullets'> => {
    const clean = stripMd(line)
    const parts = clean.split('|').map((x) => stripMd(x)).filter(Boolean)
    let left = parts[0] || clean
    let loc = ''
    let dates = ''
    if (parts.length >= 3) {
      dates = parts[parts.length - 1] || ''
      loc = parts[parts.length - 2] || ''
      left = parts.slice(0, -2).join(' — ')
    } else if (parts.length === 2) {
      const right = parts[1] || ''
      if (DATE_RE.test(right)) dates = right
      else loc = right
    }
    let role = left
    let company = ''
    const dashIdx = left.indexOf(' — ')
    if (dashIdx > 0) {
      const before = left.slice(0, dashIdx).trim()
      const after = left.slice(dashIdx + 3).trim()
      const splitBefore = splitRoleAndCompany(before)
      if (splitBefore.company) {
        role = splitBefore.role
        company = splitBefore.company
        if (!loc) loc = after
      } else {
        role = before
        if (!loc && after.includes(',')) loc = after
        else company = after
      }
    } else {
      const split = splitRoleAndCompany(left)
      role = split.role
      company = split.company
    }
    return {
      role: role || left,
      company,
      location: loc,
      dates: dates.replace(/\s+-\s+/g, ' – '),
    }
  }

  const parsedSections: ParsedAtsSection[] = []

  for (const sec of sections) {
    if (/contact|coordonn/i.test(sec.title)) continue
    const t = stripMd(sec.title)

    if (/profil|summary|objective|about|résumé|propos/i.test(t)) {
      const text = sec.lines
        .map((l) => cleanBullet(l))
        .filter(Boolean)
        .join(' ')
      if (text) parsedSections.push({ kind: 'profile', title: t, paragraphs: [text] })
      continue
    }

    if (/comp[eé]tence|skill|technolog|outil|expertise/i.test(t)) {
      const items: string[] = []
      const seen = new Set<string>()
      const addSkill = (rawItem: string) => {
        const s = stripMd(rawItem).replace(/\.$/, '').trim()
        if (!s || s.length > 32) return
        const key = s.toLowerCase()
        if (seen.has(key)) return
        seen.add(key)
        items.push(s)
      }
      for (const raw of sec.lines) {
        let l = cleanBullet(raw)
        if (!l) continue
        if (l.includes(':')) {
          const after = l.slice(l.indexOf(':') + 1).trim()
          if (after) l = after
        }
        if (/^[-•*]\s/.test(raw) && !l.includes(',') && !l.includes(';') && !l.includes('|')) {
          addSkill(l)
        } else {
          for (const part of l.split(/[,;•|]/)) {
            addSkill(part)
          }
        }
      }
      if (items.length) parsedSections.push({ kind: 'skills', title: t, items: items.slice(0, 12) })
      continue
    }

    if (/loisir|int[eé]r[eê]t|interest|hobb|sport|activit/i.test(t)) {
      const items: string[] = []
      for (const raw of sec.lines) {
        const l = cleanBullet(raw)
        if (!l) continue
        const parts = l.includes('|')
          ? l.split('|')
          : l.includes(';')
          ? l.split(';')
          : l.includes(',') && !/^[-•*]\s/.test(raw)
          ? l.split(',')
          : [l]
        for (const p of parts) {
          const item = stripMd(p).replace(/\.$/, '').trim()
          if (item) items.push(item)
        }
      }
      if (items.length) parsedSections.push({ kind: 'hobbies', title: t, items })
      continue
    }

    if (/langue|language/i.test(t)) {
      const items: string[] = []
      for (const raw of sec.lines) {
        const l = cleanBullet(raw)
        if (!l) continue
        const parts = l.includes('|') ? l.split('|') : l.includes(';') ? l.split(';') : [l]
        for (const p of parts) {
          const item = stripMd(p).replace(/\s*:\s*/, ' : ')
          if (item) items.push(item)
        }
      }
      if (items.length) parsedSections.push({ kind: 'languages', title: t, items })
      continue
    }

    if (/formation|education|[eé]tudes|academic|dipl[oô]me|certification|licen[cs]e/i.test(t)) {
      const items: AtsEduItem[] = []
      let afterBlank = false
      const DEGREE_START_RE =
        /\b(bachelor|master|licen[cs]e|baccalaur[eé]at|\bbac\b|dipl[oô]me|technicien|ing[eé]nieur|engineer|doctorat|phd|dut|bts|deug|deust|certificat|certification|formation|cycle|classe\s+pr[eé]pa|youcode|1337|ofppt|ista|ismo|ensam|emi|ensias|fst|est|fsjes|encg|ensa|mastere|mba|b\.?sc|m\.?sc)\b/i

      const parseDegreeLine = (clean: string): AtsEduItem => {
        if (clean.includes('|')) {
          const pIdx = clean.lastIndexOf('|')
          const left = pIdx > 0 ? clean.slice(0, pIdx).trim() : clean
          const right = pIdx > 0 ? clean.slice(pIdx + 1).trim() : ''
          let degree = left
          let school = ''
          const cIdx = left.indexOf(', ')
          if (cIdx > 0) {
            degree = left.slice(0, cIdx).trim()
            school = left.slice(cIdx + 2).replace(/\s*—\s*/g, ', ').trim()
          } else if (left.includes(' — ')) {
            const dIdx = left.indexOf(' — ')
            degree = left.slice(0, dIdx).trim()
            school = left.slice(dIdx + 3).trim()
          }
          return { degree, dates: right.replace(/\s+-\s+/g, ' – '), school, details: [] }
        }
        // Check for trailing date after a dash/paren or at end of line, e.g. "Licence SMI — 2020 - 2023" or "Baccalauréat (2018 - 2019)"
        const parenDate = clean.match(/^(.+?)\s*\(((?:19|20)\d{2}(?:\s*[–—-]\s*(?:(?:19|20)\d{2}|present|en cours|current))?)\)\s*$/i)
        if (parenDate?.[1] && parenDate[2]) {
          return { degree: parenDate[1].trim(), dates: parenDate[2].replace(/\s+-\s+/g, ' – '), school: '', details: [] }
        }
        const dashDate = clean.match(/^(.+?)\s+[—–-]\s+((?:19|20)\d{2}(?:\s*[–—-]\s*(?:(?:19|20)\d{2}|present|en cours|current))?)$/i)
        if (dashDate?.[1] && dashDate[2]) {
          return { degree: dashDate[1].trim(), dates: dashDate[2].replace(/\s+-\s+/g, ' – '), school: '', details: [] }
        }
        if (clean.includes(' — ')) {
          const dIdx = clean.indexOf(' — ')
          return {
            degree: clean.slice(0, dIdx).trim(),
            dates: '',
            school: clean.slice(dIdx + 3).trim(),
            details: [],
          }
        }
        return { degree: clean, dates: '', school: '', details: [] }
      }

      for (const raw of sec.lines) {
        const line = raw.trim()
        if (!line) {
          afterBlank = true
          continue
        }
        const isHeadingLine = /^#+\s/.test(line)
        const isBullet = /^[-•*]\s/.test(line)
        const clean = cleanBullet(line)
        const hasPipe = clean.includes('|')
        const lastEdu = items[items.length - 1]

        if (lastEdu && isPureDateLine(clean) && !lastEdu.dates) {
          lastEdu.dates = clean.replace(/\s+-\s+/g, ' – ')
          afterBlank = false
          continue
        }

        const isDetailLine = /^(projet|project|key|cours|mention|gpa|sp[eé]cialit[eé]|focus|option|th[eè]se|pfe)/i.test(clean)
        const startsNewEntry =
          hasPipe ||
          isHeadingLine ||
          !lastEdu ||
          (isBullet && (hasPipe || DEGREE_START_RE.test(clean))) ||
          (!isDetailLine &&
            (afterBlank || Boolean(lastEdu.school) || lastEdu.details.length > 0) &&
            (DEGREE_START_RE.test(clean) || /\b(19|20)\d{2}\b/.test(clean)))

        if (startsNewEntry) {
          items.push(parseDegreeLine(clean))
        } else if (!isBullet && lastEdu && !lastEdu.school && lastEdu.details.length === 0 && !isDetailLine) {
          lastEdu.school = clean.replace(/\s*—\s*/g, ', ')
        } else if (lastEdu) {
          lastEdu.details.push(clean)
        } else {
          items.push(parseDegreeLine(clean))
        }
        afterBlank = false
      }
      if (items.length) {
        const existingEdu = parsedSections.find(
          (s): s is ParsedAtsSection & { kind: 'education' } => s.kind === 'education'
        )
        if (existingEdu) existingEdu.items.push(...items)
        else parsedSections.push({ kind: 'education', title: t, items })
      }
      continue
    }

    // Default: Work Experience / Projects
    const expItems: AtsExpItem[] = []
    for (const raw of sec.lines) {
      const line = raw.trim()
      if (!line) continue
      const isHeadingLine = /^#+\s/.test(line)
      if (/^[-•*]\s/.test(line)) {
        if (expItems.length === 0) {
          expItems.push({ role: '', company: '', location: '', dates: '', bullets: [] })
        }
        expItems[expItems.length - 1]!.bullets.push(cleanBullet(line))
      } else if (!isHeadingLine && isPureDateLine(line) && expItems.length > 0) {
        const prev = expItems[expItems.length - 1]!
        if (!prev.dates) prev.dates = stripMd(line).replace(/\s+-\s+/g, ' – ')
      } else {
        const prev = expItems[expItems.length - 1]
        if (
          !isHeadingLine &&
          prev &&
          prev.bullets.length === 0 &&
          !prev.company &&
          (!prev.dates || !prev.location)
        ) {
          const sub = parseExpEntryLine(line)
          if (sub.role && !isPureDateLine(sub.role)) prev.company = sub.role
          if (sub.dates && !prev.dates) prev.dates = sub.dates
          if (sub.location && !prev.location) prev.location = sub.location
        } else {
          expItems.push({ ...parseExpEntryLine(line), bullets: [] })
        }
      }
    }
    const cleanedExp = expItems
      .filter((it, idx) => it.bullets.length > 0 || it.dates || idx === 0)
      .map((it) => ({
        ...it,
        location: it.location || (it.company ? location : ''),
      }))
    if (cleanedExp.length) parsedSections.push({ kind: 'experience', title: t, items: cleanedExp })
  }

  // Canonical template section order: Profile -> Experience -> Education -> Skills -> Languages -> Hobbies (Loisirs)
  const kindOrder: Record<ParsedAtsSection['kind'], number> = {
    profile: 1,
    experience: 2,
    education: 3,
    skills: 4,
    languages: 5,
    hobbies: 6,
  }
  parsedSections.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind])

  if (!jobTitle) {
    const profileSec = parsedSections.find((s): s is ParsedAtsSection & { kind: 'profile' } => s.kind === 'profile')
    const pText = profileSec?.paragraphs[0] || ''
    const roleFromProfile = pText.match(
      /\b(full[- ]?stack\s+developer|front[- ]?end\s+developer|back[- ]?end\s+developer|software\s+engineer|web\s+developer|data\s+scientist|data\s+analyst|data\s+engineer|devops\s+engineer|ai\s+engineer|machine\s+learning\s+engineer|mobile\s+developer|ui\/?ux\s+designer|product\s+manager|project\s+manager|développeur\s+full[- ]?stack|développeur\s+web|ingénieur\s+logiciel|assistante?\s+communication|stagiaire\s+marketing)\b/i
    )
    if (roleFromProfile?.[1]) {
      jobTitle = roleFromProfile[1]
    } else {
      const firstExp = parsedSections.find(
        (s): s is ParsedAtsSection & { kind: 'experience' } => s.kind === 'experience'
      )
      if (firstExp?.items[0]?.role) jobTitle = firstExp.items[0].role
      else jobTitle = 'INTITULÉ DU POSTE'
    }
  }

  const contacts: { kind: ContactIconKind; text: string; href?: string }[] = []
  if (location) contacts.push({ kind: 'pin', text: location })
  if (phone) contacts.push({ kind: 'phone', text: phone })
  if (email) contacts.push({ kind: 'mail', text: email, href: `mailto:${email}` })
  for (const link of extraLinks.slice(0, 2)) {
    const cleanLink = link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
    contacts.push({
      kind: 'link',
      text: cleanLink,
      href: `https://${cleanLink}`,
    })
  }

  return { name, jobTitle, contacts, sections: parsedSections }
}

function drawContactIconPdf(pdf: any, kind: ContactIconKind, x: number, yBaseline: number, sz: number) {
  const cx = x + sz / 2
  const cy = yBaseline - sz * 0.36
  const r = sz * 0.44
  pdf.setFillColor(15, 15, 15)
  pdf.setDrawColor(15, 15, 15)

  if (kind === 'pin') {
    const headCy = cy - sz * 0.1
    const headR = sz * 0.34
    pdf.circle(cx, headCy, headR, 'F')
    pdf.triangle(
      cx - headR * 0.92,
      headCy + headR * 0.35,
      cx + headR * 0.92,
      headCy + headR * 0.35,
      cx,
      cy + sz * 0.48,
      'F'
    )
    pdf.setFillColor(255, 255, 255)
    pdf.circle(cx, headCy, headR * 0.42, 'F')
    pdf.setFillColor(15, 15, 15)
  } else if (kind === 'phone') {
    pdf.setLineWidth(0.45)
    pdf.circle(cx - r * 0.45, cy - r * 0.45, r * 0.28, 'F')
    pdf.circle(cx + r * 0.45, cy + r * 0.45, r * 0.28, 'F')
    pdf.setLineWidth(0.75)
    pdf.line(cx - r * 0.45, cy - r * 0.45, cx - r * 0.1, cy + r * 0.15)
    pdf.line(cx - r * 0.1, cy + r * 0.15, cx + r * 0.45, cy + r * 0.45)
  } else if (kind === 'mail') {
    const w = sz * 0.96
    const h = sz * 0.68
    const rx = cx - w / 2
    const ry = cy - h / 2
    pdf.setLineWidth(0.32)
    pdf.rect(rx, ry, w, h, 'S')
    pdf.line(rx, ry, cx, cy + h * 0.08)
    pdf.line(cx, cy + h * 0.08, rx + w, ry)
    pdf.line(rx, ry + h, cx - w * 0.16, cy - h * 0.02)
    pdf.line(rx + w, ry + h, cx + w * 0.16, cy - h * 0.02)
  } else {
    pdf.setLineWidth(0.32)
    pdf.circle(cx, cy, r, 'S')
    pdf.ellipse(cx, cy, r * 0.48, r, 'S')
    pdf.line(cx - r, cy, cx + r, cy)
  }
}

let cachedFontB64: { rm: string; bx: string } | null = null

async function loadLatexFonts(pdf: any): Promise<string> {
  try {
    if (!cachedFontB64) {
      const fetchB64 = async (url: string) => {
        const res = await fetch(url)
        if (!res.ok) throw new Error('font fetch failed')
        const buf = await res.arrayBuffer()
        const bytes = new Uint8Array(buf)
        let bin = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
        }
        return btoa(bin)
      }
      const [rm, bx] = await Promise.all([fetchB64('/fonts/cmunrm.ttf'), fetchB64('/fonts/cmunbx.ttf')])
      cachedFontB64 = { rm, bx }
    }
    pdf.addFileToVFS('cmunrm.ttf', cachedFontB64.rm)
    pdf.addFont('cmunrm.ttf', 'CMUSerif', 'normal')
    pdf.addFileToVFS('cmunbx.ttf', cachedFontB64.bx)
    pdf.addFont('cmunbx.ttf', 'CMUSerif', 'bold')
    return 'CMUSerif'
  } catch {
    return 'times'
  }
}

async function triggerPdfDownload(
  pdf: import('jspdf').jsPDF,
  filename: string,
  onReady?: (url: string, name: string) => void
) {
  const blob = pdf.output('blob')
  const url = URL.createObjectURL(blob)
  onReady?.(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 120_000)

  const nav = typeof navigator !== 'undefined' ? navigator : null
  const isMobileUa = Boolean(
    nav && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(nav.userAgent)
  )
  if (isMobileUa && nav && typeof nav.share === 'function') {
    try {
      const file = new File([blob], filename, { type: 'application/pdf' })
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: filename })
        return
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
    }
  }

  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener noreferrer'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)

  if (nav && /(iPad|iPhone|iPod)/i.test(nav.userAgent)) {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

async function exportAtsPdf(
  body: string,
  title: string,
  photoDataUrl?: string | null,
  onReady?: (url: string, filename: string) => void
) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const FONT = await loadLatexFonts(pdf)
  const cv = parseAtsCv(body, title)

  const skillSec = cv.sections.find((sec): sec is ParsedAtsSection & { kind: 'skills' } => sec.kind === 'skills')
  const keywordsList = [cv.jobTitle, ...(skillSec?.items ?? [])].filter(Boolean).join(', ')
  try {
    pdf.setProperties({
      title: `${cv.name} — ${cv.jobTitle} (CV)`,
      author: cv.name,
      subject: `${cv.jobTitle} — ATS Resume / CV`,
      keywords: keywordsList,
      creator: 'AIHubTools Executive LaTeX CV Generator',
    })
  } catch {}

  const M = 12.5
  const W = 210 - M * 2 // 185mm
  const SLATE: [number, number, number] = [125, 146, 159] // #7d929f exact template slate blue-grey
  const BLACK: [number, number, number] = [15, 15, 15] // #0f0f0f crisp black rules & body ink
  const MUTED: [number, number, number] = [85, 85, 85] // #555555 right-aligned location & dates

  const measureBody = (s: number): number => {
    let h = 0
    cv.sections.forEach((sec, sIdx) => {
      h += ((sIdx > 0 ? 7.0 : 5.2) + 2.1 + 5.4) * s
      if (sec.kind === 'profile') {
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(9.8 * s)
        for (const p of sec.paragraphs) {
          const lines = pdf.splitTextToSize(p, W) as string[]
          h += lines.length * 4.2 * s
        }
      } else if (sec.kind === 'experience') {
        sec.items.forEach((it, idx) => {
          pdf.setFont(FONT, 'bold')
          pdf.setFontSize(10.2 * s)
          const rLines = pdf.splitTextToSize(it.role, W - 48).length
          pdf.setFont(FONT, 'normal')
          pdf.setFontSize(9.6 * s)
          const cLines = it.company ? pdf.splitTextToSize(it.company, W - 48).length : 0
          const headerRows = Math.max(rLines + cLines, it.location && it.dates ? 2 : 1, 1)
          h += headerRows * 4.6 * s
          if (it.bullets.length > 0) {
            h += 1.2 * s
            for (const b of it.bullets) {
              const bLines = pdf.splitTextToSize(b, W - 3.6).length
              h += bLines * 4.2 * s
            }
          }
          if (idx < sec.items.length - 1) h += 4.2 * s
        })
      } else if (sec.kind === 'education') {
        sec.items.forEach((it, idx) => {
          const topText = it.dates ? `${it.degree} | ${it.dates}` : it.degree
          pdf.setFont(FONT, 'bold')
          pdf.setFontSize(10.2 * s)
          h += pdf.splitTextToSize(topText, W).length * 4.6 * s
          if (it.school) {
            pdf.setFont(FONT, 'normal')
            pdf.setFontSize(9.6 * s)
            h += pdf.splitTextToSize(it.school, W).length * 4.6 * s
          }
          if (it.details.length > 0) {
            h += 0.6 * s
            for (const d of it.details) {
              pdf.setFont(FONT, 'normal')
              pdf.setFontSize(9.6 * s)
              h += pdf.splitTextToSize(d, W).length * 4.2 * s
            }
          }
          if (idx < sec.items.length - 1) h += 4.5 * s
        })
      } else if (sec.kind === 'skills') {
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(9.6 * s)
        const skillsText = sec.items.map((it) => `• ${it}`).join('   ')
        const lines = pdf.splitTextToSize(skillsText, W) as string[]
        h += lines.length * 4.5 * s
      } else if (sec.kind === 'languages' || sec.kind === 'hobbies') {
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(9.6 * s)
        const lineText = sec.items.join('  •  ')
        const lines = pdf.splitTextToSize(lineText, W) as string[]
        h += lines.length * 4.5 * s
      }
    })
    return h
  }

  const startBodyY = cv.contacts.length > 3 ? 50.5 : 46.5
  const availH = 286 - startBodyY
  let s = 1
  for (let i = 0; i < 6; i++) {
    const needed = measureBody(s)
    if (needed <= availH) break
    const next = Math.max(0.82, s * (availH / needed) * 0.985)
    if (Math.abs(next - s) < 0.003) break
    s = next
  }

  // ---- Header (with optional top-left portrait photo matching template) ---
  const hasPhoto = Boolean(photoDataUrl)
  if (photoDataUrl) {
    try {
      pdf.addImage(photoDataUrl, 'JPEG', M, 10, 35, 35, undefined, 'FAST')
    } catch {}
  }

  const hx1 = hasPhoto ? 63 : 22
  const hx2 = hasPhoto ? 194.5 : 188
  const hcx = (hx1 + hx2) / 2

  const drawCenteredTracked = (text: string, centerX: number, yPos: number) => {
    const w = pdf.getTextWidth(text)
    pdf.text(text, centerX - w / 2, yPos)
  }

  // PRÉNOM NOM (large uppercase LaTeX serif in slate blue-grey, charSpace=0 for 100% ATS text extraction)
  pdf.setFont(FONT, 'bold')
  pdf.setFontSize(24.5 * Math.max(s, 0.85))
  pdf.setTextColor(SLATE[0], SLATE[1], SLATE[2])
  drawCenteredTracked(cv.name.toUpperCase(), hcx, 20)

  // INTITULÉ DU POSTE (uppercase subtitle above rule)
  pdf.setFont(FONT, 'normal')
  pdf.setFontSize(10.2 * Math.max(s, 0.85))
  pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
  drawCenteredTracked(cv.jobTitle.toUpperCase(), hcx, 27.5)

  // Black horizontal header rule
  pdf.setDrawColor(BLACK[0], BLACK[1], BLACK[2])
  pdf.setLineWidth(0.45)
  pdf.line(hx1, 30.6, hx2, 30.6)

  // Contact row(s) with vector icons centered below header rule (supports clickable links & wraps cleanly if >3 items)
  let contactEndY = 38
  if (cv.contacts.length > 0) {
    const cFontSize = (cv.contacts.length > 3 ? 8.8 : 9.5) * Math.max(s, 0.85)
    pdf.setFont(FONT, 'normal')
    pdf.setFontSize(cFontSize)
    pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
    const iconSz = 3.3
    const iconTextGap = 2.1
    const itemGap = cv.contacts.length > 3 ? 6.0 : 8.5
    const maxRowW = hx2 - hx1
    const rows: (typeof cv.contacts)[] = []
    let curRow: typeof cv.contacts = []
    let curW = 0
    for (const c of cv.contacts) {
      const w = iconSz + iconTextGap + pdf.getTextWidth(c.text)
      const nextW = curRow.length === 0 ? w : curW + itemGap + w
      if (curRow.length > 0 && nextW > maxRowW) {
        rows.push(curRow)
        curRow = [c]
        curW = w
      } else {
        curRow.push(c)
        curW = nextW
      }
    }
    if (curRow.length > 0) rows.push(curRow)

    let cy = 35.8
    for (const row of rows) {
      const widths = row.map((c) => iconSz + iconTextGap + pdf.getTextWidth(c.text))
      const totalW = widths.reduce((a, b) => a + b, 0) + itemGap * (row.length - 1)
      let cx = hcx - totalW / 2
      row.forEach((c, idx) => {
        drawContactIconPdf(pdf, c.kind, cx, cy, iconSz)
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(cFontSize)
        pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
        const tx = cx + iconSz + iconTextGap
        const tw = pdf.getTextWidth(c.text)
        pdf.text(c.text, tx, cy)
        if (c.href) {
          try {
            pdf.link(tx, cy - 3.2, tw, 4.2, { url: c.href })
          } catch {}
        }
        cx += widths[idx]! + itemGap
      })
      contactEndY = cy
      cy += 4.8
    }
  }

  let y = Math.max(startBodyY, contactEndY + 7.5)
  // Keep readable font scale (>= 0.82) and paginate cleanly onto page 2 if needed
  const ensure = (h: number) => {
    if (y + h > 286) {
      pdf.addPage()
      y = 16
    }
  }

  for (let sIdx = 0; sIdx < cv.sections.length; sIdx++) {
    const sec = cv.sections[sIdx]!
    ensure(16 * s)
    if (sIdx > 0) y += 7.0 * s
    else y += 5.2 * s

    // Section heading in uppercase slate blue-grey + crisp black full-width underline (charSpace=0 for ATS)
    pdf.setFont(FONT, 'bold')
    pdf.setFontSize(11.2 * s)
    pdf.setTextColor(SLATE[0], SLATE[1], SLATE[2])
    pdf.text(sec.title.toUpperCase(), M, y)
    y += 2.1 * s
    pdf.setDrawColor(BLACK[0], BLACK[1], BLACK[2])
    pdf.setLineWidth(0.45)
    pdf.line(M, y, M + W, y)
    y += 5.4 * s

    if (sec.kind === 'profile') {
      pdf.setFont(FONT, 'normal')
      pdf.setFontSize(9.8 * s)
      pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
      for (const p of sec.paragraphs) {
        const lines = pdf.splitTextToSize(p, W) as string[]
        for (const l of lines) {
          ensure(4.5 * s)
          pdf.text(l, M, y)
          y += 4.2 * s
        }
      }
    } else if (sec.kind === 'experience') {
      sec.items.forEach((it, idx) => {
        pdf.setFont(FONT, 'bold')
        pdf.setFontSize(10.2 * s)
        const roleArr = pdf.splitTextToSize(it.role, W - 48) as string[]
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(9.6 * s)
        const compArr = it.company ? (pdf.splitTextToSize(it.company, W - 48) as string[]) : []
        const rows = Math.max(roleArr.length + compArr.length, it.location && it.dates ? 2 : 1, 1)
        ensure((rows * 4.5 + 5) * s)

        // Right-aligned location & dates in muted grey
        if (it.location) {
          pdf.setFont(FONT, 'normal')
          pdf.setFontSize(9.4 * s)
          pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2])
          pdf.text(it.location, M + W, y, { align: 'right' })
        }
        if (it.dates) {
          pdf.setFont(FONT, 'normal')
          pdf.setFontSize(9.4 * s)
          pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2])
          pdf.text(it.dates, M + W, y + (it.location ? 4.6 * s : 0), { align: 'right' })
        }

        // Left-aligned bold role + normal company
        pdf.setFont(FONT, 'bold')
        pdf.setFontSize(10.2 * s)
        pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
        for (const r of roleArr) {
          pdf.text(r, M, y)
          y += 4.6 * s
        }
        pdf.setFont(FONT, 'normal')
        pdf.setFontSize(9.6 * s)
        pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
        for (const c of compArr) {
          pdf.text(c, M, y)
          y += 4.5 * s
        }
        if (roleArr.length + compArr.length === 1 && it.location && it.dates) {
          y += 4.5 * s
        }

        if (it.bullets.length > 0) {
          y += 1.2 * s
          for (const b of it.bullets) {
            pdf.setFont(FONT, 'normal')
            pdf.setFontSize(9.6 * s)
            pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
            const bArr = pdf.splitTextToSize(b, W - 3.6) as string[]
            bArr.forEach((line, bIdx) => {
              ensure(4.5 * s)
              if (bIdx === 0) {
                pdf.text('•', M, y)
              }
              pdf.text(line, M + 3.4, y)
              y += 4.2 * s
            })
          }
        }
        if (idx < sec.items.length - 1) y += 4.2 * s
      })
    } else if (sec.kind === 'education') {
      sec.items.forEach((it, idx) => {
        ensure(14 * s)
        const topLine = it.dates ? `${it.degree} | ${it.dates}` : it.degree
        pdf.setFont(FONT, 'bold')
        pdf.setFontSize(10.2 * s)
        pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
        const topArr = pdf.splitTextToSize(topLine, W) as string[]
        for (const l of topArr) {
          pdf.text(l, M, y)
          y += 4.6 * s
        }
        if (it.school) {
          pdf.setFont(FONT, 'normal')
          pdf.setFontSize(9.6 * s)
          pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
          const sArr = pdf.splitTextToSize(it.school, W) as string[]
          for (const l of sArr) {
            pdf.text(l, M, y)
            y += 4.6 * s
          }
        }
        if (it.details.length > 0) {
          y += 0.6 * s
          for (const d of it.details) {
            ensure(5 * s)
            const colonMatch = d.match(/^([^:]{2,32}\s*:)\s*(.+)$/)
            if (colonMatch?.[1] && colonMatch[2]) {
              const label = `${colonMatch[1]} `
              const rest = colonMatch[2]
              pdf.setFont(FONT, 'bold')
              pdf.setFontSize(9.6 * s)
              pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
              const labelW = pdf.getTextWidth(label)
              pdf.text(label, M, y)
              pdf.setFont(FONT, 'normal')
              const firstLineAvail = W - labelW
              const restWords = rest.split(/\s+/)
              let firstLine = ''
              let wIdx = 0
              while (wIdx < restWords.length) {
                const candidate = firstLine ? `${firstLine} ${restWords[wIdx]}` : restWords[wIdx]!
                if (pdf.getTextWidth(candidate) <= firstLineAvail) {
                  firstLine = candidate
                  wIdx++
                } else break
              }
              pdf.text(firstLine, M + labelW, y)
              y += 4.2 * s
              const remaining = restWords.slice(wIdx).join(' ')
              if (remaining) {
                const remArr = pdf.splitTextToSize(remaining, W) as string[]
                for (const rl of remArr) {
                  pdf.text(rl, M, y)
                  y += 4.2 * s
                }
              }
            } else {
              pdf.setFont(FONT, 'normal')
              pdf.setFontSize(9.6 * s)
              pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
              const dArr = pdf.splitTextToSize(d, W) as string[]
              for (const dl of dArr) {
                pdf.text(dl, M, y)
                y += 4.2 * s
              }
            }
          }
        }
        if (idx < sec.items.length - 1) y += 4.5 * s
      })
    } else if (sec.kind === 'skills') {
      pdf.setFont(FONT, 'normal')
      pdf.setFontSize(9.6 * s)
      pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
      const skillsText = sec.items.map((it) => `• ${it}`).join('   ')
      const skillLines = pdf.splitTextToSize(skillsText, W) as string[]
      for (const sl of skillLines) {
        ensure(4.6 * s)
        pdf.text(sl, M, y)
        y += 4.5 * s
      }
    } else if (sec.kind === 'languages' || sec.kind === 'hobbies') {
      pdf.setFont(FONT, 'normal')
      pdf.setFontSize(9.6 * s)
      pdf.setTextColor(BLACK[0], BLACK[1], BLACK[2])
      const lineText = sec.items.join('  •  ')
      const lines = pdf.splitTextToSize(lineText, W) as string[]
      for (const l of lines) {
        ensure(4.6 * s)
        pdf.text(l, M, y)
        y += 4.5 * s
      }
    }
  }

  const filename = `${cv.name.replace(/[^\w -]/g, '').trim().slice(0, 60) || 'ats-cv'} - ATS CV.pdf`
  await triggerPdfDownload(pdf, filename, onReady)
}

function ContactIconSvg({ kind }: { kind: ContactIconKind }) {
  if (kind === 'pin') {
    return (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#0f0f0f]" fill="currentColor">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z" />
      </svg>
    )
  }
  if (kind === 'phone') {
    return (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#0f0f0f]" fill="currentColor">
        <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z" />
      </svg>
    )
  }
  if (kind === 'mail') {
    return (
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#0f0f0f]" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="2" y="4" width="20" height="16" rx="1" />
        <path d="m2 4 10 9 10-9M2 20l7-7M22 20l-7-7" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#0f0f0f]" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
    </svg>
  )
}

function AtsCvPreview({
  body,
  title,
  photo,
  onPickPhoto,
  onClearPhoto,
}: {
  body: string
  title: string
  photo: string | null
  onPickPhoto: () => void
  onClearPhoto: () => void
}) {
  const cv = parseAtsCv(body, title)
  return (
    <div className="latex-cv mx-auto w-full max-w-[680px] bg-white px-5 py-7 text-[13.5px] leading-[1.45] text-[#0f0f0f] sm:px-8 sm:py-9">
      {/* Header matching reference image */}
      <div className="mb-6 flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="group relative h-[108px] w-[108px] shrink-0 overflow-hidden bg-neutral-100">
          {photo ? (
            <>
              <NextImage src={photo} alt={cv.name} width={108} height={108} unoptimized className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={onClearPhoto}
                title="Remove photo"
                className="absolute right-1 top-1 hidden rounded-full bg-black/65 p-1 text-white hover:bg-black group-hover:block"
              >
                <FacetedGlyph kind="close" className="h-3 w-3" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onPickPhoto}
              className="flex h-full w-full flex-col items-center justify-center gap-1 border border-dashed border-neutral-300 text-[11px] font-medium text-neutral-400 transition-colors hover:border-[#7d929f] hover:text-[#7d929f]"
            >
              <FacetedGlyph kind="image-plus" className="h-4 w-4" />
              <span>Photo</span>
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1 text-center">
          <h1
            id="doc-h-0"
            className="text-[28px] font-bold uppercase tracking-[0.06em] text-[#7d929f] sm:text-[31px]"
            style={{ border: 'none', margin: 0, padding: 0 }}
          >
            {cv.name}
          </h1>
          <p className="mt-1 text-center text-[13.5px] font-normal uppercase tracking-[0.08em] text-[#0f0f0f]">
            {cv.jobTitle}
          </p>
          <div className="my-2.5 h-[1.5px] w-full bg-[#0f0f0f]" />
          {cv.contacts.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-[13px] text-[#0f0f0f]">
              {cv.contacts.map((c, idx) =>
                c.href ? (
                  <a
                    key={idx}
                    href={c.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 hover:underline"
                  >
                    <ContactIconSvg kind={c.kind} />
                    <span>{c.text}</span>
                  </a>
                ) : (
                  <span key={idx} className="inline-flex items-center gap-2">
                    <ContactIconSvg kind={c.kind} />
                    <span>{c.text}</span>
                  </span>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sections */}
      {cv.sections.map((sec, idx) => (
        <section key={idx} className="mt-5">
          <h2
            id={`doc-h-${idx + 1}`}
            className="border-b-[1.5px] border-[#0f0f0f] pb-1 text-[14.5px] font-bold uppercase tracking-[0.06em] text-[#7d929f]"
            style={{ margin: '0 0 10px 0' }}
          >
            {sec.title}
          </h2>

          {sec.kind === 'profile' && (
            <div className="space-y-2">
              {sec.paragraphs.map((p, pIdx) => (
                <p key={pIdx} className="m-0 text-start text-[13.2px] leading-[1.5] text-[#0f0f0f]">
                  {p}
                </p>
              ))}
            </div>
          )}

          {sec.kind === 'experience' && (
            <div className="space-y-4">
              {sec.items.map((it, eIdx) => (
                <div key={eIdx}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-[13.8px] font-bold text-[#0f0f0f]">{it.role}</span>
                    {it.location && <span className="shrink-0 text-[12.8px] text-[#555555]">{it.location}</span>}
                  </div>
                  {(it.company || it.dates) && (
                    <div className="mt-0.5 flex items-baseline justify-between gap-4">
                      <span className="text-[13.2px] text-[#0f0f0f]">{it.company}</span>
                      {it.dates && <span className="shrink-0 text-[12.8px] text-[#555555]">{it.dates}</span>}
                    </div>
                  )}
                  {it.bullets.length > 0 && (
                    <ul className="mt-1.5 list-none space-y-0.5 p-0">
                      {it.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="relative pl-3.5 text-start text-[13.2px] leading-[1.45] text-[#0f0f0f]">
                          <span className="absolute left-0 top-0 font-bold text-[#0f0f0f]">•</span>
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {sec.kind === 'education' && (
            <div className="space-y-3.5">
              {sec.items.map((it, edIdx) => (
                <div key={edIdx}>
                  <div className="text-[13.8px] font-bold text-[#0f0f0f]">
                    {it.dates ? `${it.degree} | ${it.dates}` : it.degree}
                  </div>
                  {it.school && <div className="mt-0.5 text-[13.2px] text-[#0f0f0f]">{it.school}</div>}
                  {it.details.map((d, dIdx) => {
                    const colonMatch = d.match(/^([^:]{2,32}\s*:)\s*(.+)$/)
                    return (
                      <div key={dIdx} className="mt-1 text-[13.2px] leading-[1.45] text-[#0f0f0f]">
                        {colonMatch?.[1] && colonMatch[2] ? (
                          <>
                            <strong className="font-bold text-[#0f0f0f]">{colonMatch[1]}</strong> {colonMatch[2]}
                          </>
                        ) : (
                          d
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}

          {sec.kind === 'skills' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
              {sec.items.map((sk, sIdx) => (
                <div key={sIdx} className="relative pl-3.5 text-[13.2px] text-[#0f0f0f]">
                  <span className="absolute left-0 top-0 font-bold text-[#0f0f0f]">•</span>
                  {sk}
                </div>
              ))}
            </div>
          )}

          {sec.kind === 'languages' && (
            <div className="flex flex-wrap items-center justify-between gap-4 text-[13.2px] text-[#0f0f0f]">
              {sec.items.map((lg, lIdx) => (
                <span key={lIdx}>{lg}</span>
              ))}
            </div>
          )}

          {sec.kind === 'hobbies' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
              {sec.items.map((hb, hIdx) => (
                <div key={hIdx} className="relative pl-3.5 text-[13.2px] text-[#0f0f0f]">
                  <span className="absolute left-0 top-0 font-bold text-[#0f0f0f]">•</span>
                  {hb}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

function docsKey(username: string) {
  return `ai-hunt-chat-docs::${username}`
}

function loadDocs(username: string): ChatDoc[] {
  try {
    const raw = localStorage.getItem(docsKey(username))
    const list = raw ? (JSON.parse(raw) as ChatDoc[]) : []
    return Array.isArray(list) ? list.filter((d) => d.id && d.title && d.body) : []
  } catch {
    return []
  }
}

function loadSessions(username: string): ChatSession[] {
  try {
    const raw = localStorage.getItem(sessionsKey(username))
    const list = raw ? (JSON.parse(raw) as ChatSession[]) : []
    return list.filter((s) => s.id && Array.isArray(s.messages) && s.messages.length > 0)
  } catch {
    return []
  }
}

function persist(username: string | null, sessions: ChatSession[], activeId: string) {
  if (!username) return
  try {
    localStorage.setItem(sessionsKey(username), JSON.stringify(sessions.slice(0, 40)))
    localStorage.setItem(`ai-hunt-chat-active::${username}`, activeId)
  } catch {}
}

export default function ChatPage() {
  // ---- Account requirement ------------------------------------------------
  const [username, setUsername] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [accountChecked, setAccountChecked] = useState(false)
  const [signupName, setSignupName] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [signupMode, setSignupMode] = useState<'login' | 'signup'>('login')
  const [signupBusy, setSignupBusy] = useState(false)
  const [signupError, setSignupError] = useState<string | null>(null)

  // ---- Chat state ---------------------------------------------------------
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [activeId, setActiveId] = useState('greet')
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [isMobile, setIsMobile] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [docs, setDocs] = useState<ChatDoc[]>([])
  const [openDocId, setOpenDocId] = useState<string | null>(null)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [readyPdf, setReadyPdf] = useState<{ url: string; filename: string } | null>(null)
  const [tocOpen, setTocOpen] = useState(false)
  const [toc, setToc] = useState<{ id: string; level: number; text: string }[]>([])
  const [copied, setCopied] = useState(false)
  const [editingDoc, setEditingDoc] = useState(false)
  const [jobOfferOpen, setJobOfferOpen] = useState(false)
  const [jobOfferText, setJobOfferText] = useState('')
  // Attached CV: file bytes are parsed to text once (PDF via the transient
  // parse endpoint) and live ONLY in this state — never written to disk,
  // localStorage, or the server. Removing the chip or reloading discards it.
  const [cvName, setCvName] = useState<string | null>(null)
  const [cvText, setCvText] = useState('')
  const [cvBusy, setCvBusy] = useState(false)
  const [cvError, setCvError] = useState<string | null>(null)
  const [cvQuota, setCvQuota] = useState<{ limit: number; remaining: number; resetAt: string } | null>(null)
  const [creditReqBusy, setCreditReqBusy] = useState(false)
  const [creditReqMsg, setCreditReqMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [creditModalOpen, setCreditModalOpen] = useState(false)
  const [creditModalKind, setCreditModalKind] = useState<'cv_credits' | 'portfolio' | 'bundle'>('cv_credits')
  const autoPromptedCreditModalRef = useRef(false)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null)
  const [receiptNote, setReceiptNote] = useState('')
  const [receiptModalError, setReceiptModalError] = useState<string | null>(null)
  const [lastCreditWaUrl, setLastCreditWaUrl] = useState<string | null>(null)
  const [pendingCreditReqId, setPendingCreditReqId] = useState<string | null>(null)
  const [pendingPortfolioReqId, setPendingPortfolioReqId] = useState<string | null>(null)
  const [creditApprovedToast, setCreditApprovedToast] = useState(false)
  const [portfolioApprovedToast, setPortfolioApprovedToast] = useState(false)
  const [creditPurchaseQuota, setCreditPurchaseQuota] = useState<{
    limit: number
    used: number
    remaining: number
    resetAt: string
  } | null>(null)
  const [portfolioPurchaseQuota, setPortfolioPurchaseQuota] = useState<{
    limit: number
    used: number
    remaining: number
    resetAt: string
  } | null>(null)
  const [portfolioCredits, setPortfolioCredits] = useState<number>(0)
  const [portfolios, setPortfolios] = useState<PortfolioMeta[]>([])
  const [portfolioBusy, setPortfolioBusy] = useState(false)
  const [openPortfolio, setOpenPortfolio] = useState<{ meta: PortfolioMeta; html: string } | null>(null)
  const [portfolioViewTab, setPortfolioViewTab] = useState<'preview' | 'code'>('preview')
  const [portfolioCodeDraft, setPortfolioCodeDraft] = useState('')
  const [portfolioCodeSaving, setPortfolioCodeSaving] = useState(false)
  const [portfolioCopied, setPortfolioCopied] = useState(false)
  const [promoCodeInput, setPromoCodeInput] = useState('')
  const [promoBusy, setPromoBusy] = useState(false)
  const [promoFeedback, setPromoFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string
    promoCvCredits: number
    promoPortfolioCredits: number
    expiresAt: string
  } | null>(null)
  const [isADevOpen, setIsADevOpen] = useState(false)
  const [isADevSubdomain, setIsADevSubdomain] = useState('')
  const [isADevGithubUser, setIsADevGithubUser] = useState('')
  const [isADevJsonCopied, setIsADevJsonCopied] = useState(false)
  const [publicUrlCopied, setPublicUrlCopied] = useState(false)
  const portfolioPhotoInputRef = useRef<HTMLInputElement>(null)
  const [chatLocked, setChatLocked] = useState(false)
  const [cvPhoto, setCvPhoto] = useState<string | null>(null)
  const cvInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'saved' | 'offline' | 'failed'>('idle')
  const docsRef = useRef<ChatDoc[]>([])
  const pdfRef = useRef<HTMLDivElement>(null)
  const syncReadyRef = useRef<string | null>(null)
  const serverRevRef = useRef<number>(0)
  const syncedSessionsRef = useRef<Map<string, string>>(new Map())
  const syncedDocsRef = useRef<Map<string, string>>(new Map())
  const syncInFlightRef = useRef(false)
  const syncRetryCountRef = useRef(0)
  const firstRender = useRef(true)
  const activeIdRef = useRef<string>('greet')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const active = sessions.find((s) => s.id === activeId) ?? greeting()
  const messages = active.messages

  // ---- Account bootstrapping ---------------------------------------------
  const signIn = useCallback((rawName: string) => {
    const clean = rawName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (clean.length < 2) return false
    try {
      // Ensure the account also exists in the main site's state so the
      // profile/votes system sees the same identity on next load.
      const rawState = localStorage.getItem(STATE_KEY)
      if (rawState) {
        const delta = JSON.parse(rawState) as {
          users?: { id: string; username: string; avatarUrl?: string; [k: string]: unknown }[]
          currentUserId?: string | null
          [k: string]: unknown
        }
        const users = Array.isArray(delta.users) ? delta.users : []
        const existing = users.find(
          (u) => typeof u?.username === 'string' && u.username.toLowerCase() === clean
        )
        if (!existing) {
          users.push({
            id: `chat-${clean}-${uuidShort()}`,
            username: clean,
            displayName: rawName.trim().slice(0, 32) || clean,
            avatarUrl: '',
            bio: '',
            upvotedItems: [],
            bookmarkedItems: [],
            submittedTools: [],
            submittedDevTools: [],
            submittedRepos: [],
            submittedPrompts: [],
            karma: 0,
            createdAt: new Date().toISOString(),
          })
        }
        delta.users = users
        const last = users[users.length - 1]
        delta.currentUserId = existing?.id ?? (last ? last.id : null)
        localStorage.setItem(STATE_KEY, JSON.stringify(delta))
        // Same profile photo as the site's profile page (falls back to the
        // same deterministic fruit avatar — Avatar must get displayName,
        // the exact input the profile page feeds it).
        const me = existing ?? last
        setAvatarUrl(typeof me?.avatarUrl === 'string' ? me.avatarUrl : '')
        setDisplayName(
          typeof me?.displayName === 'string' ? me.displayName : rawName.trim().slice(0, 32) || clean
        )
      }
      localStorage.setItem(USERNAME_KEY, clean)
      setUsername(clean)
      const stored = loadSessions(clean)
      const storedActive = localStorage.getItem(`ai-hunt-chat-active::${clean}`)
      setSessions(stored.length > 0 ? stored : [greeting()])
      setDocs(loadDocs(clean))
      const firstStored: ChatSession | undefined = stored[0]
      setActiveId(
        storedActive && stored.some((s) => s.id === storedActive)
          ? storedActive
          : firstStored
            ? firstStored.id
            : 'greet'
      )
      return true
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    setIsMobile(window.matchMedia('(max-width: 767px)').matches)
    const mobile = window.matchMedia('(max-width: 767px)').matches
    setSidebarOpen(!mobile)
    // Pre-fill legacy username hint if present, without auto-logging in
    // unless the server confirms a valid HttpOnly `aihunt_user` session cookie.
    let legacyName = ''
    try {
      let name = localStorage.getItem(USERNAME_KEY)
      if (!name) {
        const rawState = localStorage.getItem(STATE_KEY)
        if (rawState) {
          const delta = JSON.parse(rawState) as {
            users?: { id: string; username: string }[]
            currentUserId?: string | null
          }
          const users = Array.isArray(delta.users) ? delta.users : []
          const cu = delta.currentUserId
            ? users.find((u) => u.id === delta.currentUserId)
            : null
          if (typeof cu?.username === 'string') name = cu.username
        }
      }
      if (name && name.length >= 2) legacyName = name
    } catch {}
    // Prefill from the widget handoff: /chat?q=<question>
    try {
      const q = new URLSearchParams(window.location.search).get('q')
      if (q) setInput(q)
    } catch {}
    // Require server-side HttpOnly session cookie (aihunt_user) so cross-browser
    // and cross-device accounts stay genuinely signed in and synced with Redis quota.
    let alive = true
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: { username?: string } | null } | null) => {
        if (!alive) return
        if (d?.user?.username) {
          signIn(d.user.username)
        } else {
          try {
            localStorage.removeItem(USERNAME_KEY)
          } catch {}
          if (legacyName) setSignupName(legacyName)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setAccountChecked(true)
      })
    return () => {
      alive = false
    }
  }, [signIn])

  useEffect(() => {
    if (!username) return
    // Skip only the first render (sessions just loaded from storage) —
    // every later change is saved to the local browser storage.
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    persist(username, sessions, activeId)
  }, [sessions, activeId, username])

  useEffect(() => {
    if (!username) return
    try {
      localStorage.setItem(docsKey(username), JSON.stringify(docs.slice(0, 30)))
    } catch {}
  }, [docs, username])

  // Cross-device sync: hydrate from server when signed in (with ETag 304), merge safely, and coordinate across tabs
  useEffect(() => {
    if (!username) {
      syncReadyRef.current = null
      serverRevRef.current = 0
      syncedSessionsRef.current = new Map()
      syncedDocsRef.current = new Map()
      setSyncStatus('idle')
      return
    }
    let alive = true

    const snapshotMaps = (sList: ChatSession[], dList: ChatDoc[]) => {
      const sm = new Map<string, string>()
      for (const s of sList) sm.set(s.id, JSON.stringify(s))
      const dm = new Map<string, string>()
      for (const d of dList) dm.set(d.id, JSON.stringify(d))
      syncedSessionsRef.current = sm
      syncedDocsRef.current = dm
    }

    const hydrateFromServer = async (isRevalidation = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (alive) setSyncStatus('offline')
        return
      }
      try {
        const headers: Record<string, string> = {}
        if (isRevalidation && serverRevRef.current > 0) {
          headers['If-None-Match'] = `"${serverRevRef.current}"`
        }
        const res = await fetch('/api/chat/history', { cache: 'no-store', headers })
        if (!alive) return
        if (res.status === 304) {
          setSyncStatus('saved')
          return
        }
        if (res.status === 401) {
          setSyncStatus('failed')
          return
        }
        if (!res.ok) {
          if (!isRevalidation) syncReadyRef.current = username
          setSyncStatus('failed')
          return
        }
        const d = (await res.json()) as {
          ok?: boolean
          rev?: number
          sessions?: ChatSession[]
          docs?: ChatDoc[]
          activeId?: string
        } | null
        if (!alive || !d?.ok) return

        const remoteRev = typeof d.rev === 'number' ? d.rev : 0
        serverRevRef.current = remoteRev
        const remoteSessions = Array.isArray(d.sessions) ? d.sessions : []
        const remoteDocs = Array.isArray(d.docs) ? d.docs : []

        const localSessions = loadSessions(username)
        const localDocs = loadDocs(username)

        const sessionMap = new Map<string, ChatSession>()
        for (const s of [...remoteSessions, ...localSessions]) {
          if (!s?.id || s.id === 'greet' || !Array.isArray(s.messages) || s.messages.length === 0) continue
          const prev = sessionMap.get(s.id)
          if (!prev || (s.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) {
            sessionMap.set(s.id, s)
          }
        }
        const mergedSessions = Array.from(sessionMap.values())
          .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
          .slice(0, 40)

        const docMap = new Map<string, ChatDoc>()
        for (const doc of [...remoteDocs, ...localDocs]) {
          if (!doc?.id || !doc.title || !doc.body) continue
          if (!docMap.has(doc.id)) docMap.set(doc.id, doc)
        }
        const mergedDocs = Array.from(docMap.values())
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
          .slice(0, 30)

        snapshotMaps(remoteSessions, remoteDocs)

        if (mergedSessions.length > 0) {
          setSessions(mergedSessions)
          const nextActive =
            d.activeId && mergedSessions.some((s) => s.id === d.activeId)
              ? d.activeId
              : mergedSessions[0]!.id
          setActiveId((cur) => (cur === 'greet' ? nextActive : cur))
          persist(username, mergedSessions, nextActive)
        }
        if (mergedDocs.length > 0) {
          setDocs(mergedDocs)
          try {
            localStorage.setItem(docsKey(username), JSON.stringify(mergedDocs))
          } catch {}
        }

        syncReadyRef.current = username

        // Only push if local actually had sessions/docs not yet on server
        const remoteSessionIds = new Set(remoteSessions.map((s) => s.id))
        const remoteDocIds = new Set(remoteDocs.map((doc) => doc.id))
        const missingRemoteSessions = mergedSessions.filter((s) => !remoteSessionIds.has(s.id))
        const missingRemoteDocs = mergedDocs.filter((doc) => !remoteDocIds.has(doc.id))

        if (missingRemoteSessions.length > 0 || missingRemoteDocs.length > 0) {
          setSyncStatus('syncing')
          const patchRes = await fetch('/api/chat/history', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              baseRev: remoteRev,
              upsertSessions: missingRemoteSessions,
              upsertDocs: missingRemoteDocs,
              activeId: mergedSessions[0]?.id ?? 'greet',
            }),
          })
          if (patchRes.ok && alive) {
            const pJson = (await patchRes.json()) as { rev?: number }
            if (typeof pJson.rev === 'number') serverRevRef.current = pJson.rev
            snapshotMaps(mergedSessions, mergedDocs)
            setSyncStatus('saved')
          }
        } else {
          setSyncStatus('saved')
        }
      } catch {
        if (!alive) return
        if (!isRevalidation) syncReadyRef.current = username
        setSyncStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed')
      }
    }

    void hydrateFromServer(false)
    let lastRevalAt = Date.now()
    const REVAL_COOLDOWN_MS = 60_000

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now()
        if (now - lastRevalAt < REVAL_COOLDOWN_MS) return
        lastRevalAt = now
        void hydrateFromServer(true)
      }
    }
    const onOnline = () => {
      lastRevalAt = Date.now()
      void hydrateFromServer(true)
    }
    const onOffline = () => setSyncStatus('offline')
    const onStorage = (e: StorageEvent) => {
      if (e.key === sessionsKey(username) && e.newValue) {
        const next = loadSessions(username)
        if (next.length > 0) setSessions(next)
      } else if (e.key === docsKey(username) && e.newValue) {
        const nextDocs = loadDocs(username)
        setDocs(nextDocs)
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('storage', onStorage)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('storage', onStorage)
    }
  }, [username])

  // Incremental diff sync (PATCH only changed sessions/docs, skip while streaming, bounded backoff)
  useEffect(() => {
    if (!username || syncReadyRef.current !== username || loading) return
    const syncableSessions = sessions.filter((s) => s.id !== 'greet' && s.messages.length > 0).slice(0, 40)
    const syncableDocs = docs.slice(0, 30)

    const upsertSessions: ChatSession[] = []
    const currentSessionIds = new Set<string>()
    for (const s of syncableSessions) {
      currentSessionIds.add(s.id)
      const serialized = JSON.stringify(s)
      if (syncedSessionsRef.current.get(s.id) !== serialized) {
        upsertSessions.push(s)
      }
    }
    const deleteSessionIds: string[] = []
    for (const prevId of syncedSessionsRef.current.keys()) {
      if (!currentSessionIds.has(prevId)) deleteSessionIds.push(prevId)
    }

    const upsertDocs: ChatDoc[] = []
    const currentDocIds = new Set<string>()
    for (const d of syncableDocs) {
      currentDocIds.add(d.id)
      const serialized = JSON.stringify(d)
      if (syncedDocsRef.current.get(d.id) !== serialized) {
        upsertDocs.push(d)
      }
    }
    const deleteDocIds: string[] = []
    for (const prevId of syncedDocsRef.current.keys()) {
      if (!currentDocIds.has(prevId)) deleteDocIds.push(prevId)
    }

    if (
      upsertSessions.length === 0 &&
      deleteSessionIds.length === 0 &&
      upsertDocs.length === 0 &&
      deleteDocIds.length === 0
    ) {
      return
    }

    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null

    const pushDiff = async () => {
      if (cancelled || syncInFlightRef.current) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSyncStatus('offline')
        return
      }
      syncInFlightRef.current = true
      setSyncStatus('syncing')
      try {
        const res = await fetch('/api/chat/history', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseRev: serverRevRef.current,
            upsertSessions,
            deleteSessionIds,
            upsertDocs,
            deleteDocIds,
            activeId,
          }),
        })
        if (cancelled) return
        if (res.status === 401) {
          setSyncStatus('failed')
          return
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        const data = (await res.json()) as {
          ok?: boolean
          rev?: number
          merged?: boolean
          history?: { sessions?: ChatSession[]; docs?: ChatDoc[] }
        }
        if (typeof data.rev === 'number') serverRevRef.current = data.rev
        syncRetryCountRef.current = 0

        if (data.merged && data.history) {
          const mergedSessions = Array.isArray(data.history.sessions) ? data.history.sessions : syncableSessions
          const mergedDocs = Array.isArray(data.history.docs) ? data.history.docs : syncableDocs
          const sm = new Map<string, string>()
          for (const s of mergedSessions) sm.set(s.id, JSON.stringify(s))
          const dm = new Map<string, string>()
          for (const d of mergedDocs) dm.set(d.id, JSON.stringify(d))
          syncedSessionsRef.current = sm
          syncedDocsRef.current = dm
          setSessions(mergedSessions.length > 0 ? mergedSessions : [greeting()])
          setDocs(mergedDocs)
        } else {
          const sm = new Map<string, string>()
          for (const s of syncableSessions) sm.set(s.id, JSON.stringify(s))
          const dm = new Map<string, string>()
          for (const d of syncableDocs) dm.set(d.id, JSON.stringify(d))
          syncedSessionsRef.current = sm
          syncedDocsRef.current = dm
        }
        setSyncStatus('saved')
      } catch {
        if (cancelled) return
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setSyncStatus('offline')
          return
        }
        const attempt = syncRetryCountRef.current
        if (attempt < 3) {
          syncRetryCountRef.current = attempt + 1
          const delayMs = 2000 * Math.pow(2, attempt)
          retryTimer = setTimeout(() => {
            void pushDiff()
          }, delayMs)
        } else {
          setSyncStatus('failed')
        }
      } finally {
        syncInFlightRef.current = false
      }
    }

    const timer = setTimeout(() => {
      syncRetryCountRef.current = 0
      void pushDiff()
    }, 2500)

    return () => {
      cancelled = true
      clearTimeout(timer)
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [sessions, docs, activeId, username, loading])

  useEffect(() => {
    if (!isMobile) inputRef.current?.focus()
  }, [activeId, isMobile])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!openPortfolio) return
    const onMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === 'object' && event.data.type === 'aihub-portfolio-photo-click') {
        portfolioPhotoInputRef.current?.click()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [openPortfolio])

  // Keep a mirrored ref of activeId for streaming handlers.
  activeIdRef.current = activeId
  docsRef.current = docs

  const docScrollRef = useRef<HTMLDivElement>(null)

  const openDoc = docs.find((d) => d.id === openDocId) ?? null

  // Build the outline (Contents) from the rendered doc headings.
  useEffect(() => {
    if (!openDoc) return
    const raf = requestAnimationFrame(() => {
      const el = pdfRef.current
      if (!el) return
      const heads = Array.from(el.querySelectorAll('h1, h2')) as HTMLElement[]
      const items: { id: string; level: number; text: string }[] = []
      heads.forEach((h) => {
        const text = (h.textContent || '').trim()
        if (!text) return
        const id = `doc-h-${items.length}`
        h.id = id
        items.push({ id, level: h.tagName === 'H1' ? 1 : 2, text })
      })
      setToc(items)
    })
    return () => cancelAnimationFrame(raf)
  }, [openDoc])

  // Store (or refresh) a document captured from a chat message; returns its id.
  const ensureDoc = (rawBody: string): string => {
    const title = docTitleFrom(rawBody)
    const body = normalizeAtsBody(title, rawBody)
    const existing = docsRef.current.find((d) => d.title === title)
    if (existing) {
      if (existing.body !== body) {
        setDocs((prev) => prev.map((d) => (d.title === title ? { ...d, body } : d)))
      }
      return existing.id
    }
    const id = `d${Date.now()}`
    setDocs((prev) => [{ id, title, body, createdAt: Date.now() }, ...prev].slice(0, 30))
    return id
  }

  const deleteDoc = (id: string) => {
    setDocs((prev) => prev.filter((d) => d.id !== id))
    if (openDocId === id) {
      setOpenDocId(null)
      setEditingDoc(false)
    }
  }

  const updateOpenDocBody = (newBody: string) => {
    if (!openDoc) return
    const nextTitle = docTitleFrom(newBody) || openDoc.title
    setDocs((prev) =>
      prev.map((d) => (d.id === openDoc.id ? { ...d, title: nextTitle, body: newBody } : d))
    )
  }

  const copyDoc = async () => {
    if (!openDoc) return
    try {
      await navigator.clipboard.writeText(openDoc.body)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const docWordCount = openDoc ? openDoc.body.replace(/[#|\-*`>]/g, ' ').split(/\s+/).filter(Boolean).length : 0
  const docBodyNoH1 = openDoc ? openDoc.body.replace(/^#\s+[^\n]+\n?/, '') : ''

  const handlePhotoFile = (file: File) => {
    if (!file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 420
        const c = document.createElement('canvas')
        c.width = size
        c.height = size
        const ctx = c.getContext('2d')
        if (!ctx) return
        const minSide = Math.min(img.width, img.height)
        const sx = (img.width - minSide) / 2
        const sy = (img.height - minSide) / 2
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        setCvPhoto(c.toDataURL('image/jpeg', 0.9))
      }
      if (typeof reader.result === 'string') img.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  // ---- PDF export (client-side: html2canvas + jsPDF, A4 multi-page) -------
  const exportPdf = async () => {
    if (!openDoc) return
    setReadyPdf(null)
    if (/ats/i.test(openDoc.title)) {
      setExportingPdf(true)
      try {
        await exportAtsPdf(openDoc.body, openDoc.title, cvPhoto, (url, filename) =>
          setReadyPdf({ url, filename })
        )
      } catch (err) {
        console.error('[pdf-export]', err)
      } finally {
        setExportingPdf(false)
      }
      return
    }
    const el = pdfRef.current
    if (!el) return
    setExportingPdf(true)
    try {
      const html2canvas = (await import('html2canvas')).default
      const { jsPDF } = await import('jspdf')
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
      const margin = 10
      const imgW = 210 - margin * 2
      const pageH = 297 - margin * 2
      const chunkPx = Math.floor((canvas.width * pageH) / imgW)
      const pages = Math.ceil(canvas.height / chunkPx)
      for (let p = 0; p < pages; p++) {
        if (p > 0) pdf.addPage()
        const h = Math.min(chunkPx, canvas.height - p * chunkPx)
        const tmp = document.createElement('canvas')
        tmp.width = canvas.width
        tmp.height = h
        const ctx = tmp.getContext('2d')
        if (!ctx) break
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, tmp.width, tmp.height)
        ctx.drawImage(canvas, 0, p * chunkPx, canvas.width, h, 0, 0, canvas.width, h)
        pdf.addImage(tmp.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, imgW, (h * imgW) / canvas.width, undefined, 'FAST')
      }
      const filename = `${openDoc.title.replace(/[^\w -]/g, '').trim().slice(0, 80) || 'roadmap'}.pdf`
      await triggerPdfDownload(pdf, filename, (url, name) => setReadyPdf({ url, filename: name }))
    } catch (err) {
      console.error('[pdf-export]', err)
    } finally {
      setExportingPdf(false)
    }
  }

  // ---- Session management -------------------------------------------------
  const newChat = () => {
    const s = greeting()
    setSessions((prev) => [s, ...prev.filter((p) => p.id !== 'greet')])
    setActiveId(s.id)
    setError('')
    setInput('')
    if (isMobile) setSidebarOpen(false)
    inputRef.current?.focus()
  }

  const selectChat = (id: string) => {
    setActiveId(id)
    setError('')
    if (isMobile) setSidebarOpen(false)
  }

  const deleteChat = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id)
      if (activeIdRef.current === id) setActiveId(remaining[remaining.length - 1]?.id ?? 'greet')
      return remaining
    })
  }

  const shownSessions = sessions.filter(
    (s) => !search || s.title.toLowerCase().includes(search.toLowerCase())
  )

  // Fetch monthly CV upload quota, portfolio credits/list, and chat lock state
  // on mount and whenever the signed-in account changes (never reveals visitor IDs).
  useEffect(() => {
    let alive = true
    const refreshQuota = () => {
      fetch('/api/chat/cv', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive || !d) return
          if (typeof d.chatLocked === 'boolean') {
            setChatLocked(d.chatLocked)
          }
          if (typeof d.remaining === 'number' && typeof d.limit === 'number' && typeof d.resetAt === 'string') {
            setCvQuota({ limit: d.limit, remaining: d.remaining, resetAt: d.resetAt })
          }
        })
        .catch(() => {})

      if (username) {
        fetch('/api/portfolio', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { ok?: boolean; credits?: number; portfolios?: PortfolioMeta[] } | null) => {
            if (!alive || !d?.ok) return
            if (typeof d.credits === 'number') setPortfolioCredits(d.credits)
            if (Array.isArray(d.portfolios)) setPortfolios(d.portfolios)
          })
          .catch(() => {})

        fetch('/api/cv-credit-request', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: {
            ok?: boolean
            portfolioCredits?: number
            latestRequest?: { id: string; status: 'pending' | 'approved' | 'dismissed' } | null
            latestPortfolioRequest?: { id: string; status: 'pending' | 'approved' | 'dismissed' } | null
          } | null) => {
            if (!alive || !d?.ok) return
            if (typeof d.portfolioCredits === 'number') setPortfolioCredits(d.portfolioCredits)
            if (d.latestRequest?.status === 'pending') {
              setPendingCreditReqId(d.latestRequest.id)
            }
            if (d.latestPortfolioRequest?.status === 'pending') {
              setPendingPortfolioReqId(d.latestPortfolioRequest.id)
            }
          })
          .catch(() => {})
      }
    }
    let lastQuotaRefreshAt = 0
    const QUOTA_REFRESH_COOLDOWN_MS = 60_000
    const refreshQuotaIfStale = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastQuotaRefreshAt < QUOTA_REFRESH_COOLDOWN_MS) return
      lastQuotaRefreshAt = now
      refreshQuota()
    }
    const forceRefreshQuota = () => {
      lastQuotaRefreshAt = Date.now()
      refreshQuota()
    }
    forceRefreshQuota()
    window.addEventListener('aihunt-auth-changed', forceRefreshQuota)
    window.addEventListener('focus', refreshQuotaIfStale)
    document.addEventListener('visibilitychange', refreshQuotaIfStale)
    return () => {
      alive = false
      window.removeEventListener('aihunt-auth-changed', forceRefreshQuota)
      window.removeEventListener('focus', refreshQuotaIfStale)
      document.removeEventListener('visibilitychange', refreshQuotaIfStale)
    }
  }, [username])

  // ---- CV attach (parse in memory, never store) ---------------------------
  const handleCvFile = async (file: File) => {
    setCvError(null)
    if (chatLocked) {
      setCvError('AI chat is temporarily locked by the administrator.')
      return
    }
    if (cvQuota && cvQuota.remaining <= 0) {
      setCvError('Monthly CV limit reached. Need more? Get 10 more ATS CV credits for $5 via Support.')
      autoPromptedCreditModalRef.current = true
      openCreditModal()
      return
    }
    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.pdf') && !lower.endsWith('.txt') && !lower.endsWith('.md')) {
      setCvError('Please attach a PDF or TXT file (export DOCX to PDF first).')
      return
    }
    if (file.size > 4 * 1024 * 1024) {
      setCvError('File too large (max 4MB).')
      return
    }
    setCvBusy(true)
    try {
      let text: string
      if (lower.endsWith('.pdf')) {
        const form = new FormData()
        form.append('file', file)
        const turnstileHeaders = await getTurnstileHeaders({ action: 'cv' })
        const res = await fetch('/api/chat/cv', { method: 'POST', headers: turnstileHeaders, body: form })
        const data = await res.json().catch(() => ({}))
        if (data?.quota && typeof data.quota.remaining === 'number' && typeof data.quota.limit === 'number') {
          setCvQuota({
            limit: data.quota.limit,
            remaining: data.quota.remaining,
            resetAt: data.quota.resetAt || cvQuota?.resetAt || '',
          })
        }
        if (!res.ok) {
          if (res.status === 423) setChatLocked(true)
          if (res.status === 429 || (typeof data?.quota?.remaining === 'number' && data.quota.remaining <= 0)) {
            autoPromptedCreditModalRef.current = true
            openCreditModal()
          }
          throw new Error(data.error || `HTTP ${res.status}`)
        }
        text = data.text as string
      } else {
        text = await file.text()
      }
      setCvName(file.name)
      setCvText(text)
      inputRef.current?.focus()
    } catch (err: any) {
      setCvError(err?.message || 'Could not read this file.')
    } finally {
      setCvBusy(false)
      if (cvInputRef.current) cvInputRef.current.value = ''
    }
  }

  // ---- Streaming fetch ----------------------------------------------------
  const sendMessage = async (override?: string) => {
    const text = (typeof override === 'string' ? override : input).trim()
    if ((!text && !cvText) || loading || chatLocked) return

    const isSeed = activeIdRef.current === 'greet'
    const sid = isSeed ? `c${Date.now()}` : activeIdRef.current
    const title = isSeed ? (text || 'CV analysis').slice(0, 48) : active.title
    const withUser: Message[] = [...messages, { role: 'user', content: text || 'Please analyse the CV I attached.' }]

    const placeholder: ChatSession = {
      id: sid,
      title,
      messages: [...withUser, { role: 'assistant', content: '' }],
      updatedAt: Date.now(),
    }
    setSessions((prev) =>
      isSeed ? [placeholder, ...prev.filter((p) => p.id !== 'greet')] : prev.map((p) => (p.id === sid ? placeholder : p))
    )
    if (isSeed) setActiveId(sid)

    const patch = (content: string, sig?: string) =>
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sid
            ? {
                ...s,
                messages: [...s.messages.slice(0, -1), { role: 'assistant' as const, content, ...(sig ? { sig } : {}) }],
              }
            : s
        )
      )

    setInput('')
    if (isMobile) inputRef.current?.blur()
    setLoading(true)

    const runOnce = async (): Promise<{ text: string; sig?: string }> => {
      const turnstileHeaders = await getTurnstileHeaders({ action: 'chat' })
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...turnstileHeaders },
        body: JSON.stringify({
          cv: cvText || undefined,
          messages: withUser
            .map(({ role, content, sig }) => ({
              role,
              content: content.length > 18_000 ? content.slice(0, 18_000) : content,
              ...(role === 'assistant' && sig ? { sig } : {}),
            }))
            .slice(-MAX_CONTEXT_MESSAGES),
        }),
      })
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        if (res.status === 423) {
          setChatLocked(true)
        }
        throw new Error(errorData.details || errorData.error || `HTTP ${res.status}`)
      }
      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let acc = ''
      let sig: string | undefined
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          if (data === '[DONE]') break
          let json: { error?: string; sig?: string; choices?: { delta?: { content?: string } }[] }
          try {
            json = JSON.parse(data)
          } catch {
            continue
          }
          if (json.error) throw new Error(json.error)
          if (typeof json.sig === 'string') sig = json.sig
          const chunk = json.choices?.[0]?.delta?.content
          if (chunk) {
            acc += chunk
            patch(acc)
          }
        }
      }
      if (!acc) throw new Error('Empty response from AI')
      return { text: acc, sig }
    }

    let assistantMsg = ''
    try {
      let reply: { text: string; sig?: string }
      try {
        reply = await runOnce()
      } catch (firstErr: any) {
        const em = String(firstErr?.message || '')
        // Only retry transient network/empty errors; if the server already
        // exhausted its multi-model fallback chain, don't double the wait.
        if (em.includes('temporarily unavailable') || em.includes('auth failed') || em.includes('rate limited')) {
          throw firstErr
        }
        reply = await runOnce()
      }
      assistantMsg = reply.text
      if (reply.sig) patch(reply.text, reply.sig)
      // A complete roadmap in this reply becomes a document (auto-opens, ChatGPT-like)
      const docBody = extractDocBody(assistantMsg)
      if (docBody) setOpenDocId(ensureDoc(docBody))
      if (cvText && cvQuota && cvQuota.remaining <= 0 && !autoPromptedCreditModalRef.current) {
        autoPromptedCreditModalRef.current = true
        openCreditModal()
      }
    } catch (err: any) {
      const msg = err?.message || 'Something went wrong. Please try again.'
      setError(msg)
      patch(`Sorry, I encountered an error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      sendMessage()
    }
  }

  const stillLoadingEmpty = loading && !messages.some((m) => m.role === 'assistant' && m.content === '')
  const isFresh = active.id === 'greet'
  // Attached-CV chip: rendered above the composer. This text lives in memory
  // only (column above) — the file is never uploaded to long-term storage.
  const atsBasePrompt = [
    'Rewrite my CV as a clean 1-page ATS CV matching our executive template:',
    '',
    '1. Contact Information: Role, Location, Phone, Email (and LinkedIn / GitHub if present)',
    '2. Profil professionnel / Professional Summary: One cohesive paragraph',
    '3. Expériences professionnelles / Work Experience: Reverse-chronological (Job Title, Company — City, Country | Dates + 2-3 concise action bullets)',
    '4. Formation / Education: Complete education parcours (Degree | Dates on line 1, School, City, Country on line 2, Projet réalisé : ... on line 3)',
    '5. Compétences / Skills: 8-12 concise standalone skills',
    '6. Langues / Languages: Language : Level',
    '7. Loisirs / Hobbies & Interests: Directly under Languages',
    '',
    'Keep it strictly truthful to my CV and in the same language. Output the complete ATS CV as a document.',
  ].join('\n')

  const CvChip = cvName ? (
    <div className="mx-auto mb-2 w-full max-w-3xl space-y-2">
      <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/60 px-3 py-1.5 text-xs text-foreground">
        <FacetedGlyph kind="file" className="h-3.5 w-3.5 shrink-0 text-brand-orange" />
        <span className="min-w-0 flex-1 truncate font-medium">{cvName}</span>
        <span className="hidden shrink-0 text-muted-foreground sm:inline">attached · not stored</span>
        <button
          onClick={() => {
            if (!cvText) return
            sendMessage(atsBasePrompt)
          }}
          disabled={loading || cvBusy || portfolioBusy}
          className="shrink-0 rounded-full border border-brand-orange/40 px-2.5 py-1 text-[11px] font-semibold text-brand-orange transition-colors hover:bg-brand-orange/10 disabled:opacity-40"
          title="Generate a 1-page ATS-friendly version of the attached CV"
        >
          ATS
        </button>
        <button
          onClick={() => setJobOfferOpen((v) => !v)}
          disabled={loading || cvBusy || portfolioBusy}
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40',
            jobOfferOpen
              ? 'border-brand-orange bg-brand-orange text-white'
              : 'border-border bg-card text-foreground hover:border-brand-orange/40 hover:text-brand-orange'
          )}
          title="Tailor your ATS CV keywords to a specific job offer"
        >
          <FacetedGlyph kind="target" className="h-3 w-3" />
          Tailor to Job
        </button>
        <button
          type="button"
          onClick={() => {
            if (!cvText || portfolioBusy) return
            void generatePortfolioFromCv()
          }}
          disabled={loading || cvBusy || portfolioBusy}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:opacity-40 dark:text-emerald-300"
          title={
            portfolioCredits > 0
              ? `Generate your developer portfolio website (${portfolioCredits} credit available)`
              : 'Generate a custom developer portfolio website from your CV ($3)'
          }
        >
          {portfolioBusy ? (
            <FacetedGlyph kind="spinner" className="h-3 w-3 animate-spin" />
          ) : (
            <FacetedGlyph kind="sparkles" className="h-3 w-3" />
          )}
          {portfolioBusy
            ? 'Building…'
            : portfolioCredits > 0
              ? `Portfolio (${portfolioCredits})`
              : 'Portfolio ($3)'}
        </button>
        <button
          onClick={() => {
            setCvName(null)
            setCvText('')
            setCvError(null)
            setJobOfferOpen(false)
            setJobOfferText('')
          }}
          className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-muted"
          aria-label="Remove CV"
        >
          <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
        </button>
      </div>
      {jobOfferOpen && (
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Target Job Offer / Description (ATS Keyword Matcher)
            </span>
            <button
              type="button"
              onClick={() => setJobOfferOpen(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <textarea
            rows={3}
            value={jobOfferText}
            onChange={(e) => setJobOfferText(e.target.value)}
            placeholder="Paste the job description or target role requirements here — the AI will align your Summary, Role title, and Skills to match its exact ATS keywords while staying 100% truthful to your CV..."
            className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-brand-orange/50"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={!jobOfferText.trim() || loading || cvBusy}
              onClick={() => {
                if (!cvText || !jobOfferText.trim()) return
                const offer = jobOfferText.trim().slice(0, 4000)
                setJobOfferOpen(false)
                sendMessage(
                  `${atsBasePrompt}\n\nTailor the Role title, Professional Summary, Work Experience bullets, and Skills to naturally mirror the exact ATS keywords and requirements from this target Job Offer where truthful to my background:\n"""\n${offer}\n"""`
                )
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-orange px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-40"
            >
              <FacetedGlyph onAccent kind="target" className="h-3.5 w-3.5" />
              Generate Tailored ATS CV
            </button>
          </div>
        </div>
      )}
    </div>
  ) : null

  const cvResetLabel = cvQuota?.resetAt
    ? new Date(cvQuota.resetAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    : null

  useEffect(() => {
    if (!username || (!pendingCreditReqId && !pendingPortfolioReqId)) return
    let alive = true
    const checkStatus = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/api/cv-credit-request', { cache: 'no-store' })
        if (!res.ok || !alive) return
        const d = (await res.json()) as {
          portfolioCredits?: number
          latestRequest?: { id: string; status: 'pending' | 'approved' | 'dismissed' } | null
          latestPortfolioRequest?: { id: string; status: 'pending' | 'approved' | 'dismissed' } | null
        }
        if (typeof d.portfolioCredits === 'number') {
          setPortfolioCredits(d.portfolioCredits)
        }
        if (pendingCreditReqId && d?.latestRequest?.id === pendingCreditReqId && d.latestRequest.status === 'approved') {
          setPendingCreditReqId(null)
          setCreditApprovedToast(true)
          const qRes = await fetch('/api/chat/cv', { cache: 'no-store' })
          const qData = await qRes.json().catch(() => null)
          if (alive && qData && typeof qData.remaining === 'number' && typeof qData.limit === 'number') {
            setCvQuota({
              limit: qData.limit,
              remaining: qData.remaining,
              resetAt: qData.resetAt || '',
            })
          }
        } else if (pendingCreditReqId && d?.latestRequest?.id === pendingCreditReqId && d.latestRequest.status === 'dismissed') {
          setPendingCreditReqId(null)
        }

        if (
          pendingPortfolioReqId &&
          d?.latestPortfolioRequest?.id === pendingPortfolioReqId &&
          d.latestPortfolioRequest.status === 'approved'
        ) {
          setPendingPortfolioReqId(null)
          setPortfolioApprovedToast(true)
        } else if (
          pendingPortfolioReqId &&
          d?.latestPortfolioRequest?.id === pendingPortfolioReqId &&
          d.latestPortfolioRequest.status === 'dismissed'
        ) {
          setPendingPortfolioReqId(null)
        }
      } catch {
        // ignore transient poll errors
      }
    }
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      void checkStatus()
    }, 45000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [username, pendingCreditReqId, pendingPortfolioReqId])

  const closeCreditModal = () => {
    if (creditReqBusy) return
    setCreditModalOpen(false)
    setReceiptModalError(null)
  }

  const openCreditModal = useCallback(
    (kind: 'cv_credits' | 'portfolio' | 'bundle' = 'cv_credits') => {
      setReceiptModalError(null)
      setPromoFeedback(null)
      setPromoCodeInput('')
      setAppliedPromo(null)
      setCreditModalKind(kind)
      setCreditModalOpen(true)
      if (username) {
        fetch('/api/cv-credit-request', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: {
            ok?: boolean
            limit?: number
            used?: number
            remaining?: number
            resetAt?: string
            portfolioCredits?: number
            portfolioPurchaseQuota?: { limit: number; used: number; remaining: number; resetAt: string }
          } | null) => {
            if (!d?.ok) return
            if (typeof d.limit === 'number' && typeof d.remaining === 'number' && typeof d.used === 'number') {
              setCreditPurchaseQuota({
                limit: d.limit,
                used: d.used,
                remaining: d.remaining,
                resetAt: d.resetAt || '',
              })
            }
            if (typeof d.portfolioCredits === 'number') {
              setPortfolioCredits(d.portfolioCredits)
            }
            if (d.portfolioPurchaseQuota) {
              setPortfolioPurchaseQuota(d.portfolioPurchaseQuota)
            }
          })
          .catch(() => {})
      }
    },
    [username]
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('promo') === 'bundle') {
      openCreditModal('bundle')
      url.searchParams.delete('promo')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    }
  }, [openCreditModal])

  const generatePortfolioFromCv = async (skipCreditCheck = false) => {
    if (!cvText || portfolioBusy) return
    if (!username || (!skipCreditCheck && portfolioCredits <= 0)) {
      openCreditModal('portfolio')
      return
    }
    setPortfolioBusy(true)
    setCvError(null)
    try {
      const turnstileHeaders = await getTurnstileHeaders({ action: 'portfolio' })
      const res = await fetch('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...turnstileHeaders },
        body: JSON.stringify({
          cvText,
          photoDataUrl: cvPhoto || undefined,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        requiresPayment?: boolean
        credits?: number
        portfolio?: PortfolioMeta
        html?: string
      } | null
      if (typeof data?.credits === 'number') {
        setPortfolioCredits(data.credits)
      }
      if (!res.ok || !data?.ok || !data.portfolio || !data.html) {
        if (res.status === 402 || data?.requiresPayment) {
          openCreditModal('portfolio')
          return
        }
        throw new Error(data?.error || `HTTP ${res.status}`)
      }
      const pf = data.portfolio
      const pfSlug = pf.slug || pf.id
      setPortfolios((prev) => [pf, ...prev.filter((p) => p.id !== pf.id)])
      setOpenDocId(null)
      setEditingDoc(false)
      setOpenPortfolio({ meta: pf, html: data.html })
      setPortfolioCodeDraft(data.html)
      setPortfolioViewTab('preview')
      setIsADevOpen(false)
      setIsADevSubdomain(sanitizeIsADevHandle(pf.slug || pf.fullName || pf.title))
      const token = `[[portfolio:${pf.id}|${pf.title.replace(/[|\]]/g, ' ')}|${pfSlug}]]`
      const userPrompt: Message = {
        role: 'user',
        content: `Generate my natochi.cv portfolio from my uploaded CV${pf.hasPhoto ? ' with my portrait photo' : ''}.`,
      }
      const assistantMsg: Message = {
        role: 'assistant',
        content: `Your **natochi.cv portfolio** is ready and stored in **Cloudinary**!\n\n- **Public URL:** \`https://www.aihubtools.ma/p/${encodeURIComponent(pfSlug)}\`\n- Preview it, edit the HTML code, or register a free **\`<handle>.is-a.dev\`** URL via GitHub inside the Portfolio panel.\n\n${token}`,
      }
      const isSeed = activeIdRef.current === 'greet'
      const sid = isSeed ? `c${Date.now()}` : activeIdRef.current
      setSessions((prev) => {
        if (isSeed) {
          const nextSession: ChatSession = {
            id: sid,
            title: `${pf.fullName || 'My'} Portfolio`.slice(0, 48),
            messages: [...messages, userPrompt, assistantMsg],
            updatedAt: Date.now(),
          }
          return [nextSession, ...prev.filter((p) => p.id !== 'greet')]
        }
        return prev.map((s) =>
          s.id === sid ? { ...s, messages: [...s.messages, userPrompt, assistantMsg], updatedAt: Date.now() } : s
        )
      })
      if (isSeed) setActiveId(sid)
      if (isMobile) setSidebarOpen(false)
    } catch (err: any) {
      setCvError(err?.message || 'Could not generate portfolio. Please try again.')
    } finally {
      setPortfolioBusy(false)
    }
  }

  const applyPortfolioPromo = async () => {
    const code = promoCodeInput.trim()
    if (!code || promoBusy) return
    if (!username) {
      setPromoFeedback({ text: 'Please sign in first to apply a promo code.', ok: false })
      return
    }
    setPromoBusy(true)
    setPromoFeedback(null)
    try {
      const res = await fetch('/api/portfolio/promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        valid?: boolean
        code?: string
        promoPortfolioCredits?: number
        promoCvCredits?: number
        expiresAt?: string
        error?: string
      } | null
      if (!res.ok || !data?.ok) {
        setAppliedPromo(null)
        setPromoFeedback({ text: data?.error || 'Could not validate promo code.', ok: false })
        return
      }
      const resolvedCode = data.code || code
      const cvCount = typeof data.promoCvCredits === 'number' ? data.promoCvCredits : 0
      const portCount = typeof data.promoPortfolioCredits === 'number' ? data.promoPortfolioCredits : 1
      setAppliedPromo({
        code: resolvedCode,
        promoCvCredits: cvCount,
        promoPortfolioCredits: portCount,
        expiresAt: data.expiresAt || '',
      })
      setPromoFeedback({
        text: 'Upload your receipt below (pending confirmation).',
        ok: true,
      })
    } catch {
      setPromoFeedback({ text: 'Network error validating promo code.', ok: false })
    } finally {
      setPromoBusy(false)
    }
  }

  const openSavedPortfolio = async (id: string) => {
    setPortfolioBusy(true)
    setCvError(null)
    try {
      const res = await fetch(`/api/portfolio?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        portfolio?: PortfolioMeta
        html?: string
      } | null
      if (!res.ok || !data?.ok || !data.portfolio || !data.html) {
        throw new Error(data?.error || 'Could not load portfolio from Cloudinary.')
      }
      setOpenDocId(null)
      setEditingDoc(false)
      setOpenPortfolio({ meta: data.portfolio, html: data.html })
      setPortfolioCodeDraft(data.html)
      setPortfolioViewTab('preview')
      setIsADevOpen(false)
      setIsADevSubdomain(sanitizeIsADevHandle(data.portfolio.slug || data.portfolio.fullName || data.portfolio.title))
      if (isMobile) setSidebarOpen(false)
    } catch (err: any) {
      setCvError(err?.message || 'Failed to load portfolio.')
    } finally {
      setPortfolioBusy(false)
    }
  }

  const deleteSavedPortfolio = async (id: string) => {
    setPortfolios((prev) => prev.filter((p) => p.id !== id))
    if (openPortfolio?.meta.id === id) {
      setOpenPortfolio(null)
    }
    try {
      await fetch(`/api/portfolio?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch {}
  }

  const savePortfolioCode = async (overrideHtml?: string, overridePhoto?: string) => {
    if (!openPortfolio || portfolioCodeSaving) return
    setPortfolioCodeSaving(true)
    try {
      const res = await fetch('/api/portfolio', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: openPortfolio.meta.id,
          html: overridePhoto ? undefined : overrideHtml ?? portfolioCodeDraft,
          photoDataUrl: overridePhoto || undefined,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        portfolio?: PortfolioMeta
        html?: string
        error?: string
      } | null
      if (res.ok && data?.ok && data.portfolio && data.html) {
        setOpenPortfolio({ meta: data.portfolio, html: data.html })
        setPortfolioCodeDraft(data.html)
        setPortfolios((prev) => prev.map((p) => (p.id === data.portfolio!.id ? data.portfolio! : p)))
      }
    } finally {
      setPortfolioCodeSaving(false)
    }
  }

  const handlePortfolioPhotoFile = (file: File) => {
    if (!file.type.startsWith('image/') || !openPortfolio) return
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 420
        const c = document.createElement('canvas')
        c.width = size
        c.height = size
        const ctx = c.getContext('2d')
        if (!ctx) return
        const minSide = Math.min(img.width, img.height)
        const sx = (img.width - minSide) / 2
        const sy = (img.height - minSide) / 2
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        const dataUrl = c.toDataURL('image/jpeg', 0.9)
        setCvPhoto(dataUrl)
        void savePortfolioCode(undefined, dataUrl)
      }
      if (typeof reader.result === 'string') img.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  const copyPortfolioCode = async () => {
    if (!openPortfolio) return
    try {
      await navigator.clipboard.writeText(openPortfolio.html)
      setPortfolioCopied(true)
      setTimeout(() => setPortfolioCopied(false), 2000)
    } catch {}
  }

  const downloadPortfolioHtml = () => {
    if (!openPortfolio) return
    const slug =
      openPortfolio.meta.fullName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'portfolio'
    const blob = new Blob([openPortfolio.html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug}-portfolio.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  useEffect(() => {
    if (!cvQuota) return
    if (cvQuota.remaining > 0) {
      autoPromptedCreditModalRef.current = false
      return
    }
    if (!chatLocked && !cvText && !loading && !autoPromptedCreditModalRef.current) {
      autoPromptedCreditModalRef.current = true
      openCreditModal()
    }
  }, [cvQuota, cvText, loading, chatLocked, openCreditModal])

  const handleReceiptFileChange = async (file: File | null) => {
    setReceiptModalError(null)
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl)
      setReceiptPreviewUrl(null)
    }
    if (!file) {
      setReceiptFile(null)
      return
    }
    let processedFile = file
    if (file.type.startsWith('image/') && file.size > 1024 * 1024) {
      try {
        processedFile = await compressReceiptImage(file)
      } catch {
        processedFile = file
      }
    }
    if (processedFile.size > 2 * 1024 * 1024) {
      setReceiptFile(null)
      setReceiptModalError('Receipt file is too large (max 2 MB).')
      return
    }
    setReceiptFile(processedFile)
    if (processedFile.type.startsWith('image/')) {
      setReceiptPreviewUrl(URL.createObjectURL(processedFile))
    }
  }

  const submitCreditReceipt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creditReqBusy) return
    const isPortfolio = creditModalKind === 'portfolio'
    const isBundle = creditModalKind === 'bundle'
    if (!username) {
      setReceiptModalError(
        isBundle
          ? 'Please sign in first so we can unlock 10 ATS CV credits + 1 Portfolio on your account.'
          : isPortfolio
            ? 'Please sign in first so we can unlock Portfolio Generation on your account.'
            : 'Please sign in first so we can add +10 CV credits to your account.'
      )
      return
    }
    if (!receiptFile) {
      setReceiptModalError('Please attach your payment receipt (PNG, JPG, WEBP, or PDF).')
      return
    }
    setCreditReqBusy(true)
    setReceiptModalError(null)
    setCreditReqMsg(null)
    setLastCreditWaUrl(null)
    try {
      const form = new FormData()
      form.append('kind', creditModalKind)
      if (appliedPromo?.code) {
        form.append('promoCode', appliedPromo.code)
      }
      form.append('receipt', receiptFile)
      if (receiptNote.trim()) {
        form.append('note', receiptNote.trim())
      }
      const res = await fetch('/api/cv-credit-request', { method: 'POST', body: form })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        id?: string
        kind?: 'cv_credits' | 'portfolio' | 'bundle'
        error?: string
        purchaseQuota?: { limit: number; used: number; remaining: number; resetAt: string }
        portfolioPurchaseQuota?: { limit: number; used: number; remaining: number; resetAt: string }
        portfolioCredits?: number
      } | null
      if (data?.purchaseQuota) {
        setCreditPurchaseQuota(data.purchaseQuota)
      }
      if (data?.portfolioPurchaseQuota) {
        setPortfolioPurchaseQuota(data.portfolioPurchaseQuota)
      }
      if (typeof data?.portfolioCredits === 'number') {
        setPortfolioCredits(data.portfolioCredits)
      }
      if (!res.ok || !data?.ok) {
        setReceiptModalError(data?.error || 'Could not send receipt. Please try again.')
      } else {
        const waText = [
          appliedPromo
            ? `Salam, I just sent payment with promo code ${appliedPromo.code} (${appliedPromo.promoCvCredits > 0 ? `+${appliedPromo.promoCvCredits} ATS CV & ` : ''}+${appliedPromo.promoPortfolioCredits} Portfolio).`
            : isBundle
              ? 'Salam, I just sent $5 (50 MAD) for the -30% OFF Bundle: 10 ATS CV credits + 1 Portfolio.'
              : isPortfolio
                ? 'Salam, I just sent $3 (30 MAD) to unlock Portfolio Generation.'
                : 'Salam, I just sent $5 for +10 ATS CV credits.',
          `Account: @${username}`,
          receiptNote.trim() ? `Name/Ref: ${receiptNote.trim()}` : null,
          data.id ? `Request ID: ${data.id}` : null,
          '(Receipt uploaded on the website — pending Admin payment verification.)',
        ]
          .filter(Boolean)
          .join('\n')
        const waUrl = `https://wa.me/212625889397?text=${encodeURIComponent(waText)}`
        setLastCreditWaUrl(waUrl)
        if (data.id) {
          if (isBundle || appliedPromo) {
            setPendingCreditReqId(data.id)
            setPendingPortfolioReqId(data.id)
          } else if (isPortfolio) {
            setPendingPortfolioReqId(data.id)
          } else {
            setPendingCreditReqId(data.id)
          }
        }
        window.open(waUrl, '_blank', 'noopener,noreferrer')

        if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl)
        setReceiptFile(null)
        setReceiptPreviewUrl(null)
        setReceiptNote('')
        setAppliedPromo(null)
        setPromoCodeInput('')
        setPromoFeedback(null)
        setCreditModalOpen(false)
        setCreditReqMsg({
          text: 'Payment receipt submitted (Pending verification). Credits unlock as soon as Admin confirms your payment.',
          ok: true,
        })
      }
    } catch {
      setReceiptModalError('Network error sending receipt.')
    } finally {
      setCreditReqBusy(false)
    }
  }

  const CvQuotaNotice = chatLocked ? (
    <p className="mt-1.5 w-full text-center text-[11px] font-medium text-amber-600 dark:text-amber-400">
      AI chat is temporarily locked by the administrator.
    </p>
  ) : cvQuota ? (
    <div className="mt-1.5 flex w-full flex-col items-center text-center text-[11px] text-muted-foreground">
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-center">
        <span>
          {cvQuota.remaining > 0
            ? `${cvQuota.remaining} CV ${cvQuota.remaining === 1 ? 'upload' : 'uploads'} remaining this month`
            : 'Monthly CV limit reached.'}
        </span>
        {cvResetLabel && <span>· Resets {cvResetLabel} (UTC)</span>}
      </p>
      {creditReqMsg && (
        <p
          className={
            creditReqMsg.ok
              ? 'mt-1 font-medium text-emerald-600 dark:text-emerald-400'
              : 'mt-1 font-medium text-rose-600 dark:text-rose-400'
          }
        >
          {creditReqMsg.text}
          {creditReqMsg.ok && lastCreditWaUrl && (
            <>
              {' '}
              <a
                href={lastCreditWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-emerald-500"
              >
                Open WhatsApp
              </a>
            </>
          )}
        </p>
      )}
    </div>
  ) : null

  const CvErrorChip = cvError ? (
    <div className="mx-auto mb-2 flex w-full max-w-3xl items-center gap-2 rounded-xl bg-red-500/10 px-3 py-1.5 text-xs text-red-500">
      <FacetedGlyph kind="search-off" className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{cvError}</span>
      <button
        onClick={() => setCvError(null)}
        className="ml-auto shrink-0 rounded-full p-0.5 hover:bg-red-500/10"
        aria-label="Dismiss"
      >
        <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null

  const ComposerPill = (
    <div className="flex items-end gap-2 rounded-[24px] border border-border bg-card px-3 py-2.5 shadow-[0_2px_12px_hsl(var(--foreground)/0.06)] focus-within:shadow-[0_2px_16px_hsl(var(--foreground)/0.1)] sm:rounded-[28px] sm:px-4">
      <button
        onClick={newChat}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        aria-label="New chat"
        title="New chat"
      >
        <FacetedGlyph kind="plus" className="h-4 w-4" />
      </button>
      <input
        ref={cvInputRef}
        type="file"
        accept=".pdf,.txt,.md,application/pdf,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleCvFile(f)
        }}
      />
      <button
        onClick={() => {
          if (cvQuota && cvQuota.remaining <= 0) {
            autoPromptedCreditModalRef.current = true
            openCreditModal()
            return
          }
          cvInputRef.current?.click()
        }}
        disabled={cvBusy || loading || chatLocked}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-60"
        aria-label="Attach CV"
        title="Attach CV (PDF or TXT) — parsed in memory, never stored"
      >
        {cvBusy ? <FacetedGlyph kind="spinner" className="h-4 w-4 animate-spin" /> : <FacetedGlyph kind="attachment" className="h-4 w-4" />}
      </button>
      <textarea
        ref={inputRef}
        rows={1}
        value={input}
        onChange={(e) => {
          setInput(e.target.value)
          e.target.style.height = 'auto'
          e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'
        }}
        onKeyDown={handleKeyDown}
        placeholder={chatLocked ? 'AI chat is locked by the administrator' : 'Ask anything'}
        disabled={loading || chatLocked}
        className="max-h-40 min-h-[1.5rem] flex-1 resize-none border-0 bg-transparent text-base text-foreground outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0 placeholder:text-muted-foreground disabled:opacity-60 sm:text-sm"
      />
      <button
        onClick={() => sendMessage()}
        disabled={(!input.trim() && !cvText) || loading || chatLocked}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-orange text-white transition-colors hover:bg-orange-600 disabled:opacity-30"
        aria-label="Send"
      >
        {loading ? <FacetedGlyph onAccent kind="spinner" className="h-4 w-4 animate-spin" /> : <FacetedGlyph onAccent kind="send" className="h-4 w-4" />}
      </button>
    </div>
  )
  const sidebarToggle = () => {
    if (isMobile) {
      setSidebarOpen((v) => !v)
      return
    }
    setSidebarOpen((v) => !v)
  }

  const SidebarInner = (
    <div className="flex h-full w-[280px] max-w-[85vw] flex-col bg-background">
      {/* Top: mascot + badge + collapse */}
      <div className="flex items-center justify-between gap-1 px-3 py-3">
        <span className="flex min-w-0 items-center gap-2 pl-0.5">
          <NextImage src="/chatbot-mascot.svg" alt="AI Hunt" width={32} height={32} unoptimized className="h-8 w-8 shrink-0" />
          <span className="inline-flex shrink-0 items-center rounded-full border border-brand-orange/30 bg-brand-orange/10 px-2.5 py-1 text-xs font-semibold text-brand-orange">
            AI Career Advisor
          </span>
        </span>
        <button
          onClick={sidebarToggle}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
          aria-label="Toggle sidebar"
        >
          {isMobile ? <FacetedGlyph kind="close" className="h-5 w-5" /> : sidebarOpen ? <FacetedGlyph kind="panel-close" className="h-5 w-5" /> : <FacetedGlyph kind="panel" className="h-5 w-5" />}
        </button>
      </div>

      {/* New chat / Search */}
      <div className="px-2 pt-1">
        {username && syncStatus !== 'idle' && (
          <div className="mb-1 flex items-center justify-between px-2.5 text-[11px] text-muted-foreground">
            <span>Cloud Sync</span>
            <span
              className={
                syncStatus === 'saved'
                  ? 'font-medium text-emerald-600 dark:text-emerald-400'
                  : syncStatus === 'syncing'
                    ? 'font-medium text-brand-orange'
                    : syncStatus === 'offline'
                      ? 'font-medium text-amber-600 dark:text-amber-400'
                      : 'font-medium text-rose-600 dark:text-rose-400'
              }
            >
              {syncStatus === 'saved'
                ? 'Saved'
                : syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'offline'
                    ? 'Offline'
                    : 'Sync failed'}
            </span>
          </div>
        )}
        <button
          onClick={newChat}
          title="New chat"
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.06]"
        >
          <FacetedGlyph kind="plus" className="h-4 w-4 shrink-0" />
          New chat
        </button>
        <button
          onClick={() => setSearchOpen((v) => !v)}
          title="Search chats"
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground/[0.06]"
        >
          <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
          Search chats
        </button>
        {searchOpen && (
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats"
            className="mt-1 w-full rounded-xl border border-border bg-card px-2.5 py-1.5 text-sm outline-none focus:border-brand-orange/50"
          />
        )}
      </div>

      {/* Chats list */}
      <nav className="mt-1 flex-1 overflow-y-auto px-2 pb-3">
        <div className="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">Your chats</div>
        {shownSessions.length === 0 && (
          <div className="px-2.5 py-1.5 text-xs text-muted-foreground">No chats found</div>
        )}
        {shownSessions.map((s) => (
          <div
            key={s.id}
            className={cn(
              'group relative flex w-full items-center rounded-xl px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
              active.id === s.id && 'bg-foreground/[0.08] font-medium text-foreground'
            )}
          >
            <button onClick={() => selectChat(s.id)} className="min-w-0 flex-1 truncate pr-6 text-left">
              {s.title || 'New chat'}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                deleteChat(s.id)
              }}
              className="absolute right-1.5 hidden rounded p-1 text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground group-hover:block"
              aria-label="Delete chat"
            >
              <FacetedGlyph kind="trash" className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {docs.length > 0 && (
          <>
            <div className="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">Documents</div>
            {docs.map((d) => (
              <div
                key={d.id}
                className={cn(
                  'group relative flex w-full items-center rounded-xl px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                  openDocId === d.id && 'bg-foreground/[0.08] font-medium text-foreground'
                )}
              >
                <FacetedGlyph kind="file" className="mr-2 h-4 w-4 shrink-0 text-brand-orange" />
                <button
                  onClick={() => {
                    setOpenPortfolio(null)
                    setOpenDocId(d.id)
                    if (isMobile) setSidebarOpen(false)
                  }}
                  className="min-w-0 flex-1 truncate pr-6 text-left"
                  title={d.title}
                >
                  {d.title}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteDoc(d.id)
                  }}
                  className="absolute right-1.5 hidden rounded p-1 text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground group-hover:block"
                  aria-label="Delete document"
                >
                  <FacetedGlyph kind="trash" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </>
        )}

        {portfolios.length > 0 && (
          <>
            <div className="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">Portfolios</div>
            {portfolios.map((pf) => (
              <div
                key={pf.id}
                className={cn(
                  'group relative flex w-full items-center rounded-xl px-2.5 py-2 text-sm text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                  openPortfolio?.meta.id === pf.id && 'bg-foreground/[0.08] font-medium text-foreground'
                )}
              >
                <FacetedGlyph kind="sparkles" className="mr-2 h-4 w-4 shrink-0 text-emerald-500" />
                <button
                  onClick={() => {
                    void openSavedPortfolio(pf.id)
                  }}
                  className="min-w-0 flex-1 truncate pr-6 text-left"
                  title={`${pf.title} · Saved in Cloudinary`}
                >
                  {pf.fullName}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    void deleteSavedPortfolio(pf.id)
                  }}
                  className="absolute right-1.5 hidden rounded p-1 text-muted-foreground transition-colors hover:bg-foreground/[0.08] hover:text-foreground group-hover:block"
                  aria-label="Delete portfolio"
                >
                  <FacetedGlyph kind="trash" className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </>
        )}
      </nav>

      {/* Bottom: per-user identity */}
      <div className="p-2" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        {username && (
          <div className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm transition-colors hover:bg-foreground/[0.06]">
            <Avatar
              name={displayName || username}
              src={avatarUrl || undefined}
              size={28}
              className="shrink-0 rounded-full"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">@{username}</p>
              <p className="text-[11px] text-muted-foreground">Chats saved to your account</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )

  // ---- Not signed in: require the account --------------------------------
  if (accountChecked && !username) {
    const submitChatAuth = async (e: React.FormEvent) => {
      e.preventDefault()
      if (signupBusy) return
      const clean = signupName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
      if (clean.length < 2) {
        setSignupError('Use at least 2 letters, numbers or underscores.')
        return
      }
      if (signupPassword.length < 6) {
        setSignupError('Password must be at least 6 characters.')
        return
      }
      setSignupError(null)
      setSignupBusy(true)
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: signupName.trim(),
            password: signupPassword,
            mode: signupMode,
          }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          user?: { username: string; displayName?: string }
          error?: string
          code?: string
        }
        if (!res.ok || !data.user?.username) {
          if (data.code === 'account-not-migrated') {
            setSignupMode('signup')
          }
          setSignupError(data.error || 'Authentication failed.')
          return
        }
        signIn(data.user.username)
        window.dispatchEvent(new Event('aihunt-auth-changed'))
      } catch {
        setSignupError('Network error — please try again.')
      } finally {
        setSignupBusy(false)
      }
    }

    return (
      <div className="flex h-dvh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-orange/10">
            <FacetedGlyph kind="message" className="h-6 w-6 text-brand-orange" />
          </div>
          <h1 className="text-center text-lg font-bold text-foreground">
            {signupMode === 'signup' ? 'Create your account' : 'Sign in to AI Hunt'}
          </h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Your account &amp; monthly quota stay synced across every browser.
          </p>
          <div className="mt-4 flex rounded-lg border border-border bg-muted/40 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => { setSignupMode('login'); setSignupError(null) }}
              className={`flex-1 rounded-md py-1.5 transition-colors ${
                signupMode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setSignupMode('signup'); setSignupError(null) }}
              className={`flex-1 rounded-md py-1.5 transition-colors ${
                signupMode === 'signup' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Create account
            </button>
          </div>
          <form onSubmit={submitChatAuth} className="mt-4 space-y-3">
            <input
              value={signupName}
              onChange={(e) => {
                setSignupName(e.target.value)
                setSignupError(null)
              }}
              placeholder="Username (e.g. aimar_dev)"
              autoComplete="username"
              className="w-full rounded-xl border border-input bg-card px-4 py-2.5 text-sm outline-none focus:border-brand-orange/60"
            />
            <input
              type="password"
              value={signupPassword}
              onChange={(e) => {
                setSignupPassword(e.target.value)
                setSignupError(null)
              }}
              placeholder="Password (min. 6 characters)"
              autoComplete={signupMode === 'signup' ? 'new-password' : 'current-password'}
              className="w-full rounded-xl border border-input bg-card px-4 py-2.5 text-sm outline-none focus:border-brand-orange/60"
            />
            {signupError && <p className="text-center text-xs text-red-500">{signupError}</p>}
            <button
              type="submit"
              disabled={signupBusy || !signupName.trim() || signupPassword.length < 6}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
            >
              {signupBusy ? 'Please wait...' : signupMode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {/* ---- SIDEBAR (static column on desktop, slide-in drawer on mobile) ---- */}
      <AnimatePresence>
        {isMobile && sidebarOpen && (
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-40 bg-black/50"
          />
        )}
        {isMobile && sidebarOpen && (
          <motion.aside
            key="drawer"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'tween', duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            className="fixed inset-y-0 left-0 z-50 shadow-2xl"
          >
            {SidebarInner}
          </motion.aside>
        )}
      </AnimatePresence>
      {!isMobile && sidebarOpen && <aside className="shrink-0">{SidebarInner}</aside>}
      {/* Minimized sidebar: ChatGPT-style icon rail */}
      {!isMobile && !sidebarOpen && (
        <aside className="flex w-[76px] shrink-0 flex-col items-center gap-1 py-4">
          <NextImage src="/chatbot-mascot.svg" alt="AI Hunt" width={32} height={32} unoptimized className="mx-0 mb-2 h-8 w-8" />
          <button
            onClick={sidebarToggle}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Open sidebar"
            title="Open sidebar"
          >
            <FacetedGlyph kind="panel" className="h-5 w-5" />
          </button>
          <button
            onClick={newChat}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="New chat"
            title="New chat"
          >
            <FacetedGlyph kind="plus" className="h-5 w-5" />
          </button>
          <button
            onClick={() => {
              setSidebarOpen(true)
              setSearchOpen(true)
            }}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Search chats"
            title="Search chats"
          >
            <FacetedGlyph kind="search" className="h-5 w-5" />
          </button>
          {username && (
            <button
              onClick={sidebarToggle}
              className="mt-auto rounded-full transition-opacity hover:opacity-80"
              aria-label="Open sidebar"
              title={username}
            >
              <Avatar name={displayName || username} src={avatarUrl || undefined} size={32} />
            </button>
          )}
        </aside>
      )}

      {/* ---- MAIN ---- */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5">
            {isMobile && !sidebarOpen && (
              <button
                onClick={sidebarToggle}
                className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                aria-label="Open sidebar"
              >
                <FacetedGlyph kind="panel" className="h-5 w-5" />
              </button>
            )}
            {/* When the sidebar is minimized the badge lives in the header;
                otherwise it sits at the top of the sidebar itself. */}
            {!sidebarOpen && (
              <span className="inline-flex shrink-0 items-center rounded-full border border-brand-orange/30 bg-brand-orange/10 px-3 py-1 text-sm font-semibold text-brand-orange">
                AI Career Advisor
              </span>
            )}
          </div>
          {isMobile && (
            <button
              onClick={newChat}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              aria-label="New chat"
            >
              <FacetedGlyph kind="edit" className="h-5 w-5" />
            </button>
          )}
        </header>

        {isFresh ? (
          /* Fresh chat: ChatGPT-style centered composer with the mascot */
          <div className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
            <NextImage src="/chatbot-mascot.svg" alt="" width={64} height={64} unoptimized className="mb-4 h-16 w-16" />
            <h2 className="mb-6 text-center font-heading text-2xl font-semibold text-foreground sm:text-[28px]">
              What can I help with?
            </h2>
            <div className="w-full max-w-3xl">
              {CvChip}
              {CvErrorChip}
              {ComposerPill}
              {CvQuotaNotice}
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                AI can make mistakes. Verify courses and offers on their official pages.
              </p>
            </div>
          </div>
        ) : (
          <>
            <main className="flex-1 overflow-y-auto bg-background">
              <div className="mx-auto flex w-full max-w-3xl flex-col px-3 py-5 sm:px-6">
                {messages.map((msg, i) => {
                  const docBody = msg.role === 'assistant' ? extractDocBody(msg.content) : null
                  const portfolioCard = msg.role === 'assistant' ? extractPortfolioCard(msg.content) : null
                  const renderedAssistantText = (() => {
                    let clean = msg.content
                    if (docBody) clean = clean.replace(ROADMAP_FENCE, '')
                    if (portfolioCard) clean = clean.replace(PORTFOLIO_TOKEN_RE, '')
                    return clean
                  })()
                  return (
                  <div key={i} className={cn('mb-6 sm:mb-7', msg.role === 'user' && 'flex justify-end')}>
                    {msg.role === 'assistant' ? (
                      <div className="flex gap-2.5 sm:gap-3">
                        <NextImage src="/chatbot-mascot.svg" alt="" width={32} height={32} unoptimized className="mt-0.5 h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
                        <div className="min-w-0 flex-1 pt-0.5">
                          {msg.content === '' && loading ? (
                            <FacetedGlyph kind="spinner" className="h-4 w-4 animate-spin text-muted-foreground" />
                          ) : (
                            <>
                              <Markdown className="text-[15px] sm:text-sm">{renderedAssistantText}</Markdown>
                              {docBody && (
                                <button
                                  onClick={() => {
                                    const id = ensureDoc(docBody)
                                    setOpenPortfolio(null)
                                    setOpenDocId(id)
                                    if (isMobile) setSidebarOpen(false)
                                  }}
                                  className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-left text-sm transition-colors hover:border-brand-orange/50 hover:bg-muted/70"
                                >
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-orange/10">
                                    <FacetedGlyph kind="file" className="h-4 w-4 text-brand-orange" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-foreground">{docTitleFrom(docBody)}</span>
                                    <span className="block text-xs text-muted-foreground">Document — view in panel · download as PDF</span>
                                  </span>
                                </button>
                              )}
                              {portfolioCard && (
                                <button
                                  type="button"
                                  onClick={() => void openSavedPortfolio(portfolioCard.id)}
                                  className="mt-3 flex w-full items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-card px-3.5 py-3 text-left text-sm transition-colors hover:border-emerald-500/70 hover:bg-muted/70"
                                >
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15">
                                    <FacetedGlyph kind="sparkles" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-foreground">{portfolioCard.title}</span>
                                    <span className="block text-xs text-muted-foreground">
                                      Portfolio (Cloudinary) — view preview · edit HTML · publish on .is-a.dev
                                    </span>
                                  </span>
                                  {portfolioCard.slug && (
                                    <span className="hidden shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 sm:inline">
                                      /p/{portfolioCard.slug}
                                    </span>
                                  )}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="max-w-[88%] rounded-3xl bg-muted px-3.5 py-2 text-left text-[15px] leading-relaxed text-foreground sm:max-w-[80%] sm:px-4 sm:py-2.5 sm:text-sm">
                        <p className="whitespace-pre-wrap text-left">{msg.content}</p>
                      </div>
                    )}
                  </div>
                  )
                })}
                {stillLoadingEmpty && (
                  <div className="mb-6 flex gap-2.5 sm:mb-7 sm:gap-3">
                    <NextImage src="/chatbot-mascot.svg" alt="" width={32} height={32} unoptimized className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
                    <div className="pt-2">
                      <FacetedGlyph kind="spinner" className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  </div>
                )}
                {error && !loading && (
                  <div className="mb-5 flex items-center gap-2 rounded-xl bg-red-500/10 px-4 py-2.5 text-sm text-red-500">
                    <FacetedGlyph kind="search-off" className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </main>

            {/* Composer (docked bottom) */}
            <div
              className="shrink-0 px-3 pt-1 sm:px-6"
              style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
              <div className="mx-auto w-full max-w-3xl">
                {CvChip}
                {CvErrorChip}
                {ComposerPill}
                {CvQuotaNotice}
                <p className="mt-2 text-center text-[11px] text-muted-foreground">
                  AI can make mistakes. Verify courses and offers on their official pages.
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ---- Document pane (ChatGPT canvas-style: sits beside the chat on
            desktop, full-screen on mobile) ---------------------------------- */}
      <AnimatePresence>
        {openDoc && (
          <motion.div
            key="doc-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-y-0 right-0 z-40 flex w-full flex-col bg-background md:relative md:z-auto md:h-full md:shrink-0 md:shadow-none md:w-[min(680px,55vw)]"
          >
            {/* Canvas header: doc-type chip + title, actions live in the floating bar */}
            <div
              className="flex shrink-0 items-center gap-2.5 border-b border-border/70 bg-background px-4 py-2.5"
              style={{ paddingTop: 'max(0.6rem, env(safe-area-inset-top))' }}
            >
              <span className="shrink-0 rounded-md bg-brand-orange/10 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-orange">
                {/ats/i.test(openDoc.title) ? 'ATS CV' : /cv|resume/i.test(openDoc.title) ? 'CV' : 'Roadmap'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{openDoc.title}</p>
              </div>
              <button
                onClick={() => {
                  setOpenDocId(null)
                  setTocOpen(false)
                  setEditingDoc(false)
                }}
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Close document"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>
            <div ref={docScrollRef} className="relative flex-1 overflow-y-auto bg-white">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handlePhotoFile(f)
                  e.target.value = ''
                }}
              />
              {editingDoc ? (
                <div className="mx-auto flex min-h-[calc(100%-4rem)] w-full max-w-[680px] flex-col px-5 py-6 sm:px-8">
                  <div className="mb-3 flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
                    <span>
                      Direct Edit Mode — modify any section, role, date, or skill below. Changes update your CV preview &amp; PDF immediately.
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingDoc(false)}
                      className="ml-3 shrink-0 rounded-md bg-brand-orange px-2.5 py-1 font-semibold text-white hover:bg-orange-600"
                    >
                      Done
                    </button>
                  </div>
                  <textarea
                    value={openDoc.body}
                    onChange={(e) => updateOpenDocBody(e.target.value)}
                    spellCheck={false}
                    className="min-h-[68vh] w-full flex-1 resize-y rounded-xl border border-neutral-300 bg-white p-4 font-sans text-[13px] leading-relaxed text-neutral-900 outline-none focus:border-brand-orange"
                  />
                </div>
              ) : /ats/i.test(openDoc.title) ? (
                <div ref={pdfRef}>
                  <AtsCvPreview
                    body={openDoc.body}
                    title={openDoc.title}
                    photo={cvPhoto}
                    onPickPhoto={() => photoInputRef.current?.click()}
                    onClearPhoto={() => setCvPhoto(null)}
                  />
                </div>
              ) : (
                <div
                  ref={pdfRef}
                  className="doc-body mx-auto w-full max-w-2xl px-6 py-10 text-neutral-900 sm:px-8 sm:py-14"
                >
                  <Markdown>{docBodyNoH1}</Markdown>
                  <div className="mt-16 border-t border-neutral-200 pt-5 text-[12.5px] leading-relaxed text-neutral-400">
                    Generated for you by the AI Hunt Career Advisor ·{' '}
                    {new Date(openDoc.createdAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
                    <br />
                    Verify courses and offers on their official pages before enrolling.
                  </div>
                </div>
              )}
              {/* Floating document toolbar (canvas style) */}
              <div
                className="pointer-events-none sticky bottom-0 z-10 flex justify-center px-4"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
              >
                <div className="pointer-events-auto relative flex items-center gap-0.5 rounded-full border border-border bg-card/95 p-1 shadow-[0_8px_30px_hsl(var(--foreground)/0.14)] backdrop-blur">
                  <button
                    onClick={() => setTocOpen((v) => !v)}
                    disabled={toc.length === 0 || editingDoc}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06] disabled:opacity-40',
                      tocOpen && 'bg-foreground/[0.08] text-foreground'
                    )}
                  >
                    <FacetedGlyph kind="tree" className="h-4 w-4" />
                    Contents
                  </button>
                  <button
                    onClick={() => {
                      setEditingDoc((v) => !v)
                      setTocOpen(false)
                    }}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                      editingDoc && 'bg-brand-orange/15 text-brand-orange'
                    )}
                    title={editingDoc ? 'Return to formatted CV preview' : 'Edit CV text directly'}
                  >
                    {editingDoc ? <FacetedGlyph kind="eye" className="h-4 w-4" /> : <FacetedGlyph kind="edit" className="h-4 w-4" />}
                    {editingDoc ? 'Preview' : 'Edit'}
                  </button>
                  {/ats/i.test(openDoc.title) && (
                    <button
                      onClick={() => photoInputRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]"
                      title="Add or change portrait photo on CV"
                    >
                      <FacetedGlyph kind="image-plus" className="h-4 w-4" />
                      {cvPhoto ? 'Change photo' : 'Photo'}
                    </button>
                  )}
                  <button
                    onClick={copyDoc}
                    className="flex items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]"
                  >
                    {copied ? <FacetedGlyph kind="check" className="h-4 w-4 text-green-600" /> : <FacetedGlyph kind="copy" className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    onClick={exportPdf}
                    disabled={exportingPdf}
                    className="flex items-center gap-1.5 rounded-full bg-brand-orange px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-70"
                  >
                    {exportingPdf ? <FacetedGlyph onAccent kind="spinner" className="h-4 w-4 animate-spin" /> : <FacetedGlyph onAccent kind="download" className="h-4 w-4" />}
                    PDF
                  </button>
                  {readyPdf && (
                    <a
                      href={readyPdf.url}
                      download={readyPdf.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      Save PDF
                    </a>
                  )}
                  {tocOpen && (
                    <div className="absolute bottom-full left-0 z-50 mb-2 max-h-[50vh] w-72 overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl">
                      <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        Contents
                      </p>
                      {toc.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => {
                            document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                            setTocOpen(false)
                          }}
                          className={cn(
                            'block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[13px] text-foreground/90 transition-colors hover:bg-muted',
                            t.level === 1 && 'font-medium'
                          )}
                          style={t.level === 2 ? { paddingLeft: '1.4rem' } : undefined}
                        >
                          {t.text}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {openPortfolio && !openDoc && (
          <motion.div
            key="portfolio-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-y-0 right-0 z-40 flex w-full flex-col border-l border-border bg-background md:relative md:z-auto md:h-full md:shrink-0 md:shadow-none md:w-[min(740px,58vw)]"
          >
            <div
              className="flex shrink-0 items-center gap-2.5 border-b border-border/70 bg-background px-4 py-2.5"
              style={{ paddingTop: 'max(0.6rem, env(safe-area-inset-top))' }}
            >
              <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                Portfolio
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{openPortfolio.meta.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpenPortfolio(null)}
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Close portfolio"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex-1 overflow-hidden bg-white">
              <input
                ref={portfolioPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handlePortfolioPhotoFile(f)
                  e.target.value = ''
                }}
              />

              {portfolioViewTab === 'preview' && !openPortfolio.meta.hasPhoto && (
                <button
                  type="button"
                  onClick={() => portfolioPhotoInputRef.current?.click()}
                  disabled={portfolioCodeSaving}
                  className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-card/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur transition-colors hover:border-emerald-500 hover:bg-emerald-500/10 disabled:opacity-50"
                  title="Click to upload your photo onto the portfolio image"
                >
                  <FacetedGlyph kind="image-plus" className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {portfolioCodeSaving ? 'Saving photo…' : 'Add your photo'}
                </button>
              )}

              {portfolioViewTab === 'preview' ? (
                <iframe
                  title={openPortfolio.meta.title}
                  srcDoc={openPortfolio.html}
                  sandbox="allow-scripts allow-popups allow-same-origin"
                  className="h-full w-full border-0 bg-white"
                />
              ) : (
                <div className="flex h-full flex-col bg-neutral-950 p-4 text-neutral-100">
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs text-neutral-400">
                    <span>
                      HTML Code (stored in Cloudinary) — edit below or copy into <code className="text-neutral-200">index.html</code>
                    </span>
                    <button
                      type="button"
                      disabled={portfolioCodeSaving || portfolioCodeDraft === openPortfolio.html}
                      onClick={() => void savePortfolioCode()}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      {portfolioCodeSaving ? 'Saving…' : 'Save Changes'}
                    </button>
                  </div>
                  <textarea
                    value={portfolioCodeDraft}
                    onChange={(e) => setPortfolioCodeDraft(e.target.value)}
                    spellCheck={false}
                    className="min-h-0 flex-1 resize-none rounded-xl border border-neutral-800 bg-neutral-900 p-3 font-mono text-xs leading-relaxed text-neutral-100 outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              {isADevOpen && (() => {
                const publicSlug = openPortfolio.meta.slug || openPortfolio.meta.id
                const publicUrl = `https://www.aihubtools.ma/p/${encodeURIComponent(publicSlug)}`
                const cleanHandle = sanitizeIsADevHandle(isADevSubdomain || publicSlug) || 'my-portfolio'
                const cleanGh = isADevGithubUser.trim().replace(/^@/, '') || 'your-github-username'
                const registerJson = JSON.stringify(
                  {
                    owner: { username: cleanGh },
                    records: { URL: publicUrl },
                  },
                  null,
                  2
                )
                const githubPrUrl = `https://github.com/is-a-dev/register/new/main/domains?filename=${encodeURIComponent(
                  `${cleanHandle}.json`
                )}&value=${encodeURIComponent(registerJson)}`
                return (
                  <div className="absolute inset-x-3 bottom-16 z-20 max-h-[calc(100%-5.5rem)] overflow-y-auto rounded-2xl border border-border bg-card/98 p-4 text-card-foreground shadow-2xl backdrop-blur">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Publish to <span className="text-emerald-600 dark:text-emerald-400">*.is-a.dev</span> via GitHub Register
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Your portfolio HTML is stored on Cloudinary & served live at the public URL below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsADevOpen(false)}
                        className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Close .is-a.dev publisher"
                      >
                        <FacetedGlyph kind="close" className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                            1. Cloudinary Public Portfolio URL
                          </span>
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                            Cloudinary HTML
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded-lg bg-background/80 px-2.5 py-1.5 font-mono text-xs text-foreground">
                            {publicUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(publicUrl)
                              setPublicUrlCopied(true)
                              setTimeout(() => setPublicUrlCopied(false), 1800)
                            }}
                            className="shrink-0 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                          >
                            {publicUrlCopied ? 'Copied' : 'Copy'}
                          </button>
                          <a
                            href={`/p/${encodeURIComponent(publicSlug)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            Visit
                          </a>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-muted-foreground">
                            2. Desired Subdomain (e.g. yahianaim)
                          </span>
                          <div className="flex items-center rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
                            <input
                              type="text"
                              value={isADevSubdomain}
                              onChange={(e) => setIsADevSubdomain(e.target.value)}
                              placeholder="yahianaim"
                              className="min-w-0 flex-1 bg-transparent font-mono text-foreground outline-none"
                            />
                            <span className="shrink-0 font-mono text-muted-foreground">.is-a.dev</span>
                          </div>
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-muted-foreground">
                            3. Your GitHub Username
                          </span>
                          <input
                            type="text"
                            value={isADevGithubUser}
                            onChange={(e) => setIsADevGithubUser(e.target.value)}
                            placeholder="yahianaim"
                            className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus:border-emerald-500"
                          />
                        </label>
                      </div>

                      <div className="rounded-xl border border-border bg-neutral-950 p-3 text-neutral-100">
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-neutral-400">
                          <span className="font-mono">domains/{cleanHandle}.json</span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(registerJson)
                              setIsADevJsonCopied(true)
                              setTimeout(() => setIsADevJsonCopied(false), 1800)
                            }}
                            className="rounded-md bg-neutral-800 px-2 py-0.5 text-[11px] font-medium text-neutral-200 hover:bg-neutral-700"
                          >
                            {isADevJsonCopied ? 'Copied JSON' : 'Copy JSON'}
                          </button>
                        </div>
                        <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-300">
                          {registerJson}
                        </pre>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground">
                          Target URL: <span className="font-mono text-foreground">https://{cleanHandle}.is-a.dev/</span>
                        </p>
                        <a
                          href={githubPrUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-foreground px-3.5 py-2 text-xs font-semibold text-background transition-opacity hover:opacity-90"
                        >
                          <FacetedGlyph kind="external" className="h-3.5 w-3.5" />
                          Create PR on is-a-dev/register
                        </a>
                      </div>
                    </div>
                  </div>
                )
              })()}

              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-4"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
              >
                <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-0.5 rounded-full border border-border bg-card/95 p-1 shadow-[0_8px_30px_hsl(var(--foreground)/0.14)] backdrop-blur">
                  <button
                    type="button"
                    onClick={() => setPortfolioViewTab('preview')}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                      portfolioViewTab === 'preview' && 'bg-foreground/[0.08] text-foreground'
                    )}
                  >
                    <FacetedGlyph kind="eye" className="h-3.5 w-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPortfolioCodeDraft(openPortfolio.html)
                      setPortfolioViewTab('code')
                    }}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                      portfolioViewTab === 'code' && 'bg-foreground/[0.08] text-foreground'
                    )}
                  >
                    <FacetedGlyph kind="edit" className="h-3.5 w-3.5" />
                    Code
                  </button>
                  <button
                    type="button"
                    onClick={() => portfolioPhotoInputRef.current?.click()}
                    disabled={portfolioCodeSaving}
                    className="flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06] disabled:opacity-40"
                    title="Upload portrait photo (updates portfolio in Cloudinary)"
                  >
                    <FacetedGlyph kind="image-plus" className="h-3.5 w-3.5" />
                    {openPortfolio.meta.hasPhoto ? 'Change photo' : 'Photo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyPortfolioCode()}
                    className="flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]"
                  >
                    {portfolioCopied ? (
                      <FacetedGlyph kind="check" className="h-3.5 w-3.5 text-green-600" />
                    ) : (
                      <FacetedGlyph kind="copy" className="h-3.5 w-3.5" />
                    )}
                    {portfolioCopied ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={
                      openPortfolio.meta.slug
                        ? `/p/${encodeURIComponent(openPortfolio.meta.slug)}`
                        : `/api/portfolio/raw?id=${encodeURIComponent(openPortfolio.meta.id)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]"
                    title="Open live public portfolio URL"
                  >
                    <FacetedGlyph kind="external" className="h-3.5 w-3.5" />
                    Open
                  </a>
                  <button
                    type="button"
                    onClick={() => setIsADevOpen((v) => !v)}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-foreground/[0.06]',
                      isADevOpen && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    )}
                    title="Publish on *.is-a.dev via GitHub register"
                  >
                    <FacetedGlyph kind="link" className="h-3.5 w-3.5" />
                    .is-a.dev
                  </button>
                  <button
                    type="button"
                    onClick={downloadPortfolioHtml}
                    className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-emerald-500"
                  >
                    <FacetedGlyph onAccent kind="download" className="h-3.5 w-3.5" />
                    HTML
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {portfolioApprovedToast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-emerald-500/40 bg-card p-4 shadow-2xl"
        >
          <div className="flex-1">
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Portfolio Generation Unlocked!
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              +1 portfolio credit is now active on your account. Attach your CV and click Portfolio to generate your website!
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPortfolioApprovedToast(false)}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {creditApprovedToast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-emerald-500/40 bg-card p-4 shadow-2xl"
        >
          <div className="flex-1">
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              +10 ATS CV Credits Approved!
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Your payment was verified by the admin and your monthly CV quota has been updated.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreditApprovedToast(false)}
            aria-label="Dismiss notification"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {creditModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cv-credit-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={closeCreditModal}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeCreditModal()
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                {creditModalKind === 'bundle' && (
                  <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-brand-orange px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white">
                    -30% OFF BUNDLE
                  </span>
                )}
                <h2 id="cv-credit-modal-title" className="font-heading text-base font-semibold text-foreground">
                  {creditModalKind === 'bundle'
                    ? '10 ATS CVs + 1 Portfolio ($5)'
                    : creditModalKind === 'portfolio'
                      ? 'Generate Your Portfolio ($3)'
                      : 'Get +10 ATS CV Credits ($5)'}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {creditModalKind === 'bundle'
                    ? 'Scan the CIH Bank QR code below (50 MAD / $5), then attach your payment receipt to unlock 10 ATS CV credits and 1 Portfolio.'
                    : creditModalKind === 'portfolio'
                      ? 'Scan the CIH Bank QR code below, then attach your payment receipt to unlock your CV portfolio.'
                      : 'Scan the CIH Bank QR code below, then attach your payment receipt.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreditModal}
                disabled={creditReqBusy}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>

            {(creditModalKind === 'portfolio' || creditModalKind === 'bundle') && (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="portfolio-promo-input" className="block text-xs font-semibold text-foreground">
                    Have a Promo Code?
                  </label>
                  {appliedPromo && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null)
                        setPromoCodeInput('')
                        setPromoFeedback(null)
                      }}
                      className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Apply a promo code, then upload your payment receipt below.
                </p>
                {appliedPromo ? (
                  <div className="mt-2 flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {appliedPromo.code} applied
                    </span>
                    <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                      +{appliedPromo.promoCvCredits} CV · +{appliedPromo.promoPortfolioCredits} Portfolio
                    </span>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="portfolio-promo-input"
                      type="text"
                      maxLength={32}
                      value={promoCodeInput}
                      onChange={(e) => {
                        setPromoCodeInput(e.target.value)
                        if (promoFeedback) setPromoFeedback(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void applyPortfolioPromo()
                        }
                      }}
                      placeholder="Enter promo code (e.g. Welcome2026)"
                      className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={promoBusy || !promoCodeInput.trim()}
                      onClick={() => void applyPortfolioPromo()}
                      className="shrink-0 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
                    >
                      {promoBusy ? 'Checking…' : 'Apply'}
                    </button>
                  </div>
                )}
                {promoFeedback && (
                  <p
                    className={cn(
                      'mt-1.5 text-[11px] font-medium',
                      promoFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {promoFeedback.text}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-col items-center rounded-xl border border-border bg-muted/30 p-3.5 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-foreground">
                CIH Bank Account (Scan QR)
              </div>
              <div className="my-2.5 overflow-hidden rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-black/5">
                <NextImage
                  src="/cih-qr.png"
                  alt="CIH Bank Account QR Code"
                  width={152}
                  height={152}
                  className="h-36 w-36 object-contain"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {creditModalKind === 'portfolio' ? (
                  <>
                    Open <span className="font-medium text-foreground">CIH Mobile</span> and scan to transfer $3 (30 MAD).
                  </>
                ) : (
                  <>
                    Open <span className="font-medium text-foreground">CIH Mobile</span> and scan to transfer $5 (50 MAD).
                  </>
                )}
              </p>
            </div>

            {!username && (
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                Please sign in first so we know which account to unlock once your receipt is verified.
              </div>
            )}

            {username &&
              (creditModalKind === 'portfolio' ? portfolioPurchaseQuota : creditPurchaseQuota) && (
                <div
                  className={
                    (creditModalKind === 'portfolio' ? portfolioPurchaseQuota : creditPurchaseQuota)!.remaining <= 0
                      ? 'mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300'
                      : 'mt-3 rounded-xl border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground'
                  }
                >
                  {(creditModalKind === 'portfolio' ? portfolioPurchaseQuota : creditPurchaseQuota)!.remaining <= 0
                    ? `Monthly limit reached (${(creditModalKind === 'portfolio' ? portfolioPurchaseQuota : creditPurchaseQuota)!.used}/${(creditModalKind === 'portfolio' ? portfolioPurchaseQuota : creditPurchaseQuota)!.limit} purchases used this month). Resets next month (UTC).`
                    : creditModalKind === 'portfolio'
                      ? `Portfolio purchases remaining this month: ${portfolioPurchaseQuota!.remaining} / ${portfolioPurchaseQuota!.limit}`
                      : `Credit purchases remaining this month: ${creditPurchaseQuota!.remaining} / ${creditPurchaseQuota!.limit}`}
                </div>
              )}

            <form onSubmit={submitCreditReceipt} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-foreground">
                  Payment Receipt (Reçu) <span className="text-rose-500">*</span>
                </label>
                <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 px-4 py-4 text-center transition-colors hover:border-brand-orange/60 hover:bg-muted/70">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      void handleReceiptFileChange(e.target.files?.[0] ?? null)
                    }}
                  />
                  {receiptPreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={receiptPreviewUrl}
                      alt="Payment receipt preview"
                      className="max-h-40 rounded-lg object-contain"
                    />
                  ) : receiptFile ? (
                    <span className="text-xs font-medium text-foreground">{receiptFile.name}</span>
                  ) : (
                    <>
                      <FacetedGlyph kind="file" className="h-5 w-5 text-muted-foreground" />
                      <span className="mt-1.5 text-xs font-medium text-foreground">
                        Click to upload receipt screenshot or PDF
                      </span>
                      <span className="mt-0.5 text-[11px] text-muted-foreground">
                        PNG, JPG, WEBP, or PDF (max 2 MB)
                      </span>
                    </>
                  )}
                </label>
              </div>

              <div>
                <label htmlFor="cv-receipt-note" className="block text-xs font-medium text-foreground">
                  Sender Name / Reference (optional)
                </label>
                <input
                  id="cv-receipt-note"
                  type="text"
                  maxLength={160}
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="e.g. Sent from Ahmed · Ref #1234"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-orange focus:outline-none"
                />
              </div>

              {receiptModalError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {receiptModalError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeCreditModal}
                  disabled={creditReqBusy}
                  className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    creditReqBusy ||
                    !username ||
                    !receiptFile ||
                    (creditModalKind === 'portfolio'
                      ? portfolioPurchaseQuota !== null && portfolioPurchaseQuota.remaining <= 0
                      : creditPurchaseQuota !== null && creditPurchaseQuota.remaining <= 0)
                  }
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  {creditReqBusy ? 'Sending Receipt…' : 'Send Payment Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function uuidShort(): string {
  return Math.random().toString(36).slice(2, 10)
}

async function compressReceiptImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  try {
    const maxDim = 1400
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    )
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}
