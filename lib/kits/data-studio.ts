import Papa from 'papaparse'

export type StudioColumn = { id: string; name: string }
export type StudioRow = { id: string; values: string[] }
export type StudioTable = { columns: StudioColumn[]; rows: StudioRow[]; delimiter: string }
export type TableSelection = {
  query?: string
  column?: string
  sort?: string
  descending?: boolean
}
export type TableOperation =
  | { kind: 'trim' | 'deduplicate' | 'remove-empty-rows' | 'remove-empty-columns' }
  | { kind: 'fill'; column: string; value: string }
  | { kind: 'split'; column: string; separator: string }
  | { kind: 'merge'; columns: string[]; name: string; separator: string }
export type StudioValue =
  | null
  | boolean
  | number
  | string
  | StudioValue[]
  | { [key: string]: StudioValue }
export const STUDIO_MAX_BYTES = 32 * 1024 * 1024
const id = () => crypto.randomUUID()

export function parseStudioCsv(text: string, delimiter = ''): StudioTable {
  if (new TextEncoder().encode(text).byteLength > STUDIO_MAX_BYTES)
    throw new Error('Open a CSV below 32 MB.')
  const parsed = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: 'greedy' })
  const fatal = parsed.errors.filter((error) => error.code !== 'UndetectableDelimiter')
  if (fatal.length)
    throw new Error(
      fatal
        .slice(0, 3)
        .map((error) => `Row ${(error.row ?? 0) + 1}: ${error.message}`)
        .join('\n'),
    )
  const [headers = [], ...data] = parsed.data
  const width = Math.max(headers.length, ...data.slice(0, 1000).map((row) => row.length), 0)
  if (!width) throw new Error('Enter a CSV with a header row.')
  if (width > 250 || data.length > 100000)
    throw new Error('Use up to 250 columns and 100,000 rows in this workspace.')
  if (data.some((row) => row.length > width))
    throw new Error('A data row contains more columns than the header.')
  return {
    columns: Array.from({ length: width }, (_, index) => ({
      id: id(),
      name: headers[index] || `Column ${index + 1}`,
    })),
    rows: data.map((values) => ({
      id: id(),
      values: Array.from({ length: width }, (_, index) => values[index] ?? ''),
    })),
    delimiter: parsed.meta.delimiter || delimiter || ',',
  }
}

export function selectedStudioRows(table: StudioTable, selection: TableSelection): StudioRow[] {
  const column = table.columns.findIndex((column) => column.id === selection.column)
  const query = selection.query?.trim().toLocaleLowerCase() || ''
  const rows = table.rows.filter(
    (row) =>
      !query ||
      (column < 0 ? row.values : [row.values[column] || '']).some((value) =>
        value.toLocaleLowerCase().includes(query),
      ),
  )
  const sortColumn = table.columns.findIndex((column) => column.id === selection.sort)
  if (sortColumn >= 0)
    rows.sort((a, b) => {
      const av = a.values[sortColumn] || '',
        bv = b.values[sortColumn] || ''
      const numeric =
        av.trim() !== '' &&
        bv.trim() !== '' &&
        Number.isFinite(Number(av)) &&
        Number.isFinite(Number(bv))
      return (
        (numeric ? Number(av) - Number(bv) : av.localeCompare(bv, undefined, { numeric: true })) *
        (selection.descending ? -1 : 1)
      )
    })
  return rows
}

