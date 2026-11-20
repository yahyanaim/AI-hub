'use client'

import NextImage from 'next/image'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

// Models sometimes write ATS-CV section headings as bold inline text
// (**Summary** content…). ATS docs must parse as real markdown headings,
// so normalize those lines into "## Heading" before the doc is stored.
const ATS_HEADING_RE =
  /^\s*\*\*(Contact Information|Coordonnées|Profil professionnel|Profil|Summary|Professional Summary|Objective|Compétences|Skills|Expériences professionnelles|Work Experience|Experience|Formation|Education|Certifications|Licenses|Projects|Projets|Awards|Langues|Languages|Loisirs|Centres d'intérêt|Intérêts|Hobbies|Hobbies & Interests|Interests|Volunteer Experience|References)\*\*\s*:?\s*(.*)$/i

export function normalizeAtsBody(title: string, body: string): string {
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

export function stripMd(s: string): string {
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

export async function triggerPdfDownload(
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

export async function exportAtsPdf(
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

export function AtsCvPreview({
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

