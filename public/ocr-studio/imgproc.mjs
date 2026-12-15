// Grayscale image operations used by the Ketab OCR browser port.
// Ported from the OpenCV / NumPy calls in https://github.com/iw4p/ketab-ocr (Apache-2.0) and written to follow
// OpenCV's arithmetic (fixed-point bilinear resize, INTER_AREA tables, elliptic kernels, Otsu) so the browser sees
// the same pixels the Python reference sees. Images are { data: Uint8Array, width, height } (row-major, 1 channel).

export function image(width, height, data = new Uint8Array(width * height)) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) throw Error('Invalid image size')
  if (data.length !== width * height) throw Error('Image data does not match its size')
  return { data, width, height }
}

export function crop(img, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.min(img.width, x0 | 0)); x1 = Math.max(x0, Math.min(img.width, x1 | 0))
  y0 = Math.max(0, Math.min(img.height, y0 | 0)); y1 = Math.max(y0, Math.min(img.height, y1 | 0))
  const w = x1 - x0, h = y1 - y0, out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) out.set(img.data.subarray((y0 + y) * img.width + x0, (y0 + y) * img.width + x1), y * w)
  return image(w, h, out)
}

/** cv2.copyMakeBorder(..., BORDER_CONSTANT, value) */
export function padConstant(img, top, bottom, left, right, value) {
  const w = img.width + left + right, h = img.height + top + bottom, out = new Uint8Array(w * h).fill(value)
  for (let y = 0; y < img.height; y++) out.set(img.data.subarray(y * img.width, (y + 1) * img.width), (y + top) * w + left)
  return image(w, h, out)
}

/** cv2.copyMakeBorder(..., BORDER_REPLICATE) */
export function padReplicate(img, m) {
  const w = img.width + 2 * m, h = img.height + 2 * m, out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.max(0, y - m))
    for (let x = 0; x < w; x++) out[y * w + x] = img.data[sy * img.width + Math.min(img.width - 1, Math.max(0, x - m))]
  }
  return image(w, h, out)
}

export function histogram(data) {
  const h = new Float64Array(256)
  for (let i = 0; i < data.length; i++) h[data[i]]++
  return h
}

/** numpy.percentile (linear interpolation) of uint8 data, from its histogram. */
export function percentileHist(hist, n, q) {
  if (!n) return NaN
  const pos = (q / 100) * (n - 1), lo = Math.floor(pos), frac = pos - lo
  const a = kth(hist, lo), b = frac > 0 ? kth(hist, Math.min(n - 1, lo + 1)) : a
  return a + (b - a) * frac
}
function kth(hist, k) {
  let c = 0
  for (let v = 0; v < 256; v++) { c += hist[v]; if (c > k) return v }
  return 255
}
export function percentiles(data, qs) {
  const h = histogram(data)
  return qs.map((q) => percentileHist(h, data.length, q))
}

/** numpy.percentile for float data. */
export function percentileFloat(values, q) {
  const a = Float64Array.from(values).sort()
  if (!a.length) return NaN
  const pos = (q / 100) * (a.length - 1), lo = Math.floor(pos), hi = Math.min(a.length - 1, lo + 1)
  return a[lo] + (a[hi] - a[lo]) * (pos - lo)
}

export function median(values) {
  return percentileFloat(values, 50)
}

// cvRound: round half to even
export function cvRound(v) {
  const r = Math.round(v)
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r
}
const sat8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** cv2.resize(INTER_LINEAR) for uint8, with OpenCV's 11-bit fixed-point coefficients. */
export function resizeLinear(img, dw, dh) {
  if (dw === img.width && dh === img.height) return image(dw, dh, img.data.slice())
  const xs = linearTable(img.width, dw, img.width / dw, false), ys = linearTable(img.height, dh, img.height / dh, false)
  return fixedPointLinear(img, dw, dh, xs, ys)
}

/** cv2.resize(INTER_AREA) for uint8: area averaging when shrinking, OpenCV's area-weighted bilinear otherwise. */
export function resizeArea(img, dw, dh) {
  if (dw === img.width && dh === img.height) return image(dw, dh, img.data.slice())
  const sx = img.width / dw, sy = img.height / dh
  if (sx >= 1 && sy >= 1) return areaShrink(img, dw, dh, sx, sy)
  const xs = linearTable(img.width, dw, sx, true), ys = linearTable(img.height, dh, sy, true)
  return fixedPointLinear(img, dw, dh, xs, ys)
}

