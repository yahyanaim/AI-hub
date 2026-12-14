import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import type { LatexFile } from './project'
import { documentFigures } from './pdf-figures'

type Span = {
  text: string
  x: number
  end: number
  size: number
  bold: boolean
  italic: boolean
}
type Line = { y: number; spans: Span[]; size: number }
const bullet = /^(?:[•●▪◦‣⁃]|[-–]\s)\s*/u

// PDF.js may split a word, a sentence or a whole line across text items.
// Keep the input reading order and measure the gaps before inserting spaces.
function extractLines(page: PDFPageProxy, content: TextContent) {
  const lines: Line[] = []
  let line: Line | undefined
  for (const item of content.items) {
    if (!('str' in item)) continue
    const text = item.str.trim()
    if (text) {
      const [a, b, , , x, y] = item.transform
      const size = item.height || Math.hypot(a, b) || 11
      if (!line || Math.abs(line.y - y) > Math.max(size, line.size) * 0.45) {
        line = { y, size, spans: [] }
        lines.push(line)
      }
      const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null
      line.spans.push({
        text,
        size,
        x,
        end: x + Math.abs(item.width),
        bold: !!font?.bold || /bold|black|semibold/i.test(font?.name ?? ''),
        italic: !!font?.italic || /italic|oblique/i.test(font?.name ?? ''),
      })
      line.size = Math.max(line.size, size)
    }
    if (item.hasEOL) line = undefined
  }
  return lines
}

function bodySize(lines: Line[]) {
  // Weight by characters so one large heading does not dominate the page.
  const weights = new Map<number, number>()
  let total = 0
  for (const line of lines)
    for (const span of line.spans) {
      const size = Math.round(span.size * 2) / 2
      total += span.text.length
      weights.set(size, (weights.get(size) ?? 0) + span.text.length)
    }
  for (const [size, count] of [...weights].sort(([a], [b]) => a - b)) {
    total -= 2 * count
    if (total <= 0) return size
  }
  return 11
}

function formatLine(line: Line, escape: (s: string) => string, heading: boolean, list: boolean) {
  let result = ''
  for (const [i, span] of line.spans.entries()) {
    const text = list && i === 0 ? span.text.replace(bullet, '') : span.text
    let value = escape(text)
    if (!value) continue
    if (span.italic) value = '\\emph{' + value + '}'
    if (span.bold && !heading) value = '\\textbf{' + value + '}'
    if (result) {
      const gap = span.x - line.spans[i - 1]!.end
      if (gap > 2 * line.size) result += ' \\hfill '
      else if (gap > 0.1 * line.size || gap < -line.size) result += ' '
    }
    result += value
  }
  return result
}

// Only trusted commands are generated. Text extracted from the file passes
// through the same TeX escaping as the original-layout importer.
export async function typesetPage(
  page: PDFPageProxy,
  content: TextContent,
  escape: (s: string) => string,
  assets: LatexFile[],
) {
  const before = assets.length
  const figures = await documentFigures(page, content, assets).catch(() => {
    // A damaged image must not leave orphan assets or discard the page text.
    assets.length = before
    return []
  })
  const lines = extractLines(page, content)
  const normal = bodySize(lines)
  const pageWidth = page.getViewport({ scale: 1 }).width
  const blocks: string[] = []
  let title = '',
    paragraph = '',
    list = false
  let previous: Line | undefined
  function flush() {
    if (paragraph) blocks.push(paragraph)
    paragraph = ''
  }
  function endList() {
    if (list) blocks.push('\\end{itemize}')
    list = false
  }
  function placeFigures(y: number) {
    while (figures.length && figures[0]!.y >= y) {
      flush()
      endList()
      blocks.push(figures.shift()!.source)
    }
  }
  for (const [index, line] of lines.entries()) {
    placeFigures(line.y)
    const first = line.spans[0]!
    const isItem = bullet.test(first.text)
    const short = line.spans.reduce((n, s) => n + s.text.length, 0) <= 128
    const heading =
      !isItem && short && line.size > normal * 1.14 && (index === 0 || first.text.length > 2)
    const text = formatLine(line, escape, heading, isItem)
    if (!text) continue
    if (!isItem) endList()
    if (heading) {
      flush()
      if (
        index === 0 &&
        page.pageNumber === 1 &&
        line.size >= normal * 1.4 &&
        !text.includes('\\hfill')
      ) {
        title = text
        blocks.push('\\maketitle')
      } else {
        blocks.push((line.size >= normal * 1.28 ? '\\section*{' : '\\subsection*{') + text + '}')
      }
    } else if (isItem) {
      flush()
      if (!list) blocks.push('\\begin{itemize}')
      list = true
      blocks.push('  \\item ' + text)
    } else {
      const wrapped =
        previous &&
        previous.spans[previous.spans.length - 1]!.end - previous.spans[0]!.x > pageWidth * 0.5 &&
        Math.abs(previous.y - line.y) < 1.55 * line.size &&
        Math.abs(first.x - previous.spans[0]!.x) < line.size &&
        Math.abs(previous.size - line.size) < 0.1 * line.size &&
        !paragraph.includes('\\hfill') &&
        !text.includes('\\hfill') &&
        !/[.!?:…؟。]$/.test(paragraph)
      if (!wrapped) flush()
      paragraph += (paragraph ? ' ' : '') + text
    }
    previous = line
  }
  flush()
  endList()
  placeFigures(-Infinity)
  return { title, body: blocks.join('\n\n').replace(/\n\n(?=  \\item |\\end\{itemize\})/g, '\n') }
}
