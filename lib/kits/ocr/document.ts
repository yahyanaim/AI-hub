// OCR Studio document model: analysed pages (Ketab OCR's Page shape) -> ordered blocks -> text formats.
// The block rules follow ketab_ocr/book/render.py (https://github.com/iw4p/ketab-ocr, Apache-2.0): running headers,
// page numbers, watermarks and text inside pictures stay out of the text; table lines become the table; couplet
// halves are read right half first; footnotes follow the page's text.

export type OcrRole =
  | 'body' | 'heading' | 'header' | 'pagenum' | 'footnote' | 'poetry' | 'caption' | 'table' | 'figure_text' | 'code' | 'other'
export type Box = [number, number, number, number]
export type OcrLine = {
  box: Box
  text: string
  visual: string
  role: OcrRole
  start: boolean
  reader: 'ketab' | 'english' | 'pdf-text'
  /** Mean per-letter probability from the model (not measured accuracy); null for embedded PDF text. */
  confidence: number | null
}
export type OcrAsset = { label: string; box: Box; score: number; cells: string[][]; caption_lines: number[] }
export type OcrPage = {
  page: number
  width: number
  height: number
  lines: OcrLine[]
  order: number[]
  pairs: [number, number][]
  entries: [number, number][]
  assets: OcrAsset[]
  columns: number
  elapsed: number
  source: 'ocr' | 'pdf-text'
  rotation: 0 | 90 | 180 | 270
  /** Rendered pixels per PDF point (PDF input), or 1 for images. */
  scale: number
}

export const OUT_OF_FLOW: ReadonlySet<OcrRole> = new Set(['header', 'pagenum', 'figure_text', 'other', 'table'])
export const ROLE_LABELS: Record<OcrRole, string> = {
  body: 'Body', heading: 'Heading', header: 'Running header', pagenum: 'Page number', footnote: 'Footnote', poetry: 'Verse',
  caption: 'Caption', table: 'Table', figure_text: 'Figure text', code: 'Code', other: 'Other',
}

export type Block =
  | { kind: 'heading'; text: string; page: number; lines: number[] }
  | { kind: 'paragraph'; text: string; page: number; lines: number[] }
  | { kind: 'footnote'; text: string; page: number; lines: number[] }
  | { kind: 'caption'; text: string; page: number; lines: number[] }
  | { kind: 'code'; text: string; page: number; lines: number[] }
  | { kind: 'verse'; right: string; left: string; page: number; lines: number[] }
  | { kind: 'table'; rows: string[][]; page: number; lines: number[] }
  | { kind: 'page-break'; page: number; lines: number[] }

/** Lines in reading order (every line once: lines the order leaves out are appended top to bottom). */
export function readingOrder(page: OcrPage): number[] {
  const seen = new Set<number>(), out: number[] = []
  for (const i of page.order) if (i >= 0 && i < page.lines.length && !seen.has(i)) { seen.add(i); out.push(i) }
  const rest = page.lines.map((_, i) => i).filter((i) => !seen.has(i))
  rest.sort((a, b) => page.lines[a]!.box[1] - page.lines[b]!.box[1])
  return [...out, ...rest]
}

const joinLine = (a: string, b: string) => {
  if (!a) return b
  if (a.endsWith('-') && /[A-Za-z]$/.test(a.slice(0, -1))) return a.slice(0, -1) + b // a hyphenated Latin word
  return a + ' ' + b
}