function linearTable(ssize, dsize, scale, area) {
  const idx = new Int32Array(dsize), c0 = new Int32Array(dsize), c1 = new Int32Array(dsize)
  const inv = 1 / scale
  for (let d = 0; d < dsize; d++) {
    let s, f
    if (area) {
      s = Math.floor(d * scale)
      f = Math.fround((d + 1) - (s + 1) * inv)
      f = f <= 0 ? 0 : f - Math.floor(f)
    } else {
      f = Math.fround((d + 0.5) * scale - 0.5)
      s = Math.floor(f)
      f -= s
    }
    if (s < 0) { f = 0; s = 0 }
    if (s >= ssize - 1) { f = 0; s = ssize - 1 }
    const a = Math.max(-32768, Math.min(32767, cvRound((1 - f) * 2048)))
    idx[d] = s; c0[d] = a; c1[d] = 2048 - a
  }
  return { idx, c0, c1 }
}

function fixedPointLinear(img, dw, dh, xs, ys) {
  const { width: sw, height: sh, data } = img
  const rows = new Map()
  const row = (sy) => {
    let r = rows.get(sy)
    if (r) return r
    r = new Int32Array(dw)
    const base = sy * sw
    for (let x = 0; x < dw; x++) {
      const s = xs.idx[x]
      r[x] = data[base + s] * xs.c0[x] + (s + 1 < sw ? data[base + s + 1] : data[base + s]) * xs.c1[x]
    }
    rows.set(sy, r)
    if (rows.size > 4) rows.delete(rows.keys().next().value)
    return r
  }
  const out = new Uint8Array(dw * dh)
  for (let y = 0; y < dh; y++) {
    const s = ys.idx[y], r0 = row(s), r1 = row(Math.min(sh - 1, s + 1)), b0 = ys.c0[y], b1 = ys.c1[y]
    for (let x = 0; x < dw; x++) {
      // OpenCV's vectorised VResizeLinear (the path its x86/ARM builds take): mulhi((S >> 4), beta), summed,
      // then a rounding shift by 2 with unsigned saturation.
      const v0 = Math.floor(((r0[x] >> 4) * b0) / 65536), v1 = Math.floor(((r1[x] >> 4) * b1) / 65536)
      out[y * dw + x] = sat8((v0 + v1 + 2) >> 2)
    }
  }
  return image(dw, dh, out)
}

function areaTable(ssize, dsize, scale) {
  const tab = []
  for (let d = 0; d < dsize; d++) {
    const fs1 = d * scale, fs2 = fs1 + scale, cell = Math.min(scale, ssize - fs1)
    let s1 = Math.ceil(fs1), s2 = Math.floor(fs2)
    s2 = Math.min(s2, ssize - 1); s1 = Math.min(s1, s2)
    const items = []
    if (s1 - fs1 > 1e-3) items.push([s1 - 1, (s1 - fs1) / cell])
    for (let s = s1; s < s2; s++) items.push([s, 1 / cell])
    if (fs2 - s2 > 1e-3) items.push([s2, Math.min(Math.min(fs2 - s2, 1), cell) / cell])
    tab.push(items)
  }
  return tab
}

function areaShrink(img, dw, dh, sx, sy) {
  const ix = Math.round(sx), iy = Math.round(sy)
  if (Math.abs(sx - ix) < 1e-12 && Math.abs(sy - iy) < 1e-12) {
    // resizeAreaFast: whole blocks, rounded half up
    const out = new Uint8Array(dw * dh), area = ix * iy, half = area >> 1
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let s = 0
      for (let j = 0; j < iy; j++) { const row = (y * iy + j) * img.width + x * ix; for (let i = 0; i < ix; i++) s += img.data[row + i] }
      out[y * dw + x] = Math.floor((s + half) / area)
    }
    return image(dw, dh, out)
  }
  const tx = areaTable(img.width, dw, sx), ty = areaTable(img.height, dh, sy)
  const tmp = new Float32Array(dw * img.height)
  for (let y = 0; y < img.height; y++) {
    const base = y * img.width
    for (let x = 0; x < dw; x++) {
      let s = 0
      for (const [i, w] of tx[x]) s += img.data[base + i] * w
      tmp[y * dw + x] = s
    }
  }
  const out = new Uint8Array(dw * dh)
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    let s = 0
    for (const [i, w] of ty[y]) s += tmp[i * dw + x] * w
    out[y * dw + x] = sat8(cvRound(s))
  }
  return image(dw, dh, out)
}

