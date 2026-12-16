export type AngleMode = 'DEG' | 'RAD' | 'GRAD'
export type NotationMode = 'NORM' | 'FIX' | 'SCI' | 'ENG'

export interface EvalContext {
  angleMode: AngleMode
  ans: number
  mem: number
  vars: Record<string, number>
}

export const PHYSICAL_CONSTANTS = [
  { symbol: 'c', name: 'Speed of light', value: 299792458, unit: 'm/s' },
  { symbol: 'g', name: 'Standard gravity', value: 9.80665, unit: 'm/s²' },
  { symbol: 'h', name: 'Planck constant', value: 6.62607015e-34, unit: 'J·s' },
  { symbol: 'NA', name: 'Avogadro constant', value: 6.02214076e23, unit: 'mol⁻¹' },
  { symbol: 'k', name: 'Boltzmann constant', value: 1.380649e-23, unit: 'J/K' },
  { symbol: 'G', name: 'Gravitational constant', value: 6.6743e-11, unit: 'm³·kg⁻¹·s⁻²' },
  { symbol: 'R', name: 'Molar gas constant', value: 8.314462618, unit: 'J/(mol·K)' },
  { symbol: 'φ', name: 'Golden ratio', value: (1 + Math.sqrt(5)) / 2, unit: '' },
  { symbol: 'τ', name: 'Tau (2π)', value: Math.PI * 2, unit: '' },
] as const

const CONSTANT_MAP: Record<string, number> = {
  pi: Math.PI,
  'π': Math.PI,
  tau: Math.PI * 2,
  'τ': Math.PI * 2,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
  'φ': (1 + Math.sqrt(5)) / 2,
  c: 299792458,
  g: 9.80665,
  h: 6.62607015e-34,
  na: 6.02214076e23,
  k: 1.380649e-23,
  r: 8.314462618,
}

function toRad(v: number, mode: AngleMode): number {
  if (mode === 'DEG') return (v * Math.PI) / 180
  if (mode === 'GRAD') return (v * Math.PI) / 200
  return v
}

function fromRad(v: number, mode: AngleMode): number {
  if (mode === 'DEG') return (v * 180) / Math.PI
  if (mode === 'GRAD') return (v * 200) / Math.PI
  return v
}

function gamma(z: number): number {
  if (z <= 0 && Number.isInteger(z)) return NaN
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z))
  z -= 1
  let x = 0.99999999999980993
  for (let i = 0; i < p.length; i++) x += p[i]! / (z + i + 1)
  const t = z + p.length - 0.5
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x
}

function factorial(n: number): number {
  if (n < 0) throw new Error('Domain error: factorial of negative number')
  if (n > 170) throw new Error('Overflow error')
  if (Number.isInteger(n)) {
    let out = 1
    for (let i = 2; i <= n; i++) out *= i
    return out
  }
  return gamma(n + 1)
}

function gcdVal(a: number, b: number): number {
  let x = Math.round(Math.abs(a))
  let y = Math.round(Math.abs(b))
  while (y) {
    const t = y
    y = x % y
    x = t
  }
  return x
}

function lcmVal(a: number, b: number): number {
  const g = gcdVal(a, b)
  return g === 0 ? 0 : Math.abs(Math.round(a) * Math.round(b)) / g
}

function nCr(n: number, r: number): number {
  const ni = Math.round(n)
  const ri = Math.round(r)
  if (ri < 0 || ri > ni || ni < 0) return 0
  return Math.round(factorial(ni) / (factorial(ri) * factorial(ni - ri)))
}

function nPr(n: number, r: number): number {
  const ni = Math.round(n)
  const ri = Math.round(r)
  if (ri < 0 || ri > ni || ni < 0) return 0
  return Math.round(factorial(ni) / factorial(ni - ri))
}

interface Token {
  type: 'num' | 'id' | 'op' | 'lparen' | 'rparen' | 'comma' | 'bang' | 'percent'
  value: string
}

const FUNC_NAMES = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'sec', 'csc', 'cot', 'asec', 'acsc', 'acot',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'ln', 'log', 'log10', 'log2', 'logb', 'exp',
  'sqrt', 'cbrt', 'root', 'abs', 'floor', 'ceil', 'round', 'sgn', 'sign',
  'ncr', 'npr', 'gcd', 'lcm', 'mod', 'rand', 'gamma', 'min', 'max', 'pow',
])

