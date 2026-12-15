// Text line finder: PaddleOCR's PP-OCRv5 mobile detector (DBNet, Apache-2.0) as shipped by Ketab OCR
// (book/lines.onnx). Port of ketab_ocr/book/text_lines.py from https://github.com/iw4p/ketab-ocr (Apache-2.0):
// PaddleX DetResizeForTest + NormalizeImage pre-processing and DBPostProcess (contours, minimum-area rectangles,
// box score, unclip) post-processing.
import * as P from './imgproc.mjs'

const pyRound = (v) => P.cvRound(v)
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]
export const SMALL = 160, MAX_ZOOM = 4, MARGIN = 8
export const DB = { longSide: 960, threshold: 0.3, boxThreshold: 0.6, unclipRatio: 1.5, maxCandidates: 1000, minSize: 3 }

/** Resize (long side at most longSide, multiples of 32), 3 channels, ImageNet normalisation -> NCHW float32. */
export function preprocess(gray, longSide = DB.longSide) {
  const { width: w, height: h } = gray
  const ratio = Math.max(h, w) > longSide ? longSide / Math.max(h, w) : 1
  const rh = Math.max(pyRound(Math.trunc(h * ratio) / 32) * 32, 32)
  const rw = Math.max(pyRound(Math.trunc(w * ratio) / 32) * 32, 32)
  const img = rh === h && rw === w ? gray : P.resizeLinear(gray, rw, rh)
  const n = rw * rh, data = new Float32Array(3 * n)
  for (let c = 0; c < 3; c++) {
    const m = Math.fround(MEAN[c]), s = Math.fround(STD[c])
    for (let i = 0; i < n; i++) data[c * n + i] = Math.fround(Math.fround(Math.fround(img.data[i] / 255) - m) / s)
  }
  return { data, dims: [1, 3, rh, rw] }
}

/** Convex hull (monotone chain) of [x, y] points. */
function hull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower = [], upper = []
  for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p) }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p) }
  upper.pop(); lower.pop()
  return lower.concat(upper)
}

const f32 = Math.fround

// OpenCV's rotatingCalipers(CALIPERS_MINAREARECT) in float32, on a counter-clockwise hull.
function calipers(points) {
  const n = points.length, vect = [], inv = []
  let left = 0, bottom = 0, right = 0, top = 0
  let pt0 = points[0], leftX = pt0[0], rightX = pt0[0], topY = pt0[1], bottomY = pt0[1]
  for (let i = 0; i < n; i++) {
    if (pt0[0] < leftX) { leftX = pt0[0]; left = i }
    if (pt0[0] > rightX) { rightX = pt0[0]; right = i }
    if (pt0[1] > topY) { topY = pt0[1]; top = i }
    if (pt0[1] < bottomY) { bottomY = pt0[1]; bottom = i }
    const pt = points[(i + 1) % n], dx = pt[0] - pt0[0], dy = pt[1] - pt0[1]
    vect.push([f32(dx), f32(dy)])
    inv.push(f32(1 / Math.sqrt(dx * dx + dy * dy)))
    pt0 = pt
  }
  let orientation = 0
  {
    let ax = vect[n - 1][0], ay = vect[n - 1][1]
    for (let i = 0; i < n; i++) {
      const bx = vect[i][0], by = vect[i][1], c = ax * by - ay * bx
      if (c !== 0) { orientation = c > 0 ? 1 : -1; break }
      ax = bx; ay = by
    }
  }
  let baseA = orientation || 1, baseB = 0, minarea = 3.4028234663852886e38, buf = null
  const seq = [bottom, right, top, left]
  const firstIsRight = (v1, v2) => f32(f32(v1[1] * v2[0]) + f32(-v1[0] * v2[1])) < 0
  for (let k = 0; k < n; k++) {
    const rot = [vect[seq[0]], [vect[seq[1]][1], -vect[seq[1]][0]], [-vect[seq[2]][0], -vect[seq[2]][1]], [-vect[seq[3]][1], vect[seq[3]][0]]]
    let main = 0
    for (let i = 1; i < 4; i++) if (firstIsRight(rot[i], rot[main])) main = i
    const pi = seq[main], lx = f32(vect[pi][0] * inv[pi]), ly = f32(vect[pi][1] * inv[pi])
    if (main === 0) { baseA = lx; baseB = ly } else if (main === 1) { baseA = ly; baseB = -lx }
    else if (main === 2) { baseA = -lx; baseB = -ly } else { baseA = -ly; baseB = lx }
    seq[main] = (seq[main] + 1) % n
    let dx = f32(points[seq[1]][0] - points[seq[3]][0]), dy = f32(points[seq[1]][1] - points[seq[3]][1])
    const width = f32(f32(dx * baseA) + f32(dy * baseB))
    dx = f32(points[seq[2]][0] - points[seq[0]][0]); dy = f32(points[seq[2]][1] - points[seq[0]][1])
    const height = f32(f32(-dx * baseB) + f32(dy * baseA))
    const area = f32(width * height)
    if (area <= minarea) { minarea = area; buf = [seq[3], baseA, width, baseB, height, seq[0]] }
  }
  const [i0, A1, w, B1, h, i5] = buf, A2 = -B1, B2 = A1
  const C1 = f32(f32(A1 * points[i0][0]) + f32(points[i0][1] * B1)), C2 = f32(f32(A2 * points[i5][0]) + f32(points[i5][1] * B2))
  const idet = f32(1 / f32(f32(A1 * B2) - f32(A2 * B1)))
  const px = f32(f32(f32(C1 * B2) - f32(C2 * B1)) * idet), py = f32(f32(f32(A1 * C2) - f32(A2 * C1)) * idet)
  return [[px, py], [f32(A1 * w), f32(B1 * w)], [f32(A2 * h), f32(B2 * h)]]
}

