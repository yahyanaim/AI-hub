// Page layout rules on top of the found lines: split two-page spreads, give each line a role, order the lines, mark
// paragraph starts, couplets and contents rows; the footnote separator rule.
// Port of ketab_ocr/book/rules.py and footnotes.py from https://github.com/iw4p/ketab-ocr (Apache-2.0).
// Right-to-left throughout: columns right to left, a spread's right page first, a couplet's right half first.
import { median, percentileFloat } from './imgproc.mjs'

export const Role = {
  BODY: 'body', HEADING: 'heading', HEADER: 'header', PAGE_NUMBER: 'pagenum', FOOTNOTE: 'footnote', POETRY: 'poetry',
  CAPTION: 'caption', TABLE: 'table', FIGURE_TEXT: 'figure_text', CODE: 'code', OTHER: 'other',
}
export const OUT_OF_FLOW = new Set([Role.HEADER, Role.PAGE_NUMBER, Role.FIGURE_TEXT, Role.OTHER, Role.TABLE])
const HINTED = new Set([Role.HEADING, Role.HEADER, Role.FOOTNOTE, Role.CAPTION, Role.TABLE, Role.FIGURE_TEXT, Role.CODE])
const FLOWING = new Set([Role.BODY, Role.HEADING, Role.POETRY, Role.CAPTION, Role.CODE])
const DIGITS_ONLY = /^[\s\-–—()[\]۰-۹٠-٩0-9.:/]+$/u
const LEADER_NUMBER = /^[\s.…·ـ_-]*[0-9۰-۹٠-٩]{1,4}[\s.…·ـ_-]*$/u
const LEADER = /^[\s.…·ـ_-]*$/u
const PERSIAN_LETTER = /[ء-يپچژکگیۀ]/gu
const FOLD = { 'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ة': 'ه', 'ۀ': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا' }
const fold = (t) => [...t].map((c) => FOLD[c] ?? c).join('')

/** Typical text height: median height of line-shaped boxes (>= 3x wider than tall), else of all boxes. */
export function lineHeight(boxes) {
  if (!boxes.length) return 0
  const long = boxes.filter((b) => b[2] - b[0] > 3 * (b[3] - b[1])).map((b) => b[3] - b[1])
  return median(long.length ? long : boxes.map((b) => b[3] - b[1]))
}

export function layout(boxes, texts, width, height, hints = null, figures = []) {
  const out = { order: [], roles: new Map(), starts: new Set(), pairs: [], entries: [], spread: false }
  if (!boxes.length) return out
  const hm = lineHeight(boxes), spread = splitSpread(boxes, width, height)
  out.spread = spread !== null
  for (const ids of spread || [boxes.map((_, i) => i)]) {
    const part = page(ids, boxes, texts, hm, hints, figures)
    out.order.push(...part.order)
    for (const [k, v] of part.roles) out.roles.set(k, v)
    for (const s of part.starts) out.starts.add(s)
    out.pairs.push(...part.pairs)
    out.entries.push(...part.entries)
  }
  return out
}

/** A landscape scan of two pages: (right page ids, left page ids), or null. */
export function splitSpread(boxes, width, height) {
  if (width < 1.1 * height || boxes.length < 6) return null
  const cover = new Int32Array(Math.trunc(width) + 1)
  const cy = boxes.map((b) => (b[1] + b[3]) / 2)
  const yLo = percentileFloat(cy, 5), yHi = percentileFloat(cy, 95)
  boxes.forEach((b, k) => {
    if (b[2] - b[0] < 0.6 * width && yLo <= cy[k] && cy[k] <= yHi)
      for (let x = Math.trunc(b[0]); x <= Math.trunc(b[2]) && x < cover.length; x++) cover[x]++
  })
  const allowed = Math.max(1, Math.trunc(0.04 * boxes.length))
  let bestRun = 0, gutter = null, run = 0
  for (let x = Math.trunc(0.35 * width); x < Math.trunc(0.65 * width); x++) {
    run = cover[x] <= allowed ? run + 1 : 0
    if (run > bestRun) { bestRun = run; gutter = x - Math.floor(run / 2) }
  }
  if (gutter === null || bestRun < 0.01 * width) return null
  const right = [], left = []
  boxes.forEach((b, i) => ((b[0] + b[2]) / 2 >= gutter ? right : left).push(i))
  return [right, left]
}

function ending(text, n) {
  const letters = (fold(text || '').match(PERSIAN_LETTER) || []).join('')
  return [...letters].length >= n ? [...letters].slice(-n).join('') : null
}

export function isVerse(pairs, texts) {
  const both = pairs.map(([a, b]) => [ending(texts[a], 1), ending(texts[b], 1)]).filter(([x, y]) => x && y)
  if (both.length < 3) return null
  if (both.filter(([x, y]) => x === y).length >= 0.5 * both.length) return true
  const ends = pairs.map(([, b]) => ending(texts[b], 2)).filter(Boolean)
  if (ends.length < 4) return false
  const counts = new Map()
  for (const e of ends) counts.set(e, (counts.get(e) || 0) + 1)
  return Math.max(...counts.values()) >= 0.6 * ends.length
}

/** Lines grouped into rows (centres within half a line height), top to bottom. */
export function rows(ids, boxes, hm) {
  const out = []
  const cy = (i) => (boxes[i][1] + boxes[i][3]) / 2
  for (const i of [...ids].sort((a, b) => cy(a) - cy(b))) {
    if (out.length && Math.abs(cy(i) - out[out.length - 1][0]) < 0.5 * hm) out[out.length - 1][1].push(i)
    else out.push([cy(i), [i]])
  }
  return out.map(([, m]) => m)
}

/** Lines grouped into columns by horizontal overlap, right to left. */
export function columns(ids, boxes, hm) {
  const groups = []
  for (const i of [...ids].sort((a, b) => boxes[a][0] - boxes[b][0])) {
    const g = groups[groups.length - 1]
    if (g && boxes[i][0] <= g.x1 - 0.4 * hm) { g.ids.push(i); g.x1 = Math.max(g.x1, boxes[i][2]) }
    else groups.push({ x1: boxes[i][2], ids: [i] })
  }
  return groups.sort((a, b) => b.x1 - a.x1).map((g) => g.ids)
}

function coupletRows(ids, boxes, hm) {
  const candidates = []
  for (const row of rows(ids, boxes, hm)) {
    if (row.length !== 2) continue
    const [a, b] = [...row].sort((p, q) => boxes[q][2] - boxes[p][2])
    if (boxes[a][0] - boxes[b][2] > 0.8 * hm) candidates.push([a, b, (boxes[a][0] + boxes[b][2]) / 2])
  }
  if (candidates.length < 2) return []
  const mid = median(candidates.map((c) => c[2]))
  const span = Math.max(...candidates.map(([a]) => boxes[a][2])) - Math.min(...candidates.map(([, b]) => boxes[b][0]))
  return candidates.filter(([, , g]) => Math.abs(g - mid) < 0.08 * span).map(([a, b]) => [a, b])
}

export function contentsRows(ids, boxes, texts, hm) {
  const found = []
  for (let row of rows(ids, boxes, hm)) {
    row = [...row].sort((a, b) => boxes[b][2] - boxes[a][2]).filter((i) => !LEADER.test(texts[i] || ''))
    if (row.length === 2) {
      const [title, number] = row
      if (LEADER_NUMBER.test(texts[number] || '') && ((texts[title] || '').match(PERSIAN_LETTER) || []).length >= 2) found.push([title, number])
    }
  }
  return found.length >= 3 ? found : []
}

function page(ids, boxes, texts, hm, hints, figures) {
  const out = { order: [], roles: new Map(), starts: new Set(), pairs: [], entries: [] }
  if (!ids.length) return out
  const { roles, starts } = out
  const top = Math.min(...ids.map((i) => boxes[i][1])), bottom = Math.max(...ids.map((i) => boxes[i][3]))
  const span = Math.max(1, bottom - top)
  const byY = [...ids].sort((a, b) => boxes[a][1] - boxes[b][1])
  const gaps = []
  for (let k = 1; k < byY.length; k++) { const d = boxes[byY[k]][1] - boxes[byY[k - 1]][1]; if (d > 0 && d < 3 * hm) gaps.push(d) }
  const step = median(gaps.length ? gaps : [1.5 * hm])

  out.entries = contentsRows(ids, boxes, texts, hm)
  for (const [title, number] of out.entries) { roles.set(title, Role.BODY); roles.set(number, Role.BODY); starts.add(title) }

  for (const i of ids) {
    if (roles.has(i)) continue
    const t = (texts[i] || '').trim()
    const atEdge = boxes[i][1] - top < 0.06 * span || bottom - boxes[i][3] < 0.06 * span
    if (atEdge && ((t && DIGITS_ONLY.test(t) && [...t].length <= 6) || (!t && boxes[i][2] - boxes[i][0] < 2.5 * hm))) roles.set(i, Role.PAGE_NUMBER)
  }

  byY.forEach((i, k) => {
    const hint = hints ? hints.get(i) : undefined
    if (HINTED.has(hint) && !roles.has(i)) {
      roles.set(i, hint)
      const prev = k ? byY[k - 1] : null
      const opensBlock = prev === null || roles.get(prev) !== hint || boxes[i][1] - boxes[prev][3] > 0.8 * hm
      if (hint === Role.CODE || ((hint === Role.HEADING || hint === Role.FOOTNOTE || hint === Role.CAPTION) && opensBlock)) starts.add(i)
    }
  })
  let rest = byY.filter((i) => !roles.has(i))
  if (!hints) {
    ruleHeaderAndFootnotes(rest, boxes, roles, starts, top, span, step, hm)
    rest = rest.filter((i) => !roles.has(i))
  }
  let pairs = coupletRows(rest, boxes, hm)
  if (isVerse(pairs, texts) === false) pairs = []
  for (const [a, b] of pairs) { roles.set(a, Role.POETRY); roles.set(b, Role.POETRY); starts.add(a) }
  out.pairs = pairs
  rest = rest.filter((i) => !roles.has(i))
  // Without layout regions, a title centred over two columns joins them into one (upstream groups columns by
  // horizontal overlap). Lines that cross an empty vertical gutter are kept out of the columns and read in place.
  const spanning = hints ? new Set() : spanningLines(rest, boxes, hm)
  for (const col of columns(rest.filter((i) => !spanning.has(i)), boxes, hm)) columnRoles(col, boxes, roles, starts, step, hm, figures, !hints)
  for (const i of spanning) columnRoles([i], boxes, roles, starts, step, hm, figures, !hints)
  out.order = order(ids, boxes, texts, roles, [...pairs, ...out.entries], hm)
  return out
}

/** Lines crossing the widest empty vertical gutter that has at least three lines on each side (not in upstream). */
export function spanningLines(ids, boxes, hm) {
  if (ids.length < 7) return new Set()
  const x0 = Math.min(...ids.map((i) => boxes[i][0])), x1 = Math.max(...ids.map((i) => boxes[i][2])), span = x1 - x0
  const cover = new Int32Array(Math.trunc(span) + 2)
  for (const i of ids) for (let x = Math.trunc(boxes[i][0] - x0); x <= Math.trunc(boxes[i][2] - x0) && x < cover.length; x++) cover[x]++
  const allowed = Math.max(1, Math.trunc(0.15 * ids.length))
  let best = 0, gutter = null, run = 0
  for (let x = Math.trunc(0.2 * span); x < Math.trunc(0.8 * span); x++) {
    run = cover[x] <= allowed ? run + 1 : 0
    if (run > best) { best = run; gutter = x0 + x - Math.floor(run / 2) }
  }
  if (gutter === null || best < 0.8 * hm) return new Set()
  const left = ids.filter((i) => boxes[i][2] < gutter), right = ids.filter((i) => boxes[i][0] > gutter)
  const crossing = ids.filter((i) => boxes[i][0] < gutter && boxes[i][2] > gutter)
  if (left.length < 3 || right.length < 3 || !crossing.length || crossing.length > allowed) return new Set()
  return new Set(crossing)
}

function ruleHeaderAndFootnotes(rest, boxes, roles, starts, top, span, step, hm) {
  if (rest.length > 3) {
    const first = rest[0]
    const nxt = rest.find((j) => boxes[j][1] > boxes[first][3] + 0.2 * hm)
    if (nxt !== undefined && boxes[nxt][1] - boxes[first][1] > 1.6 * step && boxes[first][1] - top < 0.08 * span)
      for (const j of rest) if (boxes[j][1] < boxes[nxt][1] - 0.3 * hm) roles.set(j, Role.HEADER)
  }
  rest = rest.filter((i) => !roles.has(i))
  if (rest.length > 4) {
    const bodyH = median(rest.map((i) => boxes[i][3] - boxes[i][1]))
    for (let k = rest.length - 1; k > 0; k--) {
      const a = rest[k - 1], b = rest[k]
      if (boxes[b][1] - boxes[a][1] > 1.35 * step) {
        const tail = rest.slice(k)
        if (tail.length <= 0.4 * rest.length && median(tail.map((i) => boxes[i][3] - boxes[i][1])) < 0.88 * bodyH) {
          for (const j of tail) roles.set(j, Role.FOOTNOTE)
          starts.add(tail[0])
        }
        break
      }
    }
  }
}

function columnRoles(col, boxes, roles, starts, step, hm, figures, rulesOnly) {
  const x0 = percentileFloat(col.map((i) => boxes[i][0]), 10), x1 = percentileFloat(col.map((i) => boxes[i][2]), 90)
  const width = Math.max(1, x1 - x0)
  const [left, right] = textEdges(col, boxes, figures, x0, x1, hm)
  const ys = [...col].sort((a, b) => boxes[a][1] - boxes[b][1])
  if (rulesOnly) {
    ys.forEach((i, k) => {
      const w = boxes[i][2] - boxes[i][0], c = (boxes[i][0] + boxes[i][2]) / 2
      const above = k ? boxes[i][1] - boxes[ys[k - 1]][1] : 9 * step
      const below = k + 1 < ys.length ? boxes[ys[k + 1]][1] - boxes[i][1] : 9 * step
      const centred = Math.abs(c - (x0 + x1) / 2) < 0.08 * width && w < 0.75 * width
      const taller = boxes[i][3] - boxes[i][1] > 1.4 * hm && w < 0.9 * width
      if ((centred && above > 1.3 * step && below > 1.3 * step) || taller) { roles.set(i, Role.HEADING); starts.add(i) }
    })
  }
  for (const i of col) if (!roles.has(i)) roles.set(i, Role.BODY)
  const body = ys.filter((i) => roles.get(i) === Role.BODY)
  for (let k = 1; k < body.length; k++) {
    const p = body[k - 1], i = body[k], d = right.get(i) - boxes[i][2]
    if ((0.8 * hm < d && d < 0.5 * width) || boxes[p][0] - left.get(p) > 2.0 * hm) starts.add(i)
  }
  if (body.length) {
    const k = ys.indexOf(body[0]), first = body[0], d = right.get(first) - boxes[first][2]
    if ((k && roles.get(ys[k - 1]) === Role.HEADING) || (0.8 * hm < d && d < 0.5 * width)) starts.add(first)
  }
}

function textEdges(col, boxes, figures, x0, x1, hm) {
  const left = new Map(col.map((i) => [i, x0])), right = new Map(col.map((i) => [i, x1]))
  for (const f of figures) {
    const beside = col.filter((i) => boxes[i][1] < f[3] && boxes[i][3] > f[1])
    const onLeft = beside.filter((i) => f[2] <= boxes[i][0] + 0.5 * hm), onRight = beside.filter((i) => f[0] >= boxes[i][2] - 0.5 * hm)
    if (onLeft.length >= 2) { const e = percentileFloat(onLeft.map((i) => boxes[i][0]), 10); for (const i of onLeft) left.set(i, Math.max(left.get(i), e)) }
    if (onRight.length >= 2) { const e = percentileFloat(onRight.map((i) => boxes[i][2]), 90); for (const i of onRight) right.set(i, Math.min(right.get(i), e)) }
  }
  return [left, right]
}

const NOTE_NUMBER = /^\W{0,2}([0-9۰-۹٠-٩]{1,3})\s*[.)\-:]|^[^.:]{1,40}\.\s*([0-9۰-۹٠-٩]{1,3})\s*:/u
export const toAsciiDigits = (s) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))

