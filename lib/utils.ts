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
// This generator draws a real vector document:
//   · brand typeface (Plus Jakarta Sans) embedded from /public/fonts
//   · A4 grid with margins, running heads and folios on every page
//   · measured step blocks — a step never splits across a page
//   · selectable text, clickable step/course links, ~300 KB output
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
        toBase64('/fonts/PlusJakartaSans-Regular.ttf'),
        toBase64('/fonts/PlusJakartaSans-Bold.ttf'),
      ])
      cachedPlanFonts = { regular, bold }
    }
    pdf.addFileToVFS('PJS-Regular.ttf', cachedPlanFonts.regular)
    pdf.addFont('PJS-Regular.ttf', 'PJS', 'normal')
    pdf.addFileToVFS('PJS-Bold.ttf', cachedPlanFonts.bold)
    pdf.addFont('PJS-Bold.ttf', 'PJS', 'bold')
    return 'PJS'
  } catch {
    // Never block the download on a font fetch — jsPDF's built-ins are fine.
    return 'helvetica'
  }
}

/**
 * Plus Jakarta Sans has no Arabic, emoji or arrow glyphs. Swap them for
 * ASCII before drawing so nothing lands in the PDF as a tofu box.
 */
function planText(value?: string): string {
  if (!value) return ''
  return value
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu, ' ')
    // Plus Jakarta Sans ships a Latin-only glyph set: any Arabic, Hebrew,
    // Cyrillic or CJK would print as nothing, so remove it deliberately and
    // let the empty-bracket cleanup below tidy the leftover punctuation.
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
      const INK: Rgb = [11, 18, 32]
      const BODY: Rgb = [63, 71, 86]
      const MUTED: Rgb = [122, 132, 148]
      const HAIR: Rgb = [229, 232, 238]
      const CHECK: Rgb = [203, 213, 225]
      const TRACK: Rgb = [246, 248, 251]
      const GRID: Rgb = [226, 231, 239]
      const ORANGE: Rgb = [255, 107, 0]

      // A4 in millimetres. 16 mm side margins, content stops above the folio.
      const PW = 210
      const PH = 297
      const M = 16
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

      const label = (
        text: string,
        x: number,
        at: number,
        opts: { size?: number; color?: Rgb; align?: 'left' | 'right'; tracking?: number } = {}
      ) => {
        setFont('bold', opts.size ?? 6.6, opts.color ?? MUTED)
        track(opts.tracking ?? 0.55)
        pdf.text(text.toUpperCase(), x, at, { align: opts.align ?? 'left' })
        track(0)
      }

      const hrule = (
        at: number,
        opts: { color?: Rgb; width?: number; x1?: number; x2?: number } = {}
      ) => {
        const color = opts.color ?? HAIR
        pdf.setDrawColor(color[0], color[1], color[2])
        pdf.setLineWidth(opts.width ?? 0.25)
        pdf.line(opts.x1 ?? M, at, opts.x2 ?? PW - M, at)
      }

      const vrule = (x: number, from: number, to: number, color: Rgb = HAIR) => {
        pdf.setDrawColor(color[0], color[1], color[2])
        pdf.setLineWidth(0.25)
        pdf.line(x, from, x, to)
      }

      // ---- page flow -----------------------------------------------------
      const shortName = fit(planText(course.name).toUpperCase(), 118, 'normal', 6.4)
      let y = 0
      let page = 1

      const newPage = (kicker: string | null = 'Roadmap continued') => {
        pdf.addPage()
        page += 1
        label(shortName, M, 18, { size: 6.4, color: MUTED, tracking: 0.3 })
        label('Roadmap plan', PW - M, 18, { size: 6.4, color: ORANGE, align: 'right', tracking: 0.95 })
        hrule(22.5)
        y = 31
        if (kicker) {
          label(kicker, M, y + 3.4, { size: 6.4, color: MUTED, tracking: 0.85 })
          y += 9.6
        }
      }

      // ---- page 1 masthead + hero ----------------------------------------
      setFont('bold', 9.2, INK)
      track(1.15)
      pdf.text('AI HUNT', M, 19.5)
      track(0)
      label('Roadmap plan', PW - M, 19.5, { size: 6.8, color: MUTED, align: 'right', tracking: 1.5 })
      hrule(24.2)
      pdf.setFillColor(ORANGE[0], ORANGE[1], ORANGE[2])
      pdf.rect(M, 23.7, 30, 1.1, 'F')

      const categoryLabel =
        COURSE_CATEGORY_LABELS[course.category as CourseCategory] ?? planText(course.category)
      const pricingLabel =
        PRICING_LABELS[course.pricing as keyof typeof PRICING_LABELS] ?? planText(course.pricing)
      const levelLabel = course.difficulty
        ? course.difficulty.charAt(0).toUpperCase() + course.difficulty.slice(1)
        : ''

      label(
        [categoryLabel, levelLabel, pricingLabel].filter(Boolean).join('   ·   '),
        M,
        37,
        { size: 7, color: ORANGE, tracking: 0.6 }
      )

      const titleLines = wrap(course.name, CW, 'bold', 25)
      const titleLh = 10.4
      let baseline = 46.5
      setFont('bold', 25, INK)
      track(-0.18)
      titleLines.forEach((line) => {
        pdf.text(line, M, baseline)
        baseline += titleLh
      })
      track(0)

      let cursor = baseline - titleLh + 7.4

      if (planText(course.tagline)) {
        const taglineLines = wrap(course.tagline, CW - 6, 'normal', 10.2)
        setFont('normal', 10.2, BODY)
        taglineLines.forEach((line) => {
          pdf.text(line, M, cursor)
          cursor += 5.3
        })
      }

      const metaTop = cursor + 1.6
      const metaHeight = 15
      hrule(metaTop)
      hrule(metaTop + metaHeight)
      const cells: Array<[string, string]> = [
        ['Duration', planText(course.duration)],
        ['Steps', String(steps.length)],
        ['Level', levelLabel],
        ['Pricing', pricingLabel],
      ]
      const cellWidth = CW / 4
      cells.forEach(([key, value], i) => {
        const x = M + i * cellWidth
        const pad = i === 0 ? 0 : 3.4
        if (i > 0) vrule(x, metaTop, metaTop + metaHeight)
        label(key, x + pad, metaTop + 5.4, { size: 6.1, tracking: 0.6 })
        setFont('bold', 9.2, INK)
        pdf.text(fit(value, cellWidth - pad - 2, 'bold', 9.2), x + pad, metaTop + 11.6)
      })
      cursor = metaTop + metaHeight

      const about = planText(course.description)
      if (about) {
        cursor += 9.6
        label('About', M, cursor, { size: 6.4, color: ORANGE, tracking: 0.85 })
        const aboutLines = wrap(about, CW - 7, 'normal', 9)
        const aboutTop = cursor + 2
        cursor = aboutTop + 3.4
        pdf.setFillColor(ORANGE[0], ORANGE[1], ORANGE[2])
        pdf.rect(M, aboutTop, 0.85, aboutLines.length * 4.7 - 0.6, 'F')
        setFont('normal', 9, BODY)
        aboutLines.forEach((line) => {
          pdf.text(line, M + 5.6, cursor)
          cursor += 4.7
        })
      }

      cursor += 9.4
      label('Roadmap', M, cursor, { size: 7.2, color: INK, tracking: 0.75 })
      label(
        `${steps.length} steps${planText(course.duration) ? '   ·   ' + planText(course.duration) : ''}`,
        PW - M,
        cursor,
        { size: 6.6, color: MUTED, align: 'right', tracking: 0.4 }
      )
      cursor += 2.6
      hrule(cursor)
      y = cursor + 6

      // ---- roadmap steps -------------------------------------------------
      // The step number sits in a narrow gutter, aligned to the title
      // baseline. No connector line: the hairline between steps does that job
      // and the titles win 14 mm of measure.
      const STEP_X = M + 10.5
      const STEP_W = PW - M - STEP_X

      // Some curated roadmaps number their modules inside the title ("03 AI
      // Control Plane"). The rail already numbers the step, so drop the prefix.
      const stepTitle = (text: string) => planText(text).replace(/^\d{1,2}[).]?\s+/, '')

      // URLs are long and machine ids are unreadable: drop opaque segments,
      // then elide the middle so the filename stays visible.
      const shortLink = (url: string, width: number, style: 'normal' | 'bold', size: number) => {
        const stripProtocol = (u: string) =>
          planText(u.replace(/^https?:\/\//, '').replace(/\/$/, ''))
        const isOpaque = (part: string) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(part) || /^[0-9a-f]{16,}$/i.test(part) || part.length > 52

        const full = stripProtocol(url)
        setFont(style, size)
        if (pdf.getTextWidth(full) <= width) return full

        const parts = stripProtocol(url).split('/').filter(Boolean)
        const readable = parts.filter((part) => !isOpaque(part))
        const elided = parts
          .map((part) => (isOpaque(part) ? '…' : part))
          .join('/')
          .replace(/\/…(\/…)+/g, '/…')
          .replace(/\/…$/, '')
        if (elided !== full && elided.length > 3 && pdf.getTextWidth(elided) <= width) return elided

        const base = readable.length >= 3 ? readable.slice(0, 3) : readable
        for (const tailCount of [2, 1]) {
          const tail = readable.slice(-tailCount)
          const candidate = `${base.join('/')}/…/${tail.join('/')}`
          if (pdf.getTextWidth(candidate) <= width) return candidate
        }
        if (readable.length > 1) return base.join('/')
        return fit(full, width, style, size)
      }

      const durationWidth = (text: string) => {
        setFont('bold', 6.9, MUTED)
        return Math.min(38, pdf.getTextWidth(planText(text).toUpperCase()) + 2)
      }

      // A step that only points at the course itself adds a line of noise to
      // every single card — the closing band already carries that link.
      const courseUrl = (course.url ?? '').replace(/\/+$/, '').toLowerCase()
      const stepLink = (step: PlanStep) => {
        const url = (step.url ?? '').replace(/\/+$/, '')
        if (!url || url.toLowerCase() === courseUrl) return ''
        return planText(url)
      }

      const repeatedDuration = (step: PlanStep) =>
        planText(step.duration).toLowerCase() === planText(course.duration).toLowerCase()

      const measureStep = (step: PlanStep) => {
        const reserved = repeatedDuration(step) ? 0 : durationWidth(step.duration) + 6
        const title = wrap(stepTitle(step.title), STEP_W - reserved, 'bold', 11.2)
        let height = Math.max(1, title.length) * 5
        const topics = (step.topics ?? []).map(planText).filter(Boolean)
        const half = topics.length ? Math.ceil(topics.length / 2) : 0
        let topicsHeight = 0
        if (topics.length) {
          const colWidth = (STEP_W - 6) / 2
          const columnHeight = (items: string[]) =>
            items.reduce((sum, topic) => sum + wrap(topic, colWidth - 5.4, 'normal', 8.2).length * 4.2 + 1, 0)
          topicsHeight = Math.max(columnHeight(topics.slice(0, half)), columnHeight(topics.slice(half)))
          height += 1 + topicsHeight
        }
        const desc = wrap(step.description, STEP_W - 1, 'normal', 8.8)
        if (desc.length) height += 1.4 + desc.length * 4.4 + 0.8
        const link = stepLink(step)
        if (link) height += 5
        return { height: height + 7.6, title, topics, half, topicsHeight, desc, link }
      }

      const drawStep = (
        step: PlanStep,
        index: number,
        m: ReturnType<typeof measureStep>,
        firstOnPage: boolean
      ) => {
        const top = y

        // A hairline between steps groups them like a ledger; it is skipped
        // when the step opens a page, where the running head already rules.
        if (index > 0 && !firstOnPage) hrule(top - 3.8, { width: 0.2 })

        setFont('bold', 9, MUTED)
        track(0.5)
        pdf.text(String(index + 1).padStart(2, '0'), M, top + 4.7)
        track(0)

        let titleBaseline = top + 4.7
        setFont('bold', 11.2, INK)
        m.title.forEach((line) => {
          pdf.text(line, STEP_X, titleBaseline)
          titleBaseline += 5
        })

        if (planText(step.duration) && !repeatedDuration(step)) {
          setFont('bold', 6.9, MUTED)
          track(0.55)
          pdf.text(planText(step.duration).toUpperCase(), PW - M, top + 4.7, { align: 'right' })
          track(0)
        }

        let blockTop = top + Math.max(1, m.title.length) * 5

        // Topics: two columns of printable checkboxes.
        if (m.topics.length) {
          blockTop += 1
          const colWidth = (STEP_W - 6) / 2
          const columns = [m.topics.slice(0, m.half), m.topics.slice(m.half)]
          columns.forEach((items, ci) => {
            let rowTop = blockTop
            const cx = STEP_X + ci * (colWidth + 6)
            items.forEach((topic) => {
              const lines = wrap(topic, colWidth - 5.4, 'normal', 8.2)
              pdf.setDrawColor(CHECK[0], CHECK[1], CHECK[2])
              pdf.setLineWidth(0.25)
              pdf.rect(cx, rowTop + 1, 2.3, 2.3)
              setFont('normal', 8.2, BODY)
              lines.forEach((line, li) => pdf.text(line, cx + 4.3, rowTop + 3.2 + li * 4.2))
              rowTop += lines.length * 4.2 + 1
            })
          })
          blockTop += m.topicsHeight
        }

        if (m.desc.length) {
          blockTop += 1.4
          setFont('normal', 8.8, BODY)
          m.desc.forEach((line) => {
            pdf.text(line, STEP_X, blockTop + 3.2)
            blockTop += 4.4
          })
          blockTop += 0.8
        }

        if (m.link) {
          blockTop += 1.6
          setFont('normal', 8, ORANGE)
          pdf.textWithLink(shortLink(m.link, STEP_W - 2, 'normal', 8), STEP_X, blockTop + 3, { url: m.link })
        }

        y = top + m.height
      }

      // Close the document with a band pinned just above the folio, so the
      // CTA never ends up alone on a page of its own.
      const CTA_TOP = 246
      const measures = steps.map(measureStep)
      const FIRST_Y = y
      const CONT_Y = 40.6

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

      paginate().forEach((sheet, sheetIndex) => {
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
        newPage(null)

        let sy = y + 5.2
        setFont('bold', 15.5, INK)
        track(-0.12)
        pdf.text('Study schedule', M, sy)
        track(0)
        label(`Sequential   ·   ${spanLabel}`, PW - M, sy, {
          size: 6.6,
          color: MUTED,
          align: 'right',
          tracking: 0.6,
        })
        hrule(sy + 4.4)

        const lead = hourData
          ? `${Math.round(totalEffort)} hours of study across ${spanLabel}${pace ? `, about ${num(pace)} hours a week` : ''}. Each bar is one step, sized by its share of the work — run the table as a queue: finish a bar before the next one starts.`
          : `Each bar is one step, sized by its share of the work and laid on the plan's own clock — run the table as a queue: finish a bar before the next one starts.`

        let ty = sy + 12.2
        const leadLines = wrap(lead, CW - 1, 'normal', 8.8)
        setFont('normal', 8.8, BODY)
        leadLines.forEach((line) => {
          pdf.text(line, M, ty)
          ty += 4.6
        })

        const SCH_LABEL_X = M + 7.4
        const SCH_GRID_X = M + 62
        const SCH_W = PW - M - SCH_GRID_X
        const SCH_ROW = steps.length <= 3 ? 9.8 : steps.length <= 5 ? 8.6 : steps.length <= 8 ? 7.8 : 6.8
        const COL = SCH_W / axis.count
        const unitCaption = axis.unit === 'day' ? 'Day' : axis.per === 1 ? 'Week' : `${axis.per}-week`

        const headBaseline = ty + 3.4
        label('Step', M, headBaseline, { size: 6.2, tracking: 0.8 })
        label(unitCaption, SCH_GRID_X - 3.4, headBaseline, { size: 6.2, align: 'right', tracking: 0.8 })
        for (let k = 0; k < axis.count; k++) {
          setFont('bold', 5.9, MUTED)
          track(0.3)
          const tick = axis.unit === 'day' ? k + 1 : 1 + k * axis.per
          pdf.text(String(tick), SCH_GRID_X + COL * (k + 0.5), headBaseline, { align: 'center' })
          track(0)
        }

        const tableTop = headBaseline + 2.4
        hrule(tableTop, { color: CHECK, width: 0.3 })
        const tableBottom = tableTop + steps.length * SCH_ROW

        // Bars share the full width, so the last one lands exactly on the
        // axis end and the sequence reads as one continuous effort.
        let carry = 0
        const bars = weights.map((weight, i) => {
          const start = (carry / totalEffort) * SCH_W
          carry += weight
          const end = i === weights.length - 1 ? SCH_W : (carry / totalEffort) * SCH_W
          return { start, width: Math.max(1.6, end - start) }
        })

        steps.forEach((step, i) => {
          const top = tableTop + i * SCH_ROW
          pdf.setFillColor(TRACK[0], TRACK[1], TRACK[2])
          pdf.rect(SCH_GRID_X, top, SCH_W, SCH_ROW, 'F')
        })

        pdf.setDrawColor(GRID[0], GRID[1], GRID[2])
        pdf.setLineWidth(0.2)
        for (let k = 0; k <= axis.count; k++) {
          const x = SCH_GRID_X + COL * k
          pdf.line(x, tableTop, x, tableBottom)
        }
        // A coarse axis leaves columns too wide to read as time; half-column
        // hairlines keep the scale legible without adding tick labels.
        if (COL >= 16) {
          pdf.setDrawColor(240, 243, 249)
          for (let k = 0; k < axis.count; k++) {
            const x = SCH_GRID_X + COL * (k + 0.5)
            pdf.line(x, tableTop, x, tableBottom)
          }
        }

        steps.forEach((step, i) => {
          const top = tableTop + i * SCH_ROW
          const bar = bars[i]!
          const barTop = top + (SCH_ROW - 3.2) / 2
          pdf.setFillColor(ORANGE[0], ORANGE[1], ORANGE[2])
          if (bar.width > 3) {
            pdf.roundedRect(SCH_GRID_X + bar.start, barTop, bar.width, 3.2, 0.9, 0.9, 'F')
          } else {
            pdf.rect(SCH_GRID_X + bar.start, barTop, Math.max(1.4, bar.width), 3.2, 'F')
          }

          setFont('bold', 6.6, MUTED)
          track(0.35)
          pdf.text(String(i + 1).padStart(2, '0'), M, top + SCH_ROW / 2 + 1.1)
          track(0)

          const rowText = top + SCH_ROW / 2 + 1.2
          const span = stepSpans[i]
          const durationText = span ? planText(step.duration).toUpperCase() : ''
          setFont('bold', 6.1, MUTED)
          const durationW = span ? pdf.getTextWidth(durationText) + 4 : 0
          // The row number already carries the order, so a "Module 4 –"
          // prefix just steals width from the title.
          const rowTitle = stepTitle(step.title).replace(/^module\s+\d+\s*[-\u2013\u2014:]\s*/i, '')
          const title = fit(rowTitle, SCH_GRID_X - SCH_LABEL_X - durationW - 2, 'normal', 8.2)
          setFont('normal', 8.2, INK)
          pdf.text(title, SCH_LABEL_X, rowText)
          if (span) {
            setFont('bold', 6.1, MUTED)
            track(0.45)
            pdf.text(durationText, SCH_GRID_X - 3.4, rowText, { align: 'right' })
            track(0)
          }
        })
        hrule(tableBottom, { color: CHECK, width: 0.3 })

        // The method matters more than the chart, so it gets real sentences
        // instead of a legend: three rules, one per line.
        y = tableBottom + 11.6
        label('How to run it', M, y, { size: 6.6, color: INK, tracking: 0.8 })
        if (pace) {
          label(`${num(pace)} h a week`, PW - M, y, { size: 6.2, color: MUTED, align: 'right', tracking: 0.5 })
        }
        y += 6.6

        const rules = [
          'Block the time first. Give every bar a slot in the calendar before you start — a study hour that is scheduled is the only one that survives a busy week.',
          'Finish a bar before you touch the next one. The order is the strategy: each step assumes the one before it, so skipping ahead costs you twice.',
          'Close each bar with recall, not re-reading. Explain the step out loud from memory, then reopen only the part you could not explain.',
        ]
        rules.forEach((rule, i) => {
          setFont('bold', 7.2, ORANGE)
          track(0.4)
          pdf.text(String(i + 1).padStart(2, '0'), M, y + 3)
          track(0)
          const lines = wrap(rule, CW - 9, 'normal', 8.4)
          setFont('normal', 8.4, BODY)
          lines.forEach((line, li) => pdf.text(line, M + 9, y + 3 + li * 4.3))
          y += lines.length * 4.3 + 4
        })
      }

      // ---- notes + closing band ------------------------------------------
      // The closing band is pinned to the foot of the last page, so a step
      // taller than the page still only costs one page.
      if (y > CTA_TOP - 2) newPage(null)

      // Ruled writing space fills whichever page ends with room to spare, so
      // a short plan never reads as a stranded half-empty sheet. It needs
      // 50 mm: two stray lines read as a mistake, not as a feature.
      const drawNotes = (from: number, bottom: number) => {
        label('Notes', M, from + 8.4, { size: 6.4, tracking: 0.75 })
        const top = from + 15.5
        const count = Math.min(10, Math.max(4, Math.round((bottom - top) / 13)))
        const step = (bottom - top) / Math.max(1, count - 1)
        for (let i = 0; i < count; i++) hrule(top + step * i, { width: 0.2 })
      }

      if (hasSchedule && 262 - roadmapEndY > CTA_TOP - 14 - y + 8 && 262 - roadmapEndY >= 60) {
        // The roadmap page has more room than the schedule page: put the
        // writing space there instead of leaving a hole.
        pdf.setPage(roadmapEndPage)
        drawNotes(roadmapEndY + 9.6, 262)
        pdf.setPage(pdf.getNumberOfPages())
      } else if (CTA_TOP - 14 - y >= 50) {
        drawNotes(y + 9.6, CTA_TOP - 12)
      }

      const CTA_H = 26
      pdf.setFillColor(255, 247, 240)
      pdf.roundedRect(M, CTA_TOP, CW, CTA_H, 2, 2, 'F')
      label('Start the course', M + 6.4, CTA_TOP + 7.8, { size: 6.8, color: ORANGE, tracking: 0.9 })
      if (course.url) {
        const display = planText(course.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))
        setFont('bold', 9.8, INK)
        pdf.textWithLink(fit(display, CW - 13, 'bold', 9.8), M + 6.4, CTA_TOP + 14.4, { url: course.url })
      }
      setFont('normal', 7.4, MUTED)
      pdf.text(
        `Generated by AI Hunt · ${SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '')}`,
        M + 6.4,
        CTA_TOP + 20.8
      )

      // ---- folios --------------------------------------------------------
      const total = pdf.getNumberOfPages()
      for (let p = 1; p <= total; p++) {
        pdf.setPage(p)
        hrule(FOLIO)
        setFont('bold', 6.3, MUTED)
        track(0.95)
        pdf.text('AI HUNT', M, FOLIO + 5)
        track(0.35)
        setFont('normal', 6.3, MUTED)
        pdf.text('·   ROADMAP PLAN', M + 14.6, FOLIO + 5)
        track(0.55)
        pdf.text(
          `${String(p).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
          PW - M,
          FOLIO + 5,
          { align: 'right' }
        )
        track(0)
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
