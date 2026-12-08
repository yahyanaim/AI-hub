import type { KitField, KitInput, KitResult } from '../types'
import { num, numbers, opt, randomInt, textResult } from '../common'

type Calculator = { fields: KitField[]; run: (i: KitInput) => unknown }
export const CALCULATORS: Record<string, Calculator> = {}
const n = (key: string, label: string, value: number): KitField => ({
  key,
  label,
  value: String(value),
  type: 'number',
  step: 0.01,
})
const t = (key: string, label: string, value = ''): KitField => ({
  key,
  label,
  value,
  type: 'text',
})
const choice = (key: string, label: string, choices: string[]): KitField => ({
  key,
  label,
  value: choices[0]!,
  type: 'select',
  choices,
})
function add(slugs: string, fields: KitField[], run: Calculator['run']) {
  slugs.split(' ').forEach((s) => {
    CALCULATORS[s] = { fields, run }
  })
}
const value = (i: KitInput) => num(i, 'value', 100)
function positive(v: number, label: string) {
  if (v <= 0) throw new Error(`${label} must be greater than zero.`)
  return v
}
const rate = (i: KitInput) => num(i, 'rate', 5) / 100
const years = (i: KitInput) => positive(num(i, 'years', 5), 'Years')
const moneyFields = [
  n('value', 'Starting amount', 1000),
  n('rate', 'Annual interest (%)', 5),
  n('years', 'Years', 5),
]
const percentFields = [n('value', 'Amount', 100), n('rate', 'Percentage (%)', 10)]
const pair = [n('value', 'First value', 100), n('other', 'Second value', 120)]
function gcd(a: number, b: number): number {
  a = Math.abs(a)
  b = Math.abs(b)
  while (b) [a, b] = [b, a % b]
  return a
}
const date = (i: KitInput, key = 'date') => {
  const d = new Date(opt(i, key))
  if (Number.isNaN(d.valueOf())) throw new Error(`Enter a valid ISO date for ${key}.`)
  return d
}
const dateFields = [
  t('date', 'Start date (ISO 8601)', '2026-01-01'),
  t('end', 'End date (ISO 8601)', '2026-12-31'),
]
const normalize = (v: unknown): unknown =>
  typeof v === 'number'
    ? Number.isFinite(v)
      ? +v.toPrecision(12)
      : String(v)
    : Array.isArray(v)
      ? v.map(normalize)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalize(x)]))
        : v