function byNoteNumber(notes, texts) {
  const groups = []
  for (const i of notes) {
    const m = NOTE_NUMBER.exec(texts[i] || '')
    if (m) groups.push([Number(toAsciiDigits(m[1] || m[2])), [i]])
    else if (groups.length) groups[groups.length - 1][1].push(i)
    else return notes
  }
  if (groups.length < 2) return notes
  return groups.map((g, k) => [g, k]).sort((a, b) => a[0][0] - b[0][0] || a[1] - b[1]).flatMap(([g]) => g[1])
}

function order(ids, boxes, texts, roles, pairs, hm) {
  const leftOf = new Map(pairs), partners = new Set(leftOf.values())
  const main = ids.filter((i) => FLOWING.has(roles.get(i)) && !partners.has(i))
  const spanning = spanningLines(main, boxes, hm)
  const flow = []
  const across = main.filter((i) => spanning.has(i)).sort((a, b) => boxes[a][1] - boxes[b][1])
  const cy = (i) => (boxes[i][1] + boxes[i][3]) / 2
  // bands between lines that span the columns; each band is read column by column, right to left
  for (let k = 0; k <= across.length; k++) {
    const top = k ? cy(across[k - 1]) : -Infinity, bottom = k < across.length ? cy(across[k]) : Infinity
    const band = main.filter((i) => !spanning.has(i) && cy(i) > top && cy(i) <= bottom)
    for (const col of columns(band, boxes, hm))
      for (const i of [...col].sort((a, b) => boxes[a][1] - boxes[b][1])) { flow.push(i); if (leftOf.has(i)) flow.push(leftOf.get(i)) }
    if (k < across.length) { flow.push(across[k]); if (leftOf.has(across[k])) flow.push(leftOf.get(across[k])) }
  }
  for (const kind of [Role.TABLE, Role.FIGURE_TEXT]) {
    const block = ids.filter((i) => roles.get(i) === kind)
    if (!block.length) continue
    const seq = rows(block, boxes, hm).flatMap((row) => [...row].sort((a, b) => boxes[b][2] - boxes[a][2]))
    const y0 = Math.min(...block.map((i) => boxes[i][1]))
    let at = flow.findIndex((i) => boxes[i][1] > y0 && roles.get(i) !== Role.CAPTION)
    if (at < 0) at = flow.length
    flow.splice(at, 0, ...seq)
  }
  const header = ids.filter((i) => roles.get(i) === Role.HEADER).sort((a, b) => boxes[a][1] - boxes[b][1] || boxes[b][2] - boxes[a][2])
  let notes = columns(ids.filter((i) => roles.get(i) === Role.FOOTNOTE), boxes, hm).flatMap((col) => [...col].sort((a, b) => boxes[a][1] - boxes[b][1]))
  notes = byNoteNumber(notes, texts)
  const numbers = ids.filter((i) => roles.get(i) === Role.PAGE_NUMBER)
  return [...header, ...flow, ...notes, ...numbers]
}

