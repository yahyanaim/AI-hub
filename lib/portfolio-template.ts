import { LIBRE_FRANKLIN_WOFF2_BASE64, NATOCHI_ENGINE_TAIL_TEMPLATE } from '@/lib/natochi-engine'

export type PortfolioExperienceItem = {
  company: string
  role: string
  meta: string
  dates: string
  url?: string
}

export type PortfolioProjectItem = {
  name: string
  description: string
  tags: string[]
  liveUrl?: string
  codeUrl?: string
  imageUrl?: string
}

export type PortfolioAchievementItem = {
  title: string
  date: string
  note: string
}

export type PortfolioProfileData = {
  fullName: string
  brandMark: string
  roles: string[]
  email?: string
  phone?: string
  location?: string
  githubUrl?: string
  linkedinUrl?: string
  websiteUrl?: string
  twitterUrl?: string
  aboutBullets: Array<{ text: string; highlights?: string[] }>
  experiences: PortfolioExperienceItem[]
  projects: PortfolioProjectItem[]
  skills: string[]
  achievements: PortfolioAchievementItem[]
  vennLabels: [string, string, string, string]
  ctaText?: string
  ctaButtonText?: string
  cursorGreeting?: string
  activityScoreHint?: number
}

type NatochiRun = {
  s: string
  mark?: boolean
  href?: string
}

type NatochiRichLine = NatochiRun[] | { gap?: number; runs: NatochiRun[] }

type NatochiPhotoItem = {
  src: string
  color: string
  w: number
  h: number
  note: string
  isUserPhoto?: boolean
}

type NatochiBlock = {
  t: 'p' | 'li' | 'img' | 'meta'
  runs?: NatochiRun[]
  src?: string
  color?: string
  w?: number
  h?: number
  isUserPhoto?: boolean
}

