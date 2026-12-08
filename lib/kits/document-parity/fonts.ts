import type { jsPDF, TextOptionsLight } from 'jspdf'
import { bytesToBase64 } from '../common'

export type DocumentRenderOptions = { loadFont?: () => Promise<Uint8Array> }
type FontMetadata = { characterToGlyph?: (code: number) => number }
const winAnsi = new Set(Array.from('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'))
let cachedFont: Promise<Uint8Array> | undefined
async function localFont() {
  cachedFont ??= fetch('/fonts/Amiri-Regular.ttf')
    .then(async (response) => {
      if (!response.ok) throw new Error('The local Arabic document font could not be loaded.')
      const data = new Uint8Array(await response.arrayBuffer())
      if (data.length > 10 * 1024 * 1024) throw new Error('The local document font is too large.')
      return data
    })
    .catch((error) => {
      cachedFont = undefined
      throw error
    })
  return cachedFont
}

// Arabic uses the existing locally hosted, embedded Amiri font. Characters
// outside its coverage are rasterized by the user's own system font renderer.
// No document content or remote font request leaves this device.
export async function documentTypography(
  doc: jsPDF,
  source: string,
  options: DocumentRenderOptions = {},
) {
  let family = 'helvetica'
  if (
    Array.from(source).some(
      (character) => character.codePointAt(0)! > 255 && !winAnsi.has(character),
    )
  ) {
    const bytes = await (options.loadFont || localFont)()
    doc.addFileToVFS('AIHub-Amiri.ttf', bytesToBase64(bytes))
    doc.addFont('AIHub-Amiri.ttf', 'AIHubDocument', 'normal')
    doc.addFont('AIHub-Amiri.ttf', 'AIHubDocument', 'bold')
    family = 'AIHubDocument'
    doc.setFont(family, 'normal')
  }
  const covered = (text: string) => {
    const metadata = doc.getFont().metadata as FontMetadata
    return Array.from(text).every(
      (character) =>
        /[\r\n\t]/.test(character) ||
        (metadata.characterToGlyph
          ? !!metadata.characterToGlyph(character.codePointAt(0)!)
          : character.codePointAt(0)! <= 255 || winAnsi.has(character)),
    )
  }
  const canvasContext = () => {
    if (typeof document === 'undefined')
      throw new Error(
        'This document includes characters that require the browser font renderer. Export it from the Kits page.',
      )
    const canvas = document.createElement('canvas'),
      context = canvas.getContext('2d')
    if (!context) throw new Error('The browser font renderer is unavailable.')
    context.font = `${doc.getFont().fontStyle === 'bold' ? 'bold ' : ''}${doc.getFontSize()}px system-ui, Arial, sans-serif`
    return { canvas, context }
  }
  const wrap = (value: string, width: number): string[] => {
    if (covered(value)) return doc.splitTextToSize(value, width) as string[]
    const { context } = canvasContext(),
      output: string[] = []
    for (const paragraph of value.split(/\r?\n/)) {
      let line = ''
      for (const word of paragraph.split(/(\s+)/)) {
        if (context.measureText(line + word).width <= width) line += word
        else {
          if (line) {
            output.push(line.trimEnd())
            line = ''
          }
          for (const character of word) {
            if (line && context.measureText(line + character).width > width) {
              output.push(line)
              line = ''
            }
            line += character
          }
        }
      }
      output.push(line.trimEnd())
    }
    return output
  }
  const text = (
    value: string | string[],
    x: number,
    y: number,
    settings: TextOptionsLight = {},
  ) => {
    const lines = Array.isArray(value) ? value : value.split(/\r?\n/)
    for (const [index, line] of lines.entries()) {
      const baseline = y + index * doc.getFontSize() * doc.getLineHeightFactor()
      if (covered(line)) doc.text(line, x, baseline, settings)
      else {
        const { canvas, context } = canvasContext(),
          size = doc.getFontSize(),
          width = Math.ceil(context.measureText(line).width),
          height = Math.ceil(size * 1.6)
        canvas.width = Math.max(1, width + 4) * 2
        canvas.height = height * 2
        context.scale(2, 2)
        context.font = `${doc.getFont().fontStyle === 'bold' ? 'bold ' : ''}${size}px system-ui, Arial, sans-serif`
        context.fillStyle = doc.getTextColor()
        context.textBaseline = 'alphabetic'
        context.fillText(line, 2, size * 1.15)
        const offset =
          settings.align === 'right' ? width : settings.align === 'center' ? width / 2 : 0
        doc.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          x - offset - 2,
          baseline - size * 1.15,
          width + 4,
          height,
        )
      }
    }
  }
  return { family, wrap, text }
}