export function evaluateMath(expression: string): number {
  const tokens = expression.match(/(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[a-z]+|[()+\-*/%^,]/gi) || []
  if (
    tokens.join('').toLowerCase() !== expression.replace(/\s/g, '').toLowerCase() ||
    tokens.length > 1000
  )
    throw new Error('Use numbers, arithmetic operators and supported math functions.')
  let at = 0,
    depth = 0
  const functions: Record<string, (...x: number[]) => number> = {
    sqrt: Math.sqrt,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    abs: Math.abs,
    log: Math.log10,
    ln: Math.log,
    exp: Math.exp,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    min: Math.min,
    max: Math.max,
    pow: Math.pow,
  }
  function primary(): number {
    if (++depth > 100) throw new Error('Expression is too deeply nested.')
    const token = tokens[at++]?.toLowerCase()
    let result: number
    if (token === '+' || token === '-') result = (token === '-' ? -1 : 1) * expressionAt(2)
    else if (token === '(') {
      result = expressionAt(0)
      if (tokens[at++] !== ')') throw new Error('Missing closing parenthesis.')
    } else if (token === 'pi') result = Math.PI
    else if (token === 'e') result = Math.E
    else if (token && functions[token]) {
      if (tokens[at++] !== '(') throw new Error('Use parentheses after functions.')
      const args = [expressionAt(0)]
      while (tokens[at] === ',') {
        at++
        args.push(expressionAt(0))
      }
      if (tokens[at++] !== ')') throw new Error('Missing closing parenthesis.')
      result = functions[token]!(...args)
    } else if (token && Number.isFinite(Number(token))) result = Number(token)
    else throw new Error('Invalid expression.')
    depth--
    return result
  }
  function expressionAt(min: number): number {
    let left = primary()
    const priorities: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 }
    while (tokens[at] && (priorities[tokens[at]!] || 0) > min) {
      const op = tokens[at++]!,
        p = priorities[op]!,
        right = expressionAt(op === '^' ? p - 1 : p)
      left =
        op === '+'
          ? left + right
          : op === '-'
            ? left - right
            : op === '*'
              ? left * right
              : op === '/'
                ? left / right
                : op === '%'
                  ? left % right
                  : left ** right
    }
    return left
  }
  const result = expressionAt(0)
  if (at !== tokens.length || !Number.isFinite(result))
    throw new Error('This expression has no finite result.')
  return result
}
add('scientific-calculator scientific-calculator-pro', [], (i) => ({
  result: evaluateMath(i.text),
  angles: 'radians',
}))
add('percentage-calculator', percentFields, (i) => ({ result: value(i) * rate(i) }))
add('percentage-change', pair, (i) => {
  if (value(i) === 0) throw new Error('The starting value cannot be zero.')
  return { changePercent: ((num(i, 'other') - value(i)) / Math.abs(value(i))) * 100 }
})
add('discount-calculator', percentFields, (i) => ({
  discount: value(i) * rate(i),
  finalPrice: value(i) * (1 - rate(i)),
}))
add('vat-calculator', percentFields, (i) => ({
  tax: value(i) * rate(i),
  totalWithTax: value(i) * (1 + rate(i)),
  netFromInclusive: value(i) / (1 + rate(i)),
}))
add('tip-calculator split-bill', [...percentFields, n('people', 'People', 2)], (i) => ({
  tip: value(i) * rate(i),
  total: value(i) * (1 + rate(i)),
  perPerson: (value(i) * (1 + rate(i))) / positive(num(i, 'people'), 'People'),
}))
add('simple-interest', moneyFields, (i) => ({
  interest: value(i) * rate(i) * years(i),
  total: value(i) * (1 + rate(i) * years(i)),
}))
add(
  'compound-interest sip-calculator',
  [...moneyFields, n('monthly', 'Monthly contribution', 100)],
  (i) => {
    const r = rate(i) / 12,
      months = Math.round(years(i) * 12),
      total =
        value(i) * (1 + r) ** months +
        num(i, 'monthly') * (r ? ((1 + r) ** months - 1) / r : months)
    return {
      total,
      contributed: value(i) + num(i, 'monthly') * months,
      interest: total - value(i) - num(i, 'monthly') * months,
    }
  },
)
add('inflation-calculator', moneyFields, (i) => ({
  futureCost: value(i) * (1 + rate(i)) ** years(i),
  futurePurchasingPower: value(i) / (1 + rate(i)) ** years(i),
}))
add('rule-of-72', [n('rate', 'Annual return (%)', 6)], (i) => ({
  yearsToDoubleApproximate: 72 / positive(num(i, 'rate'), 'Annual return'),
}))
add('cagr-calculator', [...pair, n('years', 'Years', 5)], (i) => ({
  CAGRPercent:
    ((positive(num(i, 'other'), 'Ending value') / positive(value(i), 'Starting value')) **
      (1 / years(i)) -
      1) *
    100,
}))
add(
  'loan-calculator emi-calculator mortgage-calculator',
  [
    n('value', 'Loan amount', 100000),
    n('rate', 'Annual interest (%)', 5),
    n('years', 'Term (years)', 20),
  ],
  (i) => {
    const r = rate(i) / 12,
      months = Math.round(years(i) * 12),
      monthly = r ? (value(i) * r) / (1 - (1 + r) ** -months) : value(i) / months
    return {
      monthlyPayment: monthly,
      totalPaid: monthly * months,
      totalInterest: monthly * months - value(i),
    }
  },
)
add(
  'savings-goal',
  [
    n('value', 'Already saved', 1000),
    n('other', 'Goal amount', 10000),
    n('years', 'Years to goal', 3),
    n('rate', 'Annual interest (%)', 5),
  ],
  (i) => {
    const r = rate(i) / 12,
      months = Math.round(years(i) * 12)
    return {
      monthlyContribution: Math.max(
        0,
        (num(i, 'other') - value(i) * (1 + r) ** months) /
          (r ? ((1 + r) ** months - 1) / r : months),
      ),
    }
  },
)
add('unit-price', [n('value', 'Price', 10), n('other', 'Quantity', 4)], (i) => ({
  pricePerUnit: value(i) / positive(num(i, 'other'), 'Quantity'),
}))
add(
  'average-calculator statistics-calculator standard-deviation percentile-calculator',
  [n('percentile', 'Percentile (0–100)', 50)],
  (i) => {
    const a = numbers(i.text).sort((x, y) => x - y),
      sum = a.reduce((x, y) => x + y, 0),
      mean = sum / a.length,
      variance = a.reduce((x, y) => x + (y - mean) ** 2, 0) / a.length,
      p = (Math.min(100, Math.max(0, num(i, 'percentile', 50))) / 100) * (a.length - 1),
      lower = Math.floor(p)
    return {
      count: a.length,
      sum,
      mean,
      median: (a[Math.floor((a.length - 1) / 2)]! + a[Math.floor(a.length / 2)]!) / 2,
      minimum: a[0],
      maximum: a[a.length - 1],
      populationVariance: variance,
      populationStdDev: Math.sqrt(variance),
      sampleStdDev:
        a.length > 1 ? Math.sqrt((variance * a.length) / (a.length - 1)) : 'Needs two values',
      percentile: a[lower]! + (a[Math.ceil(p)]! - a[lower]!) * (p - lower),
    }
  },
)
add('weighted-average', [], (i) => {
  const values = numbers(i.text),
    weights = numbers(i.secondary)
  if (values.length !== weights.length || weights.some((v) => v < 0))
    throw new Error('Use one nonnegative weight for each value.')
  return {
    weightedAverage:
      values.reduce((sum, v, x) => sum + v * weights[x]!, 0) /
      positive(
        weights.reduce((a, b) => a + b, 0),
        'Sum of weights',
      ),
  }
})
add('prime-checker', [n('value', 'Integer (up to 1 trillion)', 97)], (i) => {
  const v = value(i)
  if (!Number.isSafeInteger(v) || Math.abs(v) > 1e12)
    throw new Error('Enter an integer up to 1 trillion.')
  let prime = v >= 2
  for (let d = 2; d * d <= v && prime; d += d === 2 ? 1 : 2) if (v % d === 0) prime = false
  return { number: v, prime }
})
add('gcd-lcm ratio-calculator', pair, (i) => {
  const a = value(i),
    b = num(i, 'other')
  if (![a, b].every(Number.isSafeInteger) || !a || !b)
    throw new Error('Enter two nonzero integers.')
  const g = gcd(a, b)
  return { gcd: g, lcm: Math.abs((a / g) * b), simplifiedRatio: `${a / g}:${b / g}` }
})
add('factorial-calculator', [n('value', 'Integer (0–1000)', 10)], (i) => {
  const v = value(i)
  if (!Number.isInteger(v) || v < 0 || v > 1000) throw new Error('Use an integer from 0 to 1000.')
  let x = 1n
  for (let k = 2n; k <= BigInt(v); k++) x *= k
  return { factorial: x.toString() }
})
add(
  'exponent-calculator',
  [
    n('value', 'Base / radicand', 2),
    n('other', 'Exponent / root degree', 10),
    choice('mode', 'Operation', ['power', 'root']),
  ],
  (i) => ({
    result:
      value(i) **
      (opt(i, 'mode') === 'root' ? 1 / positive(num(i, 'other'), 'Root degree') : num(i, 'other')),
  }),
)
add('logarithm-calculator', [n('value', 'Value', 100), n('other', 'Base', 10)], (i) => ({
  result: Math.log(positive(value(i), 'Value')) / Math.log(positive(num(i, 'other'), 'Base')),
}))
add('modulo-calculator', pair, (i) => {
  const b = num(i, 'other')
  if (!b) throw new Error('Divisor cannot be zero.')
  return { remainder: value(i) % b, euclideanModulo: ((value(i) % b) + Math.abs(b)) % Math.abs(b) }
})
add('quadratic-solver', [n('a', 'a', 1), n('b', 'b', -3), n('c', 'c', 2)], (i) => {
  const a = num(i, 'a'),
    b = num(i, 'b'),
    c = num(i, 'c')
  if (!a) throw new Error('a cannot be zero.')
  const d = b * b - 4 * a * c
  return {
    discriminant: d,
    roots:
      d >= 0
        ? [(-b + Math.sqrt(d)) / (2 * a), (-b - Math.sqrt(d)) / (2 * a)]
        : [
            `${-b / (2 * a)} + ${Math.sqrt(-d) / Math.abs(2 * a)}i`,
            `${-b / (2 * a)} - ${Math.sqrt(-d) / Math.abs(2 * a)}i`,
          ],
  }
})
add(
  'fraction-calculator',
  [
    n('a', 'First numerator', 1),
    n('b', 'First denominator', 2),
    n('c', 'Second numerator', 1),
    n('d', 'Second denominator', 3),
    choice('operation', 'Operation', ['add', 'subtract', 'multiply', 'divide']),
  ],
  (i) => {
    const a = num(i, 'a'),
      b = num(i, 'b'),
      c = num(i, 'c'),
      d = num(i, 'd'),
      op = opt(i, 'operation')
    if (!b || !d || (op === 'divide' && !c)) throw new Error('Denominators cannot be zero.')
    let top =
      op === 'multiply'
        ? a * c
        : op === 'divide'
          ? a * d
          : a * d + (op === 'subtract' ? -1 : 1) * c * b
    let bottom = op === 'divide' ? b * c : b * d
    const g = gcd(top, bottom)
    top /= g
    bottom /= g
    if (bottom < 0) {
      top *= -1
      bottom *= -1
    }
    return { fraction: `${top}/${bottom}`, decimal: top / bottom }
  },
)
add('proportion-calculator', [n('a', 'a', 2), n('b', 'b', 3), n('c', 'c (a/b = c/x)', 4)], (i) => ({
  x: (num(i, 'c') * num(i, 'b')) / positive(num(i, 'a'), 'a'),
}))
add(
  'aspect-ratio resolution-calculator',
  [n('width', 'Width', 1920), n('height', 'Height', 1080), n('target', 'Target width', 1280)],
  (i) => {
    const w = positive(num(i, 'width'), 'Width'),
      h = positive(num(i, 'height'), 'Height'),
      g = gcd(w, h)
    return {
      ratio: `${w / g}:${h / g}`,
      targetHeight: (num(i, 'target') * h) / w,
      megapixels: (w * h) / 1e6,
    }
  },
)
add(
  'dpi-calculator',
  [
    n('width', 'Width (pixels)', 1920),
    n('height', 'Height (pixels)', 1080),
    n('dpi', 'Print DPI', 300),
    n('diagonal', 'Screen diagonal (inches)', 24),
  ],
  (i) => ({
    printWidthInches: num(i, 'width') / positive(num(i, 'dpi'), 'DPI'),
    printHeightInches: num(i, 'height') / positive(num(i, 'dpi'), 'DPI'),
    printWidthCm: (num(i, 'width') / num(i, 'dpi')) * 2.54,
    printHeightCm: (num(i, 'height') / num(i, 'dpi')) * 2.54,
    screenPPI:
      Math.hypot(num(i, 'width'), num(i, 'height')) / positive(num(i, 'diagonal'), 'Diagonal'),
  }),
)
add(
  'px-to-rem',
  [
    n('value', 'Value', 24),
    n('base', 'Base font size (pixels)', 16),
    choice('mode', 'Direction', ['px to rem', 'rem to px', 'px to em', 'em to px']),
  ],
  (i) =>
    opt(i, 'mode').startsWith('px')
      ? {
          result: value(i) / positive(num(i, 'base'), 'Base size'),
          unit: opt(i, 'mode').endsWith('em') && !opt(i, 'mode').endsWith('rem') ? 'em' : 'rem',
        }
      : { result: value(i) * positive(num(i, 'base'), 'Base size'), unit: 'px' },
)
add(
  'viewport-calculator',
  [
    n('value', 'Value', 100),
    n('width', 'Viewport width', 1440),
    n('height', 'Viewport height', 900),
    choice('direction', 'Direction', ['pixels to viewport', 'viewport to pixels']),
    choice('unit', 'Input viewport unit', ['vw', 'vh', 'vmin', 'vmax']),
  ],
  (i) => {
    const width = positive(num(i, 'width'), 'Width'),
      height = positive(num(i, 'height'), 'Height')
    const dimensions = {
      vw: width,
      vh: height,
      vmin: Math.min(width, height),
      vmax: Math.max(width, height),
    }
    if (opt(i, 'direction') === 'viewport to pixels') {
      const unit = opt(i, 'unit', 'vw')
      if (!Object.hasOwn(dimensions, unit)) throw new Error('Choose vw, vh, vmin or vmax.')
      return { result: (value(i) * dimensions[unit as keyof typeof dimensions]) / 100, unit: 'px' }
    }
    return Object.fromEntries(
      Object.entries(dimensions).map(([unit, dimension]) => [unit, (value(i) / dimension) * 100]),
    )
  },
)
add(
  'grid-calculator',
  [
    n('value', 'Value to snap (px)', 37),
    n('step', 'Grid step (px)', 8),
    choice('rounding', 'Snap direction', ['nearest', 'down', 'up']),
  ],
  (i) => {
    const step = positive(num(i, 'step', 8), 'Grid step'),
      original = num(i, 'value', 37),
      nearest = Math.round(original / step) * step,
      down = Math.floor(original / step) * step,
      up = Math.ceil(original / step) * step,
      result =
        opt(i, 'rounding', 'nearest') === 'down'
          ? down
          : opt(i, 'rounding', 'nearest') === 'up'
            ? up
            : nearest
    return { value: original, step, result, difference: result - original, nearest, down, up }
  },
)
add(
  'golden-ratio',
  [
    n('value', 'Length / base type size', 100),
    choice('mode', 'Mode', ['split', 'type scale']),
    n('steps', 'Scale steps', 8),
  ],
  (i) => {
    const phi = (1 + Math.sqrt(5)) / 2
    if (opt(i, 'mode') === 'type scale') {
      const steps = num(i, 'steps', 8)
      if (!Number.isSafeInteger(steps) || steps < 1 || steps > 30)
        throw new Error('Use 1–30 scale steps.')
      return {
        ratio: phi,
        scale: Array.from(
          { length: steps },
          (_, index) => positive(value(i), 'Base size') * phi ** index,
        ),
      }
    }
    return { longer: value(i) / phi, shorter: value(i) - value(i) / phi }
  },
)
add(
  'spacing-calculator type-scale',
  [
    n('base', 'Base size (px)', 16),
    n('ratio', 'Scale ratio', 1.25),
    n('steps', 'Steps', 8),
    choice('format', 'Output format', ['values', 'css']),
  ],
  (i) => {
    const steps = num(i, 'steps', 8)
    if (!Number.isSafeInteger(steps) || steps < 1 || steps > 30)
      throw new Error('Use 1–30 scale steps.')
    const base = positive(num(i, 'base', 16), 'Base size'),
      ratio = positive(num(i, 'ratio', 1.25), 'Scale ratio')
    const scale = Object.fromEntries(
      Array.from({ length: steps }, (_, x) => [`step-${x}`, base * ratio ** x]),
    )
    if (Object.values(scale).some((value) => !Number.isFinite(value)))
      throw new Error('This scale is too large.')
    return opt(i, 'format') === 'css'
      ? ':root {\n' +
          Object.entries(scale)
            .map(([key, value]) => `  --${key}: ${Number(value.toFixed(4))}px;`)
            .join('\n') +
          '\n}'
      : scale
  },
)
add(
  'clamp-generator responsive-font-calculator',
  [
    n('min', 'Minimum size (px)', 16),
    n('max', 'Maximum size (px)', 48),
    n('from', 'Minimum viewport (px)', 375),
    n('to', 'Maximum viewport (px)', 1440),
  ],
  (i) => {
    const min = num(i, 'min'),
      max = num(i, 'max'),
      from = num(i, 'from'),
      to = num(i, 'to')
    if (to <= from) throw new Error('Maximum viewport must exceed minimum viewport.')
    const slope = (max - min) / (to - from)
    return `font-size: clamp(${min}px, ${+(min - slope * from).toFixed(5)}px + ${+(100 * slope).toFixed(5)}vw, ${max}px);`
  },
)

