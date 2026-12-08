import type { PDFDocument, PDFFont, PDFObject, PDFPage } from 'pdf-lib'

export type PdfEditorObjectKind =
  | 'text'
  | 'replace-text'
  | 'pen'
  | 'marker'
  | 'highlight'
  | 'underline'
  | 'strike'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'comment'
  | 'link'
  | 'redact'
  | 'image'
  | 'signature'

/** All object coordinates are unrotated PDF points measured from the page's top-left. */
export type PdfEditorObject = {
  id: string
  kind: PdfEditorObjectKind
  x: number
  y: number
  width: number
  height: number
  color?: string
  fill?: string
  fontFamily?: 'Helvetica' | 'Times' | 'Courier'
  fontSize?: number
  strokeWidth?: number
  opacity?: number
  text?: string
  points?: { x: number; y: number }[]
  dataUrl?: string
  url?: string
  bold?: boolean
  italic?: boolean
  background?: string
}

export type PdfEditorPage = {
  id: string
  sourceIndex: number | null
  width: number
  height: number
  rotation: number
  origin: { x: number; y: number }
  crop: { top: number; right: number; bottom: number; left: number }
  objects: PdfEditorObject[]
}

export type PdfEditorMetadata = {
  title: string
  author: string
  subject: string
  keywords: string
}

export type PdfEditorDecorations = {
  pageNumbers: boolean
  startNumber: number
  header: string
  footer: string
  watermark: string
  fontSize: number
  color: string
  border: boolean
  borderColor: string
  background: string
  margin: number
}

export type PdfEditorDocument = {
  bytes: Uint8Array
  filename: string
  pages: PdfEditorPage[]
  formValues: Record<string, string | boolean | string[]>
  metadata: PdfEditorMetadata
  decorations: PdfEditorDecorations
}

export type PdfEditorFormField = {
  id: string
  name: string
  type: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'option-list'
  value: string | boolean | string[]
  options?: string[]
  readOnly: boolean
  widgets: { pageId: string; x: number; y: number; width: number; height: number }[]
}

type PdfLib = typeof import('pdf-lib')
type PdfLiteral =
  | string
  | number
  | boolean
  | null
  | undefined
  | PDFObject
  | PdfLiteral[]
  | { [key: string]: PdfLiteral }
type LoadOptions = { password?: string }
export type PdfEditorExportOptions = {
  pageIds?: string[]
  /** Return PNG bytes for the rendered page, including its current CropBox and rotation. */
  rasterizePage?: (pdfBytes: Uint8Array, index: number) => Promise<Uint8Array>
}

const MAX_BYTES = 128 * 1024 * 1024
const A4: [number, number] = [595.28, 841.89]
const uid = () => crypto.randomUUID()
const emptyCrop = () => ({ top: 0, right: 0, bottom: 0, left: 0 })

export function defaultPdfEditorDecorations(): PdfEditorDecorations {
  return {
    pageNumbers: false,
    startNumber: 1,
    header: '',
    footer: '',
    watermark: '',
    fontSize: 10,
    color: '#334155',
    border: false,
    borderColor: '#94a3b8',
    background: '',
    margin: 0,
  }
}

function pageModel(page: PDFPage, sourceIndex: number): PdfEditorPage {
  const box = page.getCropBox()
  return {
    id: uid(),
    sourceIndex,
    width: box.width,
    height: box.height,
    origin: { x: box.x, y: box.y },
    rotation: ((page.getRotation().angle % 360) + 360) % 360,
    crop: emptyCrop(),
    objects: [],
  }
}

function metadataOf(doc: PDFDocument): PdfEditorMetadata {
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
  }
}

