import type { KitInput, KitResult } from '../types'
import { inputText, num, opt, textResult } from '../common'
import { runDataParity } from '../data-parity/core'

type Row = Record<string, unknown>
const unsafeKey = (key: string) => ['__proto__', 'constructor', 'prototype'].includes(key)
function json(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (e) {
    throw new Error(`Invalid JSON: ${(e as Error).message}`)
  }
}
function rows(value: unknown): Row[] {
  if (!Array.isArray(value) || value.some((r) => !r || typeof r !== 'object' || Array.isArray(r)))
    throw new Error('Use a JSON array of objects.')
  return value as Row[]
}
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, sortKeys(v)]),
    )
  return value
}
function flatten(value: unknown, prefix = '', output: Row = Object.create(null)): Row {
  if (value && typeof value === 'object' && Object.keys(value).length)
    for (const [key, v] of Object.entries(value))
      flatten(v, prefix ? `${prefix}.${key}` : key, output)
  else output[prefix] = value
  return output
}
function infer(value: unknown): unknown {
  if (value === null) return { type: 'null' }
  if (Array.isArray(value))
    return { type: 'array', ...(value.length ? { items: infer(value[0]) } : {}) }
  if (typeof value === 'object')
    return {
      type: 'object',
      properties: Object.fromEntries(Object.entries(value as Row).map(([k, v]) => [k, infer(v)])),
      required: Object.keys(value as Row),
    }
  return { type: Number.isInteger(value) ? 'integer' : typeof value }
}
const quote = (v: unknown) =>
  v === null || v === undefined
    ? 'NULL'
    : typeof v === 'number'
      ? String(v)
      : typeof v === 'boolean'
        ? v
          ? 'TRUE'
          : 'FALSE'
        : `'${String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''")}'`
