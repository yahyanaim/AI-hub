import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { COURSE_CATEGORY_LABELS, PRICING_LABELS, type CourseCategory } from '@/types'
import { SITE_URL } from '@/lib/site'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K'
  return n.toString()
}

export function relativeTime(date: string | Date): string {
  const now = Date.now()
  const then = new Date(date).getTime()
  if (Number.isNaN(then)) return 'unknown'
  const diff = now - then
  if (diff < 0) return 'just now'
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`
  const years = Math.floor(months / 12)
  return `${years}y ago`
}

export function formatDate(date: string | Date, locale?: string): string {
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return 'unknown'
  return d.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function uuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      return crypto.randomUUID()
  } catch {}
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max) + '...' : str
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function colorFromString(str: string): string {
  const colors = [
    '#FF6B00', '#2563EB', '#7C3AED', '#DB2777', '#DC2626',
    '#EA580C', '#D97706', '#65A30D', '#0891B2', '#4F46E5',
  ]
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  return colors[Math.abs(hash) % colors.length] ?? colors[0]!
}

// Derive a stable 1-decimal star rating (4.0-5.0) from upvotes/bookmarks
export function ratingFor(upvotes: number, bookmarks: number): number {
  const score = (upvotes + bookmarks * 1.5) % 10
  const base = 4 + (score / 10) // 4.0 .. 4.9
  return Math.round(base * 10) / 10
}

// ============================================================
// Roadmap plan PDF — a typeset A4 document, not a screenshot.
//
// The previous implementation rasterized one tall HTML block with
// html2canvas and re-printed that bitmap shifted by one page per
// iteration. Page breaks landed in the middle of cards, text was
// blurry on long roadmaps and the file weighed megabytes.
//
// This generator draws a real vector document in the classical
// typesetting tradition: Computer Modern (LaTeX's own face) with
// justified body copy, small-caps labels, booktabs rules instead
// of boxes, centered folios and a numbered structure:
//   · title block, abstract-style summary, tabular course facts
//   · one measured block per step — a step never splits a page
//   · a Gantt-style study schedule derived from the seed durations
//   · selectable text, clickable links, ~150 KB output
// ============================================================

type Rgb = [number, number, number]

type PlanStep = {
  title: string
  duration: string
  topics: string[]
  url?: string
  description?: string
}

type PlanCourse = {
  name: string
  slug: string
  tagline?: string
  description?: string
  url?: string
  duration: string
  difficulty: string
  category: string
  pricing: string
  roadmap: PlanStep[]
}

type PlanPdf = {
  addFileToVFS: (name: string, data: string) => unknown
  addFont: (name: string, family: string, style: string) => unknown
}

let cachedPlanFonts: { regular: string; bold: string } | null = null

async function loadPlanFonts(pdf: PlanPdf): Promise<string> {
  try {
    if (!cachedPlanFonts) {
      const toBase64 = async (url: string) => {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`font ${url}: ${res.status}`)
        const bytes = new Uint8Array(await res.arrayBuffer())
        let binary = ''
        const chunk = 0x8000
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
        }
        return btoa(binary)
      }
      const [regular, bold] = await Promise.all([
        toBase64('/fonts/cmunrm.ttf'),
        toBase64('/fonts/cmunbx.ttf'),
      ])
      cachedPlanFonts = { regular, bold }
    }
    pdf.addFileToVFS('cmunrm.ttf', cachedPlanFonts.regular)
    pdf.addFont('cmunrm.ttf', 'CMU', 'normal')
    pdf.addFileToVFS('cmunbx.ttf', cachedPlanFonts.bold)
    pdf.addFont('cmunbx.ttf', 'CMU', 'bold')
    return 'CMU'
  } catch {
    // Never block the download on a font fetch — Times is the closest
    // built-in stand-in for a serif, book-like document.
    return 'times'
  }
}

/**
 * Computer Modern covers Latin text and little else. Swap anything it has no
 * glyph for — Arabic, CJK, emoji, arrows — for ASCII before drawing, so the
 * PDF never shows a tofu box.
 */
function planText(value?: string): string {
  if (!value) return ''
  return value
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu, ' ')
    // CMU Serif ships a Latin glyph set: any Arabic, Hebrew, Cyrillic or CJK
    // would print as nothing, so remove it deliberately and let the
    // empty-bracket cleanup below tidy the leftover punctuation.
    .replace(
      /[\u0370-\u052F\u0590-\u06FF\u0700-\u077F\u08A0-\u08FF\u0900-\u097F\u0E00-\u0E7F\u2E80-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFF\uFF00-\uFFEF]/g,
      ' '
    )
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2190-\u21FF\u200B-\u200F\uFE0F]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+$/g, '')
    .trim()
}

export function downloadRoadmapPlan(course: PlanCourse) {
  void (async () => {
    try {
      const { jsPDF } = await import('jspdf')
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
      const family = await loadPlanFonts(pdf)

      // ---- design tokens -------------------------------------------------
      // One ink, one grey, one accent. Structure comes from rules and
      // spacing — there is no card, no fill and no box to lean on.
      const INK: Rgb = [17, 17, 17]
      const BODY: Rgb = [22, 22, 22]
      const MUTED: Rgb = [112, 112, 112]
      const HAIR: Rgb = [184, 184, 184]
      const RULE: Rgb = [58, 58, 58]
      const GRID: Rgb = [226, 226, 226]
      const ROW_RULE: Rgb = [222, 222, 222]
      const NOTE_RULE: Rgb = [203, 203, 203]
      const ORANGE: Rgb = [255, 107, 0]

      // A4 in millimetres. Wide, book-like margins; the text block stops
      // above the folio.
      const PW = 210
      const M = 22
      const CW = PW - M * 2
      const BOTTOM = 272
      const FOLIO = 281

      const steps = (course.roadmap ?? []).filter(Boolean)

      // ---- primitives ----------------------------------------------------
      const setFont = (style: 'normal' | 'bold', size: number, color: Rgb = INK) => {
        pdf.setFont(family, style)
        pdf.setFontSize(size)
        pdf.setTextColor(color[0], color[1], color[2])
      }

      const track = (value: number) => pdf.setCharSpace(value)

      const wrap = (text: string | undefined, width: number, style: 'normal' | 'bold', size: number): string[] => {
        const clean = planText(text)
        if (!clean) return []
        setFont(style, size)
        return (pdf.splitTextToSize(clean, width) as string[]).map((line) => line.trim()).filter(Boolean)
      }

      const fit = (text: string, width: number, style: 'normal' | 'bold', size: number): string => {
        setFont(style, size)
        if (pdf.getTextWidth(text) <= width) return text
        let out = text
        while (out.length > 4 && pdf.getTextWidth(`${out}...`) > width) out = out.slice(0, -1)
        return `${out}...`
      }

      // LaTeX has no "uppercase label" idiom — it has small caps. Drawing the
      // lowercase letters at 82% gives the real shape from the same two font
      // files, and a little tracking keeps short labels from clotting.
      const smallCaps = (
        text: string,
        x: number,
        at: number,
        opts: { size?: number; color?: Rgb; tracking?: number; align?: 'left' | 'center' | 'right' } = {}
      ) => {
        const size = opts.size ?? 7
        const color = opts.color ?? MUTED
        const spacing = opts.tracking ?? size * 0.07
        const chars = Array.from(text)
        if (!chars.length) return 0
        const widths = chars.map((ch) => {
          pdf.setFont(family, 'bold')
          pdf.setFontSize(/[A-Z0-9]/.test(ch) ? size : size * 0.82)
          return pdf.getTextWidth(ch.toUpperCase()) + spacing
        })
        const total = widths.reduce((sum, w) => sum + w, 0) - spacing
        let cursor = opts.align === 'right' ? x - total : opts.align === 'center' ? x - total / 2 : x
        chars.forEach((ch, i) => {
          const wide = /[A-Z0-9]/.test(ch)
          pdf.setFont(family, 'bold')
          pdf.setFontSize(wide ? size : size * 0.82)
          pdf.setTextColor(color[0], color[1], color[2])
          pdf.text(ch.toUpperCase(), cursor, at)
          cursor += widths[i]!
        })
        return total
      }

      const hrule = (at: number, opts: { color?: Rgb; width?: number; x1?: number; x2?: number } = {}) => {
        const color = opts.color ?? HAIR
        pdf.setDrawColor(color[0], color[1], color[2])
        pdf.setLineWidth(opts.width ?? 0.2)
        pdf.line(opts.x1 ?? M, at, opts.x2 ?? PW - M, at)
      }

      // Justified copy is the loudest LaTeX signal after the typeface, so
      // every prose block goes through here. TeX justifies by stretching the
      // word spaces of every line but the last, and it hyphenates rather than
      // open a river of white. jsPDF's built-in justify spreads a whole
      // paragraph at once and tears open the moment a long URL lands
      // mid-measure, so the measure is set here instead: greedy filling,
      // breaks allowed after the punctuation inside long URLs, and a cap on
      // how far a gap may stretch.
      type ProseToken = { text: string; gap: boolean }

      const tokenize = (text: string): ProseToken[] => {
        const tokens: ProseToken[] = []
        for (const word of text.split(/\s+/)) {
          if (!word) continue
          // A URL has no spaces to break at; the url package breaks it after
          // punctuation, and so does this.
          const pieces =
            word.length > 22
              ? (word.match(/[^/.\-_?&=+#:@]+[/.\-_?&=+#:@]*|[/.\-_?&=+#:@]+/g) ?? [word])
              : [word]
          pieces.forEach((piece, i) => tokens.push({ text: piece, gap: i === 0 }))
        }
        return tokens
      }

      const proseLines = (text: string, width: number, size: number): ProseToken[][] => {
        const tokens = tokenize(planText(text))
        setFont('normal', size)
        const space = pdf.getTextWidth(' ')
        const lines: ProseToken[][] = []
        let line: ProseToken[] = []
        let lineWidth = 0
        tokens.forEach((token) => {
          const wordWidth = pdf.getTextWidth(token.text)
          const added = (line.length && token.gap ? space : 0) + wordWidth
          if (line.length && lineWidth + added > width) {
            lines.push(line)
            line = [token]
            lineWidth = wordWidth
            return
          }
          line.push(token)
          lineWidth += added
        })
        if (line.length) lines.push(line)
        return lines
      }

      const drawProse = (
        lines: ProseToken[][],
        x: number,
        at: number,
        width: number,
        size: number,
        color: Rgb
      ) => {
        const leading = size * 0.49
        setFont('normal', size, color)
        const space = pdf.getTextWidth(' ')
        lines.forEach((line, index) => {
          const baseline = at + index * leading
          // Fragments joined without a space (the inside of a URL) are drawn
          // as a single chunk, so a break inside them never opens a gap.
          const chunks: string[] = []
          for (const token of line) {
            if (token.gap || !chunks.length) chunks.push(token.text)
            else chunks.push(`${chunks.pop() ?? ''}${token.text}`)
          }
          const gaps = Math.max(0, chunks.length - 1)
          const natural = chunks.reduce((sum, chunk) => sum + pdf.getTextWidth(chunk), space * gaps)
          // The last line of a paragraph stays ragged, exactly as in TeX.
          const stretch = gaps && index < lines.length - 1 ? (width - natural) / gaps : 0
          // Past a quarter of the type size the gaps read as holes; leaving
          // the line ragged is the lesser evil there.
          const extra = stretch > 0 && stretch <= size * 0.26 ? stretch : 0
          if (!extra) {
            pdf.text(chunks.join(' '), x, baseline)
            return
          }
          let cursor = x
          chunks.forEach((chunk, i) => {
            if (i) cursor += space + extra
            pdf.text(chunk, cursor, baseline)
            cursor += pdf.getTextWidth(chunk)
          })
        })
        return lines.length * leading
      }

      const paragraph = (text: string, x: number, at: number, width: number, size: number, color: Rgb = BODY) => {
        const clean = planText(text)
        if (!clean) return 0
        return drawProse(proseLines(clean, width, size), x, at, width, size, color)
      }

      // ---- page flow -----------------------------------------------------
      const shortName = fit(planText(course.name), 96, 'normal', 7.2)
      let running = 'Roadmap'
      let y = 0

      const newPage = (section = running) => {
        running = section
        pdf.addPage()
        smallCaps(shortName, M, 18, { size: 6.6, color: MUTED, tracking: 0.35 })
        smallCaps(section, PW - M, 18, { size: 6.6, color: MUTED, align: 'right', tracking: 0.35 })
        hrule(21.4, { color: HAIR, width: 0.2 })
        y = 31
      }

      // ---- title block ---------------------------------------------------
      smallCaps('AI Hunt   ·   Course roadmap plan', PW / 2, 20, {
        size: 7.4,
        tracking: 0.85,
        align: 'center',
      })
      hrule(24.8, { color: RULE, width: 0.3 })

      const categoryLabel =
        COURSE_CATEGORY_LABELS[course.category as CourseCategory] ?? planText(course.category)
      const pricingLabel =
        PRICING_LABELS[course.pricing as keyof typeof PRICING_LABELS] ?? planText(course.pricing)
      const levelLabel = course.difficulty
        ? course.difficulty.charAt(0).toUpperCase() + course.difficulty.slice(1)
        : ''

      smallCaps([categoryLabel, levelLabel, pricingLabel].filter(Boolean).join('     ·     '), PW / 2, 33.6, {
        size: 7.2,
        color: ORANGE,
        align: 'center',
        tracking: 0.55,
      })

      const titleLines = wrap(course.name, CW - 26, 'bold', 19)
      const titleLh = 8.6
      let baseline = 44.6
      setFont('bold', 19, INK)
      track(-0.12)
      titleLines.forEach((line) => {
        pdf.text(line, PW / 2, baseline, { align: 'center' })
        baseline += titleLh
      })
      track(0)

      let cursor = baseline - titleLh + 6.8

      if (planText(course.tagline)) {
        const taglineLines = wrap(course.tagline, CW - 40, 'normal', 10.4)
        setFont('normal', 10.4, MUTED)
        taglineLines.forEach((line) => {
          pdf.text(line, PW / 2, cursor, { align: 'center' })
          cursor += 5.4
        })
      }

      // A tabular with booktabs rules: header, rule, values, rule. No vertical
      // bars, no fills — the way a course fact sheet belongs on paper.
      const metaTop = cursor + 5.6
      const metaMid = metaTop + 9
      const metaBottom = metaMid + 8.4
      const cells: Array<[string, string]> = [
        ['Duration', planText(course.duration)],
        ['Steps', String(steps.length)],
        ['Level', levelLabel],
        ['Pricing', pricingLabel],
      ]
      hrule(metaTop, { color: RULE, width: 0.4 })
      const cellWidth = CW / 4
      cells.forEach(([key, value], i) => {
        const cx = M + cellWidth * (i + 0.5)
        smallCaps(key, cx, metaTop + 5.2, { size: 6.7, color: MUTED, align: 'center', tracking: 0.55 })
        setFont('bold', 10.2, INK)
        pdf.text(fit(value, cellWidth - 8, 'bold', 10.2), cx, metaMid + 6.4, { align: 'center' })
      })
      hrule(metaMid, { color: HAIR, width: 0.2 })
      hrule(metaBottom, { color: RULE, width: 0.4 })
      cursor = metaBottom

      // The summary sits in a narrowed measure under a centered heading —
      // the abstract of the plan.
      const about = planText(course.description)
      if (about) {
        cursor += 13.4
        smallCaps('Abstract', PW / 2, cursor, { size: 7.8, color: INK, align: 'center', tracking: 0.8 })
        const inset = 13
        const aboutTop = cursor + 7.2
        cursor = aboutTop + paragraph(about, M + inset, aboutTop, CW - inset * 2, 9.4)
      }

      // ---- roadmap -------------------------------------------------------
      const STEP_X = M + 11.2
      const STEP_W = PW - M - STEP_X

      // Some curated roadmaps number their modules inside the title ("03 AI
      // Control Plane"). The list label already numbers the step.
      const stepTitle = (text: string) => planText(text).replace(/^\d{1,2}[).]?\s+/, '')

      // URLs are long and machine ids are unreadable: shorten opaque segments
      // to an ellipsis and keep the readable path around them, so the closing
      // link still says where it goes.
      const shortLink = (url: string, width: number, style: 'normal' | 'bold', size: number) => {
        const stripProtocol = (u: string) => planText(u.replace(/^https?:\/\//, '').replace(/\/$/, ''))
        const isOpaque = (part: string) => /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(part) || /^[0-9a-f]{16,}$/i.test(part)
        // A slug is readable but too long to print whole; keep its head.
        const digest = (part: string) =>
          isOpaque(part) ? '…' : part.length > 40 ? `${part.slice(0, 30).replace(/[-_.]$/, '')}…` : part

        const full = stripProtocol(url)
        const parts = full.split('/').filter(Boolean)
        const digests = parts.map(digest)
        const clean = (value: string) => value.replace(/\/…(\/…)+/g, '/…').replace(/^…\//, '…/')
        const pretty = clean(digests.join('/'))
        setFont(style, size)
        // A raw UUID is noise even when it physically fits the line.
        if (pretty !== full && pdf.getTextWidth(pretty) <= width) return pretty
        if (pdf.getTextWidth(full) <= width) return full

        const candidates = [
          pretty,
          `${digests.slice(0, 3).join('/')}/…/${digests.slice(-1)[0] ?? ''}`,
          `${digests.slice(0, 2).join('/')}/…`,
        ]
        for (const candidate of candidates) {
          if (candidate.length > 3 && pdf.getTextWidth(candidate) <= width) return candidate
        }
        return fit(full, width, style, size)
      }

      const durationWidth = (text: string) => {
        setFont('normal', 8.4, MUTED)
        return Math.min(34, pdf.getTextWidth(`(${planText(text)})`) + 3)
      }

      // A step that only points at the course itself adds a line of noise to
      // every single block — the closing block already carries that link.
      const courseUrl = (course.url ?? '').replace(/\/+$/, '').toLowerCase()
      const stepLink = (step: PlanStep) => {
        const url = (step.url ?? '').replace(/\/+$/, '')
        if (!url || url.toLowerCase() === courseUrl) return ''
        return planText(url)
      }

      const repeatedDuration = (step: PlanStep) =>
        planText(step.duration).toLowerCase() === planText(course.duration).toLowerCase()

      const measureStep = (step: PlanStep) => {
        const reserved = repeatedDuration(step) ? 0 : durationWidth(step.duration) + 5
        const title = wrap(stepTitle(step.title), STEP_W - reserved, 'bold', 11.4)
        let height = Math.max(1, title.length) * 5.2
        const topics = (step.topics ?? []).map(planText).filter(Boolean)
        const half = topics.length ? Math.ceil(topics.length / 2) : 0
        let topicsHeight = 0
        if (topics.length) {
          const colWidth = (STEP_W - 7) / 2
          const columnHeight = (items: string[]) =>
            items.reduce((sum, topic) => sum + wrap(topic, colWidth - 6.2, 'normal', 8.6).length * 4.3 + 0.9, 0)
          topicsHeight = Math.max(columnHeight(topics.slice(0, half)), columnHeight(topics.slice(half)))
          height += 2 + topicsHeight
        }
        const desc = proseLines(step.description ?? '', STEP_W - 1, 9.2)
        if (desc.length) height += 2 + desc.length * (9.2 * 0.49)
        const link = stepLink(step)
        if (link) height += 6.2
        return { height: height + 8.4, title, topics, half, topicsHeight, desc, link }
      }

      const drawStep = (
        step: PlanStep,
        index: number,
        m: ReturnType<typeof measureStep>,
        firstOnPage: boolean
      ) => {
        const top = y
        void firstOnPage

        // No rules between items: the hanging label and the white space do
        // the grouping, as in an enumerate list.
        setFont('bold', 9, MUTED)
        pdf.text(`${index + 1}.`, M + 7, top + 4.6, { align: 'right' })

        let titleBaseline = top + 4.6
        setFont('bold', 11.4, INK)
        m.title.forEach((line) => {
          pdf.text(line, STEP_X, titleBaseline)
          titleBaseline += 5.2
        })

        if (planText(step.duration) && !repeatedDuration(step)) {
          setFont('normal', 8.4, MUTED)
          pdf.text(`(${planText(step.duration)})`, PW - M, top + 4.6, { align: 'right' })
        }

        let blockTop = top + Math.max(1, m.title.length) * 5.2

        // Topics: two columns of hollow squares, the printable itemize.
        if (m.topics.length) {
          blockTop += 2
          const colWidth = (STEP_W - 7) / 2
          const columns = [m.topics.slice(0, m.half), m.topics.slice(m.half)]
          columns.forEach((items, ci) => {
            let rowTop = blockTop
            const cx = STEP_X + ci * (colWidth + 7)
            items.forEach((topic) => {
              const lines = wrap(topic, colWidth - 6.2, 'normal', 8.6)
              pdf.setDrawColor(INK[0], INK[1], INK[2])
              pdf.setLineWidth(0.2)
              pdf.rect(cx, rowTop + 1.2, 1.9, 1.9)
              setFont('normal', 8.6, BODY)
              lines.forEach((line, li) => pdf.text(line, cx + 4.9, rowTop + 3.2 + li * 4.3))
              rowTop += lines.length * 4.3 + 0.9
            })
          })
          blockTop += m.topicsHeight
        }

        if (m.desc.length) {
          blockTop += 2
          blockTop += paragraph(step.description ?? '', STEP_X, blockTop + 3.2, STEP_W - 1, 9.2)
        }

        if (m.link) {
          blockTop += 1.8
          setFont('normal', 8.4, ORANGE)
          pdf.textWithLink(shortLink(m.link, STEP_W - 2, 'normal', 8.4), STEP_X, blockTop + 3, { url: m.link })
        }

        y = top + m.height
      }

      // ---- section 1 heading ---------------------------------------------
      y = cursor + 13.4
      setFont('bold', 12.8, INK)
      pdf.text('1', M, y)
      pdf.text('Roadmap', M + 8.6, y)
      smallCaps(
        `${steps.length} steps${planText(course.duration) ? '   ·   ' + planText(course.duration) : ''}`,
        PW - M,
        y,
        { size: 6.8, color: MUTED, align: 'right', tracking: 0.45 }
      )
      hrule(y + 3.6, { color: RULE, width: 0.4 })
      y += 10.4

      // Close the document with a centered colophon pinned above the folio,
      // so the CTA never ends up alone on a page of its own.
      const CTA_TOP = 244
      const measures = steps.map(measureStep)
      const FIRST_Y = y
      const CONT_Y = 31

      const paginate = () => {
        const out: Array<{ startY: number; items: number[] }> = []
        let items: number[] = []
        let yy = FIRST_Y
        let first = true
        for (let i = 0; i < steps.length; i++) {
          if (items.length && yy + measures[i]!.height > BOTTOM) {
            out.push({ startY: first ? FIRST_Y : CONT_Y, items })
            items = []
            first = false
            yy = CONT_Y
          }
          items.push(i)
          yy += measures[i]!.height
        }
        if (items.length) out.push({ startY: first ? FIRST_Y : CONT_Y, items })
        return out
      }

      const sheets = paginate()
      // A page that opens with a single step reads as an accident. Borrow one
      // from the page before it, so the tail starts with company.
      if (sheets.length > 1) {
        const last = sheets[sheets.length - 1]!
        const prev = sheets[sheets.length - 2]!
        if (last.items.length === 1 && prev.items.length >= 3) {
          last.items.unshift(prev.items.pop()!)
        }
      }

      sheets.forEach((sheet, sheetIndex) => {
        if (sheetIndex > 0) newPage()
        y = sheet.startY
        sheet.items.forEach((i, k) => drawStep(steps[i]!, i, measures[i]!, k === 0))
      })

      // ---- study schedule ------------------------------------------------
      // A Gantt of the roadmap: one bar per step, sized by the share of the
      // work that step carries and laid on the course's own time axis. It
      // adds no new content — it turns the list into something you can run.
      const readSpan = (raw?: string) => {
        const text = planText(raw).toLowerCase()
        if (!text || /self.?paced|ongoing|open.?ended/.test(text)) return null
        const match = text.match(/(\d+(?:[.,]\d+)?)/)
        if (!match) return null
        const value = Number((match[1] ?? '').replace(',', '.'))
        if (!Number.isFinite(value) || value <= 0) return null
        if (/\b(weeks?|wks?)\b/.test(text)) return { unit: 'week' as const, value }
        if (/\bmonths?\b/.test(text)) return { unit: 'week' as const, value: value * 4.345 }
        if (/\bdays?\b/.test(text)) return { unit: 'day' as const, value }
        if (/\b(hours?|hrs?)\b/.test(text) || /\d\s*h\b/.test(text) || /\d+h\d/.test(text)) {
          return { unit: 'hour' as const, value }
        }
        if (/\b(mins?|minutes?)\b/.test(text)) return { unit: 'hour' as const, value: value / 60 }
        return null
      }

      // Weeks of study, days of study and hours all mean different things, so
      // they collapse into one study-hours currency before being compared.
      const effortHours = (span: ReturnType<typeof readSpan>) =>
        !span ? null : span.unit === 'week' ? span.value * 5 : span.unit === 'day' ? span.value * 2 : span.value

      const planSpan = readSpan(course.duration)
      const stepSpans = steps.map((step) => readSpan(step.duration))
      const parsedHours = stepSpans.map((span) => effortHours(span))
      const knownHours = parsedHours.filter((hours): hours is number => hours !== null && hours > 0.05)
      const typicalHours = knownHours.length
        ? [...knownHours].sort((a, b) => a - b)[Math.floor(knownHours.length / 2)] ?? 1
        : 1
      // A course that only publishes a total still deserves proportional
      // bars: split its hours evenly instead of inventing a weight per step.
      const unknownWeight = knownHours.length
        ? typicalHours
        : planSpan?.unit === 'hour'
          ? planSpan.value / Math.max(1, steps.length)
          : 1
      const weights = parsedHours.map((hours) => hours ?? unknownWeight)
      const totalEffort = weights.reduce((sum, weight) => sum + weight, 0)

      // Hours are only worth printing when the source actually talked hours.
      // Weeks converted to "5 h a week" would just echo the assumption back.
      const hourSteps = stepSpans.filter((span) => span?.unit === 'hour').length
      const hourData = planSpan?.unit === 'hour' || hourSteps >= Math.ceil(steps.length / 2)

      const stepWeeks = stepSpans.reduce((sum, span) => sum + (span?.unit === 'week' ? span.value : 0), 0)
      const stepHours = stepSpans.reduce((sum, span) => sum + (span?.unit === 'hour' ? span.value : 0), 0)

      // Long plans get multi-week columns so the axis never turns into a
      // picket fence; the numbers stay true week numbers.
      const weekAxis = (weeks: number) => {
        const total = Math.max(2, Math.ceil(weeks))
        const per = total <= 12 ? 1 : total <= 24 ? 2 : total <= 48 ? 4 : 8
        return { unit: 'week' as const, count: Math.min(16, Math.ceil(total / per)), per }
      }
      const hourAxis = (hours: number) =>
        hours > 8
          ? weekAxis(Math.ceil(hours / 5))
          : { unit: 'day' as const, count: Math.max(2, Math.min(8, Math.ceil(hours / 2))), per: 1 }

      const axis =
        planSpan?.unit === 'week'
          ? weekAxis(planSpan.value)
          : stepWeeks >= 1
            ? weekAxis(stepWeeks)
            : planSpan?.unit === 'day'
              ? planSpan.value / 7 > 2
                ? weekAxis(planSpan.value / 7)
                : {
                    unit: 'day' as const,
                    count: Math.max(2, Math.min(16, Math.round(planSpan.value))),
                    per: 1,
                  }
              : planSpan?.unit === 'hour'
                ? hourAxis(planSpan.value)
                : stepHours > 0.5
                  ? hourAxis(stepHours)
                  : weekAxis(steps.length)

      const totalWeeks =
        axis.unit === 'week' ? axis.count * axis.per : Math.max(1, Math.ceil((axis.count * axis.per) / 7))
      const spanLabel = axis.unit === 'day' ? `${axis.count} days` : `${totalWeeks} weeks`
      const pace = hourData && axis.unit === 'week' ? totalEffort / Math.max(1, totalWeeks) : null
      const num = (value: number) =>
        value >= 10 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1)

      const hasSchedule = steps.length >= 2
      const roadmapEndPage = pdf.getCurrentPageInfo().pageNumber
      const roadmapEndY = y

      if (hasSchedule) {
        newPage('Study schedule')

        setFont('bold', 12.8, INK)
        pdf.text('2', M, y)
        pdf.text('Study schedule', M + 8.6, y)
        smallCaps(`Sequential   ·   ${spanLabel}`, PW - M, y, {
          size: 6.8,
          color: MUTED,
          align: 'right',
          tracking: 0.45,
        })
        hrule(y + 3.6, { color: RULE, width: 0.4 })
        y += 11.8

        const lead = hourData
          ? `${Math.round(totalEffort)} hours of study across ${spanLabel}${pace ? `, about ${num(pace)} hours a week` : ''}. Each bar is one step, sized by its share of the work — run the table as a queue: finish a bar before the next one starts.`
          : `Each bar is one step, sized by its share of the work and laid on the plan's own clock — run the table as a queue: finish a bar before the next one starts.`

        y += paragraph(lead, M, y, CW - 2, 9.4) + 7

        const SCH_LABEL_X = M + 8.4
        const SCH_GRID_X = M + 62
        const SCH_W = PW - M - SCH_GRID_X
        const SCH_ROW = steps.length <= 3 ? 9.4 : steps.length <= 5 ? 8.4 : steps.length <= 8 ? 7.6 : 6.8
        const COL = SCH_W / axis.count
        const unitCaption = axis.unit === 'day' ? 'Day' : axis.per === 1 ? 'Week' : `${axis.per}-week`

        const headBaseline = y + 3.2
        hrule(headBaseline - 3.6, { color: RULE, width: 0.4 })
        smallCaps('Step', M, headBaseline, { size: 6.6, tracking: 0.5 })
        smallCaps(unitCaption, SCH_GRID_X - 4, headBaseline, { size: 6.6, align: 'right', tracking: 0.5 })
        for (let k = 0; k < axis.count; k++) {
          setFont('normal', 7.2, MUTED)
          const tick = axis.unit === 'day' ? k + 1 : 1 + k * axis.per
          pdf.text(String(tick), SCH_GRID_X + COL * (k + 0.5), headBaseline, { align: 'center' })
        }

        const tableTop = headBaseline + 2.4
        hrule(tableTop, { color: HAIR, width: 0.2 })
        const tableBottom = tableTop + steps.length * SCH_ROW

        // Week guides live inside the plot only: a table, not a grid of cells.
        pdf.setDrawColor(GRID[0], GRID[1], GRID[2])
        pdf.setLineWidth(0.15)
        for (let k = 0; k <= axis.count; k++) {
          const x = SCH_GRID_X + COL * k
          pdf.line(x, tableTop, x, tableBottom)
        }
        if (COL >= 16) {
          pdf.setDrawColor(240, 240, 240)
          for (let k = 0; k < axis.count; k++) {
            const x = SCH_GRID_X + COL * (k + 0.5)
            pdf.line(x, tableTop, x, tableBottom)
          }
        }

        // Bars share the full width, so the last one lands exactly on the
        // axis end and the sequence reads as one continuous effort.
        let carry = 0
        const bars = weights.map((weight, i) => {
          const start = (carry / totalEffort) * SCH_W
          carry += weight
          const end = i === weights.length - 1 ? SCH_W : (carry / totalEffort) * SCH_W
          return { start, width: Math.max(1.4, end - start) }
        })

        steps.forEach((step, i) => {
          const top = tableTop + i * SCH_ROW
          const mid = top + SCH_ROW / 2
          const bar = bars[i]!
          pdf.setFillColor(ORANGE[0], ORANGE[1], ORANGE[2])
          pdf.rect(SCH_GRID_X + bar.start, mid - 1.5, Math.max(1.4, bar.width), 3, 'F')

          setFont('normal', 7.6, MUTED)
          pdf.text(`${i + 1}.`, M + 4.6, mid + 1, { align: 'right' })

          const span = stepSpans[i]
          const durationText = span ? `(${planText(step.duration)})` : ''
          setFont('normal', 8, MUTED)
          const durationW = span ? pdf.getTextWidth(durationText) + 3 : 0
          // The row number already carries the order, so a "Module 4 –"
          // prefix just steals width from the title.
          const rowTitle = stepTitle(step.title).replace(/^module\s+\d+\s*[-\u2013\u2014:]\s*/i, '')
          setFont('normal', 8.6, INK)
          pdf.text(fit(rowTitle, SCH_GRID_X - SCH_LABEL_X - durationW - 3, 'normal', 8.6), SCH_LABEL_X, mid + 1)
          if (span) {
            setFont('normal', 8, MUTED)
            pdf.text(durationText, SCH_GRID_X - 4, mid + 1, { align: 'right' })
          }

          if (i < steps.length - 1) hrule(top + SCH_ROW, { color: ROW_RULE, width: 0.1 })
        })
        hrule(tableBottom, { color: RULE, width: 0.4 })

        // The method matters more than the chart, so it gets real sentences
        // instead of a legend: three numbered rules.
        y = tableBottom + 12.4
        smallCaps('How to run it', M, y, { size: 7, color: INK, tracking: 0.5 })
        if (pace) {
          smallCaps(`${num(pace)} h a week`, PW - M, y, { size: 6.6, color: MUTED, align: 'right', tracking: 0.4 })
        }
        y += 7

        const rules = [
          'Block the time first. Give every bar a slot in the calendar before you start — a study hour that is scheduled is the only one that survives a busy week.',
          'Finish a bar before you touch the next one. The order is the strategy: each step assumes the one before it, so skipping ahead costs you twice.',
          'Close each bar with recall, not re-reading. Explain the step out loud from memory, then reopen only the part you could not explain.',
        ]
        rules.forEach((rule, i) => {
          setFont('bold', 8.8, INK)
          pdf.text(`${i + 1}.`, M + 5.6, y + 3.1, { align: 'right' })
          y += paragraph(rule, M + 10, y + 3.1, CW - 10, 9.2) + 4.6
        })
      }

      // ---- notes + colophon ----------------------------------------------
      if (y > CTA_TOP - 2) newPage()

      // Ruled writing space fills whichever page ends with room to spare, so
      // a short plan never reads as a stranded half-empty sheet. The roadmap
      // tail comes first — it is the page most likely to end early — and it
      // needs 60 mm to be worth it; two stray lines read as a mistake.
      const drawNotes = (from: number, bottom: number) => {
        smallCaps('Notes', M, from + 9, { size: 7, color: MUTED, tracking: 0.5 })
        const top = from + 16
        const count = Math.max(3, Math.min(16, Math.floor((bottom - top) / 12) + 1))
        const step = (bottom - top) / Math.max(1, count - 1)
        for (let i = 0; i < count; i++) hrule(top + step * i, { color: NOTE_RULE, width: 0.2 })
      }

      if (hasSchedule && 262 - roadmapEndY >= 60) {
        pdf.setPage(roadmapEndPage)
        drawNotes(roadmapEndY + 9.6, 262)
        pdf.setPage(pdf.getNumberOfPages())
      } else if (CTA_TOP - 14 - y >= 50) {
        drawNotes(y + 9.6, CTA_TOP - 12)
      }

      // A centered colophon instead of a tinted panel: the document closes
      // the way a paper does, with the smallest possible gesture.
      hrule(CTA_TOP, { color: RULE, width: 0.4, x1: PW / 2 - 13, x2: PW / 2 + 13 })
      smallCaps('Start the course', PW / 2, CTA_TOP + 8.2, {
        size: 7.4,
        color: ORANGE,
        align: 'center',
        tracking: 0.9,
      })
      if (course.url) {
        // A course URL is usually a slug three lines long; eliding the opaque
        // parts keeps the closing line readable at display size.
        const display = shortLink(course.url, CW - 8, 'bold', 12.4)
        setFont('bold', 12.4, INK)
        pdf.textWithLink(display, PW / 2, CTA_TOP + 17.2, {
          url: course.url,
          align: 'center',
        })
      }
      setFont('normal', 8.2, MUTED)
      pdf.text(
        `Generated by AI Hunt · ${SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '')}`,
        PW / 2,
        CTA_TOP + 23.6,
        { align: 'center' }
      )

      // ---- folios --------------------------------------------------------
      const total = pdf.getNumberOfPages()
      for (let p = 1; p <= total; p++) {
        pdf.setPage(p)
        setFont('normal', 9, INK)
        pdf.text(String(p), PW / 2, FOLIO, { align: 'center' })
      }

      pdf.setProperties({
        title: `${planText(course.name)} - Roadmap plan`,
        subject: planText(course.tagline) || 'Learning roadmap',
        author: 'AI Hunt',
        keywords: [course.category, course.difficulty, 'roadmap', 'learning plan'].join(', '),
        creator: 'AI Hunt',
      })

      pdf.save(`${slugify(course.slug) || 'roadmap'}-roadmap-plan.pdf`)
    } catch (err) {
      console.error('[roadmap-pdf] generation failed', err)
    }
  })()
}