type NatochiDoc = {
  title: string
  date: string
  blocks: NatochiBlock[]
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function safeHref(raw: string | undefined): string {
  const s = (raw || '').trim()
  if (!s) return ''
  if (s.startsWith('mailto:')) return s
  if (/^https?:\/\//i.test(s)) return s
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`
  return ''
}

function isValidImageDataUrl(raw: string | undefined): raw is string {
  return Boolean(raw && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(raw.trim()))
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'ME'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] || ''}${parts[parts.length - 1]![0] || ''}`.toUpperCase()
}

function sanitizeJsStringLiteral(raw: string): string {
  return raw
    .replace(/\\/g, '')
    .replace(/"/g, '')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/[\r\n\u2028\u2029]/g, ' ')
    .trim()
}

function slugify(raw: string, fallback: string): string {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return s || fallback
}

function buildDeveloperFaviconUri(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><clipPath id="dev"><path d="M10.5 7 2 16l8.5 9 3-3L8 16l5.5-6zm11 0L30 16l-8.5 9-3-3L24 16l-5.5-6zM18.2 5l3.3 1.2L13.8 27l-3.3-1.2z"/></clipPath></defs><g clip-path="url(#dev)"><path d="M0 0h32v32H0z" fill="#FF7900"/><path d="m0 0 19 1-6 18z" fill="#FFD17A"/><path d="m19 1 13 0-19 18z" fill="#FFAB32"/><path d="m13 19 19-18v31z" fill="#ED5900"/><path d="m0 32 13-13 19 13z" fill="#BB3700"/></g></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function buildFallbackPortraitSvgUri(fullName: string, role: string): string {
  const initials = initialsFrom(fullName)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1f1e22"/>
      <stop offset="100%" stop-color="#35333a"/>
    </linearGradient>
    <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="3" cy="3" r="1.4" fill="rgba(255,255,255,0.14)"/>
    </pattern>
  </defs>
  <rect width="760" height="760" fill="url(#g)"/>
  <rect width="760" height="760" fill="url(#grid)"/>
  <circle cx="380" cy="286" r="108" fill="#f3f4f6" opacity="0.92"/>
  <path d="M180 650c20-128 110-188 200-188s180 60 200 188" fill="#f3f4f6" opacity="0.92"/>
  <text x="380" y="312" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="78" fill="#1f1e22">${escapeHtml(initials)}</text>
  <text x="380" y="712" text-anchor="middle" font-family="monospace" font-weight="600" font-size="22" fill="rgba(255,255,255,0.72)">${escapeHtml(role.slice(0, 36))}</text>
</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function buildProjectCardSvgUri(title: string, tags: string[], index: number): string {
  const accents = [
    ['#1b2330', '#38bdf8'],
    ['#271f2e', '#fb923c'],
    ['#1d2a24', '#34d399'],
  ]
  const [bg, accent] = accents[index % accents.length]!
  const subtitle = tags.slice(0, 3).join(' · ') || 'software project'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="475" viewBox="0 0 760 475">
  <rect width="760" height="475" fill="${bg}"/>
  <circle cx="620" cy="110" r="150" fill="${accent}" opacity="0.16"/>
  <circle cx="150" cy="390" r="120" fill="${accent}" opacity="0.1"/>
  <rect x="48" y="54" width="664" height="367" rx="18" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.14)" stroke-width="2"/>
  <circle cx="84" cy="90" r="7" fill="${accent}"/>
  <circle cx="108" cy="90" r="7" fill="rgba(255,255,255,0.28)"/>
  <circle cx="132" cy="90" r="7" fill="rgba(255,255,255,0.18)"/>
  <text x="84" y="220" font-family="sans-serif" font-weight="700" font-size="38" fill="#ffffff">${escapeHtml(title.slice(0, 30))}</text>
  <text x="84" y="274" font-family="monospace" font-weight="500" font-size="20" fill="${accent}">${escapeHtml(subtitle.slice(0, 44))}</text>
  <rect x="84" y="328" width="180" height="10" rx="5" fill="rgba(255,255,255,0.2)"/>
  <rect x="84" y="352" width="320" height="10" rx="5" fill="rgba(255,255,255,0.12)"/>
</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function splitHighlightedLine(text: string, highlights: string[] = []): NatochiRun[] {
  const cleanText = text.trim()
  if (!cleanText) return []
  const targets = highlights.map((h) => h.trim()).filter((h) => h.length > 1)
  if (targets.length === 0) return [{ s: cleanText }]

  // Find earliest non-overlapping highlight occurrences
  const matches: Array<{ start: number; end: number }> = []
  const lower = cleanText.toLowerCase()
  for (const h of targets) {
    const idx = lower.indexOf(h.toLowerCase())
    if (idx !== -1) {
      const overlaps = matches.some((m) => idx < m.end && idx + h.length > m.start)
      if (!overlaps) matches.push({ start: idx, end: idx + h.length })
    }
  }
  matches.sort((a, b) => a.start - b.start)

  const runs: NatochiRun[] = []
  let cursor = 0
  for (const m of matches) {
    if (m.start > cursor) runs.push({ s: cleanText.slice(cursor, m.start) })
    runs.push({ s: cleanText.slice(m.start, m.end), mark: true })
    cursor = m.end
  }
  if (cursor < cleanText.length) runs.push({ s: cleanText.slice(cursor) })
  return runs.length > 0 ? runs : [{ s: cleanText }]
}

function serializeDataVars(data: {
  ko: string
  To: NatochiRichLine[]
  Eo: { style: string; beside: number; items: NatochiPhotoItem[] }
  ro: unknown
  lo: Record<string, NatochiDoc>
}): string {
  const safeJson = (v: unknown) =>
    JSON.stringify(v)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029')
  return (
    `/*__PORTFOLIO_DATA_START__*/\n` +
    `var ko=${safeJson(data.ko)};\n` +
    `var To=${safeJson(data.To)};\n` +
    `var Eo=${safeJson(data.Eo)};\n` +
    `var ro=${safeJson(data.ro)};\n` +
    `var lo=${safeJson(data.lo)};\n` +
    `/*__PORTFOLIO_DATA_END__*/`
  )
}

export function renderPortfolioHtml(
  profile: PortfolioProfileData,
  options: { photoDataUrl?: string | null } = {}
): string {
  const fullName = profile.fullName.trim() || 'Portfolio Owner'
  const firstName = (profile.brandMark || fullName.split(/\s+/)[0] || 'me').trim().toLowerCase()
  const brandSlug = slugify(firstName, 'me')
  const brandLabel = sanitizeJsStringLiteral(firstName.slice(0, 16) || 'me')
  const primaryRole = profile.roles[0]?.trim() || 'software engineer'
  const locationText = profile.location?.trim()
  const githubHref = safeHref(profile.githubUrl)
  const linkedinHref = safeHref(profile.linkedinUrl)
  const websiteHref = safeHref(profile.websiteUrl || profile.twitterUrl)
  const mailHref = profile.email ? `mailto:${profile.email.trim()}` : ''

  const hasRealPhoto = isValidImageDataUrl(options.photoDataUrl ?? undefined)
  const userPhotoUri = hasRealPhoto
    ? options.photoDataUrl!
    : buildFallbackPortraitSvgUri(fullName, primaryRole)

  const bioLine1 = `i'm ${fullName.toLowerCase()}. ${primaryRole.toLowerCase()}${locationText ? `, based in ${locationText.toLowerCase()}` : ''}.`
  const richLines: NatochiRichLine[] = [
    [
      { s: `i'm ${fullName.toLowerCase()}. ` },
      { s: primaryRole.toLowerCase(), mark: true },
      ...(locationText ? [{ s: `, based in ${locationText.toLowerCase()}.` }] : [{ s: '.' }]),
    ],
  ]

  for (const b of (profile.aboutBullets || []).slice(0, 3)) {
    richLines.push(splitHighlightedLine(b.text.toLowerCase(), (b.highlights || []).map((h) => h.toLowerCase())))
  }

  if (profile.skills.length > 0) {
    const topSkills = profile.skills.slice(0, 6).join(', ').toLowerCase()
    richLines.push([{ s: 'stack: ' }, { s: topSkills, mark: true }, { s: '.' }])
  }

  const linkRuns: NatochiRun[] = []
  const socialLinks: Array<{ label: string; href: string }> = []
  if (githubHref) socialLinks.push({ label: 'github', href: githubHref })
  if (linkedinHref) socialLinks.push({ label: 'linkedin', href: linkedinHref })
  if (websiteHref) socialLinks.push({ label: 'website', href: websiteHref })
  if (mailHref) socialLinks.push({ label: 'email', href: mailHref })

  if (socialLinks.length > 0) {
    linkRuns.push({ s: 'find me on ' })
    socialLinks.forEach((lnk, idx) => {
      if (idx > 0) linkRuns.push({ s: idx === socialLinks.length - 1 ? ' and ' : ', ' })
      linkRuns.push({ s: lnk.label, href: lnk.href })
    })
    linkRuns.push({ s: '.' })
    richLines.push({ gap: 2, runs: linkRuns })
  }

  const plainBio = [
    bioLine1,
    ...(profile.aboutBullets || []).slice(0, 3).map((b) => b.text),
    profile.skills.length > 0 ? `stack: ${profile.skills.slice(0, 6).join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')

  const projectItems =
    profile.projects.length > 0
      ? profile.projects.slice(0, 5)
      : [
          {
            name: 'featured work',
            description: 'end-to-end product engineering built with clean architecture and responsive design.',
            tags: profile.skills.slice(0, 4),
          },
        ]

  const photoItems: NatochiPhotoItem[] = [
    {
      src: userPhotoUri,
      color: userPhotoUri,
      w: 760,
      h: 760,
      note: hasRealPhoto
        ? `${fullName.toLowerCase()} — ${primaryRole.toLowerCase()}`
        : `${fullName.toLowerCase()} — click photo to upload portrait`,
      isUserPhoto: true,
    },
    ...projectItems.slice(0, 2).map((proj, idx) => {
      const cardUri = buildProjectCardSvgUri(proj.name.toLowerCase(), proj.tags, idx)
      return {
        src: cardUri,
        color: cardUri,
        w: 760,
        h: 475,
        note: `${proj.name.toLowerCase()} — ${proj.description.slice(0, 64).toLowerCase()}`,
      }
    }),
  ]

  const lo: Record<string, NatochiDoc> = {}

  const projectKids = projectItems.map((proj, idx) => {
    const slug = `/projects/${slugify(proj.name, `project-${idx + 1}`)}/`
    const cardUri = buildProjectCardSvgUri(proj.name.toLowerCase(), proj.tags, idx)
    const blocks: NatochiBlock[] = [
      { t: 'p', runs: [{ s: proj.description.toLowerCase() }] },
      { t: 'img', src: cardUri, color: cardUri, w: 760, h: 475 },
    ]
    if (proj.tags.length > 0) {
      blocks.push({
        t: 'li',
        runs: [{ s: 'tech: ' }, { s: proj.tags.join(', ').toLowerCase(), mark: true }],
      })
    }
    if (proj.liveUrl && safeHref(proj.liveUrl)) {
      blocks.push({
        t: 'li',
        runs: [{ s: 'live: ' }, { s: safeHref(proj.liveUrl), href: safeHref(proj.liveUrl) }],
      })
    }
    if (proj.codeUrl && safeHref(proj.codeUrl)) {
      blocks.push({
        t: 'li',
        runs: [{ s: 'code: ' }, { s: safeHref(proj.codeUrl), href: safeHref(proj.codeUrl) }],
      })
    }
    lo[slug] = {
      title: proj.name.toLowerCase(),
      date: new Date().toISOString().slice(0, 10),
      blocks,
    }
    return {
      name: proj.name.toLowerCase().slice(0, 32),
      href: slug,
      note: proj.tags[0]?.toLowerCase() || undefined,
    }
  })

  const expList =
    profile.experiences.length > 0
      ? profile.experiences.slice(0, 4)
      : [
          {
            company: fullName,
            role: primaryRole,
            meta: `${primaryRole}${locationText ? ` · ${locationText}` : ''}`,
            dates: String(new Date().getFullYear()),
          },
        ]

  const experienceKids = [
    ...expList.map((exp, idx) => {
      const slug = `/exp/${slugify(exp.company, `exp-${idx + 1}`)}/`
      lo[slug] = {
        title: `${exp.role} @ ${exp.company}`.toLowerCase(),
        date: new Date().toISOString().slice(0, 10),
        blocks: [
          { t: 'p', runs: [{ s: exp.role.toLowerCase(), mark: true }, { s: ` at ${exp.company.toLowerCase()}` }] },
          ...(exp.meta ? [{ t: 'li' as const, runs: [{ s: exp.meta.toLowerCase() }] }] : []),
          ...(exp.dates ? [{ t: 'li' as const, runs: [{ s: `period: ${exp.dates.toLowerCase()}` }] }] : []),
          ...(idx === 0
            ? [{ t: 'img' as const, src: userPhotoUri, color: userPhotoUri, w: 760, h: 760, isUserPhoto: true }]
            : []),
        ],
      }
      return {
        name: exp.company.toLowerCase().slice(0, 28),
        href: slug,
        note: exp.dates.toLowerCase().slice(0, 18),
      }
    }),
    ...(profile.achievements || []).slice(0, 2).map((ach, idx) => {
      const slug = `/exp/ach-${slugify(ach.title, `item-${idx + 1}`)}/`
      lo[slug] = {
        title: ach.title.toLowerCase(),
        date: new Date().toISOString().slice(0, 10),
        blocks: [
          { t: 'p', runs: [{ s: ach.title.toLowerCase(), mark: true }] },
          ...(ach.note ? [{ t: 'li' as const, runs: [{ s: ach.note.toLowerCase() }] }] : []),
          { t: 'li', runs: [{ s: `date: ${ach.date.toLowerCase()}` }] },
        ],
      }
      return {
        name: ach.title.toLowerCase().slice(0, 28),
        href: slug,
        note: ach.date.toLowerCase().slice(0, 14),
      }
    }),
  ].slice(0, 5)

  const contactKids: Array<{ name: string; href?: string; sprig?: boolean }> = []
  if (linkedinHref) contactKids.push({ name: 'linkedin', href: linkedinHref })
  if (githubHref) contactKids.push({ name: 'github', href: githubHref })
  if (websiteHref) contactKids.push({ name: 'website', href: websiteHref })
  if (mailHref) contactKids.push({ name: profile.email!.trim().toLowerCase(), href: mailHref, sprig: true })
  if (contactKids.length === 0) {
    contactKids.push({ name: 'get in touch', href: '#contact', sprig: true })
  }

  const ro = {
    name: brandLabel,
    kids: [
      {
        name: 'me',
        text: plainBio,
        rich: richLines,
        photos: { style: 'pegada', beside: 275, items: photoItems },
      },
      {
        name: 'projects',
        kids: projectKids,
      },
      {
        name: 'experience',
        kids: experienceKids,
      },
      {
        name: 'work with me',
        kids: contactKids,
      },
    ],
  }

  const Eo = {
    style: 'pegada',
    beside: 275,
    items: photoItems,
  }

  const dataBlock = serializeDataVars({ ko: plainBio, To: richLines, Eo, ro, lo })

  const engineTail = NATOCHI_ENGINE_TAIL_TEMPLATE
    .replace(/__BRAND__/g, brandLabel)
    .replace(/__STORAGE_KEY__/g, `${brandSlug}-q2`)
    .replace(/__TRACK_TITLE__/g, sanitizeJsStringLiteral(primaryRole.toLowerCase().slice(0, 32)))
    .replace(/__TRACK_ARTIST__/g, sanitizeJsStringLiteral(fullName.toLowerCase().slice(0, 32)))

  const ariaBranches = `${fullName.toLowerCase()}: me, projects, experience, work with me`

  const faviconUri = buildDeveloperFaviconUri()

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>${escapeHtml(fullName)} — ${escapeHtml(primaryRole)}</title>
  <link rel="icon" type="image/svg+xml" href="${faviconUri}" />
  <link rel="shortcut icon" type="image/svg+xml" href="${faviconUri}" />
  <style>
    @font-face {
      font-family: "Libre Franklin";
      src: url(data:font/woff2;base64,${LIBRE_FRANKLIN_WOFF2_BASE64}) format("woff2");
      font-weight: 500 700;
      font-display: swap;
    }
    html, body {
      margin: 0;
      height: 100%;
      overflow: hidden;
      background: #2a282c;
    }
    canvas {
      display: block;
      touch-action: none;
    }
  </style>
</head>
<body>
  <canvas id="sheet" aria-label="${escapeHtml(ariaBranches)}"></canvas>
  <script>
${dataBlock}${engineTail}
  </script>
</body>
</html>`
}

export function injectPortfolioPhoto(html: string, photoDataUrl: string): string {
  if (!isValidImageDataUrl(photoDataUrl)) return html
  const startMarker = '/*__PORTFOLIO_DATA_START__*/'
  const endMarker = '/*__PORTFOLIO_DATA_END__*/'
  const startIdx = html.indexOf(startMarker)
  const endIdx = html.indexOf(endMarker)
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return html

  const rawBlock = html.slice(startIdx + startMarker.length, endIdx).trim()
  try {
    const lines = rawBlock.split('\n').map((l) => l.trim()).filter(Boolean)
    const getVar = (prefix: string) => {
      const line = lines.find((l) => l.startsWith(prefix) && l.endsWith(';'))
      return line ? JSON.parse(line.slice(prefix.length, -1)) : null
    }
    const ko = getVar('var ko=') as string | null
    const To = getVar('var To=') as NatochiRichLine[] | null
    const Eo = getVar('var Eo=') as { style: string; beside: number; items: NatochiPhotoItem[] } | null
    const ro = getVar('var ro=') as { name: string; kids: Array<Record<string, unknown>> } | null
    const lo = getVar('var lo=') as Record<string, NatochiDoc> | null
    if (ko === null || !To || !Eo || !ro || !lo) return html

    if (Array.isArray(Eo.items) && Eo.items.length > 0) {
      const cleanNote = (Eo.items[0]!.note || '').replace(/\s*—\s*click photo to upload portrait/i, '').trim()
      Eo.items[0] = {
        ...Eo.items[0]!,
        src: photoDataUrl,
        color: photoDataUrl,
        note: cleanNote || `${ro.name || 'me'} — portrait`,
        isUserPhoto: true,
      }
    }
    if (Array.isArray(ro.kids)) {
      const meNode = ro.kids.find((k) => k && k.name === 'me') as
        | { photos?: { items?: NatochiPhotoItem[] } }
        | undefined
      if (meNode?.photos?.items && meNode.photos.items.length > 0) {
        const cleanNote = (meNode.photos.items[0]!.note || '')
          .replace(/\s*—\s*click photo to upload portrait/i, '')
          .trim()
        meNode.photos.items[0] = {
          ...meNode.photos.items[0]!,
          src: photoDataUrl,
          color: photoDataUrl,
          note: cleanNote || `${ro.name || 'me'} — portrait`,
          isUserPhoto: true,
        }
      }
    }
    for (const doc of Object.values(lo)) {
      if (doc && Array.isArray(doc.blocks)) {
        for (const blk of doc.blocks) {
          if (blk.t === 'img' && blk.isUserPhoto) {
            blk.src = photoDataUrl
            blk.color = photoDataUrl
          }
        }
      }
    }

    const updatedBlock = serializeDataVars({ ko, To, Eo, ro, lo })
    return `${html.slice(0, startIdx)}${updatedBlock}${html.slice(endIdx + endMarker.length)}`
  } catch {
    return html
  }
}
