// Reading order for mixed right-to-left / left-to-right text.
// Port of ketab_ocr/bidi.py from https://github.com/iw4p/ketab-ocr (Apache-2.0).
// The reader reads a line left to right, so its output is in visual order. logicalFromVisual turns that back into
// the order the text is read and stored in (Unicode bidi, UAX #9); visualLabel does the opposite and is used to
// check candidates.
import { CLASSES, RUNS } from './bidi-classes.mjs'

const STARTS = [], TYPES = []
{
  let cp = 0, num = ''
  for (const ch of RUNS) {
    if (ch >= 'A' && ch <= 'Z') { cp += parseInt(num, 16); STARTS.push(cp); TYPES.push(CLASSES[ch.charCodeAt(0) - 65]); num = '' }
    else num += ch
  }
}

/** unicodedata.bidirectional (embedding controls as ON) */
export function bidiClass(ch) {
  const cp = ch.codePointAt(0)
  let lo = 0, hi = STARTS.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (STARTS[mid] <= cp) lo = mid
    else hi = mid - 1
  }
  return TYPES[lo]
}

export const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«', '‹': '›', '›': '‹' }
const BRACKETS = { '(': ')', '[': ']', '{': '}' }
const CLOSERS = new Set(Object.values(BRACKETS))
const mirror = (c) => MIRROR[c] ?? c

export function logicalFromVisual(visual) {
  const chars = [...visual]
  if (!hasRtl(chars)) return visual
  const candidates = [islands(chars, true), reverseRuns(chars), islands(chars, false)]
  for (const base of [1, 0]) for (const c of candidates) if (visualLabel(c, base) === visual) return c
  return candidates[0]
}

export function visualLabel(text, base = 1) {
  const chars = [...text], levels = bidiLevels(chars, base)
  return visualOrder(levels).map((i) => (levels[i] % 2 ? mirror(chars[i]) : chars[i])).join('')
}

export function bidiLevels(input, base = 1) {
  const text = typeof input === 'string' ? [...input] : input
  const n = text.length, types = text.map(bidiClass)
  const real = []
  for (let i = 0; i < n; i++) if (types[i] !== 'BN') real.push(i) // X9
  let t = real.map((i) => types[i])
  const sos = base % 2 ? 'R' : 'L', embedding = sos
  for (let k = 0; k < t.length; k++) if (t[k] === 'NSM') t[k] = k ? t[k - 1] : sos // W1
  let last = sos
  for (let k = 0; k < t.length; k++) { // W2
    const x = t[k]
    if (x === 'R' || x === 'L' || x === 'AL') last = x
    else if (x === 'EN' && last === 'AL') t[k] = 'AN'
  }
  t = t.map((x) => (x === 'AL' ? 'R' : x)) // W3
  for (let k = 1; k < t.length - 1; k++) { // W4
    if (t[k] === 'ES' && t[k - 1] === 'EN' && t[k + 1] === 'EN') t[k] = 'EN'
    else if (t[k] === 'CS' && t[k - 1] === t[k + 1] && (t[k - 1] === 'EN' || t[k - 1] === 'AN')) t[k] = t[k - 1]
  }
  for (const [s, e] of runs(t, (x) => x === 'ET')) // W5
    if ((s > 0 && t[s - 1] === 'EN') || (e < t.length && t[e] === 'EN')) for (let k = s; k < e; k++) t[k] = 'EN'
  t = t.map((x) => (x === 'ES' || x === 'ET' || x === 'CS' ? 'ON' : x)) // W6
  last = sos
  for (let k = 0; k < t.length; k++) { // W7
    const x = t[k]
    if (x === 'R' || x === 'L') last = x
    else if (x === 'EN' && last === 'L') t[k] = 'L'
  }
  // N0: a bracket pair takes the direction of the text inside it
  const chars = real.map((i) => text[i])
  for (const [open, close] of bracketPairs(chars, t).sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const inside = new Set()
    for (let q = open + 1; q < close; q++) { const s = strong(t[q]); if (s) inside.add(s) }
    if (!inside.size) continue
    let direction
    if (inside.has(embedding)) direction = embedding
    else {
      direction = sos
      for (let q = open - 1; q >= 0; q--) { const s = strong(t[q]); if (s) { direction = s; break } }
    }
    t[open] = t[close] = direction
  }
  for (const [s, e] of runs(t, (x) => x === 'B' || x === 'S' || x === 'WS' || x === 'ON')) { // N1, N2
    const before = s > 0 ? asStrong(t[s - 1]) : sos
    const after = e < t.length ? asStrong(t[e]) : sos
    for (let k = s; k < e; k++) t[k] = before === after ? before : embedding
  }
  const resolved = t.map((x) => // I1, I2
    base % 2 === 0 ? base + (x === 'R' ? 1 : x === 'AN' || x === 'EN' ? 2 : 0) : base + (x === 'L' || x === 'EN' || x === 'AN' ? 1 : 0))
  const levels = new Array(n).fill(base)
  real.forEach((i, k) => { levels[i] = resolved[k] })
  for (let i = 0; i < n; i++) if (types[i] === 'BN') levels[i] = i ? levels[i - 1] : i + 1 < n ? levels[i + 1] : base
  for (let i = n - 1; i >= 0 && (types[i] === 'WS' || types[i] === 'BN'); i--) levels[i] = base // L1
  return levels
}

