import {
  PDFArray,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib'

export type TextOperand = {
  bytes: number[]
  replace: (operator: string) => void
}

// Only recognize complete Tj and TJ operands. Never search/replace literal text
// in arbitrary PDF bytes (it may also occur in a comment, path, image or name).
function textOperands(data: Uint8Array, output: TextOperand[]) {
  let source = ''
  for (let i = 0; i < data.length; i += 8192)
    source += String.fromCharCode(...data.subarray(i, i + 8192))
  const patches = new Map<number, { start: number; end: number; operator: string }>()
  const token = /%[^\r\n]*|<<|>>|<[\da-f\s]*>|\/[^()<>\[\]{}%\s/]*|[^()<>\[\]{}%\s/]+|[^\s]/giy
  let i = 0
  let start = -1
  let array = false
  let bytes: number[] = []
  while (i < source.length) {
    if (/[\s\0]/.test(source[i]!)) {
      i++
      continue
    }
    token.lastIndex = i
    const part = token.exec(source)?.[0]
    if (!part) throw new Error('Invalid PDF operator.')
    const offset = i
    i += part.length
    if (part.startsWith('%')) continue
    if (part === 'BI' || part === "'" || part === '"') throw new Error('Unsupported PDF operator.')
    if (part === '[') {
      start = offset
      bytes = []
      array = true
    } else if (part === ']') {
      array = false
    } else if (part === '(' || (part.startsWith('<') && part !== '<<' && part.length > 1)) {
      if (!array) {
        start = offset
        bytes = []
      }
      if (part === '(') {
        let depth = 1
        while (depth && i < source.length) {
          const ch = source[i++]
          if (ch === '\\') i++
          else if (ch === '(') depth++
          else if (ch === ')') depth--
        }
        if (depth) throw new Error('Incomplete PDF string.')
      }
      const value =
        part === '('
          ? PDFString.of(source.slice(offset + 1, i - 1))
          : PDFHexString.of(part.slice(1, -1).replace(/\s/g, ''))
      for (const byte of value.asBytes()) bytes.push(byte)
    } else if (part === 'TJ' || part === 'Tj') {
      if (start < 0 || array) throw new Error('Unmatched PDF operand.')
      const span = { start, end: i }
      output.push({ bytes, replace: (operator) => patches.set(span.start, { ...span, operator }) })
      start = -1
    } else if (!array) start = -1
  }
  return () => {
    if (!patches.size) return
    const segments: string[] = []
    let previous = 0
    for (const patch of Array.from(patches.values()).sort((a, b) => a.start - b.start)) {
      segments.push(source.slice(previous, patch.start), patch.operator)
      previous = patch.end
    }
    segments.push(source.slice(previous))
    return Uint8Array.from(segments.join(''), (ch) => ch.charCodeAt(0))
  }
}

export function pageTextOperands(doc: PDFDocument, pageIndex: number) {
  const page = doc.getPage(pageIndex)
  const contents = page.node.Contents()
  const entries =
    contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))]
  const operands: TextOperand[] = []
  let total = 0
  const builders = entries.map((entry) => {
    const stream = doc.context.lookup(entry)
    if (!(stream instanceof PDFRawStream)) throw new Error('Expected a PDF content stream.')
    const data = decodePDFRawStream(stream).decode()
    total += data.length
    if (total > 8 * 1024 * 1024) throw new Error('Page is too complex for inline editing.')
    const build = textOperands(data, operands)
    return () => {
      const updated = build()
      return updated ? doc.context.register(doc.context.flateStream(updated)) : entry
    }
  })
  // A stream can be shared between pages. Only rebind the edited page.
  return {
    operands,
    apply: () =>
      page.node.set(PDFName.of('Contents'), doc.context.obj(builders.map((build) => build()))),
  }
}

// PDF numbers cannot use exponential notation.
export const pdfNumber = (n: number) => PDFNumber.of(Number(n.toFixed(5))).toString()