async function loadBytes(bytes: Uint8Array, options: LoadOptions = {}): Promise<PDFDocument> {
  const { PDFDocument, PDFName, PDFDict } = await import('pdf-lib')
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    const acroForm = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
    if (acroForm?.has(PDFName.of('XFA')))
      throw new Error('XFA forms are not supported. Export a standard PDF form before editing.')
    return doc
  } catch (error) {
    if (!(error instanceof Error) || !/encrypted/i.test(error.message)) throw error
    if (!options.password)
      throw new Error('This PDF is password-protected. Enter its password or use Unlock PDF first.')
    try {
      const { PDF } = await import('@libpdf/core')
      const protectedDoc = await PDF.load(bytes, { credentials: options.password })
      if (!protectedDoc.isAuthenticated) throw new Error('Incorrect PDF password.')
      protectedDoc.removeProtection()
      return await loadBytes(await protectedDoc.save())
    } catch {
      throw new Error('The PDF could not be unlocked. Check its password and try again.')
    }
  }
}

function validateFiles(files: File[]) {
  if (!files.length) throw new Error('Choose at least one PDF.')
  if (files.length > 100 || files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES)
    throw new Error('Choose up to 100 PDFs with a combined size below 128 MB.')
}

export async function createBlankPdfEditorDocument(): Promise<PdfEditorDocument> {
  const { PDFDocument } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const page = doc.addPage(A4)
  return {
    bytes: await doc.save(),
    filename: 'document.pdf',
    pages: [pageModel(page, 0)],
    formValues: {},
    metadata: { title: '', author: '', subject: '', keywords: '' },
    decorations: defaultPdfEditorDecorations(),
  }
}

/** Merge input PDFs. Forms in appended files are flattened to preserve their appearance. */
export async function loadPdfEditorDocument(
  files: File[],
  options: LoadOptions = {},
): Promise<PdfEditorDocument> {
  validateFiles(files)
  const first = files[0]!
  const doc = await loadBytes(new Uint8Array(await first.arrayBuffer()), options)
  if (!doc.getPageCount()) throw new Error('The PDF does not contain any pages.')
  const result: PdfEditorDocument = {
    bytes: await doc.save(),
    filename: first.name || 'document.pdf',
    pages: doc.getPages().map(pageModel),
    formValues: {},
    metadata: metadataOf(doc),
    decorations: defaultPdfEditorDecorations(),
  }
  return files.length > 1 ? appendPdfEditorFiles(result, files.slice(1), options) : result
}

export async function appendPdfEditorFiles(
  document: PdfEditorDocument,
  files: File[],
  options: LoadOptions = {},
): Promise<PdfEditorDocument> {
  validateFiles(files)
  if (document.bytes.byteLength + files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES)
    throw new Error('The merged document exceeds the 128 MB editor limit.')
  const doc = await loadBytes(document.bytes)
  const newPages: PdfEditorPage[] = []
  for (const file of files) {
    const source = await loadBytes(new Uint8Array(await file.arrayBuffer()), options)
    await flattenForms(source, {})
    const offset = doc.getPageCount()
    const copied = await doc.copyPages(source, source.getPageIndices())
    copied.forEach((page, index) => {
      doc.addPage(page)
      newPages.push(pageModel(page, offset + index))
    })
  }
  return { ...document, bytes: await doc.save(), pages: [...document.pages, ...newPages] }
}

