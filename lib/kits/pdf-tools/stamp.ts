import { degrees, type PDFDocument, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import { canvas, canvasBlob, ctx } from '../engines/image'

export async function stampPdfLine(
  document: PDFDocument,
  page: PDFPage,
  font: PDFFont,
  text: string,
  settings: {
    position: string
    margin: number
    size: number
    color: RGB
    cssColor: string
    opacity: number
    angle?: number
    x?: number
    y?: number
  },
) {
  const { position, margin, size, color, cssColor, opacity, angle = 0 } = settings
  const line = text.replace(/\s+/gu, ' ').trim()
  if (!line) return
  if (line.length > 2000) throw new Error('Keep PDF stamp text under 2,000 characters.')
  let width: number
  let bitmap: HTMLCanvasElement | undefined
  let bitmapWidth = 0
  const bitmapHeight = Math.ceil(size * 1.7)
  try {
    width = font.widthOfTextAtSize(line, size)
  } catch {
    // The built-in PDF font is limited to WinAnsi. Shape other scripts using
    // local browser fonts and embed only the resulting stamp as an image.
    const measure = ctx(canvas(1, 1))
    const family = `${size}px system-ui, sans-serif`
    measure.font = family
    width = measure.measureText(line).width
    bitmapWidth = Math.ceil(width + size * 0.5)
    const resolution = Math.min(2, 8192 / bitmapWidth)
    bitmap = canvas(Math.ceil(bitmapWidth * resolution), Math.ceil(bitmapHeight * resolution))
    const context = ctx(bitmap)
    context.scale(resolution, resolution)
    context.font = family
    context.fillStyle = cssColor
    context.textAlign = 'left'
    context.fillText(line, size * 0.25, size * 1.2)
  }
  const box = page.getCropBox()
  const rotation = ((page.getRotation().angle % 360) + 360) % 360
  const swap = rotation === 90 || rotation === 270
  const viewWidth = swap ? box.height : box.width
  const viewHeight = swap ? box.width : box.height
  const left = position.endsWith('right')
    ? viewWidth - margin - width
    : position.endsWith('center')
      ? (viewWidth - width) / 2
      : margin
  const bottom = position.startsWith('top')
    ? viewHeight - margin - size
    : position === 'center'
      ? (viewHeight - size) / 2
      : margin
  const point = (x: number, y: number) => {
    switch (rotation) {
      case 90:
        return { x: box.x + box.width - y, y: box.y + x }
      case 180:
        return { x: box.x + box.width - x, y: box.y + box.height - y }
      case 270:
        return { x: box.x + y, y: box.y + box.height - x }
      default:
        return { x: box.x + x, y: box.y + y }
    }
  }
  const radians = (angle * Math.PI) / 180
  // Rotate a centered watermark around its center, not its left edge.
  const x = settings.x ?? left + (position === 'center' ? (width / 2) * (1 - Math.cos(radians)) : 0)
  const y = settings.y ?? bottom - (position === 'center' ? (width / 2) * Math.sin(radians) : 0)
  const rotate = degrees(rotation + angle)
  if (bitmap) {
    try {
      const image = await document.embedPng(await (await canvasBlob(bitmap)).arrayBuffer())
      const dx = -size * 0.25,
        dy = size * 1.2 - bitmapHeight
      page.drawImage(image, {
        ...point(
          x + dx * Math.cos(radians) - dy * Math.sin(radians),
          y + dx * Math.sin(radians) + dy * Math.cos(radians),
        ),
        width: bitmapWidth,
        height: bitmapHeight,
        opacity,
        rotate,
      })
    } finally {
      bitmap.width = bitmap.height = 1
    }
  } else page.drawText(line, { ...point(x, y), size, font, color, opacity, rotate })
}
