export type PdfRaster = {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}
export type PixelBounds = {
  x: number
  y: number
  width: number
  height: number
}
export type PdfPixelScore = {
  width: number
  height: number
  changedPixels: number
  totalPixels: number
  changePercent: number
  meanAbsoluteDifference: number
  maximumDifference: number
  bounds: PixelBounds | null
}
export function comparePdfRasters(
  first: PdfRaster,
  second: PdfRaster,
  tolerance = 12,
): { score: PdfPixelScore; difference: Uint8ClampedArray } {
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 255)
    throw new Error('Pixel tolerance must be 0–255.')
  for (const raster of [first, second])
    if (
      !Number.isSafeInteger(raster.width) ||
      !Number.isSafeInteger(raster.height) ||
      raster.width < 1 ||
      raster.height < 1 ||
      raster.width * raster.height > 24000000 ||
      raster.data.length !== raster.width * raster.height * 4
    )
      throw new Error('Use valid RGBA page rasters below 24 megapixels.')
  const width = Math.max(first.width, second.width),
    height = Math.max(first.height, second.height)
  if (width * height > 24000000) throw new Error('The combined comparison exceeds 24 megapixels.')
  const difference = new Uint8ClampedArray(width * height * 4)
  let changed = 0,
    totalDifference = 0,
    maximumDifference = 0,
    left = width,
    top = height,
    right = -1,
    bottom = -1
  const value = (raster: PdfRaster, x: number, y: number, channel: number) => {
    if (x >= raster.width || y >= raster.height) return 255
    const offset = (y * raster.width + x) * 4,
      alpha = raster.data[offset + 3]! / 255
    return Math.round(raster.data[offset + channel]! * alpha + 255 * (1 - alpha))
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      let maximum = 0
      for (let channel = 0; channel < 3; channel++) {
        const delta = Math.abs(value(first, x, y, channel) - value(second, x, y, channel))
        difference[offset + channel] = delta
        maximum = Math.max(maximum, delta)
        totalDifference += delta
      }
      difference[offset + 3] = 255
      maximumDifference = Math.max(maximumDifference, maximum)
      if (maximum > tolerance) {
        changed++
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  const totalPixels = width * height
  return {
    score: {
      width,
      height,
      changedPixels: changed,
      totalPixels,
      changePercent: Number(((changed / totalPixels) * 100).toFixed(5)),
      meanAbsoluteDifference: Number((totalDifference / (totalPixels * 3)).toFixed(5)),
      maximumDifference,
      bounds:
        right >= left
          ? {
              x: left,
              y: top,
              width: right - left + 1,
              height: bottom - top + 1,
            }
          : null,
    },
    difference,
  }
}
export function screenshotBounds(
  selection: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
): PixelBounds {
  if (
    !Object.values(selection).every(Number.isFinite) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1
  )
    throw new Error('Choose a valid screenshot region.')
  const x = Math.max(0, Math.min(width - 1, Math.floor((selection.x / 100) * width))),
    y = Math.max(0, Math.min(height - 1, Math.floor((selection.y / 100) * height)))
  return {
    x,
    y,
    width: Math.max(1, Math.min(width - x, Math.round((selection.width / 100) * width))),
    height: Math.max(1, Math.min(height - y, Math.round((selection.height / 100) * height))),
  }
}
export function pdfExportScale(width: number, height: number, ppi: number): number {
  if (
    ![width, height, ppi].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    ppi < 36 ||
    ppi > 600
  )
    throw new Error('Choose a valid PDF size and a resolution from 36–600 dpi.')
  const scale = ppi / 72,
    w = Math.ceil(width * scale),
    h = Math.ceil(height * scale)
  if (w > 8192 || h > 8192 || w * h > 24000000)
    throw new Error('Choose a lower export resolution to stay within 8192px and 24 megapixels.')
  return scale
}
export type PdfComparisonPage = {
  page: number
  missing: 'first' | 'second' | null
  changed: boolean
  score: PdfPixelScore
}
export type PdfComparisonReport = {
  version: 1
  method: 'rendered-rgba-pixels'
  files: [{ name: string; pages: number }, { name: string; pages: number }]
  tolerance: number
  maximumRenderSide: number
  pages: PdfComparisonPage[]
  summary: {
    pagesCompared: number
    pagesChanged: number
    missingPages: number
    averagePixelChangePercent: number
  }
}
export async function analyzePdfComparison(options: {
  files: [{ name: string; pages: number }, { name: string; pages: number }]
  tolerance: number
  maximumRenderSide: number
  render: (document: 0 | 1, page: number) => Promise<PdfRaster>
  signal?: AbortSignal
  progress?: (page: number, total: number) => void
}): Promise<PdfComparisonReport> {
  const count = Math.max(options.files[0].pages, options.files[1].pages)
  if (!count) throw new Error('Open PDFs with at least one page.')
  const pages: PdfComparisonPage[] = []
  for (let page = 0; page < count; page++) {
    if (options.signal?.aborted) throw new Error('Comparison cancelled.')
    const a = page < options.files[0].pages ? await options.render(0, page) : null
    if (options.signal?.aborted) throw new Error('Comparison cancelled.')
    const b = page < options.files[1].pages ? await options.render(1, page) : null
    if (options.signal?.aborted) throw new Error('Comparison cancelled.')
    const reference = a || b!,
      blank = {
        width: reference.width,
        height: reference.height,
        data: new Uint8ClampedArray(reference.width * reference.height * 4).fill(255),
      }
    const result = comparePdfRasters(a || blank, b || blank, options.tolerance),
      missing = !a ? 'first' : !b ? 'second' : null
    pages.push({
      page: page + 1,
      missing,
      changed: !!missing || result.score.changedPixels > 0,
      score: result.score,
    })
    options.progress?.(page + 1, count)
  }
  return {
    version: 1,
    method: 'rendered-rgba-pixels',
    files: options.files,
    tolerance: options.tolerance,
    maximumRenderSide: options.maximumRenderSide,
    pages,
    summary: {
      pagesCompared: count,
      pagesChanged: pages.filter((page) => page.changed).length,
      missingPages: pages.filter((page) => page.missing).length,
      averagePixelChangePercent: Number(
        (pages.reduce((sum, page) => sum + page.score.changePercent, 0) / count).toFixed(5),
      ),
    },
  }
}