export function operateStudioTable(table: StudioTable, operation: TableOperation): StudioTable {
  const column =
    'column' in operation ? table.columns.findIndex((item) => item.id === operation.column) : -1
  if ('column' in operation && column < 0) throw new Error('Choose a column first.')
  if (operation.kind === 'trim')
    return {
      ...table,
      columns: table.columns.map((column) => ({ ...column, name: column.name.trim() })),
      rows: table.rows.map((row) => ({ ...row, values: row.values.map((value) => value.trim()) })),
    }
  if (operation.kind === 'deduplicate') {
    const seen = new Set<string>()
    return {
      ...table,
      rows: table.rows.filter((row) => {
        const key = JSON.stringify(row.values)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      }),
    }
  }
  if (operation.kind === 'remove-empty-rows')
    return { ...table, rows: table.rows.filter((row) => row.values.some((value) => value.trim())) }
  if (operation.kind === 'remove-empty-columns') {
    const indices = table.columns.flatMap((_, index) =>
      table.rows.some((row) => row.values[index]?.trim()) ? [index] : [],
    )
    if (!indices.length) throw new Error('The table must keep at least one column.')
    return {
      ...table,
      columns: indices.map((index) => table.columns[index]!),
      rows: table.rows.map((row) => ({
        ...row,
        values: indices.map((index) => row.values[index] || ''),
      })),
    }
  }
  if (operation.kind === 'fill')
    return {
      ...table,
      rows: table.rows.map((row) => ({
        ...row,
        values: row.values.map((value, index) =>
          index === column && !value.trim() ? operation.value : value,
        ),
      })),
    }
  if (operation.kind === 'split') {
    if (!operation.separator) throw new Error('Enter a non-empty split separator.')
    const parts = table.rows.map((row) => (row.values[column] || '').split(operation.separator))
    const count = parts.reduce((count, part) => Math.max(count, part.length), 1)
    if (count + table.columns.length > 250) throw new Error('Splitting would exceed 250 columns.')
    return {
      ...table,
      columns: [
        ...table.columns,
        ...Array.from({ length: count }, (_, index) => ({
          id: id(),
          name: `${table.columns[column]!.name}_${index + 1}`,
        })),
      ],
      rows: table.rows.map((row, index) => ({
        ...row,
        values: [
          ...row.values,
          ...Array.from({ length: count }, (_, part) => parts[index]?.[part] || ''),
        ],
      })),
    }
  }
  if (operation.kind === 'merge') {
    const indices = operation.columns.map((id) =>
      table.columns.findIndex((column) => column.id === id),
    )
    if (!indices.length || indices.some((index) => index < 0))
      throw new Error('Choose valid columns to merge.')
    if (table.columns.length >= 250) throw new Error('The table already has 250 columns.')
    return {
      ...table,
      columns: [...table.columns, { id: id(), name: operation.name.trim() || 'Merged' }],
      rows: table.rows.map((row) => ({
        ...row,
        values: [
          ...row.values,
          indices.map((index) => row.values[index] || '').join(operation.separator),
        ],
      })),
    }
  }
  return table
}

export function profileStudioTable(table: StudioTable) {
  return table.columns.map((column, index) => {
    const values = table.rows.map((row) => row.values[index] || ''),
      filled = values.filter((value) => value.trim()),
      numbers = filled.map(Number)
    const numeric = numbers.length > 0 && numbers.every(Number.isFinite)
    let min = Infinity,
      max = -Infinity,
      sum = 0
    if (numeric)
      for (const number of numbers) {
        min = Math.min(min, number)
        max = Math.max(max, number)
        sum += number
      }
    return {
      ...column,
      type: numeric ? 'number' : 'text',
      missing: values.length - filled.length,
      unique: new Set(filled).size,
      ...(numeric ? { min, max, mean: sum / numbers.length } : {}),
    }
  })
}

export function exportStudioTable(
  table: StudioTable,
  format: 'csv' | 'tsv' | 'json' | 'sql',
  rows = table.rows,
  columns = table.columns.map((column) => column.id),
  safeSpreadsheet = true,
  tableName = 'records',
): string {
  const indices = columns
    .map((id) => table.columns.findIndex((column) => column.id === id))
    .filter((index) => index >= 0)
  if (!indices.length) throw new Error('Select at least one export column.')
  const headers = indices.map((index) => table.columns[index]!.name)
  const values = rows.map((row) => indices.map((index) => row.values[index] || ''))
  if (format === 'csv' || format === 'tsv')
    return Papa.unparse(
      { fields: headers, data: values },
      { delimiter: format === 'tsv' ? '\t' : table.delimiter, escapeFormulae: safeSpreadsheet },
    )
  if (new Set(headers).size !== headers.length)
    throw new Error('Rename duplicate columns before exporting to JSON or SQL.')
  if (format === 'json')
    return JSON.stringify(
      values.map((row) => Object.fromEntries(headers.map((name, index) => [name, row[index]]))),
      null,
      2,
    )
  const quoteIdentifier = (value: string) => '"' + value.replace(/"/g, '""') + '"'
  if (!tableName.trim()) throw new Error('Enter a table name.')
  return values
    .map(
      (row) =>
        `INSERT INTO ${quoteIdentifier(tableName)} (${headers.map(quoteIdentifier).join(', ')}) VALUES (${row.map((value) => `'${value.replace(/'/g, "''")}'`).join(', ')});`,
    )
    .join('\n')
}