/** Ordered blocks of one page. */
export function pageBlocks(page: OcrPage, { includeHidden = false } = {}): Block[] {
  const blocks: Block[] = []
  const partner = new Map<number, number>()
  for (const [a, b] of page.pairs) partner.set(a, b)
  const leftHalves = new Set(page.pairs.map(([, b]) => b))
  const tableLines = new Set<number>()
  for (const a of page.assets) if (a.label === 'table') page.lines.forEach((l, i) => { if (l.role === 'table' && inside(a.box, l.box)) tableLines.add(i) })
  const captionLines = new Set(page.assets.flatMap((a) => a.caption_lines))
  const tables = page.assets.filter((a) => a.label === 'table' && a.cells.length)
  const placedTables = new Set<number>()
  let current: Block | null = null
  const flush = () => { if (current) blocks.push(current); current = null }
  for (const i of readingOrder(page)) {
    const line = page.lines[i]!
    const text = line.text.trim()
    // tables go where their first line would be
    tables.forEach((t, k) => {
      if (!placedTables.has(k) && line.box[1] >= t.box[1] - 2) {
        placedTables.add(k); flush()
        blocks.push({ kind: 'table', rows: t.cells, page: page.page, lines: [] })
      }
    })
    if (tableLines.has(i) || leftHalves.has(i)) continue
    if (!includeHidden && OUT_OF_FLOW.has(line.role) && line.role !== 'table') continue
    if (line.role === 'table' && !includeHidden && tables.length) continue
    if (!text) continue
    if (line.role === 'poetry' && partner.has(i)) {
      flush()
      const j = partner.get(i)!
      blocks.push({ kind: 'verse', right: text, left: page.lines[j]!.text.trim(), page: page.page, lines: [i, j] })
      continue
    }
    const kind: Block['kind'] = line.role === 'heading' ? 'heading' : line.role === 'footnote' ? 'footnote'
      : line.role === 'caption' || captionLines.has(i) ? 'caption' : line.role === 'code' ? 'code' : 'paragraph'
    if (current && current.kind === kind && !line.start && 'text' in current) {
      current.text = kind === 'code' ? current.text + '\n' + text : joinLine(current.text, text)
      current.lines.push(i)
    } else {
      flush()
      current = { kind, text, page: page.page, lines: [i] } as Block
    }
  }
  flush()
  tables.forEach((t, k) => { if (!placedTables.has(k)) blocks.push({ kind: 'table', rows: t.cells, page: page.page, lines: [] }) })
  // footnotes after the page's text (upstream renders them after the paragraph they interrupt; at page level here)
  return [...blocks.filter((b) => b.kind !== 'footnote'), ...blocks.filter((b) => b.kind === 'footnote')]
}

function inside(outer: Box, b: Box) {
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2
  return outer[0] <= cx && cx <= outer[2] && outer[1] <= cy && cy <= outer[3]
}

export function documentBlocks(pages: OcrPage[]): Block[] {
  const out: Block[] = []
  pages.forEach((p, k) => { if (k) out.push({ kind: 'page-break', page: p.page, lines: [] }); out.push(...pageBlocks(p)) })
  return out
}

/** Plain text: every line of each page in reading order (out-of-flow lines included), pages separated by a blank line. */
export function plainText(pages: OcrPage[], { flowOnly = false } = {}): string {
  return pages
    .map((p) => readingOrder(p).filter((i) => !flowOnly || !OUT_OF_FLOW.has(p.lines[i]!.role)).map((i) => p.lines[i]!.text).filter(Boolean).join('\n'))
    .join('\n\n')
}