function normalizeExpression(raw: string): string {
  return raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁻¹/g, '^-1')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/∛\(/g, 'cbrt(')
    .replace(/∛(\d+(?:\.\d+)?)/g, 'cbrt($1)')
    .replace(/sin⁻¹/g, 'asin')
    .replace(/cos⁻¹/g, 'acos')
    .replace(/tan⁻¹/g, 'atan')
    .replace(/sec⁻¹/g, 'asec')
    .replace(/csc⁻¹/g, 'acsc')
    .replace(/cot⁻¹/g, 'acot')
    .replace(/sinh⁻¹/g, 'asinh')
    .replace(/cosh⁻¹/g, 'acosh')
    .replace(/tanh⁻¹/g, 'atanh')
    .replace(/Γ/g, 'gamma')
    .replace(/log₂/g, 'log2')
    .replace(/(\d+(?:\.\d+)?)E([+-]?\d+)/g, '$1e$2')
}

function tokenize(expr: string): Token[] {
  const s = normalizeExpression(expr)
  const raw: Token[] = []
  let i = 0

  while (i < s.length) {
    const ch = s[i]!
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i))
      if (!m) throw new Error(`Invalid number near "${s.slice(i, i + 6)}"`)
      raw.push({ type: 'num', value: m[0] })
      i += m[0].length
      continue
    }
    if (/[a-zA-Zπτφ_]/.test(ch)) {
      const m = /^[a-zA-Zπτφ_][a-zA-Z0-9_]*/.exec(s.slice(i))
      if (!m) throw new Error(`Invalid symbol "${ch}"`)
      const word = m[0]
      const lower = word.toLowerCase()
      if (lower === 'mod') {
        raw.push({ type: 'op', value: 'mod' })
      } else if (lower === 'ncr' && raw.length > 0 && raw[raw.length - 1]!.type !== 'lparen' && raw[raw.length - 1]!.type !== 'op' && raw[raw.length - 1]!.type !== 'comma') {
        raw.push({ type: 'op', value: 'ncr' })
      } else if (lower === 'npr' && raw.length > 0 && raw[raw.length - 1]!.type !== 'lparen' && raw[raw.length - 1]!.type !== 'op' && raw[raw.length - 1]!.type !== 'comma') {
        raw.push({ type: 'op', value: 'npr' })
      } else {
        raw.push({ type: 'id', value: word })
      }
      i += word.length
      continue
    }
    if ('+-*/^'.includes(ch)) {
      raw.push({ type: 'op', value: ch })
      i++
      continue
    }
    if (ch === '(') {
      raw.push({ type: 'lparen', value: '(' })
      i++
      continue
    }
    if (ch === ')') {
      raw.push({ type: 'rparen', value: ')' })
      i++
      continue
    }
    if (ch === ',') {
      raw.push({ type: 'comma', value: ',' })
      i++
      continue
    }
    if (ch === '!') {
      raw.push({ type: 'bang', value: '!' })
      i++
      continue
    }
    if (ch === '%') {
      raw.push({ type: 'percent', value: '%' })
      i++
      continue
    }
    throw new Error(`Unexpected character "${ch}"`)
  }

  // Insert implicit multiplication tokens (e.g. 2sin(30), 3π, 2(3+1), (x+1)(x-1), 2x)
  const out: Token[] = []
  for (let idx = 0; idx < raw.length; idx++) {
    const cur = raw[idx]!
    const prev = out[out.length - 1]
    if (prev) {
      const prevEndsVal =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        prev.type === 'bang' ||
        prev.type === 'percent' ||
        (prev.type === 'id' && !FUNC_NAMES.has(prev.value.toLowerCase()))
      const curStartsVal = cur.type === 'num' || cur.type === 'id' || cur.type === 'lparen'
      if (prevEndsVal && curStartsVal) {
        out.push({ type: 'op', value: '*' })
      }
    }
    out.push(cur)
  }
  return out
}

