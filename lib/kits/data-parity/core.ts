import type { KitInput, KitResult } from '../types'
import { escapeHtml, num, opt, textResult } from '../common'

export type DataRow = Record<string, unknown>
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)
const identifier = (value: string) => '"' + value.replace(/"/g, '""') + '"'
const literal = (value: unknown): string =>
  value == null
    ? 'NULL'
    : typeof value === 'number'
      ? String(value)
      : typeof value === 'boolean'
        ? value
          ? 'TRUE'
          : 'FALSE'
        : `'${(typeof value === 'object' ? JSON.stringify(value) : String(value)).replace(/'/g, "''")}'`
const round = (value: number) => Number(value.toPrecision(10))
function objectJson(text: string, label: string): DataRow {
  const value: unknown = JSON.parse(text || '{}')
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be a JSON object.`)
  return value as DataRow
}
function finiteNumeric(values: string[]) {
  return (
    values.length > 0 && values.every((value) => value.trim() && Number.isFinite(Number(value)))
  )
}
export function flattenSpreadsheet(value: DataRow): DataRow {
  const output: DataRow = Object.create(null)
  function visit(current: unknown, path: string, depth: number) {
    if (depth > 30) throw new Error('JSON nesting exceeds 30 levels.')
    if (current && typeof current === 'object' && Object.keys(current).length) {
      for (const [key, next] of Object.entries(current))
        visit(next, path ? `${path}.${key}` : key, depth + 1)
    } else {
      if (own(output, path))
        throw new Error(`Flattened keys collide at "${path}". Rename a source property first.`)
      output[path] = current && typeof current === 'object' ? JSON.stringify(current) : current
    }
  }
  for (const [key, item] of Object.entries(value)) visit(item, key, 0)
  return output
}
function sqlType(values: unknown[]): string {
  const filled = values.filter((value) => value !== '' && value != null)
  if (!filled.length) return 'TEXT'
  if (filled.every((value) => typeof value === 'boolean' || /^(true|false)$/i.test(String(value))))
    return 'BOOLEAN'
  if (filled.every((value) => String(value).trim() && Number.isFinite(Number(value))))
    return filled.every((value) => Number.isInteger(Number(value))) ? 'INTEGER' : 'REAL'
  return 'TEXT'
}
export function dataSql(rows: DataRow[], tableName: string, createTable = false): string {
  if (!/^[a-zA-Z_]\w*$/.test(tableName))
    throw new Error('Use a table name containing letters, numbers and underscores.')
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  if (!columns.length) throw new Error('Add at least one column before creating SQL.')
  const types = new Map(columns.map((column) => [column, sqlType(rows.map((row) => row[column]))]))
  const create = createTable
    ? `CREATE TABLE ${identifier(tableName)} (\n${columns.map((column) => `  ${identifier(column)} ${types.get(column)}`).join(',\n')}\n);\n\n`
    : ''
  return (
    create +
    rows
      .map(
        (row) =>
          `INSERT INTO ${identifier(tableName)} (${columns.map(identifier).join(', ')}) VALUES (${columns.map((column) => literal(row[column] === '' && types.get(column) !== 'TEXT' ? null : row[column])).join(', ')});`,
      )
      .join('\n')
  )
}
export function quantile(sorted: number[], fraction: number): number {
  if (!sorted.length) return 0
  const position = (sorted.length - 1) * fraction,
    index = Math.floor(position),
    next = sorted[Math.min(index + 1, sorted.length - 1)]!
  return sorted[index]! + (next - sorted[index]!) * (position - index)
}
export function analyzeColumn(
  rows: DataRow[],
  name: string,
  bins = 10,
  method = 'iqr',
  threshold = 3,
) {
  const filled = rows
    .map((row, index) => ({ value: String(row[name] ?? '').trim(), row: index + 1 }))
    .filter((item) => item.value)
  const frequencies = new Map<string, number>()
  for (const item of filled) frequencies.set(item.value, (frequencies.get(item.value) || 0) + 1)
  const numeric = finiteNumeric(filled.map((item) => item.value))
  const base = {
    name,
    missing: rows.length - filled.length,
    unique: frequencies.size,
    type: numeric ? 'number' : 'text',
    distribution: [...frequencies]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([value, count]) => ({ value, count })),
  }
  if (!numeric) return base
  const values = filled.map((item) => Number(item.value)),
    sorted = [...values].sort((a, b) => a - b)
  const min = sorted[0]!,
    max = sorted.at(-1)!,
    mean = values.reduce((total, value) => total + value / values.length, 0)
  const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length,
    deviation = Math.sqrt(variance)
  if (![max - min, mean, variance].every(Number.isFinite))
    throw new Error(
      `Column "${name}" exceeds the supported numeric range. Scale these values before analysis.`,
    )
  const q1 = quantile(sorted, 0.25),
    median = quantile(sorted, 0.5),
    q3 = quantile(sorted, 0.75),
    iqr = q3 - q1
  const outliers = filled.filter((item) =>
    method === 'z-score'
      ? deviation > 0 && Math.abs(Number(item.value) - mean) / deviation > threshold
      : Number(item.value) < q1 - 1.5 * iqr || Number(item.value) > q3 + 1.5 * iqr,
  )
  const width = max === min ? 1 : (max - min) / bins
  if (!width)
    throw new Error(
      `Column "${name}" has a range too small to bin safely. Scale these values before analysis.`,
    )
  const histogram = Array.from({ length: max === min ? 1 : bins }, (_, index) => ({
    from: round(min + index * width),
    to: round(max === min ? max : min + (index + 1) * width),
    count: 0,
  }))
  for (const value of values)
    histogram[Math.min(histogram.length - 1, Math.floor((value - min) / width))]!.count++
  return {
    ...base,
    min,
    max,
    mean: round(mean),
    median: round(median),
    q1: round(q1),
    q3: round(q3),
    standardDeviation: round(deviation),
    histogram,
    outlierMethod: method,
    outlierCount: outliers.length,
    outliers: outliers.slice(0, 200).map((item) => ({ row: item.row, value: Number(item.value) })),
  }
}
function parseCsvOptions(input: KitInput, preserveEmptyRows = false) {
  const delimiter = opt(input, 'delimiter', 'auto')
  return {
    delimiter: delimiter === 'auto' ? '' : delimiter,
    header: true as const,
    skipEmptyLines: preserveEmptyRows ? true : ('greedy' as const),
  }
}
function toType(value: unknown, type: string, column: string, row: number): unknown {
  const text = String(value ?? '')
  if (!text.trim()) return ''
  if (type === 'string') return text
  if (type === 'number' || type === 'integer') {
    const number = Number(text)
    if (!Number.isFinite(number) || (type === 'integer' && !Number.isSafeInteger(number)))
      throw new Error(`Row ${row}, ${column}: cannot convert "${text}" to ${type}.`)
    return number
  }
  if (type === 'boolean') {
    if (/^(true|yes|1)$/i.test(text)) return true
    if (/^(false|no|0)$/i.test(text)) return false
    throw new Error(`Row ${row}, ${column}: use true/false, yes/no or 1/0 for boolean conversion.`)
  }
  if (type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(text) || !Number.isFinite(new Date(text).valueOf()))
      throw new Error(`Row ${row}, ${column}: use an ISO date.`)
    const calendar = text.slice(0, 10),
      midnight = new Date(calendar + 'T00:00:00Z')
    if (!Number.isFinite(midnight.valueOf()) || midnight.toISOString().slice(0, 10) !== calendar)
      throw new Error(`Row ${row}, ${column}: use a valid calendar date.`)
    return new Date(text).toISOString()
  }
  throw new Error(`Unsupported column type "${type}".`)
}
export function cleanCsvRows(rows: DataRow[], input: KitInput): DataRow[] {
  const rename = objectJson(opt(input, 'rename', '{}'), 'Column renames'),
    types = objectJson(opt(input, 'types', '{}'), 'Column types')
  const originalColumns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const trimmed = originalColumns.map((column) =>
    opt(input, 'trim', 'true') === 'true' ? column.trim() : column,
  )
  if (new Set(trimmed).size !== trimmed.length)
    throw new Error('Trimming would create duplicate columns.')
  if (
    Object.keys(rename).some(
      (column) => !originalColumns.includes(column) && !trimmed.includes(column),
    )
  )
    throw new Error('A rename refers to a column not present in this CSV.')
  if (Object.values(rename).some((name) => typeof name !== 'string' || !name.trim()))
    throw new Error('Every renamed column needs a non-empty string name.')
  const names = originalColumns.map((column, index) =>
    String(
      own(rename, column)
        ? rename[column]
        : own(rename, trimmed[index]!)
          ? rename[trimmed[index]!]
          : trimmed[index],
    ),
  )
  if (new Set(names).size !== names.length)
    throw new Error('Renaming would create duplicate columns.')
  let output = rows.map((row) =>
    Object.fromEntries(
      originalColumns.map((column, index) => [
        names[index]!,
        opt(input, 'trim', 'true') === 'true' ? String(row[column] ?? '').trim() : row[column],
      ]),
    ),
  )
  const split = opt(input, 'splitColumn'),
    separator = opt(input, 'splitSeparator', ' ')
  if (split) {
    if (!names.includes(split) || !separator)
      throw new Error('Choose a valid split column and non-empty separator.')
    let width = 1
    const parts = output.map((row) => {
      const values = String(row[split] ?? '').split(separator)
      width = Math.max(width, values.length)
      return values
    })
    if (width > 250) throw new Error('A split can create at most 250 columns.')
    const newNames = Array.from({ length: width }, (_, index) => `${split}_${index + 1}`)
    if (newNames.some((name) => names.includes(name)))
      throw new Error('Split output names would overwrite existing columns.')
    output = output.map((row, index) => ({
      ...row,
      ...Object.fromEntries(newNames.map((name, part) => [name, parts[index]![part] ?? ''])),
    }))
  }
  const available = output[0] ? Object.keys(output[0]) : names
  if (Object.keys(types).some((column) => !available.includes(column)))
    throw new Error('A type conversion refers to an unknown column.')
  output = output.map((row, index) =>
    Object.fromEntries(
      Object.entries(row).map(([column, value]) => [
        column,
        own(types, column) ? toType(value, String(types[column]), column, index + 1) : value,
      ]),
    ),
  )
  if (opt(input, 'removeEmpty') === 'true')
    output = output.filter((row) => Object.values(row).some((value) => String(value ?? '').trim()))
  if (opt(input, 'deduplicate', 'true') === 'true')
    output = [...new Map(output.map((row) => [JSON.stringify(row), row])).values()]
  return output
}
const palette = ['#ff6b00', '#0ea5a3', '#6d5de7', '#e04677', '#2459b9', '#8b6c28']
export function dataChart(rows: DataRow[], columns: string[], input: KitInput): string {
  if (!rows.length) throw new Error('Add data rows before creating a chart.')
  const kind = opt(input, 'chartType', 'bar'),
    xColumn = opt(input, 'xColumn') || columns[0]!
  const yColumn =
    opt(input, 'column') ||
    columns.find((column) => finiteNumeric(rows.map((row) => String(row[column] ?? '')))) ||
    ''
  const series = [
    yColumn,
    ...opt(input, 'series')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ].filter((value, index, array) => array.indexOf(value) === index)
  if (
    !columns.includes(xColumn) ||
    !series.length ||
    series.some((column) => !columns.includes(column))
  )
    throw new Error('Choose X/label and numeric Y columns present in the CSV.')
  if (!['bar', 'line', 'histogram', 'scatter', 'pie'].includes(kind))
    throw new Error('Choose a supported chart type.')
  const esc = (value: unknown) => escapeHtml(String(value)),
    width = 840,
    height = 500,
    left = 80,
    right = 30,
    top = 60,
    bottom = 90,
    pw = width - left - right,
    ph = height - top - bottom
  let data = rows.map((row) => ({
    label: String(row[xColumn] ?? ''),
    x: Number(row[xColumn]),
    values: series.map((column) => Number(row[column])),
  }))
  if (
    data.some((row) => row.values.some((value) => !Number.isFinite(value))) ||
    rows.some((row) => series.some((column) => !String(row[column] ?? '').trim()))
  )
    throw new Error('Every chosen value column must contain numbers without blank cells.')
  const aggregation = opt(input, 'aggregation', 'none')
  if (!['none', 'sum', 'mean', 'count'].includes(aggregation))
    throw new Error('Choose a supported aggregation.')
  if (aggregation !== 'none' && kind !== 'scatter' && kind !== 'histogram') {
    const groups = new Map<string, { label: string; x: number; values: number[]; count: number }>()
    for (const row of data) {
      const group = groups.get(row.label) || { ...row, values: series.map(() => 0), count: 0 }
      group.count++
      group.values = group.values.map((value, index) => value + row.values[index]!)
      groups.set(row.label, group)
    }
    data = [...groups.values()].map((row) => ({
      ...row,
      values: row.values.map((value) =>
        aggregation === 'count' ? row.count : aggregation === 'mean' ? value / row.count : value,
      ),
    }))
  }
  let art = '',
    labels = '',
    axes = ''
  if (kind === 'pie') {
    if (data.some((row) => row.values[0]! < 0))
      throw new Error('Pie charts require non-negative values.')
    const total = data.reduce((sum, row) => sum + row.values[0]!, 0)
    if (!total) throw new Error('A pie chart needs a positive total.')
    let angle = -Math.PI / 2
    for (const [index, row] of data.slice(0, 100).entries()) {
      const part = row.values[0]! / total,
        next = angle + part * Math.PI * 2,
        cx = 300,
        cy = 260,
        r = 165
      if (part === 1)
        art += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${palette[index % palette.length]}"/>`
      else if (part > 0)
        art += `<path d="M${cx},${cy} L${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)} A${r},${r} 0 ${part > 0.5 ? 1 : 0} 1 ${cx + r * Math.cos(next)},${cy + r * Math.sin(next)} Z" fill="${palette[index % palette.length]}"/>`
      labels += `<text x="510" y="${80 + index * 22}" font-size="12" fill="${palette[index % palette.length]}">${esc(row.label)}: ${round(row.values[0]!)} (${(part * 100).toFixed(1)}%)</text>`
      angle = next
    }
    if (data.length > 100) throw new Error('Use at most 100 pie slices, or aggregate labels first.')
  } else {
    if (kind === 'histogram') {
      const count = num(input, 'bins', 10)
      if (!Number.isSafeInteger(count) || count < 2 || count > 100)
        throw new Error('Use 2–100 histogram bins.')
      const values = data.map((row) => row.values[0]!),
        min = values.reduce((a, b) => Math.min(a, b), Infinity),
        max = values.reduce((a, b) => Math.max(a, b), -Infinity),
        step = max === min ? 1 : (max - min) / count
      if (!Number.isFinite(step)) throw new Error('The value range is too large to chart.')
      const buckets = Array.from({ length: max === min ? 1 : count }, (_, index) => ({
        label: `${round(min + index * step)}–${round(max === min ? max : min + (index + 1) * step)}`,
        x: index,
        values: [0],
      }))
      for (const value of values)
        buckets[Math.min(buckets.length - 1, Math.floor((value - min) / step))]!.values[0]!++
      data = buckets
      series.splice(1)
    }
    if (data.length > 2000)
      throw new Error(
        'Chart up to 2,000 rows at a time; filter or aggregate a larger dataset first.',
      )
    const values = data.flatMap((row) => row.values),
      min = values.reduce((a, b) => Math.min(a, b), 0),
      max = values.reduce((a, b) => Math.max(a, b), 0),
      span = max - min || 1
    if (!Number.isFinite(span)) throw new Error('The value range is too large to chart.')
    const y = (value: number) => top + ph - ((value - min) / span) * ph,
      x = (index: number) => left + ((index + 0.5) / data.length) * pw
    for (let tick = 0; tick <= 5; tick++) {
      const value = min + (span * tick) / 5,
        py = y(value)
      axes += `<line x1="${left}" y1="${py}" x2="${width - right}" y2="${py}" stroke="#e2e8f0"/><text x="${left - 10}" y="${py + 4}" text-anchor="end" font-size="11">${round(value)}</text>`
    }
    axes += `<line x1="${left}" y1="${y(0)}" x2="${width - right}" y2="${y(0)}" stroke="#94a3b8"/>`
    if (kind === 'scatter') {
      if (data.some((row) => !Number.isFinite(row.x) || !row.label.trim()))
        throw new Error('Scatter charts require a numeric X column.')
      const xmin = Math.min(...data.map((row) => row.x)),
        xmax = Math.max(...data.map((row) => row.x)),
        xspan = xmax - xmin || 1
      if (!Number.isFinite(xspan))
        throw new Error('The X range is too large to chart. Scale these values first.')
      for (const row of data)
        for (const [index, value] of row.values.entries())
          art += `<circle cx="${left + ((row.x - xmin) / xspan) * pw}" cy="${y(value)}" r="4" fill="${palette[index % palette.length]}" opacity=".8"><title>${esc(row.label)}: ${value}</title></circle>`
      for (let tick = 0; tick <= 5; tick++)
        labels += `<text x="${left + (pw * tick) / 5}" y="${top + ph + 22}" text-anchor="middle" font-size="11">${round(xmin + (xspan * tick) / 5)}</text>`
    } else {
      const show = Math.max(1, Math.ceil(data.length / 12))
      data.forEach((row, index) => {
        if (index % show === 0)
          labels += `<text transform="translate(${x(index)},${top + ph + 18}) rotate(25)" font-size="10">${esc(row.label.slice(0, 50))}</text>`
      })
      if (kind === 'line')
        for (const [index] of series.entries())
          art += `<polyline fill="none" stroke="${palette[index % palette.length]}" stroke-width="2" points="${data.map((row, n) => `${x(n)},${y(row.values[index]!)}`).join(' ')}"/>`
      else
        data.forEach((row, index) =>
          row.values.forEach((value, seriesIndex) => {
            const bw = Math.max(0.1, ((pw / data.length) * 0.8) / series.length),
              px = x(index) - (pw / data.length) * 0.4 + seriesIndex * bw
            art += `<rect x="${px}" y="${Math.min(y(0), y(value))}" width="${bw}" height="${Math.abs(y(value) - y(0))}" fill="${palette[seriesIndex % palette.length]}"><title>${esc(row.label)}: ${value}</title></rect>`
          }),
        )
    }
    labels += `<text x="${left + pw / 2}" y="${height - 12}" text-anchor="middle" font-size="12">${esc(opt(input, 'xTitle') || xColumn)}</text><text transform="translate(18,${top + ph / 2}) rotate(-90)" text-anchor="middle" font-size="12">${esc(opt(input, 'yTitle') || (kind === 'histogram' ? 'Frequency' : yColumn))}</text>`
    labels += series
      .map(
        (name, index) =>
          `<text x="${left + index * 155}" y="42" font-size="11" fill="${palette[index % palette.length]}">${esc(kind === 'histogram' ? 'Frequency' : name)}</text>`,
      )
      .join('')
  }
  const outputHeight = kind === 'pie' ? Math.max(height, 100 + data.length * 22) : height
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${outputHeight}" viewBox="0 0 ${width} ${outputHeight}" role="img" aria-label="${esc(opt(input, 'chartTitle') || kind + ' chart')}" style="background:white;font-family:Arial,sans-serif;fill:#334155"><title>${esc(opt(input, 'chartTitle') || kind + ' chart')}</title><text x="${left}" y="24" font-size="18" font-weight="bold">${esc(opt(input, 'chartTitle') || kind[0]!.toUpperCase() + kind.slice(1) + ' chart')}</text>${axes}${art}${labels}</svg>`
}