/** cv2.medianBlur(img, 3) (replicated border). */
export function median3(img) {
  const { width: w, height: h, data } = img, out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const r0 = Math.max(0, y - 1) * w, r1 = y * w, r2 = Math.min(h - 1, y + 1) * w
    for (let x = 0; x < w; x++) {
      const xl = x > 0 ? x - 1 : 0, xr = x + 1 < w ? x + 1 : w - 1
      let p0 = data[r0 + xl], p1 = data[r0 + x], p2 = data[r0 + xr], p3 = data[r1 + xl], p4 = data[r1 + x], p5 = data[r1 + xr]
      let p6 = data[r2 + xl], p7 = data[r2 + x], p8 = data[r2 + xr], t
      // Paeth's 19-comparison median network
      if (p1 > p2) { t = p1; p1 = p2; p2 = t } if (p4 > p5) { t = p4; p4 = p5; p5 = t } if (p7 > p8) { t = p7; p7 = p8; p8 = t }
      if (p0 > p1) { t = p0; p0 = p1; p1 = t } if (p3 > p4) { t = p3; p3 = p4; p4 = t } if (p6 > p7) { t = p6; p6 = p7; p7 = t }
      if (p1 > p2) { t = p1; p1 = p2; p2 = t } if (p4 > p5) { t = p4; p4 = p5; p5 = t } if (p7 > p8) { t = p7; p7 = p8; p8 = t }
      if (p0 > p3) { t = p0; p0 = p3; p3 = t } if (p5 > p8) { t = p5; p5 = p8; p8 = t } if (p4 > p7) { t = p4; p4 = p7; p7 = t }
      if (p3 > p6) { t = p3; p3 = p6; p6 = t } if (p1 > p4) { t = p1; p1 = p4; p4 = t } if (p2 > p5) { t = p2; p2 = p5; p5 = t }
      if (p4 > p7) { t = p4; p4 = p7; p7 = t } if (p4 > p2) { t = p4; p4 = p2; p2 = t } if (p6 > p4) { t = p6; p6 = p4; p4 = t }
      if (p4 > p2) { p4 = p2 }
      out[r1 + x] = p4
    }
  }
  return image(w, h, out)
}

/** The threshold cv2.threshold(..., THRESH_OTSU) picks for uint8 data. */
export function otsu(data) {
  const h = histogram(data), scale = 1 / data.length
  let mu = 0
  for (let i = 0; i < 256; i++) mu += i * h[i]
  mu *= scale
  let mu1 = 0, q1 = 0, maxSigma = 0, maxVal = 0
  const eps = 1.1920928955078125e-7
  for (let i = 0; i < 256; i++) {
    const p = h[i] * scale
    mu1 *= q1; q1 += p
    const q2 = 1 - q1
    if (Math.min(q1, q2) < eps || Math.max(q1, q2) > 1 - eps) continue
    mu1 = (mu1 + i * p) / q1
    const mu2 = (mu - q1 * mu1) / q2, sigma = q1 * q2 * (mu1 - mu2) * (mu1 - mu2)
    if (sigma > maxSigma) { maxSigma = sigma; maxVal = i }
  }
  return maxVal
}

/** Half widths of cv2.getStructuringElement(MORPH_ELLIPSE, (k, k)), one per kernel row. */
export function ellipseSpans(k) {
  const r = Math.floor(k / 2), c = Math.floor(k / 2), inv = r ? 1 / (r * r) : 0, spans = []
  for (let i = 0; i < k; i++) {
    const dy = i - r
    if (Math.abs(dy) <= r) {
      const dx = cvRound(c * Math.sqrt((r * r - dy * dy) * inv))
      spans.push([Math.max(c - dx, 0) - c, Math.min(c + dx + 1, k) - 1 - c])
    } else spans.push(null)
  }
  return spans
}