// ---- footnote separator rule (footnotes.py)
const MAX_HEIGHT = 0.92

/** Thin dark horizontal runs in the lower 60% of the page -> [[x0, x1, y]]. */
export function separatorRules(gray, minFrac = 0.08, maxFrac = 0.5) {
  const { width, height, data } = gray, out = []
  const dark = (x, y) => data[y * width + x] < 128
  let y = Math.trunc(height * 0.4)
  while (y < height - 2) {
    let sum = 0
    for (let x = 0; x < width; x++) if (dark(x, y)) sum++
    if (sum >= minFrac * width) {
      let best = [0, 0], x = 0
      while (x < width) {
        if (!dark(x, y)) { x++; continue }
        let e = x
        while (e < width && dark(e, y)) e++
        if (e - x > best[1] - best[0]) best = [x, e]
        x = e
      }
      const [x0, x1] = best
      if (minFrac * width <= x1 - x0 && x1 - x0 <= maxFrac * width) {
        let thick = 1
        const frac = (yy, a, b) => { let n = 0; for (let q = a; q < b; q++) if (dark(q, yy)) n++; return n / Math.max(1, b - a) }
        while (y + thick < height && frac(y + thick, x0, x1) > 0.8) thick++
        const band = (a, b) => { if (b <= a) return 0; let n = 0; for (let yy = a; yy < b; yy++) n += frac(yy, x0, x1); return n / (b - a) }
        const above = y > 4 ? band(Math.max(0, y - 4), y - 1) : 0
        const below = y + thick + 4 < height ? band(y + thick + 1, y + thick + 4) : 0
        if (thick <= Math.max(3, Math.floor(height / 400)) && above < 0.15 && below < 0.15 && frac(y, x0, x1) > 0.9 &&
          Math.max(stroke(gray, x0, y, thick), stroke(gray, x1 - 1, y, thick)) < 0.01 * height) {
          out.push([x0, x1, y + thick / 2])
          y += thick + 2
          continue
        }
      }
    }
    y++
  }
  return out
}

