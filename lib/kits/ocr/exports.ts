// OCR Studio exports that need a container format: Word (.docx), EPUB 3 and searchable PDF.
// The searchable PDF follows ketab_ocr/book/searchable_pdf.py (https://github.com/iw4p/ketab-ocr, Apache-2.0): one
// invisible run per line in visual (left-to-right) order, drawn over the printed line in a glyphless font (every
// glyph empty, identity ToUnicode) with render mode 3, stretched to the line's width.
import { documentBlocks, escapeHtml, blocksHtml, BOOK_CSS, readingOrder, type Block, type OcrPage } from './document'

const enc = new TextEncoder()
const xml = (t: string) => escapeHtml(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

// ---------------------------------------------------------------- DOCX
export async function docxBlob(pages: OcrPage[], title: string, lang = 'fa-IR'): Promise<Blob> {
  const { zipSync, strToU8 } = await import('fflate')
  const run = (text: string, props = '') =>
    `<w:r><w:rPr><w:rtl/>${props}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`
  const para = (text: string, style?: string, extra = '') =>
    `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}<w:bidi/>${extra}</w:pPr>${run(text)}</w:p>`
  const cell = (text: string, width: number, borders: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${borders ? '' : '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>'}</w:tcPr>${para(text, undefined, borders ? '' : '<w:jc w:val="center"/>')}</w:tc>`
  const table = (rows: string[][], borders: boolean) => {
    const n = Math.max(1, ...rows.map((r) => r.length)), width = Math.floor(9000 / n)
    const b = borders ? '<w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders>' : ''
    return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="9000" w:type="dxa"/><w:jc w:val="center"/>${b}</w:tblPr><w:tblGrid>${'<w:gridCol w:w="' + width + '"/>'.repeat(n)}</w:tblGrid>` +
      rows.map((r) => `<w:tr>${Array.from({ length: n }, (_, k) => cell(r[k] ?? '', width, borders)).join('')}</w:tr>`).join('') + '</w:tbl><w:p/>'
  }
  const body = [para(title, 'Title')]
  for (const b of documentBlocks(pages)) body.push(docxBlock(b, { para, table }))
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`
  const rpr = `<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:lang w:val="en-US" w:bidi="${xml(lang)}"/>`
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${rpr}<w:sz w:val="24"/><w:szCs w:val="26"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="120" w:line="320" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="360"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="40"/><w:szCs w:val="44"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="30"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Footnote"><w:name w:val="OCR Footnote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="999999"/></w:pBdr></w:pPr><w:rPr><w:sz w:val="20"/><w:szCs w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="OCR Code"/><w:basedOn w:val="Normal"/><w:pPr><w:bidi w:val="0"/><w:jc w:val="left"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:rtl w:val="0"/><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>AIHubTools OCR Studio</dc:creator></cp:coreProperties>`),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(styles),
  }
  const zipped = zipSync(files, { level: 6 })
  return new Blob([zipped as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}

function docxBlock(b: Block, w: { para: (t: string, s?: string, e?: string) => string; table: (r: string[][], borders: boolean) => string }) {
  switch (b.kind) {
    case 'page-break': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    case 'heading': return w.para(b.text, 'Heading2')
    case 'paragraph': return w.para(b.text)
    case 'footnote': return w.para(b.text, 'Footnote')
    case 'caption': return w.para(b.text, 'Caption')
    case 'code': return b.text.split('\n').map((l) => w.para(l, 'Code')).join('')
    case 'verse': return w.table([[b.right, b.left]], false)
    case 'table': return w.table(b.rows, true)
  }
}

// ---------------------------------------------------------------- EPUB 3
export async function epubBlob(pages: OcrPage[], title: string, lang = 'fa'): Promise<Blob> {
  const { zipSync, strToU8 } = await import('fflate')
  const id = 'urn:uuid:' + (globalThis.crypto?.randomUUID?.() ?? '00000000-0000-4000-8000-000000000000')
  const xhtml = (t: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${xml(lang)}" lang="${xml(lang)}" dir="rtl"><head><meta charset="utf-8"/><title>${xml(t)}</title><link rel="stylesheet" href="book.css"/></head><body>${body}</body></html>`
  const chapters = pages.map((p, k) => ({ file: `page-${String(k + 1).padStart(4, '0')}.xhtml`, page: p }))
  const headings: { text: string; file: string }[] = []
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = { mimetype: [strToU8('application/epub+zip'), { level: 0 }] }
  for (const c of chapters) {
    const blocks = documentBlocks([c.page])
    for (const b of blocks) if (b.kind === 'heading' && headings.length < 500) headings.push({ text: b.text, file: c.file })
    files['OEBPS/' + c.file] = strToU8(xhtml(`${title} — ${c.page.page}`, blocksHtml(blocks).replace(/<hr class="page"\/>/g, '')))
  }
  const navItems = headings.length ? headings.map((h) => `<li><a href="${h.file}">${xml(h.text)}</a></li>`) : chapters.map((c) => `<li><a href="${c.file}">${c.page.page}</a></li>`)
  files['OEBPS/nav.xhtml'] = strToU8(xhtml(title, `<nav epub:type="toc" id="toc"><h1>${xml(title)}</h1><ol>${navItems.join('')}</ol></nav>`))
  files['OEBPS/book.css'] = strToU8(BOOK_CSS.replace('max-width:48em;margin:2em auto;padding:0 1em', 'margin:0'))
  files['META-INF/container.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${xml(lang)}" dir="rtl"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${id}</dc:identifier><dc:title>${xml(title)}</dc:title><dc:language>${xml(lang)}</dc:language><dc:creator>AIHubTools OCR Studio</dc:creator><meta property="dcterms:modified">${modified}</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="book.css" media-type="text/css"/>${chapters.map((c, k) => `<item id="p${k}" href="${c.file}" media-type="application/xhtml+xml"/>`).join('')}</manifest>
<spine page-progression-direction="rtl">${chapters.map((_, k) => `<itemref idref="p${k}"/>`).join('')}</spine></package>`)
  const zipped = zipSync(files as Parameters<typeof zipSync>[0])
  return new Blob([zipped as BlobPart], { type: 'application/epub+zip' })
}

// ---------------------------------------------------------------- searchable PDF
// A TrueType font with two empty glyphs (built with fontTools exactly as upstream's _glyphless_ttf).
const GLYPHLESS_TTF =
  'AAEAAAAKAIAAAwAgT1MvMkD2QTgAAAEoAAAAYGNtYXAADABGAAABkAAAACxnbHlmAAAAAAAAAcQAAAABaGVhZC2XgyIAAACsAAAANmhoZWEDIgEuAAAA5AAAACRobXR4AfQAAAAAAYgAAAAGbG9jYQAAAAAAAAG8AAAABm1heHAAAwACAAABCAAAACBuYW1lqWij/wAAAcgAAABmcG9zdABOAAAAAAIwAAAAJgABAAAAAQAAasXJnl8PPPUAAwPoAAAAAOdAoSEAAAAA50ChIQAAAAAAAAAAAAAAAwACAAAAAAAAAAEAAAMg/zgAAAH0AAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAEAAAACAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwH0AZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPz8/PwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAB9AAAAAAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAGAAAAAIAAgAAAAD//wAA//8AAQAAAAAAAAAAAAAAAAAAAAAABAA2AAEAAAAAAAEACQAAAAEAAAAAAAIABwAJAAMAAQQJAAEAEgAQAAMAAQQJAAIADgAiR2x5cGhMZXNzUmVndWxhcgBHAGwAeQBwAGgATABlAHMAcwBSAGUAZwB1AGwAYQByAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAASgAA'

function b64(text: string) {
  const bin = atob(text), out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function toUnicodeCMap() {
  const blocks = [[0, 100], [100, 200], [200, 256]] as const
  const hex = (h: number) => h.toString(16).toUpperCase().padStart(2, '0')
  const ranges = blocks.map(([a, b]) => `${b - a} beginbfrange\n` + Array.from({ length: b - a }, (_, k) => { const h = hex(a + k); return `<${h}00> <${h}FF> <${h}00>` }).join('\n') + '\nendbfrange\n').join('')
  return '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' +
    ranges + 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n'
}

/** Maps a point of the OCR image (pixels, y down) to the output page's user space. */
export type PixelToUser = [number, number, number, number, number, number]

export type SearchablePage = {
  result: OcrPage | null
  /** pixel -> user space matrix for the OCR image of this page (null: page kept as it is) */
  matrix: PixelToUser | null
  /** page /Rotate to set so viewers show the page as it was read (absolute degrees) */
  rotate?: number
}

/** Text runs (visual text in pixel boxes), reading order first, as upstream _runs. */
export function textRuns(page: OcrPage) {
  const heights = page.lines.map((l) => l.box[3] - l.box[1]).sort((a, b) => a - b)
  const band = 0.5 * (heights[heights.length >> 1] ?? 10)
  const runs: { x0: number; x1: number; top: number; bottom: number; text: string }[] = []
  for (const i of readingOrder(page)) {
    const line = page.lines[i]!
    let text = line.reader === 'pdf-text' ? '' : line.visual
    if (!text) continue
    if (text.endsWith('-')) text = text.slice(0, -1) + '‐' // an ASCII hyphen at the right end makes pdfium join lines
    const middle = (line.box[1] + line.box[3]) / 2
    runs.push({ x0: line.box[0], x1: line.box[2], top: middle - band / 2, bottom: middle + band / 2, text })
  }
  return runs
}

function runOperators(page: OcrPage, m: PixelToUser, font: string) {
  const [a, b, c, d, e, f] = m
  const scale = Math.sqrt(Math.abs(a * d - b * c)) || 1
  let out = ''
  for (const r of textRuns(page)) {
    const h = r.bottom - r.top, size = Math.max(1 / scale, h * 0.85), units = [...r.text].reduce((n, ch) => n + (ch.codePointAt(0)! > 0xffff ? 2 : 1), 0)
    const stretch = (100 * Math.max(1, r.x1 - r.x0)) / (units * 0.5 * size)
    const baseline = r.bottom - 0.15 * h
    // text space in pixels: x along the line, y up (against the image's y)
    const tm = [a, b, -c, -d, a * r.x0 + c * baseline + e, b * r.x0 + d * baseline + f].map((v) => v.toFixed(5)).join(' ')
    let hex = ''
    for (let i = 0; i < r.text.length; i++) hex += r.text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
    out += `BT 3 Tr /${font} ${size.toFixed(3)} Tf ${stretch.toFixed(2)} Tz ${tm} Tm <${hex}> Tj ET\n`
  }
  return out
}

/**
 * Add an invisible text layer to `pdfBytes` (null: build a new PDF from `images`). Pages whose result is null or
 * came from the PDF's own text are kept unchanged.
 */
export async function searchablePdf(
  source: { pdfBytes: Uint8Array } | { images: { bytes: Uint8Array; type: 'png' | 'jpg'; width: number; height: number; rotation: number }[] },
  pages: SearchablePage[],
): Promise<Blob> {
  const { PDFDocument, PDFName, PDFString, degrees } = await import('pdf-lib')
  const doc = 'pdfBytes' in source ? await PDFDocument.load(source.pdfBytes, { ignoreEncryption: false, updateMetadata: false }) : await PDFDocument.create()
  if (!('pdfBytes' in source)) {
    for (const img of source.images) {
      const embedded = img.type === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes)
      const k = 72 / 150 // the page is sized as if the image were scanned at 150 dpi
      const page = doc.addPage([img.width * k, img.height * k])
      page.drawImage(embedded, { x: 0, y: 0, width: img.width * k, height: img.height * k })
      if (img.rotation) page.setRotation(degrees(img.rotation))
    }
  }
  const ctx = doc.context
  const descriptor = ctx.register(ctx.obj({
    Type: 'FontDescriptor', FontName: 'GlyphLess', Flags: 5, FontBBox: [0, -200, 500, 800], ItalicAngle: 0, Ascent: 800,
    Descent: -200, CapHeight: 800, StemV: 80, FontFile2: ctx.register(ctx.flateStream(b64(GLYPHLESS_TTF))),
  }))
  const cidToGid = new Uint8Array(131072)
  for (let i = 0; i < 65536; i++) cidToGid[2 * i + 1] = 1
  const cidFont = ctx.register(ctx.obj({
    Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'GlyphLess',
    CIDSystemInfo: ctx.obj({ Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }),
    FontDescriptor: descriptor, DW: 500, CIDToGIDMap: ctx.register(ctx.flateStream(cidToGid)),
  }))
  const font = ctx.register(ctx.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'GlyphLess', Encoding: 'Identity-H', DescendantFonts: [cidFont],
    ToUnicode: ctx.register(ctx.flateStream(toUnicodeCMap())),
  }))
  const docPages = doc.getPages()
  pages.forEach((p, k) => {
    const page = docPages[k]
    if (!page || !p.result || !p.matrix || p.result.source !== 'ocr') return
    if (p.rotate !== undefined && 'pdfBytes' in source) page.setRotation(degrees(((p.rotate % 360) + 360) % 360))
    page.node.setFontDictionary(PDFName.of('FGL'), font)
    const content = runOperators(p.result, p.matrix, 'FGL')
    if (content) page.node.addContentStream(ctx.register(ctx.flateStream(content)))
  })
  const bytes = await doc.save({ useObjectStreams: true })
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** pixel -> user matrix for an image page built by searchablePdf (150 dpi) shown with `rotation`. */
export function imagePageMatrix(width: number, height: number, rotation: number): PixelToUser {
  const k = 72 / 150
  // OCR image (rotated by `rotation` clockwise) pixel (u, v) -> original image pixel (x, y) -> user (k x, k (h - y))
  const r = ((rotation % 360) + 360) % 360
  const toOriginal: [number, number, number, number, number, number] =
    r === 90 ? [0, -1, 1, 0, 0, height] : r === 180 ? [-1, 0, 0, -1, width, height] : r === 270 ? [0, 1, -1, 0, width, 0] : [1, 0, 0, 1, 0, 0]
  // x = A u + C v + E ; y = B u + D v + F
  const [A, B, C, D, E, F] = toOriginal
  return [k * A, -k * B, k * C, -k * D, k * E, k * (height - F)]
}

/** Inverse of a pdf.js viewport transform (user space -> device pixels) as pixel -> user. */
export function invertViewport(t: number[]): PixelToUser {
  const [a, b, c, d, e, f] = t as [number, number, number, number, number, number]
  const det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

export function encodeText(t: string) {
  return enc.encode(t)
}
