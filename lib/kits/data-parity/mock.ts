import type { KitInput, KitResult } from '../types'
import { num, opt } from '../common'
import { dataSql, flattenSpreadsheet, type DataRow } from './core'

const firstNames = [
  'Amina',
  'Omar',
  'Lina',
  'Noor',
  'Yuki',
  'Sofia',
  'Idris',
  'Mateo',
  'Maya',
  'Leo',
  'Sara',
  'Daniel',
]
const lastNames = [
  'Naim',
  'Martin',
  'Hassan',
  'Silva',
  'Chen',
  'Tanaka',
  'Garcia',
  'Williams',
  'Patel',
  'Brown',
]
const cities = ['Rabat', 'Casablanca', 'Paris', 'Lisbon', 'Tokyo', 'Toronto', 'Amsterdam', 'Berlin']
const countries = ['Morocco', 'France', 'Portugal', 'Japan', 'Canada', 'Netherlands', 'Germany']
const words = [
  'clear',
  'bright',
  'open',
  'useful',
  'daily',
  'simple',
  'creative',
  'local',
  'fresh',
  'calm',
]
const companies = [
  'Atlas Studio',
  'Northwind Labs',
  'Cedar Works',
  'Harbor Design',
  'Maple Systems',
]
function randomSource(seed: string) {
  if (!seed) return () => crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296
  let state = 2166136261
  for (const character of seed) {
    state ^= character.charCodeAt(0)
    state = Math.imul(state, 16777619)
  }
  return () => {
    state += 0x6d2b79f5
    let n = state
    n = Math.imul(n ^ (n >>> 15), n | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}
export const MOCK_TEMPLATES: Record<string, DataRow> = {
  users: {
    id: 'sequence',
    firstName: 'firstName',
    lastName: 'lastName',
    email: 'email',
    phone: 'phone',
    address: 'address',
    city: 'city',
    country: 'country',
    company: 'company',
    active: 'boolean',
    joined: { type: 'date', from: '2020-01-01', to: '2026-12-31' },
  },
  orders: {
    id: 'sequence',
    orderId: 'uuid',
    customerName: 'fullName',
    customerEmail: 'email',
    product: { type: 'enum', values: ['Notebook', 'Headphones', 'Keyboard', 'Monitor', 'Camera'] },
    quantity: { type: 'integer', min: 1, max: 12 },
    price: { type: 'price', min: 5, max: 500 },
    status: { type: 'enum', values: ['pending', 'paid', 'shipped', 'completed'] },
    orderedAt: { type: 'date', from: '2024-01-01', to: '2026-12-31' },
  },
}
export function mockRecords(schema: DataRow, count: number, seed = ''): DataRow[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > 10000)
    throw new Error('Generate 1–10,000 records.')
  if (!Object.keys(schema).length || Object.keys(schema).length > 250)
    throw new Error('Use a schema with 1–250 fields.')
  const random = randomSource(seed),
    pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]!
  let nodes = 0
  const supported = new Set(
    'sequence firstName lastName fullName name email phone address city country company uuid boolean integer int number float price date url word sentence paragraph enum constant array object'.split(
      ' ',
    ),
  )
  function generate(descriptor: unknown, key: string, index: number, depth: number): unknown {
    if (++nodes > 500000)
      throw new Error('This schema produces too many values. Reduce records or array lengths.')
    if (depth > 10) throw new Error('Mock schemas can nest up to 10 levels.')
    if (Array.isArray(descriptor))
      return descriptor.map((value) => generate(value, key, index, depth + 1))
    const object = descriptor && typeof descriptor === 'object' ? (descriptor as DataRow) : null
    if (object && !Object.hasOwn(object, 'type'))
      return Object.fromEntries(
        Object.entries(object).map(([name, value]) => [
          name,
          generate(value, name, index, depth + 1),
        ]),
      )
    let type = object
      ? String(object.type)
      : typeof descriptor === 'string' && supported.has(descriptor)
        ? descriptor
        : ''
    if (!type) {
      if (key === 'id') return index + 1
      if (/email/i.test(key)) type = 'email'
      else if (/name/i.test(key)) type = 'fullName'
      else return typeof descriptor === 'number' ? descriptor + index : descriptor
    }
    if (!supported.has(type)) throw new Error(`Unsupported mock field type "${type}".`)
    const settings = object || {}
    if (type === 'constant') return settings.value ?? null
    if (type === 'sequence') {
      const value = Number(settings.start ?? 1) + index * Number(settings.step ?? 1)
      if (!Number.isFinite(value)) throw new Error(`Use finite sequence settings for ${key}.`)
      return value
    }
    if (type === 'firstName') return pick(firstNames)
    if (type === 'lastName') return pick(lastNames)
    if (type === 'name' || type === 'fullName') return `${pick(firstNames)} ${pick(lastNames)}`
    if (type === 'email')
      return `${pick(firstNames).toLowerCase()}.${pick(lastNames).toLowerCase()}${index + 1}@example.com`
    if (type === 'phone')
      return '+1 202 555 ' + String(100 + Math.floor(random() * 100)).padStart(4, '0')
    if (type === 'city') return pick(cities)
    if (type === 'country') return pick(countries)
    if (type === 'company') return pick(companies)
    if (type === 'address')
      return `${1 + Math.floor(random() * 999)} ${pick(['Oak', 'Maple', 'Cedar', 'River', 'Market'])} Street`
    if (type === 'boolean') return random() >= 0.5
    if (type === 'uuid') {
      const bytes = Array.from({ length: 16 }, () => Math.floor(random() * 256))
      bytes[6] = (bytes[6]! & 15) | 64
      bytes[8] = (bytes[8]! & 63) | 128
      const hex = bytes.map((value) => value.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    }
    if (['integer', 'int', 'number', 'float', 'price'].includes(type)) {
      const min = Number(settings.min ?? 0),
        max = Number(settings.max ?? (type === 'price' ? 100 : 1000)),
        digits = Number(settings.decimals ?? 2)
      if (
        !Number.isFinite(min) ||
        !Number.isFinite(max) ||
        !Number.isFinite(max - min) ||
        max < min ||
        !Number.isSafeInteger(digits) ||
        digits < 0 ||
        digits > 8
      )
        throw new Error(`Invalid numeric range for ${key}.`)
      if (type === 'integer' || type === 'int') {
        if (
          !Number.isSafeInteger(min) ||
          !Number.isSafeInteger(max) ||
          max - min > Number.MAX_SAFE_INTEGER
        )
          throw new Error(`Use safe integer bounds for ${key}.`)
        return min + Math.floor(random() * (max - min + 1))
      }
      return Number((min + random() * (max - min)).toFixed(digits))
    }
    if (type === 'date') {
      const from = new Date(String(settings.from ?? '2020-01-01')).valueOf(),
        to = new Date(String(settings.to ?? '2026-12-31')).valueOf()
      if (!Number.isFinite(from) || !Number.isFinite(to) || to < from)
        throw new Error(`Invalid date range for ${key}.`)
      for (const value of [settings.from, settings.to])
        if (value !== undefined) {
          const text = String(value),
            calendar = text.slice(0, 10),
            parsed = new Date(calendar + 'T00:00:00Z')
          if (
            !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(text) ||
            !Number.isFinite(parsed.valueOf()) ||
            parsed.toISOString().slice(0, 10) !== calendar
          )
            throw new Error(`Use valid ISO calendar dates for ${key}.`)
        }
      return new Date(from + random() * (to - from)).toISOString()
    }
    if (type === 'enum') {
      if (
        !Array.isArray(settings.values) ||
        !settings.values.length ||
        settings.values.length > 1000
      )
        throw new Error(`Add 1–1,000 enum values for ${key}.`)
      return pick(settings.values)
    }
    if (type === 'array') {
      const length = Number(settings.length ?? 3)
      if (!Number.isSafeInteger(length) || length < 0 || length > 50)
        throw new Error(`Use an array length of 0–50 for ${key}.`)
      return Array.from({ length }, (_, item) =>
        generate(settings.items ?? 'word', key, index + item, depth + 1),
      )
    }
    if (type === 'object') {
      const properties = settings.properties
      if (!properties || typeof properties !== 'object' || Array.isArray(properties))
        throw new Error(`Add object properties for ${key}.`)
      return Object.fromEntries(
        Object.entries(properties).map(([name, value]) => [
          name,
          generate(value, name, index, depth + 1),
        ]),
      )
    }
    if (type === 'url') return `https://example.com/${pick(words)}-${index + 1}`
    if (type === 'word') return pick(words)
    const sentence = () => {
      const value = Array.from({ length: 8 }, () => pick(words)).join(' ')
      return value[0]!.toUpperCase() + value.slice(1) + '.'
    }
    return type === 'paragraph' ? Array.from({ length: 4 }, sentence).join(' ') : sentence()
  }
  const output: DataRow[] = []
  let bytes = 0
  for (let index = 0; index < count; index++) {
    const row = Object.fromEntries(
      Object.entries(schema).map(([key, descriptor]) => [key, generate(descriptor, key, index, 0)]),
    )
    bytes += new TextEncoder().encode(JSON.stringify(row)).length
    if (bytes > 32 * 1024 * 1024)
      throw new Error('Generated data exceeds 32 MB. Use fewer records or smaller fields.')
    output.push(row)
  }
  return output
}
export async function generateMock(
  slug: string,
  input: KitInput,
  text: string,
): Promise<KitResult> {
  const template = opt(input, 'template', 'custom'),
    format = opt(input, 'outputFormat', slug === 'mock-csv' ? 'csv' : 'json'),
    count = num(input, 'count', 10)
  if (!['custom', 'users', 'orders'].includes(template) || !['csv', 'json', 'sql'].includes(format))
    throw new Error('Choose a supported dataset and output format.')
  if (new TextEncoder().encode(text).length > 1024 * 1024)
    throw new Error('Use a schema smaller than 1 MB.')
  const source: unknown =
    template === 'custom'
      ? text.trim()
        ? JSON.parse(text)
        : MOCK_TEMPLATES.users
      : MOCK_TEMPLATES[template]
  if (!source || typeof source !== 'object' || Array.isArray(source))
    throw new Error('Enter a JSON object schema.')
  const rows = mockRecords(source as DataRow, count, opt(input, 'seed')),
    flattened = rows.map(flattenSpreadsheet)
  const result =
    format === 'json'
      ? JSON.stringify(rows, null, 2)
      : format === 'sql'
        ? dataSql(flattened, opt(input, 'table', 'records'), true)
        : (await import('papaparse')).default.unparse(flattened, { escapeFormulae: true })
  if (new TextEncoder().encode(result).length > 32 * 1024 * 1024)
    throw new Error('Generated output exceeds 32 MB. Use fewer records or smaller fields.')
  return {
    text: result,
    files: [
      {
        name: `mock-${template === 'custom' ? 'data' : template}.${format}`,
        blob: new Blob([result], {
          type:
            format === 'json'
              ? 'application/json'
              : format === 'csv'
                ? 'text/csv;charset=utf-8'
                : 'application/sql',
        }),
      },
    ],
  }
}