export async function runDataParity(
  slug: string,
  input: KitInput,
  text: string,
): Promise<KitResult | undefined> {
  if (slug.startsWith('mock-')) return (await import('./mock')).generateMock(slug, input, text)
  if (slug === 'json-formatter') {
    const value = JSON.parse(text),
      mode = opt(input, 'mode', 'format'),
      indent = opt(input, 'indent', '2')
    if (!['format', 'minify'].includes(mode) || !['2', '4', 'tab'].includes(indent))
      throw new Error('Choose valid formatting and indentation settings.')
    return textResult(
      JSON.stringify(
        value,
        null,
        mode === 'minify' ? undefined : indent === 'tab' ? '\t' : Number(indent),
      ),
    )
  }
  if (slug === 'json-to-csv') {
    const value: unknown = JSON.parse(text)
    if (
      !Array.isArray(value) ||
      value.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
    )
      throw new Error('Use a JSON array of objects.')
    const { default: papa } = await import('papaparse')
    const records = (value as DataRow[]).map((row) =>
      opt(input, 'flatten', 'true') === 'true'
        ? flattenSpreadsheet(row)
        : Object.fromEntries(
            Object.entries(row).map(([key, item]) => [
              key,
              item && typeof item === 'object' ? JSON.stringify(item) : item,
            ]),
          ),
    )
    return textResult(
      papa.unparse(records, {
        delimiter: opt(input, 'outputDelimiter', ','),
        escapeFormulae: opt(input, 'spreadsheetSafe', 'true') === 'true',
      }),
    )
  }
  if (
    ![
      'csv-analyzer',
      'csv-cleaner',
      'csv-chart',
      'csv-duplicates',
      'csv-formatter',
      'csv-to-sql',
    ].includes(slug)
  )
    return undefined
  if (new TextEncoder().encode(text).length > 32 * 1024 * 1024)
    throw new Error('Use a CSV smaller than 32 MB.')
  const { default: papa } = await import('papaparse'),
    parsed = papa.parse<DataRow>(text, parseCsvOptions(input, slug === 'csv-cleaner'))
  const errors = parsed.errors.filter((error) => error.code !== 'UndetectableDelimiter')
  if (errors.length)
    throw new Error(
      errors
        .slice(0, 5)
        .map((error) => `Row ${(error.row ?? 0) + 1}: ${error.message}`)
        .join('\n'),
    )
  const data = parsed.data,
    columns = parsed.meta.fields || []
  if (!columns.length) throw new Error('Use CSV with a header row.')
  if (data.length > 100000 || columns.length > 250)
    throw new Error('Use up to 100,000 data rows and 250 columns.')
  if (
    Object.keys(
      (parsed.meta as typeof parsed.meta & { renamedHeaders?: Record<string, string> })
        .renamedHeaders || {},
    ).length
  )
    throw new Error('Rename duplicate CSV headers before processing.')
  if (slug === 'csv-analyzer') {
    const bins = num(input, 'bins', 10),
      threshold = num(input, 'outlierThreshold', 3),
      method = opt(input, 'outlierMethod', 'iqr')
    if (
      !Number.isSafeInteger(bins) ||
      bins < 2 ||
      bins > 100 ||
      threshold <= 0 ||
      !['iqr', 'z-score'].includes(method)
    )
      throw new Error('Choose valid histogram and outlier settings.')
    return textResult({
      rows: data.length,
      columns: columns.map((column) => analyzeColumn(data, column, bins, method, threshold)),
      preview: data.slice(0, 20),
    })
  }
  if (slug === 'csv-cleaner')
    return textResult(
      papa.unparse(cleanCsvRows(data, input), {
        delimiter: parsed.meta.delimiter || ',',
        escapeFormulae: true,
      }),
    )
  if (slug === 'csv-formatter') {
    const trim = opt(input, 'trim', 'true') === 'true',
      newNames = columns.map((column) => (trim ? column.trim() : column))
    if (new Set(newNames).size !== newNames.length)
      throw new Error('Trimming would create duplicate headers.')
    const rows = data.map((row) =>
      columns.map((column) => (trim ? String(row[column] ?? '').trim() : row[column])),
    )
    return textResult(
      papa.unparse(
        { fields: newNames, data: rows },
        {
          delimiter: opt(input, 'outputDelimiter', parsed.meta.delimiter || ','),
          newline: opt(input, 'lineEnding', 'CRLF') === 'LF' ? '\n' : '\r\n',
          quotes: opt(input, 'quoting') === 'all',
          escapeFormulae: true,
        },
      ),
    )
  }
  if (slug === 'csv-duplicates') {
    const groups = new Map<string, { row: DataRow; count: number; rows: number[] }>()
    data.forEach((row, index) => {
      const key = JSON.stringify(row),
        group = groups.get(key) || { row, count: 0, rows: [] }
      group.count++
      group.rows.push(index + 1)
      groups.set(key, group)
    })
    const duplicates = [...groups.values()].filter((group) => group.count > 1),
      mode = opt(input, 'duplicateMode', 'report')
    if (!['report', 'remove', 'report-and-remove'].includes(mode))
      throw new Error('Choose report or remove duplicates.')
    const cleaned = [...groups.values()].map((group) => group.row),
      output = papa.unparse(cleaned, {
        delimiter: parsed.meta.delimiter || ',',
        escapeFormulae: true,
      })
    return {
      text: JSON.stringify(
        mode === 'report'
          ? duplicates
          : {
              originalRows: data.length,
              uniqueRows: cleaned.length,
              removedRows: data.length - cleaned.length,
              ...(mode === 'report-and-remove' ? { duplicates } : {}),
            },
        null,
        2,
      ),
      ...(mode === 'report'
        ? {}
        : {
            files: [
              { name: 'cleaned.csv', blob: new Blob([output], { type: 'text/csv;charset=utf-8' }) },
            ],
          }),
    }
  }
  if (slug === 'csv-to-sql')
    return textResult(
      dataSql(data, opt(input, 'table', 'records'), opt(input, 'createTable', 'true') === 'true'),
    )
  const svg = dataChart(data, columns, input)
  return {
    files: [{ name: 'chart.svg', blob: new Blob([svg], { type: 'image/svg+xml' }) }],
    preview: 'image',
  }
}
