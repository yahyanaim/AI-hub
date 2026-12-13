import type { PDFPageProxy } from 'pdfjs-dist'
import { StandardFontEmbedder, StandardFonts } from 'pdf-lib'
import { pdfNumber, type TextOperand } from './pdf-stream'

type Glyph = { originalCharCode: number; unicode: string; width: number }
type Code = { hex: string; width: number }
type Typeface = { codes: Map<string, Code>; standard?: StandardFontEmbedder; space?: number }
type State = { font: string; charSpace: number; wordSpace: number; scale: number; mode: number }

export type PdfRun = {
  font: string
  text: string
  face: Typeface
  advance: number
  scale: number
  replace: TextOperand['replace']
}

function typeface(page: PDFPageProxy, id: string): Typeface {
  const font = page.commonObjs.get(id)
  const name = Object.values(StandardFonts).find((n) => n === font.name)
  const standard =
    name && /^(Helvetica|Times|Courier)/.test(name)
      ? StandardFontEmbedder.for(String(name) as Parameters<typeof StandardFontEmbedder.for>[0])
      : undefined
  return { codes: new Map(), standard }
}

// Use the renderer's Unicode mapping, but only write the original PDF codes.
// A subset embedded in a PDF need not use Unicode or even a single-byte encoding.
export async function readRuns(page: PDFPageProxy, operands: TextOperand[]) {
  const { OPS } = await import('pdfjs-dist')
  const ops = await page.getOperatorList()
  const faces = new Map<string, Typeface>()
  const stack: State[] = []
  let state: State = { font: '', charSpace: 0, wordSpace: 0, scale: 100, mode: 0 }
  const runs: PdfRun[] = []
  let formDepth = 0,
    index = 0
  for (const [i, op] of ops.fnArray.entries()) {
    const args = ops.argsArray[i]
    if (op === OPS.paintFormXObjectBegin) formDepth++
    if (op === OPS.paintFormXObjectEnd) {
      formDepth--
      continue
    }
    if (formDepth) continue
    if (op === OPS.save) stack.push({ ...state })
    if (op === OPS.restore) state = stack.pop() ?? state
    if (op === OPS.setFont) state.font = args[0]
    if (op === OPS.setCharSpacing) state.charSpace = args[0]
    if (op === OPS.setWordSpacing) state.wordSpace = args[0]
    if (op === OPS.setHScale) state.scale = args[0]
    if (op === OPS.setTextRenderingMode) state.mode = args[0]
    if (op !== OPS.showText) continue
    const operand = operands[index++]
    if (!operand) return []
    const parts: (Glyph | number)[] = args[0]
    const glyphs = parts.filter((part): part is Glyph => typeof part !== 'number')
    const unit = operand.bytes.length / glyphs.length
    if (unit !== 1 && unit !== 2) continue
    const font = page.commonObjs.get(state.font)
    if (font.vertical || font.isType3Font || font.isInvalidPDFjsFont) continue
    const face = faces.get(state.font) ?? typeface(page, state.font)
    faces.set(state.font, face)
    for (const [j, glyph] of glyphs.entries()) {
      const code =
        unit === 1 ? operand.bytes[j]! : operand.bytes[2 * j]! * 256 + operand.bytes[2 * j + 1]!
      if (code !== glyph.originalCharCode) return []
      if (!Number.isFinite(glyph.width) || glyph.unicode?.length !== 1) continue
      face.codes.set(glyph.unicode, {
        hex: code.toString(16).padStart(2 * unit, '0'),
        width: glyph.width,
      })
    }
    if (!face.space) {
      const gap = parts.find((p) => typeof p === 'number' && p <= -200 && p >= -500)
      if (typeof gap === 'number') face.space = -gap
    }
    if (state.charSpace || state.wordSpace || state.mode >= 3 || !(state.scale > 0)) continue
    // A single TJ can hold both columns of a CV line. Preserve the column
    // gap and untouched glyph/kerning pairs when updating either side.
    const pieces: string[] = []
    let start = 0
    for (let end = 0; end <= parts.length; end++) {
      const part = parts[end]
      if (end !== parts.length && !(typeof part === 'number' && part <= -600)) continue
      const segment = parts.slice(start, end)
      const slot = pieces.length
      const advance = segment.reduce<number>(
        (x, p) => x + (typeof p === 'number' ? -p : p.width),
        0,
      )
      if (segment.length) {
        pieces.push(
          '[' +
            segment
              .map((p) =>
                typeof p === 'number'
                  ? pdfNumber(p)
                  : '<' + p.originalCharCode.toString(16).padStart(2 * unit, '0') + '>',
              )
              .join(' ') +
            '] TJ',
        )
        if (advance > 0 && Number.isFinite(advance))
          runs.push({
            font: state.font,
            text: segment.map((p) => (typeof p === 'number' ? '' : p.unicode)).join(''),
            face,
            advance,
            scale: state.scale,
            replace(operator) {
              pieces[slot] = operator
              operand.replace(pieces.join(' '))
            },
          })
      }
      if (typeof part === 'number') pieces.push('[' + pdfNumber(part) + '] TJ')
      start = end + 1
    }
  }
  return index === operands.length ? runs : []
}

function glyphCode(face: Typeface, char: string): Code | undefined {
  const known = face.codes.get(char)
  if (known) return known
  if (face.standard) {
    try {
      const hex = face.standard.encodeText(char).asString()
      return { hex, width: face.standard.widthOfTextAtSize(char, 1000) }
    } catch {
      return
    }
  }
  // Some PDFs (notably TeX output) express all spaces as TJ displacements.
  if (char === ' ') return { hex: '', width: face.space ?? 250 }
}

export function replaceRun(run: PdfRun, plain: string | undefined, room: number) {
  let advance = 0
  const encoded: string[] = []
  let native = plain !== undefined
  for (const char of plain ?? '') {
    const code = glyphCode(run.face, char)
    if (!code) {
      native = false
      break
    }
    advance += code.width
    encoded.push(code.hex || '> ' + pdfNumber(-code.width) + ' <')
  }
  if (!native) {
    // Keep the painted background visible beneath the TeX fallback.
    run.replace('[' + pdfNumber(-run.advance) + '] TJ')
    return { native, fitted: false }
  }
  // TJ adjustments are in thousandths of an em. Keep the following text at
  // exactly the old pen position even if this run grew or shrank.
  const fit = advance > 0 ? Math.min(1, (run.advance * room) / advance) : 1
  const adjust = pdfNumber(advance - run.advance / fit)
  const text = '[<' + encoded.join('') + '> ' + adjust + '] TJ'
  run.replace(
    fit === 1
      ? text
      : pdfNumber(run.scale * fit) + ' Tz ' + text + ' ' + pdfNumber(run.scale) + ' Tz',
  )
  return { native, fitted: fit < 1 }
}