export async function getPdfEditorFormFields(
  document: PdfEditorDocument,
): Promise<PdfEditorFormField[]> {
  const lib = await import('pdf-lib')
  const source = await loadBytes(document.bytes)
  const pages = source.getPages()
  const result: PdfEditorFormField[] = []
  for (const field of source.getForm().getFields()) {
    let type: PdfEditorFormField['type']
    let value: PdfEditorFormField['value']
    let options: string[] | undefined
    if (field instanceof lib.PDFTextField) {
      type = 'text'
      value = field.getText() || ''
    } else if (field instanceof lib.PDFCheckBox) {
      type = 'checkbox'
      value = field.isChecked()
    } else if (field instanceof lib.PDFDropdown || field instanceof lib.PDFOptionList) {
      type = field instanceof lib.PDFDropdown ? 'dropdown' : 'option-list'
      options = field.getOptions()
      value = field.getSelected()
    } else if (field instanceof lib.PDFRadioGroup) {
      type = 'radio'
      options = field.getOptions()
      value = field.getSelected() || ''
    } else continue
    const widgets: PdfEditorFormField['widgets'] = []
    for (const widget of field.acroField.getWidgets()) {
      const pageRef = widget.P()
      let sourceIndex = pages.findIndex((page) => page.ref === pageRef)
      if (sourceIndex < 0) {
        sourceIndex = pages.findIndex((page) => {
          const annots = page.node.Annots()
          if (!annots) return false
          for (let index = 0; index < annots.size(); index++) {
            if (source.context.lookup(annots.get(index)) === widget.dict) return true
          }
          return false
        })
      }
      const rect = widget.getRectangle()
      for (const page of document.pages.filter((page) => page.sourceIndex === sourceIndex)) {
        widgets.push({
          pageId: page.id,
          x: rect.x - page.origin.x,
          y: page.height - (rect.y - page.origin.y) - rect.height,
          width: rect.width,
          height: rect.height,
        })
      }
    }
    if (widgets.length)
      result.push({
        id: field.getName(),
        name: field.getName(),
        type,
        value: document.formValues[field.getName()] ?? value,
        options,
        readOnly: field.isReadOnly(),
        widgets,
      })
  }
  return result
}

async function flattenForms(
  source: PDFDocument,
  values: PdfEditorDocument['formValues'],
): Promise<void> {
  const lib = await import('pdf-lib')
  const form = source.getForm()
  const fields = form.getFields()
  if (!fields.length) return
  for (const field of fields) {
    if (field.isReadOnly()) continue
    const value = values[field.getName()]
    if (value === undefined) continue
    if (field instanceof lib.PDFTextField) field.setText(String(value))
    else if (field instanceof lib.PDFCheckBox) value === true ? field.check() : field.uncheck()
    else if (field instanceof lib.PDFRadioGroup) {
      if (value) field.select(String(value))
      else field.clear()
    } else if (field instanceof lib.PDFDropdown || field instanceof lib.PDFOptionList) {
      if (Array.isArray(value) ? value.length : value)
        field.select(Array.isArray(value) ? value : String(value))
      else field.clear()
    }
  }
  try {
    form.updateFieldAppearances(await source.embedFont(lib.StandardFonts.Helvetica))
    form.flatten({ updateFieldAppearances: false })
  } catch (error) {
    throw new Error(
      `The PDF form could not be exported with the built-in fonts. ${error instanceof Error ? error.message : 'Check the field values.'}`,
    )
  }
}

function finite(value: number | undefined, fallback: number, min = -1_000_000, max = 1_000_000) {
  if (value === undefined) return fallback
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error('An editor value is outside the supported range.')
  return value
}

function rgbParts(value: string | undefined, fallback = '#1f2937'): [number, number, number] {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value || '')?.[1]
  if (!hex) return rgbParts(fallback, '#000000')
  const full = hex.length === 3 ? [...hex].map((letter) => letter + letter).join('') : hex
  return [0, 2, 4].map((offset) => Number.parseInt(full.slice(offset, offset + 2), 16) / 255) as [
    number,
    number,
    number,
  ]
}