export function visualOrder(levels) {
  let order = levels.map((_, i) => i)
  const odd = levels.filter((l) => l % 2)
  if (!odd.length) return order
  const minOdd = Math.min(...odd)
  for (let level = Math.max(...levels); level >= minOdd; level--) {
    for (const [s, e] of runs(order, (i) => levels[i] >= level)) order = [...order.slice(0, s), ...order.slice(s, e).reverse(), ...order.slice(e)]
  }
  return order
}

const strong = (x) => (x === 'R' || x === 'EN' || x === 'AN' ? 'R' : x === 'L' ? 'L' : null)
const asStrong = (x) => (x === 'R' || x === 'EN' || x === 'AN' ? 'R' : x)

function runs(items, test) {
  const out = []
  let start = null
  items.forEach((item, k) => {
    if (test(item)) { if (start === null) start = k }
    else if (start !== null) { out.push([start, k]); start = null }
  })
  if (start !== null) out.push([start, items.length])
  return out
}

function bracketPairs(chars, types) {
  const stack = [], pairs = []
  chars.forEach((ch, k) => {
    if (types[k] !== 'ON') return
    if (BRACKETS[ch]) { if (stack.length < 63) stack.push([BRACKETS[ch], k]) }
    else if (CLOSERS.has(ch)) {
      for (let d = stack.length - 1; d >= 0; d--) if (stack[d][0] === ch) { pairs.push([stack[d][1], k]); stack.length = d; break }
    }
  })
  return pairs
}

function hasRtl(chars) {
  return chars.some((c) => { const b = bidiClass(c); return b === 'R' || b === 'AL' })
}

function reverseRuns(chars) {
  const rev = [...chars].reverse().map(mirror), levels = bidiLevels(rev, 1), out = []
  let i = 0
  while (i < rev.length) {
    if (levels[i] % 2 === 0) {
      let j = i
      while (j < rev.length && levels[j] % 2 === 0) j++
      out.push(...rev.slice(i, j).reverse().map(mirror))
      i = j
    } else out.push(rev[i++])
  }
  return out.join('')
}

function islands(chars, digitsJoin) {
  const kind = (c) => {
    const b = bidiClass(c)
    if (b === 'L' || (digitsJoin && (b === 'EN' || b === 'AN'))) return 'ltr'
    if (b === 'R' || b === 'AL') return 'rtl'
    return b === 'EN' || b === 'AN' ? 'digit' : 'neutral'
  }
  const kinds = chars.map(kind), tokens = []
  let i = 0
  while (i < chars.length) {
    if (kinds[i] === 'ltr' || kinds[i] === 'digit') {
      const k = kinds[i]
      let j = i, last = i
      while (j < chars.length && kinds[j] !== 'rtl' && !((kinds[j] === 'ltr' || kinds[j] === 'digit') && kinds[j] !== k)) {
        if (kinds[j] === k) last = j
        j++
      }
      // a stretch that opens a bracket also takes its closing bracket
      while (last + 1 < chars.length && ')]}'.includes(chars[last + 1]) && openBrackets(chars.slice(i, last + 1)) > 0) last++
      tokens.push(chars.slice(i, last + 1).join(''))
      i = last + 1
    } else tokens.push(mirror(chars[i++]))
  }
  return tokens.reverse().join('')
}

function openBrackets(chars) {
  let n = 0
  for (const c of chars) { if (c === '(' || c === '[' || c === '{') n++; else if (c === ')' || c === ']' || c === '}') n-- }
  return n
}