/** cv2.minAreaRect + cv2.boxPoints (float32, as OpenCV computes them). */
export function cvBoxPoints(points, after = 'tl') {
  // OpenCV's convexHull starts the hull where its input sequence starts: for a findContours outer border that is
  // the vertex after the top-left pixel; for pyclipper's output it is the vertex after the top-right point.
  let hp = hull(points.map((p) => [f32(p[0]), f32(p[1])]))
  if (hp.length > 2) {
    let k = 0
    for (let i = 1; i < hp.length; i++) {
      const [x, y] = hp[i], [bx, by] = hp[k]
      if (y < by || (y === by && (after === 'tl' ? x < bx : x > bx))) k = i
    }
    hp = [...hp.slice(k + 1), ...hp.slice(0, k + 1)]
  }
  let cx = 0, cy = 0, w = 0, h = 0, angle = -Math.PI / 2
  if (hp.length > 2) {
    const out = calipers(hp)
    cx = f32(out[0][0] + f32(f32(out[1][0] + out[2][0]) * 0.5)); cy = f32(out[0][1] + f32(f32(out[1][1] + out[2][1]) * 0.5))
    w = f32(Math.sqrt(out[2][0] * out[2][0] + out[2][1] * out[2][1])); h = f32(Math.sqrt(out[1][0] * out[1][0] + out[1][1] * out[1][1]))
    if (out[1][0] === 0 && out[1][1] > 0) [w, h] = [h, w]
    else angle = -Math.atan2(out[1][0], out[1][1])
  } else if (hp.length === 2) {
    cx = f32(f32(hp[0][0] + hp[1][0]) * 0.5); cy = f32(f32(hp[0][1] + hp[1][1]) * 0.5)
    const dx = hp[0][0] - hp[1][0], dy = hp[0][1] - hp[1][1]
    w = 0; h = f32(Math.sqrt(dx * dx + dy * dy))
    if (dx === 0) [w, h] = [h, w]
    else if (dy < 0) { angle = Math.atan2(dy, dx); [w, h] = [h, w] }
    else if (dy > 0) angle = -Math.atan2(dx, dy)
  } else if (hp.length === 1) { cx = hp[0][0]; cy = hp[0][1] }
  const deg = f32((angle * 180) / Math.PI), rad = (deg * Math.PI) / 180
  const b = f32(f32(Math.cos(rad)) * 0.5), a = f32(f32(Math.sin(rad)) * 0.5)
  const ah = f32(a * h), aw = f32(a * w), bh = f32(b * h), bw = f32(b * w)
  const pts = [
    [f32(f32(cx - ah) - bw), f32(f32(cy + bh) - aw)], [f32(f32(cx + ah) - bw), f32(f32(cy - bh) - aw)],
    [f32(f32(cx + ah) + bw), f32(f32(cy - bh) + aw)], [f32(f32(cx - ah) + bw), f32(f32(cy + bh) + aw)],
  ]
  return { pts, w, h }
}

/** Corners ordered top-left, top-right, bottom-right, bottom-left (upstream _mini_box). */
function miniBox(points, after) {
  const r = cvBoxPoints(points, after)
  const p = r.pts.slice().sort((q, s) => q[0] - s[0])
  const left = p[1][1] > p[0][1] ? [p[0], p[1]] : [p[1], p[0]]
  const right = p[3][1] > p[2][1] ? [p[2], p[3]] : [p[3], p[2]]
  return { box: [left[0], right[0], right[1], left[1]], short: Math.min(r.w, r.h) }
}