function validText(text: string | undefined, font: PDFFont): string {
  const normalized = (text || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
  try {
    font.encodeText(normalized.replace(/\n/g, ''))
  } catch {
    throw new Error(
      'This text contains characters unsupported by the built-in PDF fonts. Use a supported font alphabet or insert an image of the text.',
    )
  }
  return normalized
}

async function editorFont(
  doc: PDFDocument,
  lib: PdfLib,
  cache: Map<string, PDFFont>,
  object: Pick<PdfEditorObject, 'fontFamily' | 'bold' | 'italic'>,
) {
  const family = object.fontFamily || 'Helvetica'
  const key = `${family}:${!!object.bold}:${!!object.italic}`
  const cached = cache.get(key)
  if (cached) return cached
  const fonts =
    family === 'Times'
      ? [
          lib.StandardFonts.TimesRoman,
          lib.StandardFonts.TimesRomanBold,
          lib.StandardFonts.TimesRomanItalic,
          lib.StandardFonts.TimesRomanBoldItalic,
        ]
      : family === 'Courier'
        ? [
            lib.StandardFonts.Courier,
            lib.StandardFonts.CourierBold,
            lib.StandardFonts.CourierOblique,
            lib.StandardFonts.CourierBoldOblique,
          ]
        : [
            lib.StandardFonts.Helvetica,
            lib.StandardFonts.HelveticaBold,
            lib.StandardFonts.HelveticaOblique,
            lib.StandardFonts.HelveticaBoldOblique,
          ]
  const font = await doc.embedFont(fonts[(object.bold ? 1 : 0) + (object.italic ? 2 : 0)]!)
  cache.set(key, font)
  return font
}

function annotation(
  doc: PDFDocument,
  page: PDFPage,
  lib: PdfLib,
  dictionary: Record<string, PdfLiteral>,
) {
  const ref = doc.context.register(doc.context.obj(dictionary))
  const annots = page.node.Annots() || doc.context.obj([])
  annots.push(ref)
  page.node.set(lib.PDFName.of('Annots'), annots)
}

async function drawObject(
  doc: PDFDocument,
  page: PDFPage,
  model: PdfEditorPage,
  object: PdfEditorObject,
  lib: PdfLib,
  fonts: Map<string, PDFFont>,
) {
  const x = model.origin.x + finite(object.x, 0)
  const top = model.origin.y + model.height - finite(object.y, 0)
  const width = finite(object.width, 1, 0, 1_000_000)
  const height = finite(object.height, 1, 0, 1_000_000)
  const y = top - height
  const color = lib.rgb(...rgbParts(object.color))
  const opacity = finite(
    object.opacity,
    object.kind === 'highlight' || object.kind === 'marker' ? 0.3 : 1,
    0,
    1,
  )
  const strokeWidth = finite(object.strokeWidth, 1.5, 0.1, 100)
  const point = (p: { x: number; y: number }) => ({
    x: model.origin.x + finite(p.x, 0),
    y: model.origin.y + model.height - finite(p.y, 0),
  })
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    page.drawLine({
      start: a,
      end: b,
      color,
      thickness: strokeWidth,
      opacity,
      lineCap: lib.LineCapStyle.Round,
    })

  if (object.kind === 'image' || (object.kind === 'signature' && object.dataUrl)) {
    if (!object.dataUrl || !/^data:image\/(png|jpe?g);base64,/i.test(object.dataUrl))
      throw new Error('Insert a PNG or JPEG image. Remote image URLs are not loaded.')
    if (object.dataUrl.length > 44 * 1024 * 1024)
      throw new Error('Inserted images must be smaller than 32 MB.')
    const image = /^data:image\/png/i.test(object.dataUrl)
      ? await doc.embedPng(object.dataUrl)
      : await doc.embedJpg(object.dataUrl)
    page.drawImage(image, { x, y, width, height, opacity })
    return
  }

  if (
    object.kind === 'pen' ||
    object.kind === 'marker' ||
    (object.kind === 'signature' && object.points?.length)
  ) {
    const points = object.points || []
    for (let index = 1; index < points.length; index++)
      stroke(point(points[index - 1]!), point(points[index]!))
    if (points.length === 1)
      page.drawCircle({ ...point(points[0]!), size: strokeWidth / 2, color, opacity })
    return
  }

  if (object.kind === 'line' || object.kind === 'arrow') {
    const start = object.points?.[0] ? point(object.points[0]) : { x, y: top }
    const end = object.points?.[1] ? point(object.points[1]) : { x: x + width, y }
    stroke(start, end)
    if (object.kind === 'arrow') {
      const angle = Math.atan2(end.y - start.y, end.x - start.x)
      const length = Math.max(8, strokeWidth * 4)
      for (const delta of [-Math.PI / 6, Math.PI / 6])
        stroke(end, {
          x: end.x - length * Math.cos(angle + delta),
          y: end.y - length * Math.sin(angle + delta),
        })
    }
    return
  }

  if (object.kind === 'underline' || object.kind === 'strike') {
    const lineY = top - height * (object.kind === 'underline' ? 0.9 : 0.5)
    stroke({ x, y: lineY }, { x: x + width, y: lineY })
    return
  }

  if (object.kind === 'redact') {
    page.drawRectangle({ x, y, width, height, color: lib.rgb(0, 0, 0), opacity: 1 })
    return
  }
  if (object.kind === 'highlight') {
    page.drawRectangle({ x, y, width, height, color, opacity, blendMode: lib.BlendMode.Multiply })
    return
  }
  if (object.kind === 'rectangle' || object.kind === 'ellipse') {
    const fill =
      object.fill && object.fill !== 'transparent' ? lib.rgb(...rgbParts(object.fill)) : undefined
    if (object.kind === 'rectangle')
      page.drawRectangle({
        x,
        y,
        width,
        height,
        borderColor: color,
        borderWidth: strokeWidth,
        color: fill,
        opacity,
        borderOpacity: opacity,
      })
    else
      page.drawEllipse({
        x: x + width / 2,
        y: y + height / 2,
        xScale: width / 2,
        yScale: height / 2,
        borderColor: color,
        borderWidth: strokeWidth,
        color: fill,
        opacity,
        borderOpacity: opacity,
      })
    return
  }
  if (object.kind === 'comment') {
    page.drawRectangle({
      x,
      y,
      width: Math.max(14, width),
      height: Math.max(14, height),
      color: lib.rgb(1, 0.85, 0.25),
      opacity,
    })
    annotation(doc, page, lib, {
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [x, y, x + Math.max(14, width), y + Math.max(14, height)],
      Contents: lib.PDFHexString.fromText((object.text || '').slice(0, 10_000)),
      T: lib.PDFHexString.fromText('AIHubTools'),
      Name: 'Comment',
      F: 4,
      C: [1, 0.85, 0.25],
    })
    return
  }
  if (object.kind === 'link') {
    let url: URL
    try {
      url = new URL(object.url || '')
    } catch {
      throw new Error('Enter a full http, https, mailto or tel link.')
    }
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol))
      throw new Error('Links must use http, https, mailto or tel.')
    annotation(doc, page, lib, {
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x, y, x + width, top],
      Border: [0, 0, 0],
      F: 4,
      A: { Type: 'Action', S: 'URI', URI: lib.PDFString.of(url.href) },
    })
    return
  }

  const font = await editorFont(
    doc,
    lib,
    fonts,
    object.kind === 'signature' ? { fontFamily: 'Times', italic: true } : object,
  )
  const text = validText(object.text, font)
  const size = finite(object.fontSize, 14, 1, 1000)
  if (object.kind === 'replace-text')
    page.drawRectangle({
      x,
      y,
      width,
      height,
      color: lib.rgb(...rgbParts(object.background, '#ffffff')),
      opacity: 1,
    })
  const lines: string[] = []
  for (const line of text.split('\n')) {
    let current = ''
    for (const word of line.split(' ')) {
      const next = current ? `${current} ${word}` : word
      if (current && width > 0 && font.widthOfTextAtSize(next, size) > width) {
        lines.push(current)
        current = word
      } else current = next
    }
    lines.push(current)
  }
  lines.forEach((line, index) =>
    page.drawText(line, {
      x,
      y: top - size - index * size * 1.2,
      size,
      font,
      color,
      opacity,
    }),
  )
}

