// Optional Ketab OCR book models, ported from https://github.com/iw4p/ketab-ocr (Apache-2.0):
// english.py (PP-OCRv5 English line reader), couplets.py (couplet pairing transformer) and layout_detector.py
// (RT-DETRv2 layout regions). Each takes a `run(feeds) -> outputs` callback so it works with any ONNX runtime.
import * as P from './imgproc.mjs'
import { lineHeight, Role } from './layout.mjs'

// ---- English reader
const EN_H = 48, EN_MIN = 320, EN_MAX = 3200
export function englishInput(gray) {
  const { width: w, height: h } = gray
  const width = Math.max(EN_MIN, Math.min(EN_MAX, Math.trunc((EN_H * w) / h)))
  const rw = Math.min(width, Math.ceil((EN_H * w) / h))
  const r = P.resizeLinear(gray, rw, EN_H), plane = EN_H * width, data = new Float32Array(3 * plane)
  for (let c = 0; c < 3; c++) for (let y = 0; y < EN_H; y++) for (let x = 0; x < rw; x++)
    data[c * plane + y * width + x] = Math.fround(Math.fround(Math.fround(r.data[y * rw + x]) / 255 - 0.5) / 0.5)
  return { data, dims: [1, 3, EN_H, width] }
}
export function englishDecode(probs, steps, classes, characters) {
  let text = '', sum = 0, n = 0, prev = -1
  for (let t = 0; t < steps; t++) {
    let k = 0, best = probs[t * classes]
    for (let j = 1; j < classes; j++) if (probs[t * classes + j] > best) { best = probs[t * classes + j]; k = j }
    if (k !== 0 && k !== prev) { text += characters[k] ?? ''; sum += best; n++ }
    prev = k
  }
  return { text: text.trim(), confidence: n ? sum / n : 0 }
}

// ---- Couplets
const ROLES = ['body', 'heading', 'header', 'pagenum', 'footnote', 'poetry', 'caption', 'table', 'figure_text', 'other']
const REGIONS = ['text', 'section_header', 'page_header', 'page_footer', 'footnote', 'caption', 'picture', 'table', 'formula', 'list_item', 'ornament']
const REGION_ALIAS = { title: 'section_header', code: 'text', key_value_region: 'text', form: 'text', document_index: 'text', checkbox_selected: 'ornament', checkbox_unselected: 'ornament' }
const FIGURE_TAG = /^(شکل|جدول|نمودار|تصویر|عکس|نقشه)/u
const N_BASE = 33 + REGIONS.length + 2, N_FEATURES = N_BASE + ROLES.length + 3, N_PAIRWISE = 10
const clip = (v, a, b) => Math.max(a, Math.min(b, v))
const contains = (o, b) => { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; return o[0] <= cx && cx <= o[2] && o[1] <= cy && cy <= o[3] }
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1])
const isAsciiAlpha = (c) => /^[A-Za-z]$/.test(c)