function morph(img, k, isMax) {
  // Elliptic kernel rows are symmetric spans [-d, d]. H_d(x) = extreme of row over [x-d, x+d] (clipped) is built
  // from H_(d-1) with two shifted comparisons; each output pixel takes the extreme of H_d(row y+dy) over kernel rows.
  // Pixels outside the image never win (OpenCV's default morphology border).
  const { width: w, height: h, data } = img, spans = ellipseSpans(k), r = Math.floor(k / 2), n = w * h
  const need = new Map()
  spans.forEach((span, i) => { if (span) { const d = span[1]; if (!need.has(d)) need.set(d, []); need.get(d).push(i - r) } })
  const maxD = Math.max(...need.keys())
  const out = new Uint8Array(n).fill(isMax ? 0 : 255)
  let cur = data.slice(), next = new Uint8Array(n)
  for (let d = 0; d <= maxD; d++) {
    if (d > 0) {
      for (let y = 0; y < h; y++) {
        const o = y * w
        if (isMax) {
          for (let x = 0; x < w; x++) {
            let v = cur[o + x]
            if (x > 0 && cur[o + x - 1] > v) v = cur[o + x - 1]
            if (x + 1 < w && cur[o + x + 1] > v) v = cur[o + x + 1]
            next[o + x] = v
          }
        } else {
          for (let x = 0; x < w; x++) {
            let v = cur[o + x]
            if (x > 0 && cur[o + x - 1] < v) v = cur[o + x - 1]
            if (x + 1 < w && cur[o + x + 1] < v) v = cur[o + x + 1]
            next[o + x] = v
          }
        }
      }
      const t = cur; cur = next; next = t
    }
    const rowsAt = need.get(d)
    if (!rowsAt) continue
    for (const dy of rowsAt) {
      for (let y = 0; y < h; y++) {
        const sy = y + dy
        if (sy < 0 || sy >= h) continue
        const o = y * w, s = sy * w
        if (isMax) { for (let x = 0; x < w; x++) if (cur[s + x] > out[o + x]) out[o + x] = cur[s + x] }
        else { for (let x = 0; x < w; x++) if (cur[s + x] < out[o + x]) out[o + x] = cur[s + x] }
      }
    }
  }
  return image(w, h, out)
}

/** cv2.morphologyEx(img, MORPH_CLOSE, ellipse k x k) */
export function closeEllipse(img, k) {
  return morph(morph(img, k, true), k, false)
}

const reflect101 = (i, n) => {
  if (n === 1) return 0
  while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i
  return i
}

/** cv2.blur(img, (k, k)) (BORDER_REFLECT_101). */
export function boxBlur(img, k) {
  const { width: w, height: h, data } = img, a = Math.floor(k / 2), tmp = new Int32Array(w * h), out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let s = 0
    for (let d = -a; d < k - a; d++) s += data[row + reflect101(d, w)]
    tmp[row] = s
    for (let x = 1; x < w; x++) {
      s += data[row + reflect101(x + k - a - 1, w)] - data[row + reflect101(x - a - 1, w)]
      tmp[row + x] = s
    }
  }
  const scale = 1 / (k * k)
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let d = -a; d < k - a; d++) s += tmp[reflect101(d, h) * w + x]
    out[x] = sat8(cvRound(s * scale))
    for (let y = 1; y < h; y++) {
      s += tmp[reflect101(y + k - a - 1, h) * w + x] - tmp[reflect101(y - a - 1, h) * w + x]
      out[y * w + x] = sat8(cvRound(s * scale))
    }
  }
  return image(w, h, out)
}

/** 8-connected component labels of a boolean mask (Uint8Array of 0/1). Returns { labels: Int32Array, count }. */
export function components(mask, w, h) {
  const labels = new Int32Array(w * h), parent = [0]
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a }
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); return Math.min(a, b) }
  let next = 1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (!mask[i]) continue
    let l = 0
    const nb = [x > 0 ? i - 1 : -1, y > 0 && x > 0 ? i - w - 1 : -1, y > 0 ? i - w : -1, y > 0 && x + 1 < w ? i - w + 1 : -1]
    for (const j of nb) if (j >= 0 && labels[j]) l = l ? union(l, labels[j]) : find(labels[j])
    if (!l) { l = next++; parent.push(l) }
    labels[i] = l
  }
  const remap = new Int32Array(next)
  let count = 0
  for (let l = 1; l < next; l++) { const r = find(l); if (!remap[r]) remap[r] = ++count; remap[l] = remap[r] }
  for (let i = 0; i < labels.length; i++) if (labels[i]) labels[i] = remap[labels[i]]
  return { labels, count }
}

/** Rotate clockwise by 0, 90, 180 or 270 degrees. */
export function rotate(img, degrees) {
  const r = ((degrees % 360) + 360) % 360
  if (!r) return img
  const { width: w, height: h, data } = img
  const W = r === 180 ? w : h, H = r === 180 ? h : w, out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = data[y * w + x]
    if (r === 90) out[x * W + (h - 1 - y)] = v
    else if (r === 180) out[(h - 1 - y) * W + (w - 1 - x)] = v
    else out[(w - 1 - x) * W + y] = v
  }
  return image(W, H, out)
}