function validatePage(page: PdfEditorPage) {
  finite(page.width, 0, 1, 100_000)
  finite(page.height, 0, 1, 100_000)
  finite(page.origin.x, 0)
  finite(page.origin.y, 0)
  for (const value of Object.values(page.crop)) finite(value, 0, 0, 100_000)
  if (
    page.crop.left + page.crop.right >= page.width ||
    page.crop.top + page.crop.bottom >= page.height
  )
    throw new Error('Cropping must leave a visible page area.')
  if (!Number.isFinite(page.rotation) || page.rotation % 90 !== 0)
    throw new Error('Page rotation must be a multiple of 90 degrees.')
}

function preparePage(
  page: PDFPage,
  model: PdfEditorPage,
  doc: PDFDocument,
  lib: PdfLib,
  margin: number,
  background: string,
) {
  const { x, y } = model.origin
  const { width, height, crop } = model
  // Clip source page contents before enlarging its MediaBox, so hidden material
  // outside the original CropBox cannot become visible in the new margin.
  page.pushOperators(lib.pushGraphicsState(), lib.popGraphicsState())
  const clip = doc.context.register(
    doc.context.flateStream(`q\n${x} ${y} ${width} ${height} re W n\n`),
  )
  const restore = doc.context.register(doc.context.flateStream('Q\n'))
  page.node.wrapContentStreams(clip, restore)
  if (background && background !== 'transparent' && background !== 'none') {
    const fill = rgbParts(background)
    const stream = doc.context.register(
      doc.context.flateStream(
        `q\n${fill.join(' ')} rg\n${x - margin} ${y - margin} ${width + margin * 2} ${height + margin * 2} re f\nQ\n`,
      ),
    )
    page.node.normalizedEntries().Contents?.insert(0, stream)
  }
  page.setMediaBox(x - margin, y - margin, width + margin * 2, height + margin * 2)
  page.setCropBox(
    x + crop.left - margin,
    y + crop.bottom - margin,
    width - crop.left - crop.right + margin * 2,
    height - crop.top - crop.bottom + margin * 2,
  )
  page.setRotation(lib.degrees(((model.rotation % 360) + 360) % 360))
}

