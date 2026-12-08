import type { Kit, KitField } from '../types'
const field = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
const select = (key: string, label: string, choices: string[], value = choices[0]!): KitField => ({
  key,
  label,
  choices,
  value,
  type: 'select',
})
const number = (key: string, label: string, value: number, min: number, max: number): KitField => ({
  key,
  label,
  value: String(value),
  min,
  max,
  type: 'number',
  step: 1,
})
const separator = () => select('delimiter', 'Input separator', ['auto', ',', ';', '\t', '|'])
export function dataParityFields(
  kit: Pick<Kit, 'slug'>,
  options: Record<string, string> = {},
): KitField[] | undefined {
  const s = kit.slug
  if (s.startsWith('mock-'))
    return [
      {
        ...select('template', 'Dataset', ['custom', 'users', 'orders']),
        hint: 'Custom uses the main JSON editor. Example: {"name":"fullName","age":{"type":"integer","min":18,"max":65}}',
      },
      number('count', 'Generated records', 10, 1, 10000),
      select(
        'outputFormat',
        'Output format',
        ['json', 'csv', 'sql'],
        s === 'mock-csv' ? 'csv' : 'json',
      ),
      field('seed', 'Repeatable seed (optional)', ''),
      ...(options.outputFormat === 'sql' ? [field('table', 'SQL table', 'records')] : []),
    ]
  if (s === 'json-formatter')
    return [
      select('mode', 'Mode', ['format', 'minify']),
      ...(options.mode === 'minify' ? [] : [select('indent', 'Indentation', ['2', '4', 'tab'])]),
    ]
  if (s === 'json-to-csv')
    return [
      select('outputDelimiter', 'CSV separator', [',', ';', '\t', '|']),
      field('flatten', 'Flatten nested properties', 'true', 'checkbox'),
      field('spreadsheetSafe', 'Protect spreadsheet formulas', 'true', 'checkbox'),
    ]
  if (s === 'csv-analyzer')
    return [
      separator(),
      select('outlierMethod', 'Outlier method', ['iqr', 'z-score']),
      number('bins', 'Distribution bins', 10, 2, 100),
      number('outlierThreshold', 'Z-score threshold', 3, 1, 10),
    ]
  if (s === 'csv-cleaner')
    return [
      separator(),
      field('trim', 'Trim whitespace', 'true', 'checkbox'),
      field('deduplicate', 'Remove duplicate rows', 'true', 'checkbox'),
      field('removeEmpty', 'Remove empty rows', 'false', 'checkbox'),
      {
        ...field('rename', 'Rename columns (JSON)', '{}', 'textarea'),
        hint: 'Example: {"old_name":"New name"}',
      },
      field('splitColumn', 'Column to split (optional)'),
      field('splitSeparator', 'Split separator', ' '),
      {
        ...field('types', 'Column types (JSON)', '{}', 'textarea'),
        hint: 'Example: {"age":"integer","active":"boolean","joined":"date"}. Supported: string, number, integer, boolean, date.',
      },
    ]
  if (s === 'csv-formatter')
    return [
      separator(),
      select('outputDelimiter', 'Output separator', [',', ';', '\t', '|']),
      field('trim', 'Trim cells and headers', 'true', 'checkbox'),
      select('lineEnding', 'Line endings', ['CRLF', 'LF']),
      select('quoting', 'Quoting', ['minimal', 'all']),
    ]
  if (s === 'csv-duplicates')
    return [
      separator(),
      select('duplicateMode', 'Action', ['report', 'remove', 'report-and-remove']),
    ]
  if (s === 'csv-to-sql')
    return [
      separator(),
      field('table', 'Table name', 'records'),
      field('createTable', 'Include CREATE TABLE', 'true', 'checkbox'),
    ]
  if (s === 'csv-chart')
    return [
      separator(),
      select('chartType', 'Chart', ['bar', 'line', 'histogram', 'scatter', 'pie']),
      field('xColumn', 'Label / X column (blank = first column)'),
      field('column', 'Value / Y column (blank = first numeric column)'),
      field('series', 'Additional value columns (comma separated)'),
      select('aggregation', 'Aggregate equal labels', ['none', 'sum', 'mean', 'count']),
      number('bins', 'Histogram bins', 10, 2, 100),
      field('chartTitle', 'Chart title', ''),
      field('xTitle', 'X-axis title', ''),
      field('yTitle', 'Y-axis title', ''),
    ]
  return undefined
}