const units: Record<string, Record<string, number>> = {
  length: {
    m: 1,
    km: 1000,
    cm: 0.01,
    mm: 0.001,
    inches: 0.0254,
    feet: 0.3048,
    yards: 0.9144,
    miles: 1609.344,
  },
  weight: {
    kg: 1,
    g: 0.001,
    mg: 0.000001,
    tonnes: 1000,
    pounds: 0.45359237,
    ounces: 0.028349523125,
  },
  speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knots: 0.514444444444 },
  area: {
    'm²': 1,
    'km²': 1e6,
    'cm²': 0.0001,
    hectares: 10000,
    acres: 4046.8564224,
    'ft²': 0.09290304,
  },
  volume: {
    liters: 1,
    ml: 0.001,
    'm³': 1000,
    'US gallons': 3.785411784,
    'UK gallons': 4.54609,
    'US cups': 0.2365882365,
  },
  bytes: {
    bytes: 1,
    bits: 0.125,
    KB: 1000,
    MB: 1e6,
    GB: 1e9,
    TB: 1e12,
    KiB: 1024,
    MiB: 1048576,
    GiB: 1073741824,
  },
}
for (const [kind, map] of Object.entries(units))
  add(
    `${kind}-converter`,
    [
      n('value', 'Value', 1),
      choice('from', 'From', Object.keys(map)),
      choice('to', 'To', Object.keys(map).reverse()),
    ],
    (i) => ({ result: (value(i) * map[opt(i, 'from')]!) / map[opt(i, 'to')]!, unit: opt(i, 'to') }),
  )