async function drawDecorations(
  doc: PDFDocument,
  page: PDFPage,
  index: number,
  total: number,
  settings: PdfEditorDecorations,
  lib: PdfLib,
  fonts: Map<string, PDFFont>,
) {
  const box = page.getCropBox()
  const font = await editorFont(doc, lib, fonts, {})
  const fontSize = finite(settings.fontSize, 10, 4, 72)
  const color = lib.rgb(...rgbParts(settings.color, '#334155'))
  const left = box.x + 12
  const right = box.x + box.width - 12
  const value = (text: string) =>
    validText(
      text
        .replace(/\{page\}/g, String(index + settings.startNumber))
        .replace(/\{pages\}/g, String(total)),
      font,
    )
  if (settings.header)
    page.drawText(value(settings.header), {
      x: left,
      y: box.y + box.height - fontSize - 12,
      font,
      size: fontSize,
      color,
    })
  if (settings.footer)
    page.drawText(value(settings.footer), { x: left, y: box.y + 12, font, size: fontSize, color })
  if (settings.pageNumbers) {
    const text = String(index + Math.trunc(finite(settings.startNumber, 1, -100_000, 100_000)))
    page.drawText(text, {
      x: right - font.widthOfTextAtSize(text, fontSize),
      y: box.y + 12,
      font,
      size: fontSize,
      color,
    })
  }
  if (settings.watermark) {
    const text = value(settings.watermark)
    const size = Math.max(
      12,
      Math.min(48, (box.width / Math.max(2, font.widthOfTextAtSize(text, 1))) * 0.7),
    )
    const textWidth = font.widthOfTextAtSize(text, size)
    page.drawText(text, {
      x: box.x + box.width / 2 - textWidth * 0.4,
      y: box.y + box.height / 2 - textWidth * 0.28,
      font,
      size,
      color,
      opacity: 0.16,
      rotate: lib.degrees(35),
    })
  }
  if (settings.border)
    page.drawRectangle({
      x: box.x + 7,
      y: box.y + 7,
      width: Math.max(1, box.width - 14),
      height: Math.max(1, box.height - 14),
      borderColor: lib.rgb(...rgbParts(settings.borderColor)),
      borderWidth: 1,
    })
}

