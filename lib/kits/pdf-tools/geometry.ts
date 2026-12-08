import type { PDFDocument, PDFPage } from 'pdf-lib'
export function nonWhiteBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 245,
) {
  let left = width,
    top = height,
    right = -1,
    bottom = -1
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      if (
        data[at + 3]! > 8 &&
        (data[at]! < threshold || data[at + 1]! < threshold || data[at + 2]! < threshold)
      ) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  return right < left
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}
export async function fitPdfPage(
  document: PDFDocument,
  target: PDFPage,
  source: PDFPage,
  box: { x: number; y: number; width: number; height: number },
) {
  const crop = source.getCropBox(),
    embedded = await document.embedPage(source, {
      left: crop.x,
      bottom: crop.y,
      right: crop.x + crop.width,
      top: crop.y + crop.height,
    })
  const angle = -source.getRotation().angle,
    rad = (angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad)
  const corners = [
    [0, 0],
    [embedded.width, 0],
    [0, embedded.height],
    [embedded.width, embedded.height],
  ].map(([x, y]) => ({ x: x! * cos - y! * sin, y: x! * sin + y! * cos }))
  const minX = Math.min(...corners.map((point) => point.x)),
    maxX = Math.max(...corners.map((point) => point.x)),
    minY = Math.min(...corners.map((point) => point.y)),
    maxY = Math.max(...corners.map((point) => point.y))
  const scale = Math.min(box.width / (maxX - minX), box.height / (maxY - minY))
  if (!Number.isFinite(scale) || scale <= 0)
    throw new Error('Page layout leaves no space for content.')
  const { degrees } = await import('pdf-lib')
  target.drawPage(embedded, {
    x: box.x + (box.width - (maxX - minX) * scale) / 2 - minX * scale,
    y: box.y + (box.height - (maxY - minY) * scale) / 2 - minY * scale,
    width: embedded.width * scale,
    height: embedded.height * scale,
    rotate: degrees(angle),
  })
}
