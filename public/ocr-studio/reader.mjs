// Line reader: image of one printed text line in, text out.
// Port of ketab_ocr/ocr.py from https://github.com/iw4p/ketab-ocr (Apache-2.0): contrast normalisation, cutting
// lines the way the training lines were cut, scaling to the model's line height, width-batched inference and greedy
// CTC decoding (class 0 is the blank) with the alphabet stored in the model's metadata.
import * as P from './imgproc.mjs'
import { logicalFromVisual } from './bidi.mjs'

export const LINE_HEIGHT = 48
export const MAX_WIDTH = 1600
export const BATCH_PIXELS = 64 * 1024
export const PAD_RIGHT = 16
const FINDER_INK = 0.6, UNEVEN = 40, INK_LEVEL = 0.5, GROW = 0.3, GAP = 0.15, FAINT = 100

function paper(gray) {
  const k = Math.max(3, Math.floor(Math.min(gray.width, gray.height) / 3) | 1)
  return P.boxBlur(P.closeEllipse(gray, k), k)
}

function stretch(gray) {
  const [lo, hi] = P.percentiles(gray.data, [1, 99])
  if (hi - lo < 25) return gray
  const f = Math.fround(255 / (hi - lo)), out = new Uint8Array(gray.data.length)
  for (let i = 0; i < out.length; i++) {
    const v = Math.fround(Math.fround(gray.data[i] - lo) * f)
    out[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.trunc(v)
  }
  return P.image(gray.width, gray.height, out)
}

function isDark(gray) {
  const [lo, hi] = P.percentiles(gray.data, [1, 99])
  if (hi - lo < 25) return false
  const mid = (lo + hi) / 2
  let n = 0
  for (const v of gray.data) if (v > mid) n++
  return n / gray.data.length < 0.5
}

/** Dark text on light paper; `gentle` is the image the model reads (see upstream normalize_contrast). */
export function normalizeContrast(gray, gentle = false) {
  return normalizeBoth(gray, gentle ? [true] : [false])[0]
}

/** normalize_contrast for several `gentle` values at once (they share the inversion and the paper estimate). */
export function normalizeBoth(gray, modes = [false, true]) {
  if (Math.min(gray.width, gray.height) < 4) return modes.map(() => gray)
  if (isDark(gray)) gray = P.image(gray.width, gray.height, gray.data.map((v) => 255 - v))
  let flat = null, spread = 0
  if (Math.min(gray.width, gray.height) >= 8) {
    const pp = paper(gray), [pLo, pHi] = P.percentiles(pp.data, [5, 95])
    spread = pHi - pLo
    const out = new Uint8Array(gray.data.length)
    for (let i = 0; i < out.length; i++) {
      const v = Math.fround(Math.fround(gray.data[i] / Math.max(pp.data[i], 1)) * 255)
      out[i] = v >= 255 ? 255 : v <= 0 ? 0 : Math.trunc(v)
    }
    flat = P.image(gray.width, gray.height, out)
  }
  return modes.map((gentle) => {
    let g = flat && (!gentle || spread > UNEVEN) ? flat : gray
    const [lo, hi] = P.percentiles(g.data, [1, 99])
    if (!gentle || hi - lo < FAINT) g = stretch(g)
    return g
  })
}

function joined(mask, seeds, w, h) {
  const { labels, count } = P.components(mask, w, h)
  if (count < 1) return seeds
  const keep = new Uint8Array(count + 1)
  let seedSum = 0
  for (let i = 0; i < seeds.length; i++) if (seeds[i]) { seedSum++; if (mask[i]) keep[labels[i]] = 1 }
  keep[0] = 0
  const out = new Uint8Array(mask.length)
  let sum = 0
  for (let i = 0; i < out.length; i++) { out[i] = keep[labels[i]] || seeds[i] ? 1 : 0; sum += out[i] }
  if (sum / out.length > 0.3 && sum > 3 * Math.max(1, seedSum)) return seeds
  return out
}

/** Row ranges [top, bottom) that hold a line of text (upstream text_bands). */
export function textBands(ink, w, h) {
  const rows = new Uint8Array(h), limit = Math.max(1, 0.003 * w)
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += ink[y * w + x]; rows[y] = s > limit ? 1 : 0 }
  let runs = []
  for (let y = 0; y < h; y++) if (rows[y] && (y === 0 || !rows[y - 1])) { let e = y; while (e < h && rows[e]) e++; runs.push([y, e]) }
  if (!runs.length) return []
  let tallest = Math.max(...runs.map(([a, b]) => b - a))
  const joinedRuns = [[...runs[0]]]
  for (const [a, b] of runs.slice(1)) {
    if (a - joinedRuns[joinedRuns.length - 1][1] <= Math.max(1, GAP * tallest)) joinedRuns[joinedRuns.length - 1][1] = b
    else joinedRuns.push([a, b])
  }
  runs = joinedRuns
  tallest = Math.max(...runs.map(([a, b]) => b - a))
  const bands = runs.filter(([a, b]) => b - a >= 0.4 * tallest).map((r) => [...r])
  const lines = []
  const small = runs.filter(([a, b]) => b - a < 0.4 * tallest).sort((p, q) => (p[0] - p[1]) - (q[0] - q[1]))
  for (const [a, b] of small) {
    let near = bands[0], best = Infinity
    for (const r of bands) { const d = Math.max(a - r[1], r[0] - b); if (d < best) { best = d; near = r } }
    if (Math.max(a - near[1], near[0] - b) <= 0.5 * (near[1] - near[0])) { near[0] = Math.min(near[0], a); near[1] = Math.max(near[1], b) }
    else if (b - a >= 0.25 * tallest) lines.push([a, b])
  }
  bands.push(...lines)
  bands.sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const full = bands.filter((r) => !((r[0] === 0 || r[1] === h) && r[1] - r[0] < 0.75 * tallest))
  return full.length ? full : bands
}