export function coupletFeatures(boxes, texts, width, height, regions, rules) {
  const n = boxes.length, hm = Math.max(4, lineHeight(boxes))
  const x0 = boxes.map((b) => b[0]), y0 = boxes.map((b) => b[1]), x1 = boxes.map((b) => b[2]), y1 = boxes.map((b) => b[3])
  const cx = boxes.map((b) => (b[0] + b[2]) / 2), cy = boxes.map((b) => (b[1] + b[3]) / 2)
  const w = boxes.map((b) => b[2] - b[0]), h = boxes.map((b) => b[3] - b[1])
  const tx0 = P.percentileFloat(x0, 10), tx1 = P.percentileFloat(x1, 90), ty0 = Math.min(...y0), ty1 = Math.max(...y1)
  const th = Math.max(1, ty1 - ty0), medianW = P.median(w)
  const f = new Float32Array(n * N_FEATURES), F = (i, k, v) => { f[i * N_FEATURES + k] = v }
  for (let i = 0; i < n; i++) {
    F(i, 0, x0[i] / width); F(i, 1, x1[i] / width); F(i, 2, y0[i] / height); F(i, 3, y1[i] / height)
    F(i, 4, w[i] / width); F(i, 5, clip(h[i] / hm / 3, 0, 3)); F(i, 6, cx[i] / width); F(i, 7, cy[i] / height)
    F(i, 8, clip((tx1 - x1[i]) / hm / 10, -1, 3)); F(i, 9, clip((x0[i] - tx0) / hm / 10, -1, 3))
    F(i, 10, (y0[i] - ty0) / th); F(i, 11, (ty1 - y1[i]) / th); F(i, 12, clip(w[i] / Math.max(1, medianW), 0, 3))
    const up = [], down = [], row = []
    for (let j = 0; j < n; j++) {
      const overlap = Math.min(x1[j], x1[i]) - Math.max(x0[j], x0[i]) > 0.3 * Math.min(w[j], w[i])
      if (overlap && y1[j] <= cy[i] && j !== i) up.push(j)
      if (overlap && y0[j] >= cy[i] && j !== i) down.push(j)
      if (Math.abs(cy[j] - cy[i]) < 0.5 * hm) row.push(j)
    }
    F(i, 13, up.length ? clip((y0[i] - Math.max(...up.map((j) => y1[j]))) / hm / 5, 0, 3) : 3)
    F(i, 14, down.length ? clip((Math.min(...down.map((j) => y0[j])) - y1[i]) / hm / 5, 0, 3) : 3)
    F(i, 15, row.length / 4); F(i, 16, row.filter((j) => x1[j] > x1[i]).length / 4)
    F(i, 17, clip(P.median(row.map((j) => h[j])) / Math.max(1, h[i]), 0, 3))
    if (up.length) {
      const j = up.reduce((m, q) => (y1[q] > y1[m] ? q : m))
      F(i, 18, clip((x1[j] - x1[i]) / hm / 5, -3, 3)); F(i, 19, clip((x0[i] - x0[j]) / hm / 5, -3, 3)); F(i, 20, clip(h[j] / Math.max(1, h[i]), 0, 3))
    }
    if (down.length) {
      const j = down.reduce((m, q) => (y0[q] < y0[m] ? q : m))
      F(i, 21, clip((x1[j] - x1[i]) / hm / 5, -3, 3)); F(i, 22, clip(h[j] / Math.max(1, h[i]), 0, 3))
    }
    const t = (texts[i] || '').trim(), chars = [...t]
    F(i, 23, t ? 1 : 0); F(i, 24, Math.min(chars.length, 200) / 100)
    F(i, 25, t && /^[\s\-–—()[\]۰-۹٠-٩0-9.:/]+$/u.test(t) ? 1 : 0)
    F(i, 26, t && '-–—•▪*'.includes(chars[0]) ? 1 : 0)
    F(i, 27, /^[۰-۹0-9]+\s*[.\-)]/u.test(t) ? 1 : 0)
    F(i, 28, FIGURE_TAG.test(t) ? 1 : 0); F(i, 29, t.endsWith(':') ? 1 : 0)
    F(i, 30, chars.filter(isAsciiAlpha).length / Math.max(1, chars.length))
    F(i, 31, width / height); F(i, 32, n / 100)
    const hits = regions.filter((r) => contains(r.box, boxes[i]))
    if (!hits.length) F(i, 33 + REGIONS.length, 1)
    else {
      const region = hits.reduce((m, r) => (area(r.box) < area(m.box) ? r : m)), label = REGION_ALIAS[region.label] ?? region.label
      if (REGIONS.includes(label)) F(i, 33 + REGIONS.indexOf(label), 1)
      F(i, 34 + REGIONS.length, region.score)
    }
  }
  const position = new Map(rules.order.map((i, k) => [i, k])), partner = new Map()
  for (const [a, b] of rules.pairs) { partner.set(a, b); partner.set(b, a) }
  for (let i = 0; i < n; i++) {
    const role = rules.roles.get(i) ?? Role.BODY
    F(i, N_BASE + Math.max(0, ROLES.indexOf(role)), 1)
    F(i, N_BASE + ROLES.length, rules.starts.has(i) ? 1 : 0)
    F(i, N_BASE + ROLES.length + 1, partner.has(i) ? 1 : 0)
    F(i, N_BASE + ROLES.length + 2, (position.has(i) ? position.get(i) : n) / Math.max(1, n))
  }
  const g = new Float32Array(n * n * N_PAIRWISE), G = (p, q, k, v) => { g[(p * n + q) * N_PAIRWISE + k] = v }
  for (let k = 1; k < rules.order.length; k++) G(rules.order[k - 1], rules.order[k], 8, 1)
  for (const [p, q] of partner) G(p, q, 9, 1)
  for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) {
    G(p, q, 0, (cx[q] - cx[p]) / width); G(p, q, 1, (cy[q] - cy[p]) / height)
    G(p, q, 2, clip((y0[q] - y1[p]) / hm / 5, -3, 3)); G(p, q, 3, clip((x1[q] - x0[p]) / hm / 10, -3, 3))
    const minW = Math.max(1, Math.min(w[p], w[q])), minH = Math.max(1, Math.min(h[p], h[q]))
    G(p, q, 4, clip((Math.min(x1[p], x1[q]) - Math.max(x0[p], x0[q])) / minW, -2, 1))
    G(p, q, 5, clip((Math.min(y1[p], y1[q]) - Math.max(y0[p], y0[q])) / minH, -2, 1))
    G(p, q, 6, clip((x1[q] - x1[p]) / hm / 10, -3, 3)); G(p, q, 7, clip((x0[q] - x0[p]) / hm / 10, -3, 3))
  }
  return { f, g, n, nf: N_FEATURES, np: N_PAIRWISE }
}

