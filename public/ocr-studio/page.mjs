// Page image in, structured page out. Port of the parts of ketab_ocr/book/analyze.py that run in the browser
// (https://github.com/iw4p/ketab-ocr, Apache-2.0): line finder -> reader (+ English reader) -> rules (+ optional
// layout-region hints) -> footnote separator rule, watermarks, code blocks, page numbers -> couplets -> tables.
import * as P from './imgproc.mjs'
import { detectLines } from './detector.mjs'
import { recognize } from './reader.mjs'
import { Role, layout, splitSpread, applySeparatorRule, lineHeight, isVerse, spanningLines, columns as columnsOf, rows as rowsOf } from './layout.mjs'

const CODE_LINE = /^[\x20-\x7e“”’‘]*[=()[\]{}:;#"'][\x20-\x7e“”’‘]*$/
const STATEMENT = /^[\x20-\x7e“”’‘]*(\w\s*[-+*/%]?=\s*\S|^\s*(import|from|def|class|return|#include|public|private)\b|;\s*$)[\x20-\x7e“”’‘]*$/
const DIGITS = '[0-9۰-۹٠-٩]+'
const PAGE_OF = new RegExp(`^[\\s\\-–—]*(?:(?:صفحه|page)\\s*${DIGITS}(?:\\s*(?:از|of|/)\\s*${DIGITS})?|${DIGITS}\\s*(?:از|of)\\s*${DIGITS})[\\s\\-–—]*$`, 'iu')
const BARE_NUMBER = new RegExp(`^[\\s\\-–—]*${DIGITS}[\\s\\-–—]*$`, 'u')
const WATERMARK_INK = [205, 235]
export const REGION_ROLE = {
  text: Role.BODY, list_item: Role.BODY, formula: Role.BODY, code: Role.CODE, section_header: Role.HEADING, title: Role.HEADING,
  page_header: Role.HEADER, page_footer: Role.PAGE_NUMBER, footnote: Role.FOOTNOTE, caption: Role.CAPTION, table: Role.TABLE,
  picture: Role.FIGURE_TEXT,
}
const ASSET_MIN_SCORE = 0.5

/** The line with a margin (0.3 line heights left/right, 0.1 above/below), padded with paper (upstream line_crop). */
export function lineCrop(gray, b) {
  const h = Math.max(4, b[3] - b[1])
  const want = [P.cvRound(b[0] - 0.3 * h), P.cvRound(b[1] - 0.1 * h), P.cvRound(b[2] + 0.3 * h), P.cvRound(b[3] + 0.1 * h)]
  const x0 = Math.max(0, want[0]), y0 = Math.max(0, want[1]), x1 = Math.min(gray.width, want[2]), y1 = Math.min(gray.height, want[3])
  let c = P.crop(gray, x0, y0, x1, y1)
  const pad = [y0 - want[1], want[3] - y1, x0 - want[0], want[2] - x1]
  if (c.data.length && pad.some((p) => p > 0)) {
    const paper = Math.trunc(P.percentiles(c.data, [90])[0])
    c = P.padConstant(c, Math.max(0, pad[0]), Math.max(0, pad[1]), Math.max(0, pad[2]), Math.max(0, pad[3]), paper)
  }
  return c
}

const contains = (outer, b) => { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; return outer[0] <= cx && cx <= outer[2] && outer[1] <= cy && cy <= outer[3] }
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1])
const iou = (a, b) => { const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])); const i = w * h, u = area(a) + area(b) - i; return u > 0 ? i / u : 0 }

function hint(box, regions) {
  const hits = regions.filter((r) => contains(r.box, box))
  if (!hits.length) return Role.BODY
  return REGION_ROLE[hits.reduce((m, r) => (area(r.box) < area(m.box) ? r : m)).label] ?? Role.OTHER
}

