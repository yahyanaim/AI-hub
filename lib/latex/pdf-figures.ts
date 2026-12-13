import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import { canvas, canvasBlob, ctx } from '../kits/engines/image'
import { samplePage } from './pdf-layout'
import type { LatexFile } from './project'

type Figure = { y: number; source: string }

// Only use visible, separate pictures. Copying an underlying image stream
// directly could reveal content that was cropped or covered in the PDF.
export async function documentFigures(
  page: PDFPageProxy,
  content: TextContent,
  assets: LatexFile[],
) {
  const { OPS, Util } = await import('pdfjs-dist')
  // Resolving the operators also makes embedded font names available to the text importer.
  const ops = await page.getOperatorList()
  const figures: Figure[] = []
  if (page.rotate || assets.length >= 32) return figures
  const viewport = page.getViewport({ scale: 1 })
  let matrix = [1, 0, 0, 1, 0, 0],
    formDepth = 0
  const stack: number[][] = []
  let sample: Awaited<ReturnType<typeof samplePage>>
  let inspected = 0
  let total = assets.reduce((sum, file) => sum + (file.bytes?.length ?? 0), 0)
  for (const [i, op] of ops.fnArray.entries()) {
    if (op === OPS.paintFormXObjectBegin) formDepth++
    if (op === OPS.paintFormXObjectEnd) {
      formDepth--
      continue
    }
    if (formDepth) continue
    if (op === OPS.save) stack.push(matrix)
    if (op === OPS.restore) matrix = stack.pop() ?? matrix
    if (op === OPS.transform) matrix = Util.transform(matrix, ops.argsArray[i])
    if (op !== OPS.paintImageXObject && op !== OPS.paintInlineImageXObject) continue
    if (++inspected > 128) break
    const [w, b, c, h, x, y] = matrix as [number, number, number, number, number, number]
    if (b || c || w < 32 || h < 20 || ![w, h, x, y].every(Number.isFinite)) continue
    if (
      content.items.some(
        (item) =>
          'str' in item &&
          item.str.trim() &&
          item.transform[4] < x + w &&
          item.transform[4] + item.width > x &&
          item.transform[5] + item.height > y &&
          item.transform[5] - item.height * 0.25 < y + h,
      )
    )
      continue
    sample ??= await samplePage(page)
    if (!sample) break
    const [left, top] = viewport.convertToViewportPoint(x, y + h) as [number, number]
    const scale = sample.scale * viewport.userUnit
    const sx = Math.round(left * sample.scale),
      sy = Math.round(top * sample.scale)
    const width = Math.round(w * scale),
      height = Math.round(h * scale)
    if (
      sx < 0 ||
      sy < 0 ||
      width < 1 ||
      height < 1 ||
      sx + width > sample.width ||
      sy + height > sample.height
    )
      continue
    const image = canvas(width, height)
    const context = ctx(image)
    const pixels = context.createImageData(width, height)
    for (let row = 0; row < height; row++) {
      const from = ((sy + row) * sample.width + sx) * 4
      pixels.data.set(sample.data.subarray(from, from + width * 4), row * width * 4)
    }
    context.putImageData(pixels, 0, 0)
    const bytes = new Uint8Array(await (await canvasBlob(image)).arrayBuffer())
    total += bytes.length
    if (total > 12 * 1024 * 1024) break
    const path = 'figure-' + (assets.length + 1) + '.png'
    assets.push({ path, bytes })
    const fraction = Math.min(1, (w * viewport.userUnit) / viewport.width).toFixed(3)
    figures.push({
      y: y + h,
      source:
        '\\begin{center}\n\\includegraphics[width=' +
        fraction +
        '\\linewidth,height=0.65\\textheight,keepaspectratio]{' +
        path +
        '}\n\\end{center}',
    })
    if (assets.length >= 32) break
  }
  return figures.sort((a, b) => b.y - a.y)
}
