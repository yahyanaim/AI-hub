import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  type PDFPage,
  type PDFObject,
} from 'pdf-lib'
const name = (value: unknown) => (value instanceof PDFName ? value.decodeText() : undefined)
const lookup = (doc: PDFDocument, value: PDFObject | undefined) =>
  value instanceof PDFRef ? doc.context.lookup(value) : value
export const PAPER_SIZES: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
  Legal: [612, 1008],
  A2: [1190.55, 1683.78],
}
export function pagePaper(width: number, height: number) {
  const short = Math.min(width, height),
    long = Math.max(width, height)
  return (
    Object.entries(PAPER_SIZES).find(
      ([, size]) =>
        Math.abs(Math.min(...size) - short) < 3 && Math.abs(Math.max(...size) - long) < 3,
    )?.[0] || 'Custom'
  )
}
export function pageDetails(page: PDFPage, index: number) {
  const { width, height } = page.getSize(),
    rotation = page.getRotation().angle
  return {
    page: index + 1,
    width,
    height,
    paper: pagePaper(width, height),
    orientation: (Math.abs(rotation) % 180 === 90) !== width > height ? 'landscape' : 'portrait',
    millimeters: { width: (width / 72) * 25.4, height: (height / 72) * 25.4 },
    inches: { width: width / 72, height: height / 72 },
    rotation,
    mediaBox: page.getMediaBox(),
    cropBox: page.getCropBox(),
    bleedBox: page.getBleedBox(),
    trimBox: page.getTrimBox(),
    artBox: page.getArtBox(),
  }
}
export function inspectPdfResources(document: PDFDocument) {
  const fonts: {
      page: number
      ref?: string
      name?: string
      subtype?: string
      embedded: boolean
      embeddedBytes: number
      rendering: string
    }[] = [],
    images: {
      page: number
      ref?: string
      width?: number
      height?: number
      colorSpace?: string
      compressedBytes: number
      filter?: string
    }[] = [],
    annotations: { page: number; type?: string; rect?: string }[] = [],
    seenFonts = new Set<string>(),
    seenImages = new Set<string>(),
    seenResources = new Set<PDFDict>()
  const font = (raw: PDFObject, page: number) => {
    const object = lookup(document, raw)
    if (!(object instanceof PDFDict)) return
    const id = raw instanceof PDFRef ? raw.toString() : object.toString()
    if (seenFonts.has(id)) return
    seenFonts.add(id)
    const descendants = lookup(document, object.get(PDFName.of('DescendantFonts')))
    const descendant =
      descendants instanceof PDFArray ? lookup(document, descendants.get(0)) : object
    const descriptor = lookup(
      document,
      (descendant instanceof PDFDict ? descendant : object).get(PDFName.of('FontDescriptor')),
    )
    let embeddedBytes = 0
    if (descriptor instanceof PDFDict)
      for (const key of ['FontFile', 'FontFile2', 'FontFile3']) {
        const stream = lookup(document, descriptor.get(PDFName.of(key)))
        if (stream instanceof PDFRawStream) embeddedBytes += stream.contents.length
      }
    fonts.push({
      page,
      ref: raw instanceof PDFRef ? raw.toString() : undefined,
      name:
        name(object.get(PDFName.of('BaseFont'))) ||
        name(descendant instanceof PDFDict ? descendant.get(PDFName.of('BaseFont')) : undefined),
      subtype: name(object.get(PDFName.of('Subtype'))),
      embedded: embeddedBytes > 0,
      rendering: embeddedBytes > 0 ? 'Embedded font program' : 'Viewer font or substitution',
      embeddedBytes,
    })
  }
  const resources = (raw: PDFObject | undefined, page: number, depth = 0) => {
    const object = lookup(document, raw)
    if (!(object instanceof PDFDict) || seenResources.has(object) || depth > 12) return
    seenResources.add(object)
    const fontDict = lookup(document, object.get(PDFName.of('Font')))
    if (fontDict instanceof PDFDict) for (const [, value] of fontDict.entries()) font(value, page)
    const objects = lookup(document, object.get(PDFName.of('XObject')))
    if (objects instanceof PDFDict)
      for (const [, value] of objects.entries()) {
        const stream = lookup(document, value)
        if (!(stream instanceof PDFStream)) continue
        if (name(stream.dict.get(PDFName.of('Subtype'))) === 'Image') {
          const ref = value instanceof PDFRef ? value.toString() : stream.dict.toString()
          if (seenImages.has(ref)) continue
          seenImages.add(ref)
          const color = lookup(document, stream.dict.get(PDFName.of('ColorSpace')))
          images.push({
            page,
            ref: value instanceof PDFRef ? value.toString() : undefined,
            width: (stream.dict.get(PDFName.of('Width')) as PDFNumber)?.asNumber?.(),
            height: (stream.dict.get(PDFName.of('Height')) as PDFNumber)?.asNumber?.(),
            colorSpace:
              name(color) ||
              (color instanceof PDFArray ? name(lookup(document, color.get(0))) : 'Unknown'),
            compressedBytes:
              stream instanceof PDFRawStream ? stream.contents.length : stream.getContentsSize(),
            filter: stream.dict.get(PDFName.of('Filter'))?.toString(),
          })
        }
        if (name(stream.dict.get(PDFName.of('Subtype'))) === 'Form')
          resources(stream.dict.get(PDFName.of('Resources')), page, depth + 1)
      }
  }
  const pageContentBytes = document.getPages().map((page, index) => {
    const contents = page.node.Contents()
    const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : []
    return {
      page: index + 1,
      compressedContentBytes: streams.reduce((sum, raw) => {
        const value = lookup(document, raw)
        return sum + (value instanceof PDFStream ? value.getContentsSize() : 0)
      }, 0),
    }
  })
  document.getPages().forEach((page, index) => {
    resources(page.node.Resources(), index + 1)
    for (const raw of page.node.Annots()?.asArray() || []) {
      const annotation = lookup(document, raw)
      if (annotation instanceof PDFDict)
        annotations.push({
          page: index + 1,
          type: name(annotation.get(PDFName.of('Subtype'))),
          rect: annotation.get(PDFName.of('Rect'))?.toString(),
        })
    }
  })
  const streams = document.context
    .enumerateIndirectObjects()
    .flatMap(([ref, object]) =>
      object instanceof PDFRawStream
        ? [
            {
              ref: ref.toString(),
              bytes: object.contents.length,
              subtype: name(object.dict.get(PDFName.of('Subtype'))) || 'Content/resource',
            },
          ]
        : [],
    )
    .sort((a, b) => b.bytes - a.bytes)
  return {
    fonts,
    images,
    annotations,
    pageContentBytes,
    compressedImageBytes: images.reduce((sum, image) => sum + image.compressedBytes, 0),
    embeddedFontBytes: fonts.reduce((sum, font) => sum + font.embeddedBytes, 0),
    streamBytes: streams.reduce((sum, stream) => sum + stream.bytes, 0),
    largestStreams: streams.slice(0, 30),
  }
}
export function pdfVersionInfo(document: PDFDocument, original: Uint8Array) {
  const header = new TextDecoder().decode(original.subarray(0, 1024)),
    mark = document.catalog.lookupMaybe(PDFName.of('MarkInfo'), PDFDict)
  return {
    header: header.split(/[\r\n]/)[0],
    version: /%PDF-([\d.]+)/.exec(header)?.[1] || 'Unknown',
    tagged:
      mark?.get(PDFName.of('Marked')) instanceof PDFBool
        ? (mark.get(PDFName.of('Marked')) as PDFBool).asBoolean()
        : document.catalog.has(PDFName.of('StructTreeRoot')),
    fastWebView: /\/Linearized\s+[\d.]+/.test(header.replace(/%[^\r\n]*/g, '')),
  }
}
export function embeddedImageRgba(image: {
  width: number
  height: number
  data?: Uint8Array | Uint8ClampedArray
  kind?: number
}): Uint8ClampedArray {
  const { width, height, data, kind } = image
  if (
    !data ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 24000000
  )
    throw new Error('The embedded image is unsupported or too large.')
  const pixels = new Uint8ClampedArray(width * height * 4)
  if (kind === 3 || data.length === pixels.length) {
    pixels.set(data.subarray(0, pixels.length))
    return pixels
  }
  if (kind === 2 || data.length === width * height * 3) {
    for (let index = 0; index < width * height; index++) {
      pixels[index * 4] = data[index * 3]!
      pixels[index * 4 + 1] = data[index * 3 + 1]!
      pixels[index * 4 + 2] = data[index * 3 + 2]!
      pixels[index * 4 + 3] = 255
    }
    return pixels
  }
  const rowBytes = Math.ceil(width / 8)
  if (kind === 1 || data.length === rowBytes * height) {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const value = data[y * rowBytes + (x >> 3)]! & (128 >> x % 8) ? 255 : 0,
          index = (y * width + x) * 4
        pixels[index] = pixels[index + 1] = pixels[index + 2] = value
        pixels[index + 3] = 255
      }
    return pixels
  }
  throw new Error('This embedded image pixel format is unsupported.')
}