function inside(poly, x, y) {
  // point in convex quad, boundary included (cv2.fillPoly draws the edges too)
  let sign = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    if (Math.abs(c) / len <= 0.5) continue
    const s = Math.sign(c)
    if (sign && s !== sign) return false
    sign = s
  }
  return true
}

function meanScore(prob, pw, ph, box) {
  const xs = box.map((q) => q[0]), ys = box.map((q) => q[1])
  const x0 = Math.max(0, Math.min(Math.floor(Math.min(...xs)), pw - 1)), x1 = Math.max(0, Math.min(Math.ceil(Math.max(...xs)), pw - 1))
  const y0 = Math.max(0, Math.min(Math.floor(Math.min(...ys)), ph - 1)), y1 = Math.max(0, Math.min(Math.ceil(Math.max(...ys)), ph - 1))
  const poly = box.map((q) => [Math.trunc(q[0] - x0), Math.trunc(q[1] - y0)])
  let s = 0, n = 0
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(poly, x - x0, y - y0)) { s += prob[y * pw + x]; n++ }
  return n ? s / n : 0
}

// Clipper's Round(): half away from zero
const clipRound = (v) => (v < 0 ? Math.trunc(v - 0.5) : Math.trunc(v + 0.5))

/**
 * DBNet's unclip: the polygon grown by area * ratio / perimeter with round joins. Follows pyclipper (Clipper 6.4.2):
 * float coordinates are truncated to integers, the orientation is made positive, and every output vertex is rounded.
 * Returns the offset polygon's vertices (their minimum-area rectangle is what upstream keeps).
 */
export function unclip(box, ratio) {
  let area = 0, perim = 0
  for (let i = 0; i < box.length; i++) {
    const a = box[i], b = box[(i + 1) % box.length]
    area += a[0] * b[1] - b[0] * a[1]
    perim += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  const delta = ((Math.abs(area) / 2) * ratio) / perim
  // AddPath: integer points, consecutive duplicates removed
  let poly = []
  for (const q of box) {
    const p = [Math.trunc(q[0]), Math.trunc(q[1])]
    if (!poly.length || poly[poly.length - 1][0] !== p[0] || poly[poly.length - 1][1] !== p[1]) poly.push(p)
  }
  while (poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop()
  if (poly.length < 3 || !delta) return poly
  // FixOrientations: Area(poly) >= 0 is "positive"
  let a2 = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a2 += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1])
  if (-a2 * 0.5 < 0) poly = poly.reverse()
  const y = Math.min(0.25, Math.abs(delta) * 0.25) // ArcTolerance 0.25 (pyclipper default)
  let steps = Math.PI / Math.acos(1 - y / Math.abs(delta))
  if (steps > Math.abs(delta) * Math.PI) steps = Math.abs(delta) * Math.PI
  const sin = Math.sin((2 * Math.PI) / steps), cos = Math.cos((2 * Math.PI) / steps), perRad = steps / (2 * Math.PI)
  const len = poly.length, normals = []
  for (let j = 0; j < len; j++) {
    const p1 = poly[j], p2 = poly[(j + 1) % len], dx = p2[0] - p1[0], dy = p2[1] - p1[1]
    if (!dx && !dy) { normals.push([0, 0]); continue }
    const f = 1 / Math.sqrt(dx * dx + dy * dy)
    normals.push([dy * f, -dx * f])
  }
  const out = []
  let k = len - 1
  for (let j = 0; j < len; j++) {
    const nk = normals[k], nj = normals[j], src = poly[j]
    let sinA = nk[0] * nj[1] - nj[0] * nk[1]
    const cosA = nk[0] * nj[0] + nk[1] * nj[1]
    if (Math.abs(sinA * delta) < 1) {
      if (cosA > 0) { out.push([clipRound(src[0] + nk[0] * delta), clipRound(src[1] + nk[1] * delta)]); continue }
    } else if (sinA > 1) sinA = 1
    else if (sinA < -1) sinA = -1
    if (sinA * delta < 0) {
      out.push([clipRound(src[0] + nk[0] * delta), clipRound(src[1] + nk[1] * delta)], src, [clipRound(src[0] + nj[0] * delta), clipRound(src[1] + nj[1] * delta)])
    } else {
      const angle = Math.atan2(sinA, cosA), n = Math.max(clipRound(perRad * Math.abs(angle)), 1)
      let X = nk[0], Y = nk[1]
      for (let i = 0; i < n; i++) {
        out.push([clipRound(src[0] + X * delta), clipRound(src[1] + Y * delta)])
        const X2 = X
        X = X * cos - sin * Y
        Y = X2 * sin + Y * cos
      }
      out.push([clipRound(src[0] + nj[0] * delta), clipRound(src[1] + nj[1] * delta)])
    }
    k = j
  }
  return out
}

