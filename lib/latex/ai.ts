export const MAX_LATEX_AI_SOURCE = 14000
export type LatexAiContext = { fileName: string; source: string; scope: 'file' | 'selection' }
export function readLatexAiContext(value: unknown): LatexAiContext | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Partial<LatexAiContext>
  if (
    typeof item.fileName !== 'string' ||
    item.fileName.length > 180 ||
    /[<>\x00-\x1f]/.test(item.fileName) ||
    !/\.(tex|bib|sty|cls|bst|cfg|def|txt|csv)$/i.test(item.fileName) ||
    typeof item.source !== 'string' ||
    !item.source.trim() ||
    item.source.length > MAX_LATEX_AI_SOURCE ||
    !['file', 'selection'].includes(item.scope || '')
  )
    return null
  return { fileName: item.fileName, source: item.source, scope: item.scope! }
}
export function extractLatexSuggestion(reply: string): string | null {
  const opening = /^```(?:latex|tex)\s*\r?\n/m.exec(reply)
  if (!opening || opening.index === undefined) return null
  const start = opening.index + opening[0].length
  const end = reply.lastIndexOf('\n```')
  if (end < start) return null
  const code = reply.slice(start, end).replace(/\r$/, '')
  return code.trim() && code.length <= 50000 ? code : null
}
export function applyLatexSuggestion(
  current: string,
  base: string,
  start: number,
  end: number,
  replacement: string,
) {
  if (current !== base)
    throw new Error(
      'This file changed after the suggestion was requested. Request a fresh suggestion to keep your edits.',
    )
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    end > current.length
  )
    throw new Error('The selected range is no longer valid.')
  return current.slice(0, start) + replacement + current.slice(end)
}