function inkIn(boxes, ink, w, h) {
  const inside = new Uint8Array(w * h)
  for (const b of boxes) {
    const y0 = Math.trunc(Math.max(0, b[1])), y1 = Math.min(h, Math.ceil(b[3])), x0 = Math.trunc(Math.max(0, b[0])), x1 = Math.min(w, Math.ceil(b[2]))
    for (let y = y0; y < y1; y++) inside.fill(1, y * w + x0, y * w + x1)
  }
  let total = 0, n = 0
  for (let i = 0; i < ink.length; i++) if (ink[i]) { total++; if (inside[i]) n++ }
  return total ? n / total : 0
}

/** Line boxes -> row ranges (upstream finder_rows). */
export function finderRows(boxes, ink, w, h) {
  const rows = []
  for (const b of [...boxes].sort((p, q) => (p[1] - p[3]) - (q[1] - q[3]))) {
    const r = rows.find((r) => Math.min(r[1], b[3]) - Math.max(r[0], b[1]) >= 0.5 * Math.min(r[1] - r[0], b[3] - b[1]))
    if (r) { r[0] = Math.min(r[0], b[1]); r[1] = Math.max(r[1], b[3]) }
    else rows.push([b[1], b[3]])
  }
  if (!rows.length) return []
  const tallest = Math.max(...rows.map((r) => r[1] - r[0]))
  let kept = rows.filter((r) => r[1] - r[0] >= 0.4 * tallest).sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const trimmed = kept.filter((r) => !((r[0] <= 1 || r[1] >= h - 1) && r[1] - r[0] < 0.75 * tallest))
  kept = trimmed.length ? trimmed : kept
  const cuts = [0, ...kept.slice(1).map((b, k) => pyRound((kept[k][1] + b[0]) / 2)), h]
  const out = []
  kept.forEach((r, k) => {
    const margin = 0.15 * (r[1] - r[0])
    const top = Math.max(cuts[k], Math.trunc(r[0] - margin)), bottom = Math.min(cuts[k + 1], Math.trunc(Math.ceil(r[1] + margin)))
    let first = -1, last = -1
    for (let y = top; y < bottom; y++) {
      let any = false
      for (let x = 0; x < w; x++) if (ink[y * w + x]) { any = true; break }
      if (any) { if (first < 0) first = y; last = y }
    }
    if (first >= 0) out.push([first, last + 1])
  })
  return out
}

// Python's round(): half to even
export function pyRound(v) {
  return P.cvRound(v)
}

/**
 * Cut each text line out of an image the way the training lines were cut (upstream line_crops).
 * `finder(gray) -> boxes` is used only when split is true.
 */