function dropWatermarks(roles, boxes, gray) {
  const ink = boxes.map((b) => {
    const x0 = Math.trunc(b[0]), y0 = Math.trunc(b[1]), x1 = Math.trunc(b[2]), y1 = Math.trunc(b[3])
    if (!(y1 > y0 && x1 > x0)) return 255
    return P.percentiles(P.crop(gray, x0, y0, x1, y1).data, [3])[0]
  })
  if (Math.min(...ink) >= 150) return roles
  const [lo, hi] = WATERMARK_INK
  return roles.map((r, i) => (lo < ink[i] && ink[i] < hi ? Role.OTHER : r))
}

function extendCode(roles, boxes, texts) {
  const h = lineHeight(boxes)
  const stacked = (i, j) => { const b = boxes[i], c = boxes[j]; return Math.min(b[2], c[2]) - Math.max(b[0], c[0]) > 0 && Math.max(b[1] - c[3], c[1] - b[3]) < 0.8 * h }
  const statements = roles.map((r, i) => i).filter((i) => [Role.BODY, Role.FOOTNOTE, Role.CAPTION].includes(roles[i]) && STATEMENT.test(texts[i] || ''))
  for (const i of statements) if (statements.some((j) => j !== i && stacked(i, j))) roles[i] = Role.CODE
  let grew = true
  while (grew) {
    grew = false
    const code = roles.map((r, i) => i).filter((i) => roles[i] === Role.CODE)
    roles.forEach((r, i) => {
      if ([Role.CODE, Role.HEADING, Role.PAGE_NUMBER, Role.HEADER].includes(r) || !CODE_LINE.test(texts[i] || '')) return
      if (code.some((j) => stacked(i, j))) { roles[i] = Role.CODE; grew = true }
    })
  }
}

/** Lines inside a table -> rows x columns of cell text, right to left (upstream table_cells fallback). */
export function tableCells(boxes, texts) {
  if (!boxes.length) return []
  const hm = P.median(boxes.map((b) => b[3] - b[1]))
  const x0 = Math.min(...boxes.map((b) => b[0])), x1 = Math.max(...boxes.map((b) => b[2]))
  const cover = new Int32Array(Math.trunc(x1 - x0) + 2)
  for (const b of boxes) for (let x = Math.trunc(b[0] - x0); x <= Math.trunc(b[2] - x0) && x < cover.length; x++) cover[x]++
  const cuts = []
  let run = 0
  cover.forEach((c, x) => { if (c === 0) { run++; return } if (run > 0.6 * hm) cuts.push(x0 + x - run / 2); run = 0 })
  const edges = [x0 - 1, ...cuts, x1 + 1]
  const column = (b) => { const cx = (b[0] + b[2]) / 2; let k = 0; for (let j = 0; j < edges.length - 1; j++) if (edges[j] <= cx && cx <= edges[j + 1]) { k = j; break } return Math.max(0, Math.min(edges.length - 2, k)) }
  const rowsOut = []
  for (const i of boxes.map((_, i) => i).sort((a, b) => (boxes[a][1] + boxes[a][3]) - (boxes[b][1] + boxes[b][3]))) {
    const cy = (boxes[i][1] + boxes[i][3]) / 2, col = column(boxes[i]), last = rowsOut[rowsOut.length - 1]
    if (last && cy - last.cy < 0.7 * hm && last.ids.every((j) => column(boxes[j]) !== col)) last.ids.push(i)
    else rowsOut.push({ cy, ids: [i] })
  }
  return rowsOut.map((row) => {
    const cells = new Array(edges.length - 1).fill('')
    for (const i of [...row.ids].sort((a, b) => boxes[a][1] - boxes[b][1])) { const c = column(boxes[i]); cells[c] = `${cells[c]} ${texts[i]}`.trim() }
    return cells.reverse()
  })
}

/**
 * Analyse one gray page. `models`: { runLines(data, dims), reader: {alphabet, lineHeight, run}, english?: {read(gray)},
 * couplets?: {pairs(...)}, layout?: {detect(gray)} }. Returns the page in the same shape as upstream Page.to_dict().
 */