add(
  'temperature-converter',
  [
    n('value', 'Temperature', 20),
    choice('from', 'From', ['Celsius', 'Fahrenheit', 'Kelvin']),
    choice('to', 'To', ['Fahrenheit', 'Celsius', 'Kelvin']),
  ],
  (i) => {
    const from = opt(i, 'from'),
      to = opt(i, 'to'),
      c =
        from === 'Celsius'
          ? value(i)
          : from === 'Kelvin'
            ? value(i) - 273.15
            : ((value(i) - 32) * 5) / 9
    if (c < -273.15) throw new Error('Temperature cannot be below absolute zero.')
    return {
      result: to === 'Celsius' ? c : to === 'Kelvin' ? c + 273.15 : (c * 9) / 5 + 32,
      unit: to,
    }
  },
)
const unitFamilies: Record<string, Record<string, number>> = {
  length: units.length!,
  mass: units.weight!,
  temperature: { Celsius: 1, Fahrenheit: 1, Kelvin: 1 },
  data: units.bytes!,
  speed: units.speed!,
  area: units.area!,
  volume: units.volume!,
}
export function unitConverterFields(options: Record<string, string> = {}): KitField[] {
  const family = Object.hasOwn(unitFamilies, options.family || '') ? options.family! : 'length'
  const names = Object.keys(unitFamilies[family]!)
  return [
    { ...choice('family', 'Unit family', Object.keys(unitFamilies)), value: family },
    n('value', 'Value', 1),
    choice('from', 'From', names),
    { ...choice('to', 'To', names), value: names[1] || names[0]! },
  ]
}
add('unit-converter', unitConverterFields(), (i) => {
  const family = opt(i, 'family', 'length')
  if (!Object.hasOwn(unitFamilies, family)) throw new Error('Choose a supported unit family.')
  const map = unitFamilies[family]!,
    names = Object.keys(map),
    from = opt(i, 'from', names[0]!),
    to = opt(i, 'to', names[1] || names[0]!)
  if (!Object.hasOwn(map, from) || !Object.hasOwn(map, to))
    throw new Error(`Choose ${family} units for both From and To.`)
  const original = num(i, 'value', 1)
  let result: number
  if (family === 'temperature') {
    const celsius =
      from === 'Celsius'
        ? original
        : from === 'Kelvin'
          ? original - 273.15
          : ((original - 32) * 5) / 9
    if (celsius < -273.15 - 1e-9) throw new Error('Temperature cannot be below absolute zero.')
    result =
      to === 'Celsius' ? celsius : to === 'Kelvin' ? celsius + 273.15 : (celsius * 9) / 5 + 32
  } else result = (original * map[from]!) / map[to]!
  return { value: original, family, from, to, result }
})
add('date-difference duration-calculator', dateFields, (i) => {
  const ms = date(i, 'end').valueOf() - date(i).valueOf()
  return {
    milliseconds: ms,
    seconds: ms / 1000,
    minutes: ms / 60000,
    hours: ms / 3600000,
    days: ms / 86400000,
  }
})
add('add-days', [dateFields[0]!, n('days', 'Days to add (negative to subtract)', 30)], (i) => {
  const d = date(i)
  d.setUTCDate(d.getUTCDate() + num(i, 'days'))
  return { result: d.toISOString() }
})
add('working-days', dateFields, (i) => {
  const a = date(i),
    b = date(i, 'end')
  if (Math.abs(b.valueOf() - a.valueOf()) > 86400000 * 36600)
    throw new Error('Use a date range shorter than 100 years.')
  let days = 0
  for (const d = new Date(a); d <= b; d.setUTCDate(d.getUTCDate() + 1))
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days++
  return { weekdaysInclusive: days, note: 'Weekends excluded; public holidays are not deducted.' }
})
add('week-number', [dateFields[0]!], (i) => {
  const d = date(i)
  d.setUTCHours(0, 0, 0, 0)
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return {
    ISOYear: d.getUTCFullYear(),
    ISOWeek: Math.ceil(((d.valueOf() - y.valueOf()) / 86400000 + 1) / 7),
  }
})
add('iso-8601-formatter', [t('date', 'Date with timezone', '2026-01-01T12:00:00Z')], (i) => ({
  ISO8601: date(i).toISOString(),
  UTC: date(i).toUTCString(),
  unixSeconds: date(i).valueOf() / 1000,
}))
add('unix-timestamp', [t('date', 'Timestamp (seconds) or ISO date', '1735689600')], (i) => {
  const raw = opt(i, 'date'),
    d = /^-?\d+(\.\d+)?$/.test(raw) ? new Date(Number(raw) * 1000) : date(i)
  return { ISO8601: d.toISOString(), seconds: d.valueOf() / 1000, milliseconds: d.valueOf() }
})
add(
  'timezone-converter',
  [
    t('date', 'Date with source offset, e.g. +01:00', '2026-01-01T12:00:00+01:00'),
    t('zone', 'Destination IANA timezone', 'Africa/Casablanca'),
  ],
  (i) => ({
    converted: new Intl.DateTimeFormat('en-GB', {
      timeZone: opt(i, 'zone'),
      dateStyle: 'full',
      timeStyle: 'long',
    }).format(date(i)),
    UTC: date(i).toISOString(),
  }),
)
add('relative-time', [t('date', 'Date with timezone', '2026-01-01T00:00:00Z')], (i) => {
  const seconds = (date(i).valueOf() - Date.now()) / 1000
  const [unit, size] =
    Math.abs(seconds) > 86400 * 365
      ? ['year', 86400 * 365]
      : Math.abs(seconds) > 86400
        ? ['day', 86400]
        : Math.abs(seconds) > 3600
          ? ['hour', 3600]
          : ['minute', 60]
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    Math.round(seconds / Number(size)),
    unit as Intl.RelativeTimeFormatUnit,
  )
})
add(
  'time-calculator',
  [t('time', 'Duration (HH:MM:SS)', '01:30:00'), n('seconds', 'Seconds to add', 3600)],
  (i) => {
    const a = opt(i, 'time').split(':').map(Number)
    if (a.length !== 3 || a.some((v) => !Number.isFinite(v))) throw new Error('Use HH:MM:SS.')
    const total = a[0]! * 3600 + a[1]! * 60 + a[2]! + num(i, 'seconds')
    return {
      seconds: total,
      hours: total / 3600,
      duration: `${Math.floor(Math.abs(total) / 3600)}:${String(Math.floor(Math.abs(total) / 60) % 60).padStart(2, '0')}:${String(Math.abs(total) % 60).padStart(2, '0')}`,
      negative: total < 0,
    }
  },
)
add(
  'age-calculator',
  [
    t('date', 'Date of birth', '2000-01-01'),
    t('end', 'As of date', new Date().toISOString().slice(0, 10)),
  ],
  (i) => {
    const birth = date(i),
      end = date(i, 'end')
    if (end < birth) throw new Error('The end date must follow the birth date.')
    let y = end.getUTCFullYear() - birth.getUTCFullYear()
    if (
      end.getUTCMonth() < birth.getUTCMonth() ||
      (end.getUTCMonth() === birth.getUTCMonth() && end.getUTCDate() < birth.getUTCDate())
    )
      y--
    return { years: y, days: Math.floor((end.valueOf() - birth.valueOf()) / 86400000) }
  },
)
add('bmi-calculator', [n('weight', 'Weight (kg)', 70), n('height', 'Height (cm)', 175)], (i) => ({
  BMI: num(i, 'weight') / (positive(num(i, 'height'), 'Height') / 100) ** 2,
  note: 'Screening calculation for adults; not a diagnosis.',
}))
add(
  'calorie-calculator',
  [
    n('weight', 'Weight (kg)', 70),
    n('height', 'Height (cm)', 175),
    n('age', 'Age (years)', 30),
    choice('sex', 'Formula parameter', ['male', 'female']),
    n('activity', 'Activity multiplier', 1.4),
  ],
  (i) => {
    const bmr =
      10 * num(i, 'weight') +
      6.25 * num(i, 'height') -
      5 * num(i, 'age') +
      (opt(i, 'sex') === 'male' ? 5 : -161)
    return {
      estimatedBMR: bmr,
      estimatedDailyCalories: bmr * num(i, 'activity'),
      formula: 'Mifflin–St Jeor estimate',
    }
  },
)
add(
  'fuel-cost-calculator',
  [
    n('distance', 'Distance (km)', 100),
    n('consumption', 'Consumption (L/100km)', 7),
    n('price', 'Price per liter', 1.5),
  ],
  (i) => ({
    liters: (num(i, 'distance') * num(i, 'consumption')) / 100,
    cost: ((num(i, 'distance') * num(i, 'consumption')) / 100) * num(i, 'price'),
  }),
)
add(
  'electricity-cost-calculator',
  [n('watts', 'Power (W)', 1000), n('hours', 'Hours used', 4), n('price', 'Price per kWh', 0.2)],
  (i) => ({
    kWh: (num(i, 'watts') / 1000) * num(i, 'hours'),
    cost: (num(i, 'watts') / 1000) * num(i, 'hours') * num(i, 'price'),
  }),
)
add(
  'pace-calculator',
  [n('distance', 'Distance (km)', 5), n('minutes', 'Time (minutes)', 30)],
  (i) => ({
    minutesPerKm: num(i, 'minutes') / positive(num(i, 'distance'), 'Distance'),
    kmPerHour: (num(i, 'distance') / positive(num(i, 'minutes'), 'Minutes')) * 60,
  }),
)