function sql(data: Row[], table: string) {
  if (!/^[a-zA-Z_]\w*$/.test(table))
    throw new Error('Use a table name containing letters, numbers and underscores.')
  const columns = [...new Set(data.flatMap((r) => Object.keys(r)))]
  const identifier = (s: string) => '"' + s.replace(/"/g, '""') + '"'
  return data
    .map(
      (row) =>
        `INSERT INTO ${identifier(table)} (${columns.map(identifier).join(', ')}) VALUES (${columns.map((c) => quote(row[c])).join(', ')});`,
    )
    .join('\n')
}
export const DATA_SLUGS =
  'spreadsheet-editor csv-studio json-studio csv-analyzer csv-cleaner csv-chart csv-duplicates csv-missing csv-split-column csv-merge-columns csv-sort-filter csv-to-json json-to-csv json-formatter json-validator json-viewer json-schema json-diff tsv-to-csv csv-to-tsv csv-delimiter-converter csv-validator csv-formatter yaml-json json-minifier json-sort-keys json-flatten json-unflatten json-escape json-unescape json-path json-to-typescript csv-to-sql json-to-sql mock-data-generator mock-csv mock-json sql-insert-generator'.split(
    ' ',
  )
export async function runData(slug: string, input: KitInput): Promise<KitResult> {
  const text = await inputText(input)
  const enhanced = await runDataParity(slug, input, text)
  if (enhanced) return enhanced
  if (slug.startsWith('mock-')) {
    const count = Math.min(10000, Math.max(1, num(input, 'count', 10)))
    const names = ['Amina', 'Omar', 'Yuki', 'Sofia', 'Idris', 'Lina', 'Mateo', 'Noor']
    const template: Row = text.trim()
      ? (json(text) as Row)
      : { id: 1, name: 'name', email: 'email', active: true }
    if (!template || typeof template !== 'object' || Array.isArray(template))
      throw new Error('Enter a JSON object to use as the generated row template.')
    const data = Array.from({ length: count }, (_, i) =>
      Object.fromEntries(
        Object.entries(template).map(([k, v]) => [
          k,
          k === 'id'
            ? i + 1
            : /email/i.test(k)
              ? `user${i + 1}@example.com`
              : /name/i.test(k)
                ? names[i % names.length]
                : typeof v === 'number'
                  ? v + i
                  : v,
        ]),
      ),
    )
    if (slug === 'mock-csv') {
      const { default: papa } = await import('papaparse')
      return textResult(papa.unparse(data))
    }
    return textResult(data)
  }
  if (slug === 'yaml-json') {
    const yaml = await import('yaml')
    try {
      return textResult(yaml.stringify(JSON.parse(text)))
    } catch {
      return textResult(yaml.parse(text, { maxAliasCount: 100 }))
    }
  }
  if (slug.startsWith('json-') || slug === 'sql-insert-generator') {
    if (slug === 'json-escape') return textResult(JSON.stringify(text).slice(1, -1))
    if (slug === 'json-unescape') return textResult(JSON.parse('"' + text + '"'))
    const value = json(text)
    switch (slug) {
      case 'json-validator':
        return textResult('Valid JSON')
      case 'json-minifier':
        return textResult(JSON.stringify(value))
      case 'json-formatter':
      case 'json-viewer':
      case 'json-studio':
        return textResult(value)
      case 'json-sort-keys':
        return textResult(sortKeys(value))
      case 'json-flatten':
        return textResult(flatten(value))
      case 'json-unflatten': {
        if (!value || typeof value !== 'object' || Array.isArray(value))
          throw new Error('Enter a flat JSON object.')
        const result: Row = Object.create(null)
        for (const [path, v] of Object.entries(value)) {
          const keys = path.split('.')
          if (keys.some(unsafeKey)) throw new Error('This path contains an unsafe object key.')
          let target = result
          keys.forEach((key, n) => {
            if (n === keys.length - 1) target[key] = v
            else {
              target[key] ??= /^\d+$/.test(keys[n + 1]!) ? [] : Object.create(null)
              if (typeof target[key] !== 'object' || target[key] === null)
                throw new Error('Conflicting paths.')
              target = target[key] as Row
            }
          })
        }
        return textResult(result)
      }
      case 'json-path': {
        const { JSONPath } = await import('jsonpath-plus')
        return textResult(
          JSONPath({ path: opt(input, 'column') || '$', json: value as object, eval: false }),
        )
      }
      case 'json-to-csv': {
        const { default: papa } = await import('papaparse')
        return textResult(papa.unparse(rows(value)))
      }
      case 'json-to-sql':
      case 'sql-insert-generator':
        return textResult(sql(rows(value), opt(input, 'table', 'records')))
      case 'json-schema':
        return textResult({
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          ...(infer(value) as object),
        })
      case 'json-diff': {
        const other = json(input.secondary)
        const a = flatten(value),
          b = flatten(other)
        return textResult(
          [...new Set([...Object.keys(a), ...Object.keys(b)])]
            .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
            .map((path) => ({ path, before: a[path], after: b[path] })),
        )
      }
      case 'json-to-typescript': {
        function type(v: unknown): string {
          if (v === null) return 'null'
          if (Array.isArray(v))
            return v.length ? `Array<${[...new Set(v.map(type))].join(' | ')}>` : 'unknown[]'
          if (typeof v === 'object')
            return (
              '{\n' +
              Object.entries(v as Row)
                .map(([k, x]) => `  ${JSON.stringify(k)}: ${type(x)};`)
                .join('\n') +
              '\n}'
            )
          return typeof v
        }
        return textResult(
          `export type ${/^[A-Z]\w*$/.test(opt(input, 'table')) ? opt(input, 'table') : 'Data'} = ${type(value)};`,
        )
      }
    }
  }
  if (slug === 'spreadsheet-editor') {
    if (input.files.length) {
      const { readWorkbook } = await import('../office/xlsx')
      const wb = await readWorkbook(input.files[0]!)
      return textResult({ title: wb.title, sheets: wb.sheets.length, preview: wb.sheets[0]?.rows.slice(0, 20) })
    }
    try {
      return textResult(JSON.parse(text))
    } catch {
      const { default: papa } = await import('papaparse')
      const parsed = papa.parse<string[]>(text, { skipEmptyLines: true })
      return textResult({ rows: parsed.data.length, preview: parsed.data.slice(0, 20) })
    }
  }
  const { default: papa } = await import('papaparse')
  const delimiter = slug.startsWith('tsv-') ? '\t' : opt(input, 'delimiter', ',')
  const parsed = papa.parse<Row>(text, { header: true, skipEmptyLines: true, delimiter })
  if (parsed.errors.length)
    throw new Error(
      parsed.errors
        .slice(0, 5)
        .map((e) => `Row ${(e.row ?? 0) + 1}: ${e.message}`)
        .join('\n'),
    )
  const data = parsed.data
  const columns = parsed.meta.fields || []
  const column = opt(input, 'column') || columns[0] || ''
  if (
    ['csv-split-column', 'csv-merge-columns', 'csv-sort-filter', 'csv-chart'].includes(slug) &&
    !columns.includes(column)
  )
    throw new Error('Choose a column name present in the CSV header.')
  const csv = (r: Row[], sep = delimiter) => textResult(papa.unparse(r, { delimiter: sep }))
  switch (slug) {
    case 'csv-validator':
      return textResult(`Valid CSV: ${data.length} rows, ${columns.length} columns.`)
    case 'csv-to-json':
      return textResult(data)
    case 'csv-to-sql':
      return textResult(sql(data, opt(input, 'table', 'records')))
    case 'tsv-to-csv':
      return csv(data, ',')
    case 'csv-to-tsv':
      return csv(data, '\t')
    case 'csv-delimiter-converter':
      return csv(data, opt(input, 'separator', ';'))
    case 'csv-formatter':
      return csv(data)
    case 'csv-cleaner':
      return csv([
        ...new Map(
          data.map((r) => {
            const clean = Object.fromEntries(
              Object.entries(r).map(([k, v]) => [k.trim(), String(v).trim()]),
            )
            return [JSON.stringify(clean), clean]
          }),
        ).values(),
      ])
    case 'csv-duplicates': {
      const counts = new Map<string, number>()
      data.forEach((r) => {
        const k = JSON.stringify(r)
        counts.set(k, (counts.get(k) || 0) + 1)
      })
      return textResult(
        [...counts].filter(([, n]) => n > 1).map(([r, count]) => ({ row: JSON.parse(r), count })),
      )
    }
    case 'csv-missing':
      return textResult(
        Object.fromEntries(
          columns.map((c) => [
            c,
            { empty: data.filter((r) => r[c] === '' || r[c] == null).length, total: data.length },
          ]),
        ),
      )
    case 'csv-split-column':
      return csv(
        data.map((r) => ({
          ...r,
          ...Object.fromEntries(
            String(r[column])
              .split(opt(input, 'separator', ' '))
              .map((v, n) => [`${column}_${n + 1}`, v]),
          ),
        })),
      )
    case 'csv-merge-columns': {
      const other = opt(input, 'secondColumn')
      if (!columns.includes(other)) throw new Error('Enter the second column name.')
      return csv(
        data.map((r) => ({
          ...r,
          merged: `${r[column]}${opt(input, 'separator', ' ')}${r[other]}`,
        })),
      )
    }
    case 'csv-sort-filter':
      return csv(
        [...data]
          .filter((r) => !input.secondary || String(r[column]).includes(input.secondary))
          .sort(
            (a, b) =>
              String(a[column]).localeCompare(String(b[column]), undefined, { numeric: true }) *
              (opt(input, 'order') === 'descending' ? -1 : 1),
          ),
      )
    case 'csv-chart': {
      const values = data.map((r) => Number(r[column]))
      if (values.some((v) => !Number.isFinite(v)))
        throw new Error('Choose a column containing only numbers.')
      const max = Math.max(1, ...values.map(Math.abs))
      const labels = data
        .slice(0, 100)
        .map(
          (r, n) =>
            `<text x="10" y="${n * 28 + 20}" font-size="11">${String(r[columns[0]!]).replace(/[<>&]/g, '')}</text><rect x="180" y="${n * 28 + 5}" width="${(Math.abs(values[n]!) / max) * 500}" height="18" fill="#ff6b00"/><text x="690" y="${n * 28 + 19}" font-size="11">${values[n]}</text>`,
        )
        .join('')
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="780" height="${Math.max(50, Math.min(100, data.length) * 28)}" style="background:white;color:black;font-family:sans-serif">${labels}</svg>`
      return {
        files: [{ name: 'chart.svg', blob: new Blob([svg], { type: 'image/svg+xml' }) }],
        preview: 'image',
      }
    }
    case 'spreadsheet-editor':
    case 'csv-studio':
    case 'csv-analyzer':
      return textResult({
        rows: data.length,
        columns: columns.map((c) => {
          const filled = data.map((r) => String(r[c] ?? '')).filter(Boolean)
          const values = filled.map(Number)
          const numeric = values.length > 0 && values.every(Number.isFinite)
          return {
            name: c,
            missing: data.length - filled.length,
            unique: new Set(filled).size,
            type: numeric ? 'number' : 'text',
            ...(numeric
              ? {
                  min: Math.min(...values),
                  max: Math.max(...values),
                  mean: values.reduce((a, b) => a + b, 0) / values.length,
                }
              : {}),
          }
        }),
        preview: data.slice(0, 20),
      })
  }
  throw new Error(`Unknown data operation: ${slug}`)
}