export async function analyzePage(gray, models, { signal, onProgress } = {}) {
  const { width, height } = gray
  onProgress?.({ stage: 'lines' })
  const boxes = await detectLines(gray, models.runLines)
  signal?.throwIfAborted?.()
  let regions = []
  if (models.layout) { onProgress?.({ stage: 'regions' }); regions = await models.layout.detect(gray); signal?.throwIfAborted?.() }
  onProgress?.({ stage: 'read', total: boxes.length })
  const crops = boxes.map((b) => lineCrop(gray, b))
  const reads = crops.length ? await recognize(crops, models.reader, { split: false, signal }) : []
  const texts = reads.map((r) => r.text), visuals = reads.map((r) => r.visual), readers = reads.map(() => 'ketab')
  const confidence = reads.map((r) => r.confidence)
  if (models.english) {
    for (let i = 0; i < reads.length; i++) {
      if (!looksEnglish(reads[i].visual)) continue
      const e = await models.english.read(crops[i])
      if (e.text && e.confidence > reads[i].confidence) { texts[i] = visuals[i] = e.text; readers[i] = 'english'; confidence[i] = e.confidence }
    }
  }
  signal?.throwIfAborted?.()
  // layout (structure() upstream)
  const kept = regions.filter((r) => r.score >= 0) // the region filter for text pictures needs the asset pass below
  const hints = models.layout ? new Map(boxes.map((b, i) => [i, hint(b, kept)])) : null
  const figures = kept.filter((r) => r.label === 'picture' && r.score >= ASSET_MIN_SCORE).map((r) => r.box)
  const base = layout(boxes, texts, width, height, hints, figures)
  let roles = boxes.map((_, i) => base.roles.get(i) ?? Role.BODY)
  if (boxes.length) {
    const assetBoxes = kept.filter((r) => (r.label === 'table' || r.label === 'picture') && r.score >= ASSET_MIN_SCORE).map((r) => r.box)
    for (const ids of splitSpread(boxes, width, height) || [boxes.map((_, i) => i)]) {
      const found = applySeparatorRule(new Map(ids.map((i, k) => [k, roles[i]])), ids.map((i) => boxes[i]), gray, assetBoxes)
      ids.forEach((i, k) => { roles[i] = found.get(k) })
    }
    roles = dropWatermarks(roles, boxes, gray)
    extendCode(roles, boxes, texts)
  }
  let pairs = base.pairs
  if (models.couplets && boxes.length >= 2) {
    const found = await models.couplets.pairs(boxes, texts, width, height, kept, base)
    const inEntry = new Set(base.entries.flat())
    const never = new Set([Role.CODE, Role.TABLE, Role.FIGURE_TEXT, Role.PAGE_NUMBER])
    const candidate = found.filter((p) => !p.some((i) => never.has(roles[i]) || inEntry.has(i)))
    pairs = isVerse(candidate, texts) === false ? [] : candidate
  }
  for (const [a, b] of pairs) roles[a] = roles[b] = Role.POETRY
  roles = roles.map((r, i) => (PAGE_OF.test(texts[i] || '') ? Role.PAGE_NUMBER : r))
  const lines = boxes.map((b, i) => ({
    box: b.map((v) => P.cvRound(v)), text: texts[i], visual: visuals[i], role: roles[i], start: base.starts.has(i),
    reader: readers[i], confidence: confidence[i],
  }))
  // tables: from the layout regions, cells from text positions (the table-structure model does not load in ORT Web)
  const assets = []
  for (const r of kept.filter((r) => ['picture', 'table', 'formula', 'ornament'].includes(r.label) && r.score >= ASSET_MIN_SCORE).sort((a, b) => b.score - a.score)) {
    if (assets.some((a) => iou(a.box, r.box) > 0.6)) continue
    const a = { label: r.label, box: r.box.map((v) => Math.trunc(v)), score: Math.round(r.score * 1000) / 1000, cells: [], caption_lines: [] }
    if (r.label === 'table') {
      const inside = boxes.map((b, i) => i).filter((i) => contains(a.box, boxes[i]))
      a.cells = tableCells(inside.map((i) => boxes[i]), inside.map((i) => texts[i]))
    }
    assets.push(a)
  }
  assets.sort((a, b) => a.box[1] - b.box[1])
  linkCaptions(assets, lines, height)
  const order = base.order
  // column of each in-flow line (0 = rightmost), for display
  const flowing = lines.map((l, i) => i).filter((i) => [Role.BODY, Role.HEADING, Role.POETRY, Role.CAPTION, Role.CODE].includes(lines[i].role))
  const allBoxes = lines.map((l) => l.box), hmAll = lineHeight(allBoxes) || 1
  const across = models.layout ? new Set() : spanningLines(flowing, allBoxes, hmAll)
  const cols = columnsOf(flowing.filter((i) => !across.has(i)), allBoxes, hmAll).filter((c) => c.length >= 2)
  lines.forEach((l) => { l.column = -1 })
  cols.forEach((c, k) => { for (const i of c) lines[i].column = k })
  return {
    width, height, lines, order, pairs, entries: base.entries, assets, spread: base.spread,
    columns: Math.max(cols.length, lines.length ? 1 : 0),
  }
}