add(
  'random-number',
  [n('min', 'Minimum integer', 1), n('max', 'Maximum integer', 100), n('count', 'How many', 1)],
  (i) => {
    const min = num(i, 'min'),
      max = num(i, 'max')
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min)
      throw new Error('Use an inclusive integer range with maximum ≥ minimum.')
    return Array.from(
      { length: Math.min(10000, Math.max(1, num(i, 'count'))) },
      () => min + randomInt(max - min + 1),
    )
  },
)
add('random-color', [n('count', 'How many', 5)], (i) =>
  Array.from(
    { length: Math.min(1000, Math.max(1, num(i, 'count'))) },
    () => '#' + randomInt(16777216).toString(16).padStart(6, '0'),
  ),
)
add('random-name', [n('count', 'How many', 5)], (i) =>
  Array.from({ length: Math.min(1000, Math.max(1, num(i, 'count'))) }, () => {
    const first = [
      'Amina',
      'Omar',
      'Yuki',
      'Sofia',
      'Idris',
      'Lina',
      'Mateo',
      'Noor',
      'Zoe',
      'Adam',
    ]
    const last = ['Bennani', 'Sato', 'Costa', 'Silva', 'Martin', 'Rahman', 'Kim', 'Patel']
    return first[randomInt(first.length)] + ' ' + last[randomInt(last.length)]
  }),
)
add('random-picker', [], (i) => {
  const a = i.text.split('\n').filter((v) => v.trim())
  if (!a.length) throw new Error('Enter one option per line.')
  return a[randomInt(a.length)]
})
add('dice-roller', [n('sides', 'Sides', 6), n('count', 'Dice', 2)], (i) => {
  const a = Array.from(
    { length: Math.min(1000, Math.max(1, num(i, 'count'))) },
    () => 1 + randomInt(num(i, 'sides')),
  )
  return { rolls: a, total: a.reduce((x, y) => x + y, 0) }
})
add(
  'number-base-converter',
  [t('value', 'Integer', '255'), n('from', 'Input base', 10), n('to', 'Output base', 16)],
  (i) => {
    const from = num(i, 'from'),
      to = num(i, 'to')
    if (![from, to].every((v) => Number.isInteger(v) && v >= 2 && v <= 36))
      throw new Error('Bases must be integers from 2 to 36.')
    let sign = 1n,
      s = opt(i, 'value').toLowerCase()
    if (s.startsWith('-')) {
      sign = -1n
      s = s.slice(1)
    }
    let v = 0n
    for (const c of s) {
      const d = '0123456789abcdefghijklmnopqrstuvwxyz'.indexOf(c)
      if (d < 0 || d >= from) throw new Error('Invalid digit for the input base.')
      v = v * BigInt(from) + BigInt(d)
    }
    return (v * sign).toString(to)
  },
)
add('roman-numerals', [t('value', 'Integer (1–3999) or Roman numeral', '2026')], (i) => {
  const pairs: [string, number][] = [
    ['M', 1000],
    ['CM', 900],
    ['D', 500],
    ['CD', 400],
    ['C', 100],
    ['XC', 90],
    ['L', 50],
    ['XL', 40],
    ['X', 10],
    ['IX', 9],
    ['V', 5],
    ['IV', 4],
    ['I', 1],
  ]
  const raw = opt(i, 'value').toUpperCase()
  if (/^\d+$/.test(raw)) {
    let v = Number(raw)
    if (v < 1 || v > 3999) throw new Error('Use an integer from 1 to 3999.')
    let out = ''
    for (const [r, n] of pairs)
      while (v >= n) {
        out += r
        v -= n
      }
    return out
  }
  if (!/^(?=.)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(raw))
    throw new Error('Invalid Roman numeral.')
  let at = 0,
    sum = 0
  for (const [r, n] of pairs)
    while (raw.slice(at).startsWith(r)) {
      sum += n
      at += r.length
    }
  return sum
})
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
function words(v: number): string {
  if (v < 20) return small[v]!
  if (v < 100)
    return (
      ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'][
        Math.floor(v / 10)
      ] + (v % 10 ? '-' + words(v % 10) : '')
    )
  for (const [size, label] of [
    [1e12, 'trillion'],
    [1e9, 'billion'],
    [1e6, 'million'],
    [1000, 'thousand'],
    [100, 'hundred'],
  ] as const)
    if (v >= size)
      return words(Math.floor(v / size)) + ' ' + label + (v % size ? ' ' + words(v % size) : '')
  return ''
}
add(
  'number-to-words amount-in-words',
  [
    n('value', 'Amount (up to 999 trillion)', 1234.56),
    t('currency', 'Currency label (optional)', ''),
  ],
  (i) => {
    const v = value(i)
    if (Math.abs(v) >= 1e15) throw new Error('Use an amount below 1 quadrillion.')
    const whole = Math.floor(Math.abs(v)),
      cents = Math.round((Math.abs(v) - whole) * 100)
    return `${v < 0 ? 'minus ' : ''}${words(whole)}${opt(i, 'currency') ? ' ' + opt(i, 'currency') : ''}${cents ? ' and ' + cents + '/100' : ''}`
  },
)