export async function lineCrops(gray, split = true, finder = null) {
  const [g, read] = normalizeBoth(gray)
  if (Math.min(g.width, g.height) < 4) return [read]
  let gmin = 255, gmax = 0
  for (const v of g.data) { if (v < gmin) gmin = v; if (v > gmax) gmax = v }
  if (gmax - gmin < 25) return [read]
  const { width: w, height: h } = g
  const blurred = P.median3(g)
  const th = P.otsu(blurred.data)
  let lo = 255
  for (const v of blurred.data) if (v < lo) lo = v
  const hi = P.percentiles(blurred.data, [99])[0]
  const strict = Math.min(th, lo + INK_LEVEL * (hi - lo)), loose = Math.min(th, lo + 0.8 * (hi - lo))
  let ink = new Uint8Array(w * h)
  for (let i = 0; i < ink.length; i++) ink[i] = blurred.data[i] <= strict ? 1 : 0
  const strictMask = new Uint8Array(w * h), looseMask = new Uint8Array(w * h)
  for (let i = 0; i < ink.length; i++) { strictMask[i] = g.data[i] <= strict ? 1 : 0; looseMask[i] = g.data[i] <= loose ? 1 : 0 }
  ink = joined(strictMask, ink, w, h)
  const soft = joined(looseMask, ink, w, h)
  let bands = textBands(ink, w, h)
  if (finder && split) {
    const boxes = await finder(g)
    const rows = finderRows(boxes, ink, w, h)
    if (rows.length > bands.length && inkIn(boxes, ink, w, h) >= FINDER_INK) bands = rows
  }
  if (!bands.length) return [read]
  if (!split || bands.length === 1) bands = [bands.reduce((best, r) => (r[1] - r[0] > best[1] - best[0] ? r : best))]
  const crops = []
  for (let i = 0; i < bands.length; i++) {
    const [top, bottom] = bands[i]
    let c0 = -1, c1 = -1
    for (let x = 0; x < w; x++) {
      for (let y = top; y < bottom; y++) if (ink[y * w + x]) { if (c0 < 0) c0 = x; c1 = x; break }
    }
    if (c0 < 0) continue
    let thh = bottom - top
    const up = i > 0 ? (bands[i - 1][1] + top) >> 1 : 0
    const down = i + 1 < bands.length ? (bottom + bands[i + 1][0]) >> 1 : h
    const grow = Math.max(1, pyRound(GROW * thh))
    let left = c0, right = c1 + 1
    const need = Math.max(1, 0.003 * (right - left))
    const rowSum = (y) => { let s = 0; for (let x = left; x < right; x++) s += soft[y * w + x]; return s }
    const colAny = (x, t, b) => { for (let y = t; y < b; y++) if (soft[y * w + x]) return true; return false }
    let t = top, b = bottom
    while (t > Math.max(up, top - grow) && rowSum(t - 1) >= need) t--
    while (b < Math.min(down, bottom + grow) && rowSum(b) >= need) b++
    while (left > Math.max(0, c0 - grow) && colAny(left - 1, t, b)) left--
    while (right < Math.min(w, c1 + 1 + grow) && colAny(right, t, b)) right++
    thh = b - t
    const pv = Math.max(2, pyRound(0.2 * thh)), ph = Math.max(2, pyRound(0.4 * thh))
    crops.push(P.crop(read, Math.max(0, left - ph), Math.max(up, t - pv), Math.min(w, right + ph), Math.min(down, b + pv)))
  }
  return crops.length ? crops : [read]
}

/** One line crop -> model input row (ink 1, paper 0), `lineHeight` tall. */
export function scaleToHeight(gray, lineHeight = LINE_HEIGHT) {
  const nw = Math.max(8, Math.min(MAX_WIDTH, pyRound((gray.width * lineHeight) / gray.height)))
  const r = P.resizeArea(gray, nw, lineHeight), out = new Float32Array(r.data.length)
  for (let i = 0; i < out.length; i++) out[i] = 1 - Math.fround(r.data[i] / 255)
  return { data: out, width: nw, height: lineHeight }
}

/** Indices grouped by similar width, each group at most BATCH_PIXELS wide in total (upstream _batches). */
export function batches(widths) {
  const order = widths.map((_, i) => i).sort((a, b) => widths[a] - widths[b] || a - b)
  const out = []
  let start = 0
  while (start < order.length) {
    let end = start + 1
    while (end < order.length && (end - start + 1) * widths[order[end]] <= BATCH_PIXELS) end++
    out.push(order.slice(start, end))
    start = end
  }
  return out
}

/** Greedy CTC decoding -> { visual, confidences } (upstream KetabOCR._decode). */
export function decodeCTC(logprobs, offset, steps, classes, alphabet) {
  if (classes !== alphabet.length + 1) throw Error('Reader output does not match its alphabet')
  const chars = [], confidences = []
  let previous = 0
  for (let t = 0; t < steps; t++) {
    const base = offset + t * classes
    let k = 0, best = logprobs[base]
    for (let j = 1; j < classes; j++) if (logprobs[base + j] > best) { best = logprobs[base + j]; k = j }
    const p = Math.fround(Math.exp(best))
    if (k !== 0 && k !== previous) { chars.push(alphabet[k - 1]); confidences.push(p) }
    else if (k !== 0) confidences[confidences.length - 1] = Math.max(confidences[confidences.length - 1], p)
    previous = k
  }
  return { visual: chars.join(''), confidences }
}