export function evaluateTiExpression(expression: string, ctx: EvalContext): number {
  const trimmed = expression.trim()
  if (!trimmed) return ctx.ans
  const tokens = tokenize(trimmed)
  if (!tokens.length) return ctx.ans
  let pos = 0

  const peek = () => tokens[pos]
  const next = () => tokens[pos++]

  function callFunc(name: string, args: number[]): number {
    const a = args[0] ?? 0
    const b = args[1] ?? 0
    switch (name) {
      case 'sin': return Math.sin(toRad(a, ctx.angleMode))
      case 'cos': return Math.cos(toRad(a, ctx.angleMode))
      case 'tan': return Math.tan(toRad(a, ctx.angleMode))
      case 'asin': return fromRad(Math.asin(a), ctx.angleMode)
      case 'acos': return fromRad(Math.acos(a), ctx.angleMode)
      case 'atan': return fromRad(Math.atan(a), ctx.angleMode)
      case 'sec': return 1 / Math.cos(toRad(a, ctx.angleMode))
      case 'csc': return 1 / Math.sin(toRad(a, ctx.angleMode))
      case 'cot': return 1 / Math.tan(toRad(a, ctx.angleMode))
      case 'asec': return fromRad(Math.acos(1 / a), ctx.angleMode)
      case 'acsc': return fromRad(Math.asin(1 / a), ctx.angleMode)
      case 'acot': return fromRad(Math.atan(1 / a), ctx.angleMode)
      case 'sinh': return Math.sinh(a)
      case 'cosh': return Math.cosh(a)
      case 'tanh': return Math.tanh(a)
      case 'asinh': return Math.asinh(a)
      case 'acosh': return Math.acosh(a)
      case 'atanh': return Math.atanh(a)
      case 'ln': return Math.log(a)
      case 'log':
      case 'log10': return Math.log10(a)
      case 'log2': return Math.log2(a)
      case 'logb': return Math.log(a) / Math.log(b || 10)
      case 'exp': return Math.exp(a)
      case 'sqrt': return Math.sqrt(a)
      case 'cbrt': return Math.cbrt(a)
      case 'root': return a < 0 && b % 2 !== 0 ? -((-a) ** (1 / b)) : a ** (1 / b)
      case 'abs': return Math.abs(a)
      case 'floor': return Math.floor(a)
      case 'ceil': return Math.ceil(a)
      case 'round': {
        const d = args.length > 1 ? Math.round(b) : 0
        const f = 10 ** d
        return Math.round(a * f) / f
      }
      case 'sgn':
      case 'sign': return Math.sign(a)
      case 'ncr': return nCr(a, b)
      case 'npr': return nPr(a, b)
      case 'gcd': return gcdVal(a, b)
      case 'lcm': return lcmVal(a, b)
      case 'mod': return ((a % b) + b) % b
      case 'rand': return Math.random()
      case 'gamma': return gamma(a)
      case 'min': return Math.min(...args)
      case 'max': return Math.max(...args)
      case 'pow': return a ** b
      default:
        throw new Error(`Unknown function "${name}"`)
    }
  }

  function parsePrimary(): number {
    const t = peek()
    if (!t) throw new Error('Unexpected end of expression')

    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      next()
      const val = parsePower()
      return t.value === '-' ? -val : val
    }

    if (t.type === 'num') {
      next()
      return Number(t.value)
    }

    if (t.type === 'lparen') {
      next()
      const val = parseAddSub()
      if (peek()?.type === 'rparen') next()
      return val
    }

    if (t.type === 'id') {
      next()
      const lower = t.value.toLowerCase()
      if (lower === 'rand' && peek()?.type !== 'lparen') {
        return Math.random()
      }
      if (FUNC_NAMES.has(lower)) {
        if (peek()?.type === 'lparen') {
          next()
          const args: number[] = []
          if (peek()?.type !== 'rparen') {
            args.push(parseAddSub())
            while (peek()?.type === 'comma') {
              next()
              args.push(parseAddSub())
            }
          }
          if (peek()?.type === 'rparen') next()
          return callFunc(lower, args)
        }
        // Allow sin 30 without parens like real TI
        return callFunc(lower, [parsePower()])
      }
      if (lower === 'ans') return ctx.ans
      if (lower === 'm') return ctx.mem
      if (t.value in ctx.vars) return ctx.vars[t.value]!
      if (t.value.toUpperCase() in ctx.vars) return ctx.vars[t.value.toUpperCase()]!
      if (t.value === 'G') return 6.6743e-11
      if (lower in CONSTANT_MAP) return CONSTANT_MAP[lower]!
      throw new Error(`Unknown symbol "${t.value}"`)
    }

    throw new Error(`Unexpected token "${t.value}"`)
  }

  function parsePostfix(): number {
    let val = parsePrimary()
    while (peek()?.type === 'bang' || peek()?.type === 'percent') {
      const p = next()!
      if (p.type === 'bang') val = factorial(val)
      else val = val / 100
    }
    return val
  }

  function parsePower(): number {
    const base = parsePostfix()
    if (peek()?.type === 'op' && peek()?.value === '^') {
      next()
      const exp = parsePower()
      return base ** exp
    }
    return base
  }

  function parseMulDiv(): number {
    let left = parsePower()
    while (
      peek()?.type === 'op' &&
      (peek()!.value === '*' ||
        peek()!.value === '/' ||
        peek()!.value === 'mod' ||
        peek()!.value === 'ncr' ||
        peek()!.value === 'npr')
    ) {
      const op = next()!.value
      const right = parsePower()
      if (op === '*') left *= right
      else if (op === '/') {
        if (right === 0) throw new Error('ERR: DIVIDE BY 0')
        left /= right
      } else if (op === 'mod') left = ((left % right) + right) % right
      else if (op === 'ncr') left = nCr(left, right)
      else if (op === 'npr') left = nPr(left, right)
    }
    return left
  }

  function parseAddSub(): number {
    let left = parseMulDiv()
    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = next()!.value
      // Handle percentage arithmetic like 50 + 10% = 55
      const savedPos = pos
      const right = parseMulDiv()
      const wasTrailingPercent = pos > savedPos && tokens[pos - 1]?.type === 'percent' && pos - savedPos === 2
      if (wasTrailingPercent) {
        left = op === '+' ? left + left * right : left - left * right
      } else {
        left = op === '+' ? left + right : left - right
      }
    }
    return left
  }

  const result = parseAddSub()
  if (pos < tokens.length) throw new Error(`ERR: SYNTAX near "${tokens[pos]!.value}"`)
  if (!Number.isFinite(result)) throw new Error('ERR: DOMAIN / OVERFLOW')
  return Math.abs(result) < 1e-14 ? 0 : result
}