const mdEscape = (t: string) => t.replace(/([\\`*_[\]#|<>])/g, '\\$1')
export function markdown(pages: OcrPage[], title?: string): string {
  const parts: string[] = []
  if (title) parts.push('# ' + mdEscape(title))
  for (const b of documentBlocks(pages)) {
    if (b.kind === 'page-break') parts.push('---')
    else if (b.kind === 'heading') parts.push('## ' + mdEscape(b.text))
    else if (b.kind === 'paragraph') parts.push(mdEscape(b.text))
    else if (b.kind === 'caption') parts.push('*' + mdEscape(b.text) + '*')
    else if (b.kind === 'footnote') parts.push('> ' + mdEscape(b.text))
    else if (b.kind === 'code') parts.push('```\n' + b.text.replace(/```/g, '``​`') + '\n```')
    else if (b.kind === 'verse') parts.push(mdEscape(b.right) + ' ⁂ ' + mdEscape(b.left))
    else if (b.kind === 'table' && b.rows.length) {
      const n = Math.max(...b.rows.map((r) => r.length)), row = (r: string[]) => '| ' + Array.from({ length: n }, (_, k) => mdEscape(r[k] ?? '').replace(/\n/g, ' ')).join(' | ') + ' |'
      parts.push([row(b.rows[0]!), '|' + ' --- |'.repeat(n), ...b.rows.slice(1).map(row)].join('\n'))
    }
  }
  return parts.join('\n\n') + '\n'
}

export const escapeHtml = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export const BOOK_CSS =
  'body{direction:rtl;font-family:"Vazirmatn","Noto Naskh Arabic","Amiri","Iranian Sans",serif;line-height:1.9;max-width:48em;margin:2em auto;padding:0 1em}' +
  '.beyt{display:flex;justify-content:space-between;gap:2em;margin:.2em 2em}.beyt span{width:45%;text-align:center}' +
  'aside.fn{font-size:.85em;border-top:1px solid #999;margin-top:1em;padding-top:.3em}figcaption,.caption{text-align:center;font-size:.9em;color:#555}' +
  'table{border-collapse:collapse;margin:1em auto}td{border:1px solid #888;padding:.2em .5em}' +
  'pre{direction:ltr;text-align:left;background:#f4f4f4;padding:.5em;white-space:pre-wrap}hr.page{border:0;border-top:1px dashed #bbb;margin:2em 0}'

/** XHTML body fragment of the blocks; every piece of text is escaped. */
export function blocksHtml(blocks: Block[]): string {
  return blocks.map((b) => {
    switch (b.kind) {
      case 'page-break': return '<hr class="page"/>'
      case 'heading': return `<h2 dir="auto">${escapeHtml(b.text)}</h2>`
      case 'paragraph': return `<p dir="auto">${escapeHtml(b.text)}</p>`
      case 'caption': return `<p class="caption" dir="auto">${escapeHtml(b.text)}</p>`
      case 'footnote': return `<aside class="fn" dir="auto">${escapeHtml(b.text)}</aside>`
      case 'code': return `<pre dir="ltr">${escapeHtml(b.text)}</pre>`
      case 'verse': return `<div class="beyt"><span dir="auto">${escapeHtml(b.right)}</span><span dir="auto">${escapeHtml(b.left)}</span></div>`
      case 'table': return `<table dir="rtl"><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td dir="auto">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    }
  }).join('\n')
}

export function htmlDocument(pages: OcrPage[], title: string, lang = 'fa'): string {
  return `<!DOCTYPE html>\n<html lang="${escapeHtml(lang)}" dir="rtl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"/>` +
    `<title>${escapeHtml(title)}</title><style>${BOOK_CSS}</style></head><body>\n<h1 dir="auto">${escapeHtml(title)}</h1>\n${blocksHtml(documentBlocks(pages))}\n</body></html>\n`
}

/** JSON export: every page in upstream Ketab OCR's page shape plus OCR Studio fields. */
export function jsonDocument(pages: OcrPage[], meta: Record<string, unknown>): string {
  return JSON.stringify({
    generator: 'AIHubTools OCR Studio (Ketab OCR models, browser port)',
    ...meta,
    pages: pages.map((p) => ({ ...p, reading_order_text: readingOrder(p).map((i) => p.lines[i]!.text) })),
  }, null, 2)
}

/**
 * Ketab's reader writes Persian letter forms (ک, ی) and Persian digits. For Arabic documents they can be shown as
 * Arabic kaf, yeh and Arabic-Indic digits. The model does not tell final yeh from alif maqsura (ى): every ی becomes ي.
 */
export function arabicLetterForms(text: string): string {
  return text.replace(/\u06a9/g, '\u0643').replace(/\u06cc/g, '\u064a').replace(/[\u06f0-\u06f9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x6f0 + 0x660))
}