export function parseStudioJson(text: string): StudioValue {
  if (new TextEncoder().encode(text).byteLength > STUDIO_MAX_BYTES)
    throw new Error('Open JSON below 32 MB.')
  return JSON.parse(text) as StudioValue
}
export function replaceStudioJson(
  value: StudioValue,
  path: (string | number)[],
  next: StudioValue,
): StudioValue {
  if (!path.length) return next
  const [head, ...rest] = path
  if (Array.isArray(value)) {
    const index = Number(head)
    if (!Number.isSafeInteger(index) || index < 0 || index >= value.length)
      throw new Error('This array item no longer exists.')
    return value.map((item, current) =>
      current === index ? replaceStudioJson(item, rest, next) : item,
    )
  }
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, head!))
    throw new Error('This object key no longer exists.')
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === String(head) ? replaceStudioJson(item, rest, next) : item,
    ]),
  )
}
export function sortStudioJson(value: StudioValue): StudioValue {
  if (Array.isArray(value)) return value.map(sortStudioJson)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortStudioJson(value[key]!)]),
    )
  return value
}

export type DataStudioRequest =
  | { kind: 'csv-parse'; text: string; delimiter?: string }
  | { kind: 'csv-operation'; table: StudioTable; operation: TableOperation }
  | { kind: 'csv-view'; table: StudioTable; selection: TableSelection }
  | {
      kind: 'csv-export'
      table: StudioTable
      format: 'csv' | 'tsv' | 'json' | 'sql'
      selection?: TableSelection
      columns?: string[]
      safeSpreadsheet?: boolean
      tableName?: string
    }
  | { kind: 'json-parse'; text: string }
  | {
      kind: 'json-convert'
      text: string
      operation:
        | 'format'
        | 'minify'
        | 'sort'
        | 'yaml'
        | 'csv'
        | 'schema'
        | 'typescript'
        | 'path'
        | 'flatten'
      path?: string
    }

export async function runDataStudio(request: DataStudioRequest): Promise<unknown> {
  if (request.kind === 'csv-parse') return parseStudioCsv(request.text, request.delimiter)
  if (request.kind === 'csv-operation') return operateStudioTable(request.table, request.operation)
  if (request.kind === 'csv-view') {
    const rows = selectedStudioRows(request.table, request.selection)
    return { ids: rows.map((row) => row.id), profile: profileStudioTable(request.table) }
  }
  if (request.kind === 'csv-export')
    return exportStudioTable(
      request.table,
      request.format,
      request.selection ? selectedStudioRows(request.table, request.selection) : request.table.rows,
      request.columns,
      request.safeSpreadsheet,
      request.tableName,
    )
  const value = parseStudioJson(request.text)
  if (request.kind === 'json-parse') return value
  if (request.operation === 'format') return JSON.stringify(value, null, 2)
  if (request.operation === 'minify') return JSON.stringify(value)
  if (request.operation === 'sort') return JSON.stringify(sortStudioJson(value), null, 2)
  if (request.operation === 'yaml') return (await import('yaml')).stringify(value)
  if (request.operation === 'path') {
    const { JSONPath } = await import('jsonpath-plus')
    return JSON.stringify(
      JSONPath({ path: request.path || '$', json: value as object, eval: false }),
      null,
      2,
    )
  }
  const { runData } = await import('./engines/data')
  const slug =
    request.operation === 'csv'
      ? 'json-to-csv'
      : request.operation === 'schema'
        ? 'json-schema'
        : request.operation === 'typescript'
          ? 'json-to-typescript'
          : 'json-flatten'
  return (
    (await runData(slug, { text: request.text, secondary: '', files: [], options: {} })).text || ''
  )
}