add(
  'salary-calculator',
  [
    n('value', 'Gross annual salary', 60000),
    n('rate', 'Estimated total deductions (%)', 20),
    n('hours', 'Weekly hours', 40),
  ],
  (i) => ({
    estimatedAnnualNet: value(i) * (1 - rate(i)),
    estimatedMonthlyNet: (value(i) * (1 - rate(i))) / 12,
    grossHourly: value(i) / 52 / positive(num(i, 'hours'), 'Hours'),
    note: 'Flat-rate estimate, not jurisdiction-specific payroll.',
  }),
)
add(
  'roi-calculator',
  [n('value', 'Investment cost', 1000), n('other', 'Final value', 1500), n('years', 'Holding period (years)', 1)],
  (i) => {
    const initial = positive(value(i), 'Investment cost'), final = num(i, 'other'), years = positive(num(i,'years',1),'Holding period')
    if (final < 0) throw new Error('Final value cannot be negative.')
    return { profit: final-initial, ROIPercent: (final-initial)/initial*100, annualizedReturnPercent: ((final/initial)**(1/years)-1)*100 }
  },
)
add(
  'freelance-rate-calculator',
  [
    n('value', 'Target annual income', 60000),
    n('expenses', 'Annual expenses', 10000),
    n('hours', 'Billable hours per week', 25),
    n('weeks', 'Working weeks', 46),
    n('tax', 'Estimated tax (%)', 20),
    n('dayHours', 'Billable hours per day', 8),
  ],
  (i) => {
    const income=value(i), expenses=num(i,'expenses'), tax=num(i,'tax',20)/100, dayHours=positive(num(i,'dayHours',8),'Hours per day')
    if (income<0 || expenses<0 || tax<0 || tax>=1) throw new Error('Use non-negative income/expenses and tax below 100%.')
    const annualRevenue = income/(1-tax)+expenses, annualHours=positive(num(i,'hours'),'Hours per week')*positive(num(i,'weeks'),'Working weeks'), hourlyRate=annualRevenue/annualHours
    return { hourlyRate, dayRate:hourlyRate*dayHours, annualRevenue, estimatedTax:income/(1-tax)-income, note:'Flat tax estimate applied to profit after expenses.' }
  },
)
add('profit-margin', [n('cost', 'Cost', 70), n('price', 'Selling price', 100)], (i) => {
  const cost = num(i, 'cost'),
    price = num(i, 'price')
  return {
    profit: price - cost,
    marginPercent: ((price - cost) / positive(price, 'Price')) * 100,
    markupPercent: ((price - cost) / positive(cost, 'Cost')) * 100,
  }
})
add('markup-calculator', [n('cost', 'Cost', 100), n('markup', 'Markup (%)', 25)], (i) => {
  const cost = num(i, 'cost', 100),
    markup = num(i, 'markup', 25)
  if (cost < 0 || markup < 0) throw new Error('Cost and markup must be zero or greater.')
  const profit = (cost * markup) / 100,
    sellingPrice = cost + profit
  return {
    cost,
    markupPercent: markup,
    profit,
    sellingPrice,
    marginPercent: sellingPrice ? (profit / sellingPrice) * 100 : 0,
  }
})
add(
  'break-even-calculator',
  [
    n('fixed', 'Fixed costs', 10000),
    n('price', 'Price per unit', 100),
    n('cost', 'Variable cost per unit', 40),
  ],
  (i) => {
    const fixed = num(i, 'fixed'),
      price = num(i, 'price'),
      cost = num(i, 'cost')
    if (fixed < 0 || cost < 0) throw new Error('Costs must be zero or greater.')
    const units = fixed / positive(price - cost, 'Unit contribution')
    return {
      unitsToBreakEven: Math.ceil(units),
      exactUnits: units,
      breakEvenRevenue: units * price,
      minimumWholeUnitsRevenue: Math.ceil(units) * price,
    }
  },
)
add(
  'revenue-calculator',
  [
    n('price', 'Price per unit', 25),
    n('quantity', 'Units sold per month', 100),
    n('growth', 'Monthly growth (%)', 0),
    n('months', 'Projection months', 12),
  ],
  (i) => {
    const price = num(i, 'price'),
      quantity = num(i, 'quantity'),
      growth = num(i, 'growth'),
      months = num(i, 'months', 12)
    if (price < 0 || quantity < 0 || growth < -100)
      throw new Error('Price and quantity cannot be negative; growth must be at least −100%.')
    if (!Number.isSafeInteger(months) || months < 1 || months > 1200)
      throw new Error('Project 1–1,200 months.')
    const revenue = price * quantity,
      projection = Array.from({ length: months }, (_, index) => ({
        month: index + 1,
        revenue: revenue * (1 + growth / 100) ** index,
      }))
    const totalRevenue = projection.reduce((total, month) => total + month.revenue, 0)
    if (!Number.isFinite(totalRevenue)) throw new Error('This projection is too large.')
    return { revenue, projection, totalRevenue }
  },
)
add('commission-calculator', [...percentFields, n('base', 'Base earnings', 0)], (i) => {
  const base = num(i, 'base'),
    commission = value(i) * rate(i)
  if (base < 0 || value(i) < 0 || rate(i) < 0)
    throw new Error('Sales, commission rate and base earnings must be zero or greater.')
  return { base, commission, totalEarnings: base + commission }
})
add(
  'roas-calculator',
  [n('revenue', 'Advertising revenue', 5000), n('cost', 'Advertising spend', 1000)],
  (i) => ({ ROAS: num(i, 'revenue') / positive(num(i, 'cost'), 'Spend') }),
)
add(
  'conversion-rate ctr-calculator',
  [n('value', 'Conversions / clicks', 50), n('other', 'Visitors / impressions', 1000)],
  (i) => ({ ratePercent: (value(i) / positive(num(i, 'other'), 'Total')) * 100 }),
)
add(
  'cpm-calculator',
  [n('cost', 'Advertising spend', 100), n('impressions', 'Impressions', 10000)],
  (i) => ({ CPM: (num(i, 'cost') / positive(num(i, 'impressions'), 'Impressions')) * 1000 }),
)
add('cpc-calculator', [n('cost', 'Advertising spend', 100), n('clicks', 'Clicks', 200)], (i) => ({
  CPC: num(i, 'cost') / positive(num(i, 'clicks'), 'Clicks'),
}))
add(
  'invoice-hours',
  [n('hours', 'Hours', 8), n('minutes', 'Additional minutes', 30), n('rate', 'Hourly rate', 50)],
  (i) => ({
    decimalHours: num(i, 'hours') + num(i, 'minutes') / 60,
    total: (num(i, 'hours') + num(i, 'minutes') / 60) * num(i, 'rate'),
  }),
)

export const CALCULATOR_SLUGS = Object.keys(CALCULATORS)
export function calculatorFields(slug: string, options: Record<string, string> = {}) {
  if (slug === 'unit-converter') return unitConverterFields(options)
  return CALCULATORS[slug]?.fields || []
}
export async function runCalculator(slug: string, input: KitInput): Promise<KitResult> {
  const calculator = CALCULATORS[slug]
  if (!calculator) throw new Error(`Unknown calculator: ${slug}`)
  return textResult(normalize(calculator.run(input)))
}