export function formatTiNumber(value: number, notation: NotationMode, fixDecimals: number): string {
  if (!Number.isFinite(value)) return 'ERR'
  if (Math.abs(value) < 1e-14) value = 0
  if (notation === 'FIX') return value.toFixed(Math.max(0, Math.min(12, fixDecimals)))
  if (notation === 'SCI') return value.toExponential(Math.max(1, Math.min(10, fixDecimals || 6))).replace('e+', '×10^').replace('e', '×10^')
  if (notation === 'ENG') {
    if (value === 0) return '0'
    const exp = Math.floor(Math.log10(Math.abs(value)) / 3) * 3
    const mantissa = value / 10 ** exp
    return `${Number(mantissa.toPrecision(8))}×10^${exp}`
  }
  // NORM
  if (value !== 0 && (Math.abs(value) >= 1e11 || Math.abs(value) < 1e-7)) {
    return value.toExponential(7).replace('e+', '×10^').replace('e', '×10^')
  }
  return String(Number(value.toPrecision(12)))
}

export function toExactFraction(value: number, maxDen = 10000): string | null {
  if (!Number.isFinite(value) || Number.isInteger(value)) return null
  const sign = value < 0 ? '-' : ''
  const x = Math.abs(value)
  let h1 = 1, h2 = 0, k1 = 0, k2 = 1
  let b = x
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(b)
    const h = a * h1 + h2
    const k = a * k1 + k2
    if (k > maxDen) break
    h2 = h1; h1 = h
    k2 = k1; k1 = k
    if (Math.abs(x - h1 / k1) < 1e-9) {
      return k1 === 1 ? `${sign}${h1}` : `${sign}${h1}/${k1}`
    }
    const frac = b - a
    if (frac < 1e-12) break
    b = 1 / frac
  }
  if (k1 > 1 && Math.abs(x - h1 / k1) < 1e-6) return `${sign}${h1}/${k1}`
  return null
}

export function computeOneVarStats(values: number[]) {
  const nums = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  const n = nums.length
  if (!n) return null
  const sum = nums.reduce((a, b) => a + b, 0)
  const mean = sum / n
  const sumSq = nums.reduce((a, b) => a + (b - mean) ** 2, 0)
  const popStd = Math.sqrt(sumSq / n)
  const sampleStd = n > 1 ? Math.sqrt(sumSq / (n - 1)) : 0
  const medianOf = (arr: number[]) => {
    const m = Math.floor(arr.length / 2)
    return arr.length % 2 ? arr[m]! : (arr[m - 1]! + arr[m]!) / 2
  }
  const median = medianOf(nums)
  const lower = nums.slice(0, Math.floor(n / 2))
  const upper = nums.slice(Math.ceil(n / 2))
  return {
    n,
    sum,
    mean,
    median,
    popStd,
    sampleStd,
    min: nums[0]!,
    max: nums[n - 1]!,
    q1: lower.length ? medianOf(lower) : nums[0]!,
    q3: upper.length ? medianOf(upper) : nums[n - 1]!,
  }
}

export function solveQuadratic(a: number, b: number, c: number): string {
  if (a === 0) {
    if (b === 0) return c === 0 ? 'Infinite solutions (0 = 0)' : 'No solution'
    return `x = ${Number((-c / b).toPrecision(10))}`
  }
  const d = b * b - 4 * a * c
  if (d > 0) {
    const r1 = (-b + Math.sqrt(d)) / (2 * a)
    const r2 = (-b - Math.sqrt(d)) / (2 * a)
    return `x₁ = ${Number(r1.toPrecision(10))},  x₂ = ${Number(r2.toPrecision(10))}`
  }
  if (d === 0) {
    return `x = ${Number((-b / (2 * a)).toPrecision(10))} (double root)`
  }
  const re = Number((-b / (2 * a)).toPrecision(8))
  const im = Number((Math.sqrt(-d) / (2 * a)).toPrecision(8))
  return `x₁ = ${re} + ${im}i,  x₂ = ${re} − ${im}i`
}