const roundUp = (n, m) => Math.ceil(n / m) * m

/**
 * Recognise prepared inputs (from scaleToHeight). `run(feeds)` runs the reader session and returns
 * { logprobs: {data, dims}, lengths: {data} }; `makeFeeds(data, dims, widths)` builds its inputs.
 */
export async function recognizeInputs(inputs, model, signal) {
  const results = new Array(inputs.length).fill(null).map(() => ({ text: '', visual: '', confidence: 0 }))
  for (const batch of batches(inputs.map((x) => x.width))) {
    signal?.throwIfAborted?.()
    const width = roundUp(Math.max(...batch.map((i) => inputs[i].width)) + PAD_RIGHT, 4), lh = model.lineHeight
    const data = new Float32Array(batch.length * lh * width)
    batch.forEach((i, row) => {
      const x = inputs[i]
      for (let y = 0; y < lh; y++) data.set(x.data.subarray(y * x.width, (y + 1) * x.width), row * lh * width + y * width)
    })
    const out = await model.run(data, [batch.length, 1, lh, width], batch.map((i) => inputs[i].width))
    const [, steps, classes] = out.logprobs.dims
    batch.forEach((i, row) => {
      const n = Math.min(steps, Number(out.lengths.data[row]))
      const d = decodeCTC(out.logprobs.data, row * steps * classes, n, classes, model.alphabet)
      const visual = d.visual.trim()
      const confidence = d.confidences.length ? d.confidences.reduce((a, b) => a + b, 0) / d.confidences.length : 0
      results[i] = { text: logicalFromVisual(visual).trim(), visual, confidence }
    })
  }
  return results
}

/** KetabOCR.recognize for gray images. */
export async function recognize(grays, model, { crop = true, split = true, finder = null, signal } = {}) {
  const groups = [], inputs = []
  for (const gray of grays) {
    const crops = crop ? await lineCrops(gray, split, split ? finder : null) : [gray]
    groups.push([inputs.length, inputs.length + crops.length])
    for (const c of crops) inputs.push(scaleToHeight(c, model.lineHeight))
  }
  const lines = await recognizeInputs(inputs, model, signal)
  return groups.map(([a, b]) => {
    if (b - a === 1) return lines[a]
    const parts = lines.slice(a, b).filter((r) => r.text)
    if (!parts.length) return { text: '', visual: '', confidence: 0 }
    return {
      text: parts.map((r) => r.text).join('\n'),
      visual: parts.map((r) => r.visual).join('\n'),
      confidence: parts.reduce((s, r) => s + r.confidence, 0) / parts.length,
    }
  })
}

/** ONNX metadata (custom_metadata_map) from the raw model bytes, without loading it. */
export function onnxMetadata(buffer) {
  const bytes = new Uint8Array(buffer), decoder = new TextDecoder()
  let p = 0
  const varint = (end) => {
    let n = 0, scale = 1
    for (let i = 0; i < 10; i++) {
      if (p >= end) throw Error('Truncated ONNX metadata')
      const b = bytes[p++]
      n += (b & 127) * scale
      if (!(b & 128)) return n
      scale *= 128
    }
    throw Error('Invalid ONNX metadata')
  }
  const fields = (end, cb) => {
    while (p < end) {
      const tag = varint(end), field = Math.floor(tag / 8), wire = tag % 8
      if (wire === 2) { const len = varint(end), s = p, e = p + len; if (e > end) throw Error('Invalid ONNX length'); cb(field, s, e); p = e }
      else if (wire === 0) varint(end)
      else if (wire === 1) p += 8
      else if (wire === 5) p += 4
      else throw Error('Unsupported ONNX field')
      if (p > end) throw Error('Truncated ONNX field')
    }
  }
  const out = {}
  fields(bytes.length, (field, start, end) => {
    if (field !== 14) return
    let key = '', value = ''
    p = start
    fields(end, (f, s, e) => { if (f === 1) key = decoder.decode(bytes.subarray(s, e)); if (f === 2) value = decoder.decode(bytes.subarray(s, e)) })
    out[key] = value
  })
  return out
}