function stroke(gray, x, y, thick) {
  const { width, height, data } = gray
  let best = 0
  for (let col = Math.max(0, x - 2); col < Math.min(width, x + 3); col++) {
    let up = 0
    for (let yy = y - 1; yy >= 0 && data[yy * width + col] < 128; yy--) up++
    let down = 0
    for (let yy = y + thick; yy < height && data[yy * width + col] < 128; yy++) down++
    best = Math.max(best, up, down)
  }
  return best
}

export function applySeparatorRule(roles, boxes, gray, regions = []) {
  const out = new Map(roles)
  if (!boxes.length) return out
  const pad = 0.01 * gray.height
  const left = Math.min(...boxes.map((b) => b[0])), right = Math.max(...boxes.map((b) => b[2]))
  const found = separatorRules(gray).filter(([x0, x1, y]) => left - pad <= (x0 + x1) / 2 && (x0 + x1) / 2 <= right + pad &&
    !regions.some((r) => r[0] - pad <= (x0 + x1) / 2 && (x0 + x1) / 2 <= r[2] + pad && r[1] - pad <= y && y <= r[3] + pad))
  if (!found.length) return out
  let heights = boxes.filter((_, i) => roles.get(i) === Role.BODY || roles.get(i) === Role.POETRY).map((b) => b[3] - b[1]).sort((a, b) => a - b)
  if (!heights.length) heights = boxes.map((b) => b[3] - b[1]).sort((a, b) => a - b)
  const bodyHeight = heights[heights.length >> 1]
  let ruleY = null
  for (const [, , y] of [...found].sort((a, b) => b[2] - a[2])) {
    const above = boxes.filter((b, i) => b[3] < y && [Role.BODY, Role.POETRY, Role.HEADING].includes(roles.get(i)))
    const below = boxes.filter((b) => b[1] > y)
    if (above.length && below.length && below.length < 0.6 * boxes.length) { ruleY = y; break }
  }
  if (ruleY === null) return out
  const below = boxes.map((b, i) => [b, i]).filter(([b]) => b[1] > ruleY).map(([, i]) => i)
  for (const i of below) {
    const b = boxes[i]
    if ([Role.BODY, Role.OTHER, Role.HEADING, Role.CAPTION].includes(roles.get(i)) && b[3] - b[1] <= MAX_HEIGHT * bodyHeight) out.set(i, Role.FOOTNOTE)
  }
  if (below.filter((i) => out.get(i) === Role.FOOTNOTE).length >= 0.5 * below.length)
    for (const i of below) if ([Role.BODY, Role.OTHER, Role.CAPTION].includes(out.get(i))) out.set(i, Role.FOOTNOTE)
  return out
}