/**
 * Exports selected/current page order. Original form fields become filled static
 * appearances. If any redaction exists, EVERY exported page is rasterized into
 * a fresh PDF so no source content, field, annotation or shared resource survives.
 */
export async function exportPdfEditorDocument(
  document: PdfEditorDocument,
  options: PdfEditorExportOptions = {},
): Promise<Uint8Array> {
  const lib = await import('pdf-lib')
  const selected = options.pageIds ? new Set(options.pageIds) : null
  const pages = document.pages.filter((page) => !selected || selected.has(page.id))
  if (!pages.length) throw new Error('Keep at least one page to export.')
  if (new Set(pages.map((page) => page.id)).size !== pages.length)
    throw new Error('Page identifiers must be unique. Duplicate a page with a new identifier.')
  const hasRedaction = pages.some((page) => page.objects.some((object) => object.kind === 'redact'))
  if (hasRedaction && !options.rasterizePage)
    throw new Error(
      'Permanent redaction requires the PDF renderer. Wait for it to load and export again.',
    )
  const source = await loadBytes(document.bytes)
  await flattenForms(source, document.formValues)
  const output = await lib.PDFDocument.create()
  const fonts = new Map<string, PDFFont>()
  const settings = { ...defaultPdfEditorDecorations(), ...document.decorations }
  const margin = finite(settings.margin, 0, 0, 1000)
  for (const [index, model] of pages.entries()) {
    validatePage(model)
    let page: PDFPage
    if (model.sourceIndex === null) {
      page = output.addPage([model.width, model.height])
    } else {
      if (
        !Number.isInteger(model.sourceIndex) ||
        model.sourceIndex < 0 ||
        model.sourceIndex >= source.getPageCount()
      )
        throw new Error('A source page is missing. Reopen the document and try again.')
      const copied = await output.copyPages(source, [model.sourceIndex])
      page = output.addPage(copied[0]!)
    }
    preparePage(page, model, output, lib, margin, settings.background)
    for (const object of model.objects) await drawObject(output, page, model, object, lib, fonts)
    await drawDecorations(output, page, index, pages.length, settings, lib, fonts)
  }
  const metadata = document.metadata
  const setMetadata = (doc: PDFDocument) => {
    doc.setTitle(metadata.title.slice(0, 4096))
    doc.setAuthor(metadata.author.slice(0, 4096))
    doc.setSubject(metadata.subject.slice(0, 4096))
    doc.setKeywords(
      metadata.keywords
        .split(',')
        .map((word) => word.trim())
        .filter(Boolean)
        .slice(0, 100),
    )
    doc.setCreator('AIHubTools Kits PDF Editor')
    doc.setProducer('AIHubTools · pdf-lib')
  }
  setMetadata(output)
  const annotated = await output.save()
  if (!hasRedaction) return annotated

  const flattened = await lib.PDFDocument.create()
  for (const [index, page] of output.getPages().entries()) {
    const png = await options.rasterizePage!(annotated.slice(), index)
    const image = await flattened.embedPng(png)
    const box = page.getCropBox()
    const rotated = Math.abs(page.getRotation().angle) % 180 === 90
    const width = rotated ? box.height : box.width
    const height = rotated ? box.width : box.height
    flattened.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height })
  }
  setMetadata(flattened)
  return flattened.save()
}