/** Mutual-argmax pairs from the couplet model's scores [n, n + 1] -> [(right half, left half)]. */
export function coupletPairs(scores, n, boxes) {
  const cols = n + 1, partner = []
  for (let i = 0; i < n; i++) {
    let k = 0
    for (let j = 1; j < cols; j++) if (scores[i * cols + j] > scores[i * cols + k]) k = j
    partner.push(k)
  }
  const out = []
  partner.forEach((j, i) => { if (j < n && partner[j] === i && i < j) out.push([i, j].sort((a, b) => boxes[b][2] - boxes[a][2])) })
  return out
}

// ---- Layout regions (RT-DETRv2)
/** PIL's resize(BILINEAR) with its antialiasing support, RGB from gray, scaled to [0, 1] -> NCHW. */
export function layoutInput(gray, size) {
  const r = pilBilinear(gray, size, size), plane = size * size, data = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) { const v = Math.fround(r[i] / 255); data[i] = v; data[plane + i] = v; data[2 * plane + i] = v }
  return { data, dims: [1, 3, size, size] }
}

function pilCoeffs(inSize, outSize) {
  const scale = inSize / outSize, filterscale = Math.max(1, scale), support = 1 * filterscale
  const out = []
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale
    let xmin = Math.max(0, Math.trunc(center - support + 0.5)), xmax = Math.min(inSize, Math.trunc(center + support + 0.5))
    const ws = []
    let total = 0
    for (let x = xmin; x < xmax; x++) { const t = Math.abs((x - center + 0.5) / filterscale), w = t < 1 ? 1 - t : 0; ws.push(w); total += w }
    out.push({ xmin, ws: ws.map((w) => (total ? w / total : 0)) })
  }
  return out
}
function pilBilinear(gray, ow, oh) {
  const cx = pilCoeffs(gray.width, ow), cy = pilCoeffs(gray.height, oh)
  const tmp = new Uint8Array(ow * gray.height)
  for (let y = 0; y < gray.height; y++) for (let x = 0; x < ow; x++) {
    const { xmin, ws } = cx[x]
    let s = 0
    for (let k = 0; k < ws.length; k++) s += gray.data[y * gray.width + xmin + k] * ws[k]
    tmp[y * ow + x] = clip(Math.round(s), 0, 255)
  }
  const out = new Uint8Array(ow * oh)
  for (let y = 0; y < oh; y++) {
    const { xmin, ws } = cy[y]
    for (let x = 0; x < ow; x++) {
      let s = 0
      for (let k = 0; k < ws.length; k++) s += tmp[(xmin + k) * ow + x] * ws[k]
      out[y * ow + x] = clip(Math.round(s), 0, 255)
    }
  }
  return out
}

/** RT-DETR post-processing: sigmoid scores, top (query, class) pairs, relative cx/cy/w/h -> page boxes. */
export function layoutRegions(logits, boxes, nQueries, nClasses, labels, width, height, threshold = 0.3) {
  const scores = Array.from(logits, (v) => 1 / (1 + Math.exp(-v)))
  const top = scores.map((s, k) => [s, k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, nQueries)
  const out = []
  for (const [s, k] of top) {
    if (!(s > threshold)) continue
    const q = Math.floor(k / nClasses), [cx, cy, w, h] = [boxes[q * 4], boxes[q * 4 + 1], boxes[q * 4 + 2], boxes[q * 4 + 3]]
    out.push({ label: labels[k % nClasses], box: [(cx - w / 2) * width, (cy - h / 2) * height, (cx + w / 2) * width, (cy + h / 2) * height], score: s })
  }
  return out
}