/** DBNet post-processing: probability map -> quadrilaterals in page pixels (upstream boxes_from_map). */
export function boxesFromMap(prob, pw, ph, width, height, s = DB) {
  const mask = new Uint8Array(pw * ph)
  for (let i = 0; i < mask.length; i++) mask[i] = prob[i] > s.threshold ? 1 : 0
  const { labels, count } = P.components(mask, pw, ph)
  // per component: leftmost and rightmost pixel of every row are enough for the convex hull
  const rowsOf = Array.from({ length: count + 1 }, () => new Map())
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    const l = labels[y * pw + x]
    if (!l) continue
    const m = rowsOf[l], r = m.get(y)
    if (r) r[1] = x
    else m.set(y, [x, x])
  }
  const sx = width / pw, sy = height / ph, out = []
  for (let l = 1; l <= Math.min(count, s.maxCandidates); l++) {
    const pts = []
    for (const [y, [a, b]] of rowsOf[l]) { pts.push([a, y]); if (b !== a) pts.push([b, y]) }
    let { box, short } = miniBox(pts, 'tl')
    if (short < s.minSize || meanScore(prob, pw, ph, box) < s.boxThreshold) continue
    ;({ box, short } = miniBox(unclip(box, s.unclipRatio), 'tr'))
    if (short < s.minSize + 2) continue
    out.push(box.map(([x, y]) => [clamp(P.cvRound(f32(x * sx)), 0, width), clamp(P.cvRound(f32(y * sy)), 0, height)]))
  }
  return out
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export const axisBox = (q) => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))]

/**
 * Line boxes [x0, y0, x1, y1] of a gray page. `run(data, dims) -> { data, dims }` runs book/lines.onnx.
 * Small images get a margin and are enlarged first (upstream TextLineDetector.detect).
 */
export async function detectLines(gray, run) {
  const { width, height } = gray
  if (height >= SMALL) return detectRaw(gray, run)
  const padded = P.padReplicate(gray, MARGIN)
  const scale = Math.min(MAX_ZOOM, SMALL / padded.height)
  const big = scale > 1 ? resizeCubic(padded, Math.round(padded.width * scale), Math.round(padded.height * scale)) : padded
  const boxes = []
  for (const b of await detectRaw(big, run)) {
    const x0 = Math.max(0, b[0] / scale - MARGIN), y0 = Math.max(0, b[1] / scale - MARGIN)
    const x1 = Math.min(width, b[2] / scale - MARGIN), y1 = Math.min(height, b[3] / scale - MARGIN)
    if (x1 - x0 >= 2 && y1 - y0 >= 2) boxes.push([x0, y0, x1, y1])
  }
  return boxes
}

async function detectRaw(gray, run) {
  const input = preprocess(gray)
  const out = await run(input.data, input.dims)
  const [, , ph, pw] = out.dims
  return boxesFromMap(out.data, pw, ph, gray.width, gray.height).map(axisBox)
}

// cv2.resize(INTER_CUBIC) (a = -0.75), used only to enlarge small snippets before detection.
function resizeCubic(img, dw, dh) {
  const A = -0.75
  const w = (x) => { x = Math.abs(x); return x <= 1 ? ((A + 2) * x - (A + 3)) * x * x + 1 : x < 2 ? ((A * x - 5 * A) * x + 8 * A) * x - 4 * A : 0 }
  const sx = img.width / dw, sy = img.height / dh, out = new Uint8Array(dw * dh)
  for (let y = 0; y < dh; y++) {
    const fy = (y + 0.5) * sy - 0.5, iy = Math.floor(fy), ty = fy - iy
    for (let x = 0; x < dw; x++) {
      const fx = (x + 0.5) * sx - 0.5, ix = Math.floor(fx), tx = fx - ix
      let s = 0
      for (let j = -1; j <= 2; j++) {
        const yy = clamp(iy + j, 0, img.height - 1), wy = w(j - ty)
        for (let i = -1; i <= 2; i++) s += img.data[yy * img.width + clamp(ix + i, 0, img.width - 1)] * wy * w(i - tx)
      }
      out[y * dw + x] = clamp(Math.round(s), 0, 255)
    }
  }
  return P.image(dw, dh, out)
}
