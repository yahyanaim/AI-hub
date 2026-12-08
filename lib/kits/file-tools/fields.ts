import type { Kit, KitField } from '../types'
export const FILE_TOOL_WORKBENCH_SLUGS =
  'zip-tool zip-browser zip-create hex-viewer folder-inspector'.split(' ')
const field = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
const select = (key: string, label: string, choices: string[]): KitField => ({
  key,
  label,
  choices,
  type: 'select',
  value: choices[0]!,
})
const number = (key: string, label: string, value: number, min: number, max: number): KitField => ({
  key,
  label,
  type: 'number',
  value: String(value),
  min,
  max,
  step: 1,
})
export function fileParityFields(
  kit: Pick<Kit, 'slug'>,
  options: Record<string, string> = {},
): KitField[] | undefined {
  if (kit.slug === 'zip-tool')
    return [
      {
        ...field('entries', 'Files to extract (blank = all)', '', 'textarea'),
        hint: 'One exact ZIP entry name per line, or a JSON array. Use Archive Browser to inspect names.',
      },
    ]
  if (kit.slug === 'zip-browser' || kit.slug === 'folder-inspector') return []
  if (kit.slug === 'hex-viewer')
    return [
      number('offset', 'Preview offset (decimal)', 0, 0, Number.MAX_SAFE_INTEGER),
      number('previewBytes', 'Preview bytes', 512, 16, 262144),
      field('search', 'Search'),
      select('searchMode', 'Search mode', ['text', 'hex']),
      number('inspectOffset', 'Inspect offset', 0, 0, Number.MAX_SAFE_INTEGER),
      select('endian', 'Byte order', ['little', 'big']),
    ]
  if (kit.slug === 'batch-rename')
    return [
      select('renameMode', 'Rename mode', ['pattern', 'replace', 'case', 'sequence', 'prefix']),
      ...(options.renameMode === undefined || options.renameMode === 'pattern'
        ? [
            {
              ...field('pattern', 'Name pattern', '{name}-{n:3}{ext}'),
              hint: 'Tokens: {name}, {ext} (includes dot), {original}, {n}, {n:3}, {date}.',
            },
          ]
        : []),
      ...(options.renameMode === 'replace' || options.renameMode === 'prefix'
        ? [field('find', 'Find'), field('replace', 'Replace with')]
        : []),
      ...(options.renameMode === 'case'
        ? [
            select('nameCase', 'Case', [
              'lowercase',
              'UPPERCASE',
              'Title Case',
              'snake_case',
              'kebab-case',
            ]),
            field('keepExtension', 'Preserve extension', 'true', 'checkbox'),
          ]
        : []),
      ...(options.renameMode === 'sequence' || options.renameMode === 'prefix'
        ? [field('prefix', 'Prefix', 'file-'), number('padding', 'Number padding', 3, 0, 20)]
        : []),
      number('start', 'Starting number', 1, 0, 1000000000),
      number('step', 'Number step', 1, 1, 1000000),
      field('keepFolders', 'Keep folder paths', 'false', 'checkbox'),
    ]
  return undefined
}