export function looksEnglish(text) {
  const latin = (text.match(/[A-Za-z]/g) || []).length, persian = (text.match(/[ء-يپچژکگی]/gu) || []).length
  return latin >= 3 && latin >= 0.7 * (latin + persian) && !/[ء-يپچژکگی]{3}/u.test(text)
}

function linkCaptions(assets, lines, height) {
  let captions = lines.map((l, i) => i).filter((i) => lines[i].role === Role.CAPTION && !BARE_NUMBER.test(lines[i].text || ''))
  for (const label of [...new Set(assets.map((a) => a.label))].filter((l) => l !== 'ornament').sort()) {
    const targets = assets.map((a, k) => k).filter((k) => assets[k].label === label)
    let links = captionLinks(captions, targets, assets, lines, height, 'near')
    if (targets.length >= 2) {
      const below = captionLinks(captions, targets, assets, lines, height, 'below'), above = captionLinks(captions, targets, assets, lines, height, 'above')
      if (below.size !== above.size) links = below.size >= above.size ? below : above
    }
    for (const [i, k] of links) assets[k].caption_lines.push(i)
    captions = captions.filter((i) => !links.has(i))
  }
  for (const a of assets) a.caption_lines.sort((p, q) => lines[p].box[1] - lines[q].box[1])
}

function captionLinks(captions, targets, assets, lines, height, side) {
  const out = new Map(), slack = 0.01 * height
  for (const i of captions) {
    const b = lines[i].box
    let best = null
    for (const k of targets) {
      const a = assets[k].box, under = b[1] - a[3], over = a[1] - b[3]
      const gap = side === 'below' ? under : side === 'above' ? over : Math.min(Math.abs(under), Math.abs(over))
      const overlap = Math.min(b[2], a[2]) - Math.max(b[0], a[0])
      if (overlap > 0 && -slack < gap && gap < 0.12 * height && (!best || gap < best[0])) best = [gap, k]
    }
    if (best) out.set(i, best[1])
  }
  return out
}

export { rowsOf as rows }

/**
 * Page orientation from the models: lines taller than wide mean a quarter turn; between two opposite orientations
 * the one the reader is surer of wins (mean confidence over the longest lines). Returns 0, 90, 180 or 270: the
 * clockwise rotation that makes the page upright.
 */
export async function detectOrientation(gray, models, { sample = 6 } = {}) {
  const boxes = await detectLines(gray, models.runLines)
  if (!boxes.length) return 0
  const tall = boxes.filter((b) => b[3] - b[1] > 1.5 * (b[2] - b[0])).length
  const candidates = tall > boxes.length / 2 ? [90, 270] : [0, 180]
  let best = candidates[0], bestScore = -1
  for (const deg of candidates) {
    const g = P.rotate(gray, deg)
    const found = deg === candidates[0] && deg === 0 ? boxes : await detectLines(g, models.runLines)
    const longest = [...found].sort((a, b) => (b[2] - b[0]) - (a[2] - a[0])).slice(0, sample)
    if (!longest.length) continue
    const reads = await recognize(longest.map((b) => lineCrop(g, b)), models.reader, { split: false })
    const score = reads.reduce((s, r) => s + r.confidence, 0) / reads.length
    if (score > bestScore) { bestScore = score; best = deg }
  }
  return best
}
