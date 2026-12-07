import type { KitContext, KitFile, KitInput, KitResult } from '../types'
import {
  escapeHtml,
  fileResult,
  filename,
  inputText,
  num,
  opt,
  requireFile,
  textResult,
} from '../common'
import { canvas, canvasBlob, ctx, loadImage } from './image'

export const PDF_SLUGS =
  'pdf-to-text text-to-pdf markdown-to-pdf pdf-editor pdf-studio pdf-compress images-to-pdf pdf-viewer pdf-merge pdf-split pdf-extract pdf-delete-pages pdf-reorder pdf-rotate pdf-duplicate pdf-reverse pdf-organizer pdf-annotate pdf-sign pdf-to-images pdf-inspector pdf-remove-metadata pdf-size-analyzer pdf-watermark pdf-page-numbers pdf-images pdf-screenshot pdf-delete-blank pdf-compare pdf-redact pdf-header-footer pdf-add-date pdf-bates pdf-flatten pdf-structure pdf-page-counter pdf-page-dimensions pdf-version pdf-fonts pdf-attachments pdf-color-space docx-to-pdf pptx-to-pdf html-to-pdf pdf-word-counter pdf-to-html pdf-presentation pdf-to-webp pdf-to-jpg pdf-to-png pdf-extract-odd-even pdf-unlock pdf-protect pdf-change-password pdf-restrict pdf-n-up pdf-booklet pdf-crop pdf-resize pdf-margins pdf-interleave'.split(
    ' ',
  )
export function pageIndices(text: string, count: number): number[] {
  if (!text.trim()) return Array.from({ length: count }, (_, n) => n)
  const indices: number[] = []
  for (const part of text.split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim())
    if (!match) throw new Error('Enter page numbers such as 1,3,5-8.')
    const start = Number(match[1]),
      end = Number(match[2] || start)
    if (start < 1 || end < start || end > count)
      throw new Error(`Page numbers must be between 1 and ${count}.`)
    for (let n = start; n <= end; n++) indices.push(n - 1)
  }
  return indices
}
export async function openRenderedPDF(file: Blob, password = '') {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/kits-assets/pdf.worker.min.mjs'
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password,
    isEvalSupported: false,
    cMapUrl: '/kits-assets/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/kits-assets/standard_fonts/',
  })
  return task.promise
}
async function decryptBytes(file: File, password: string) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { PDF } = await import('@libpdf/core')
  const pdf = await PDF.load(bytes, { credentials: password || undefined })
  if (pdf.isEncrypted && !pdf.isAuthenticated)
    throw new Error('The PDF password is incorrect or missing.')
  if (!pdf.isEncrypted) return bytes
  pdf.removeProtection()
  return pdf.save()
}
async function textPdf(text: string, input: KitInput): Promise<KitResult> {
  const { jsPDF } = await import('jspdf'),
    doc = new jsPDF({
      unit: 'pt',
      format: [num(input, 'width', 595.28), num(input, 'height', 841.89)],
    })
  const margin = num(input, 'margin', 40),
    fontSize = num(input, 'fontSize', 12),
    pageWidth = doc.internal.pageSize.getWidth(),
    pageHeight = doc.internal.pageSize.getHeight()
  doc.setFontSize(fontSize)
  const lines = doc.splitTextToSize(text, pageWidth - margin * 2) as string[]
  let y = margin + fontSize
  for (const line of lines) {
    if (y > pageHeight - margin) {
      doc.addPage()
      y = margin + fontSize
    }
    doc.text(line, margin, y)
    y += fontSize * 1.5
  }
  return { files: [{ name: 'document.pdf', blob: doc.output('blob') }] }
}
export async function runPDF(
  slug: string,
  input: KitInput,
  context: KitContext = {},
): Promise<KitResult> {
  if (['text-to-pdf', 'markdown-to-pdf', 'html-to-pdf'].includes(slug)) {
    let text = await inputText(input)
    if (slug === 'html-to-pdf') {
      const document = new DOMParser().parseFromString(text, 'text/html')
      document.querySelectorAll('script,style').forEach((e) => e.remove())
      text = document.body.textContent || ''
    }
    if (slug === 'markdown-to-pdf')
      text = text
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    return textPdf(text, input)
  }
  if (slug === 'docx-to-pdf') {
    const file = requireFile(input)
    if (file.size > 30 * 1024 * 1024) {
      throw new Error('DOCX file exceeds the 30 MB browser safety limit.')
    }
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({
      arrayBuffer: await file.arrayBuffer(),
    })
    return textPdf(result.value, input)
  }
  if (slug === 'pptx-to-pdf') {
    const file = requireFile(input)
    if (file.size > 30 * 1024 * 1024) {
      throw new Error('PPTX file exceeds the 30 MB browser safety limit.')
    }
    const { unzip } = await import('fflate')
    const rawBytes = new Uint8Array(await file.arrayBuffer())
    let entryCount = 0
    let slideCount = 0
    let extractedBytes = 0
    const MAX_ARCHIVE_ENTRIES = 2000
    const MAX_SLIDES = 250
    const MAX_SLIDE_XML_BYTES = 4 * 1024 * 1024
    const MAX_TOTAL_EXTRACTED_BYTES = 32 * 1024 * 1024

    const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
      unzip(
        rawBytes,
        {
          filter: (entry) => {
            entryCount++
            if (entryCount > MAX_ARCHIVE_ENTRIES) {
              throw new Error('PPTX archive exceeds the 2,000-entry browser safety limit.')
            }
            if (!/^ppt\/slides\/slide\d+\.xml$/.test(entry.name)) {
              return false
            }
            slideCount++
            extractedBytes += entry.originalSize
            if (
              slideCount > MAX_SLIDES ||
              entry.originalSize > MAX_SLIDE_XML_BYTES ||
              extractedBytes > MAX_TOTAL_EXTRACTED_BYTES
            ) {
              throw new Error(
                'PPTX slide XML exceeds browser safety limits (max 250 slides, 4 MB per slide, 32 MB total).',
              )
            }
            return true
          },
        },
        (error, data) => (error ? reject(error) : resolve(data)),
      ),
    )
    const slides = Object.keys(files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]))
    if (!slides.length) throw new Error('No slides were found in this PPTX file.')
    const text = slides
      .map((name, n) => {
        const xml = new DOMParser().parseFromString(
          new TextDecoder().decode(files[name]),
          'application/xml',
        )
        return `Slide ${n + 1}\n${Array.from(xml.getElementsByTagName('a:t'), (e) => e.textContent).join('\n')}`
      })
      .join('\n\n')
    const result = await textPdf(text, input)
    result.text = 'Text-only PDF export. Slide layouts, animations and charts are not reproduced.'
    return result
  }
  const { PDFDocument, degrees, rgb, PDFName } = await import('pdf-lib')
  if (slug === 'images-to-pdf') {
    if (!input.files.length) throw new Error('Choose one or more images.')
    const doc = await PDFDocument.create()
    for (const file of input.files) {
      const image = await loadImage(file),
        c = canvas(image.width, image.height)
      ctx(c).drawImage(image, 0, 0)
      const embedded = await doc.embedPng(new Uint8Array(await (await canvasBlob(c)).arrayBuffer()))
      const page = doc.addPage([image.width, image.height])
      page.drawImage(embedded, { width: image.width, height: image.height })
    }
    return fileResult('images.pdf', await doc.save(), 'application/pdf')
  }
  const file = requireFile(input),
    password = opt(input, 'password')
  if (
    [
      'pdf-protect',
      'pdf-unlock',
      'pdf-change-password',
      'pdf-restrict',
      'pdf-attachments',
    ].includes(slug)
  ) {
    const { PDF } = await import('@libpdf/core'),
      doc = await PDF.load(new Uint8Array(await file.arrayBuffer()), {
        credentials: password || undefined,
      })
    if (doc.isEncrypted && !doc.isAuthenticated)
      throw new Error('The PDF password is incorrect or missing.')
    if (slug === 'pdf-attachments') {
      const files: KitFile[] = []
      for (const name of doc.getAttachments().keys()) {
        const bytes = doc.getAttachment(name)
        if (bytes) files.push({ name: name.replace(/[\\/]/g, '_'), blob: new Blob([bytes]) })
      }
      return files.length
        ? { files }
        : textResult('This document has no embedded file attachments.')
    }
    if (doc.isEncrypted) doc.removeProtection()
    if (slug !== 'pdf-unlock') {
      const newPassword = opt(input, 'newPassword')
      if (newPassword.length < 8) throw new Error('Use a new password of at least 8 characters.')
      doc.setProtection({
        userPassword: slug === 'pdf-restrict' ? '' : newPassword,
        ownerPassword: newPassword,
        algorithm: 'AES-256',
        ...(slug === 'pdf-restrict'
          ? {
              permissions: {
                print: false,
                modify: false,
                copy: false,
                annotate: false,
                assemble: false,
                fillForms: false,
                printHighQuality: false,
              },
            }
          : {}),
      })
    }
    return fileResult(filename(file.name, '.pdf'), await doc.save(), 'application/pdf')
  }
  const renderedSlugs = new Set(
    'pdf-to-text pdf-to-html pdf-word-counter pdf-to-images pdf-to-webp pdf-to-jpg pdf-to-png pdf-screenshot pdf-images pdf-redact pdf-compress pdf-delete-blank pdf-compare pdf-fonts pdf-color-space'.split(
      ' ',
    ),
  )
  if (renderedSlugs.has(slug)) {
    const source = await openRenderedPDF(file, password)
    try {
      const indices = pageIndices(opt(input, 'pages'), source.numPages)
      const textOnly = ['pdf-to-text', 'pdf-to-html', 'pdf-word-counter', 'pdf-compare'].includes(
        slug,
      )
      if (textOnly) {
        const pages: string[] = []
        for (const index of indices) {
          const page = await source.getPage(index + 1),
            content = await page.getTextContent()
          pages.push(
            content.items
              .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
              .join(''),
          )
        }
        const text = pages.join('\n\n')
        if (slug === 'pdf-word-counter')
          return textResult({
            pages: source.numPages,
            words: text.match(/\p{L}[\p{L}\p{N}'’]*/gu)?.length || 0,
            characters: Array.from(text).length,
          })
        if (slug === 'pdf-to-html')
          return fileResult(
            'document.html',
            `<!doctype html><html lang="en"><meta charset="utf-8"><title>PDF text export</title><body>${pages.map((p, n) => `<section><h2>Page ${indices[n]! + 1}</h2><pre style="white-space:pre-wrap">${escapeHtml(p)}</pre></section>`).join('')}</body></html>`,
            'text/html',
          )
        if (slug === 'pdf-compare') {
          if (!input.files[1]) throw new Error('Choose two PDF files.')
          const other = await runPDF('pdf-to-text', { ...input, files: [input.files[1]!] })
          const { runText } = await import('./text')
          return runText('text-diff', { ...input, files: [], text, secondary: other.text || '' })
        }
        return textResult(
          text ||
            'No selectable text was found. Scanned pages require OCR, which this tool does not perform.',
        )
      }
      if (slug === 'pdf-fonts' || slug === 'pdf-color-space') {
        const output: unknown[] = []
        for (const index of indices) {
          const page = await source.getPage(index + 1)
          if (slug === 'pdf-fonts') {
            const content = await page.getTextContent()
            output.push({ page: index + 1, fonts: content.styles })
          } else {
            const ops = await page.getOperatorList()
            const pdfjs = await import('pdfjs-dist')
            output.push({
              page: index + 1,
              RGBOperations: ops.fnArray.filter(
                (n) => n === pdfjs.OPS.setFillRGBColor || n === pdfjs.OPS.setStrokeRGBColor,
              ).length,
              CMYKOperations: ops.fnArray.filter(
                (n) => n === pdfjs.OPS.setFillCMYKColor || n === pdfjs.OPS.setStrokeCMYKColor,
              ).length,
              grayOperations: ops.fnArray.filter(
                (n) => n === pdfjs.OPS.setFillGray || n === pdfjs.OPS.setStrokeGray,
              ).length,
            })
          }
        }
        return textResult(output)
      }
      const doc = await PDFDocument.create(),
        files: KitFile[] = [],
        kept: number[] = []
      for (const index of indices) {
        if (context.signal?.aborted) throw new Error('Processing cancelled.')
        context.progress?.(`Processing page ${index + 1} of ${source.numPages}`)
        const page = await source.getPage(index + 1),
          viewport = page.getViewport({ scale: num(input, 'scale', 1.5) }),
          c = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height)),
          context2d = ctx(c)
        await page.render({ canvasContext: context2d, viewport }).promise
        if (slug === 'pdf-delete-blank') {
          const pixels = context2d.getImageData(0, 0, c.width, c.height).data
          let dark = 0
          for (let p = 0; p < pixels.length; p += 16)
            if (pixels[p]! < 245 || pixels[p + 1]! < 245 || pixels[p + 2]! < 245) dark++
          if (dark / (pixels.length / 16) > 0.0005) kept.push(index)
          continue
        }
        if (slug === 'pdf-redact') {
          const scale = num(input, 'scale', 1.5)
          context2d.fillStyle = '#000000'
          context2d.fillRect(
            num(input, 'x', 40) * scale,
            c.height - (num(input, 'y', 40) + num(input, 'boxHeight', 30)) * scale,
            num(input, 'boxWidth', 180) * scale,
            num(input, 'boxHeight', 30) * scale,
          )
        }
        if (slug === 'pdf-images') {
          const ops = await page.getOperatorList()
          const pdfjs = await import('pdfjs-dist')
          let imageNumber = 0
          for (let n = 0; n < ops.fnArray.length; n++)
            if (ops.fnArray[n] === pdfjs.OPS.paintImageXObject) {
              const objectId = ops.argsArray[n][0]
              const image = await new Promise<{
                width: number
                height: number
                bitmap?: ImageBitmap
                data?: Uint8ClampedArray
              }>((resolve) => page.objs.get(objectId, resolve))
              if (image.bitmap) {
                const target = canvas(image.width, image.height)
                ctx(target).drawImage(image.bitmap, 0, 0)
                files.push({
                  name: `page-${index + 1}-image-${++imageNumber}.png`,
                  blob: await canvasBlob(target),
                })
              }
            }
          continue
        }
        const format =
          slug === 'pdf-to-webp'
            ? 'webp'
            : slug === 'pdf-to-jpg' || slug === 'pdf-compress'
              ? 'jpeg'
              : 'png'
        const blob = await canvasBlob(c, format, num(input, 'quality', 75) / 100)
        if (slug === 'pdf-redact' || slug === 'pdf-compress') {
          const embedded =
              format === 'jpeg'
                ? await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()))
                : await doc.embedPng(new Uint8Array(await blob.arrayBuffer())),
            out = doc.addPage([viewport.width / viewport.scale, viewport.height / viewport.scale])
          out.drawImage(embedded, { width: out.getWidth(), height: out.getHeight() })
        } else files.push({ name: `page-${index + 1}.${format}`, blob })
        if (slug === 'pdf-screenshot') break
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      if (slug === 'pdf-delete-blank') {
        const original = await PDFDocument.load(await decryptBytes(file, password)),
          result = await PDFDocument.create()
        if (!kept.length)
          throw new Error('All selected pages were detected as blank. No output was created.')
        for (const p of await result.copyPages(original, kept)) result.addPage(p)
        return fileResult('nonblank-pages.pdf', await result.save(), 'application/pdf')
      }
      if (slug === 'pdf-redact' || slug === 'pdf-compress')
        return {
          ...fileResult(filename(file.name, '.pdf'), await doc.save(), 'application/pdf'),
          text:
            slug === 'pdf-redact'
              ? 'Selected pages were rasterized after redaction so covered content is removed from the exported PDF.'
              : 'Image-based export. Selectable text, forms and links are flattened. Compression depends on the source document.',
        }
      return files.length
        ? { files, preview: 'image' }
        : textResult('No extractable embedded images were found.')
    } finally {
      await source.destroy()
    }
  }
  const bytes = await decryptBytes(file, password),
    source = await PDFDocument.load(bytes),
    count = source.getPageCount(),
    selected = pageIndices(opt(input, 'pages'), count)
  if (slug === 'pdf-viewer' || slug === 'pdf-presentation')
    return {
      files: [{ name: file.name, blob: file }],
      text: `${count} pages. Open the PDF preview to read or present it.`,
    }
  if (slug === 'pdf-page-counter') return textResult({ pages: count })
  if (slug === 'pdf-version')
    return textResult({ header: new TextDecoder().decode(bytes.slice(0, 16)).split(/[\r\n]/)[0] })
  if (['pdf-inspector', 'pdf-page-dimensions', 'pdf-size-analyzer', 'pdf-structure'].includes(slug))
    return textResult({
      pages: count,
      bytes: file.size,
      title: source.getTitle(),
      author: source.getAuthor(),
      subject: source.getSubject(),
      creator: source.getCreator(),
      producer: source.getProducer(),
      dimensions: source
        .getPages()
        .map((page, n) => ({
          page: n + 1,
          ...page.getSize(),
          rotation: page.getRotation().angle,
          cropBox: page.getCropBox(),
        })),
      ...(slug === 'pdf-structure'
        ? {
            objects: source.context
              .enumerateIndirectObjects()
              .map(([ref, object]) => ({
                ref: ref.toString(),
                type: object.constructor.name,
                serializedBytes: object.sizeInBytes(),
              })),
          }
        : {}),
    })
  let output = source
  if (['pdf-merge', 'pdf-interleave'].includes(slug)) {
    if (input.files.length < 2) throw new Error('Choose at least two PDF files.')
    const sources = [source]
    for (const f of input.files.slice(1))
      sources.push(await PDFDocument.load(await decryptBytes(f, password)))
    output = await PDFDocument.create()
    if (slug === 'pdf-interleave') {
      for (let p = 0; p < Math.max(...sources.map((d) => d.getPageCount())); p++)
        for (const doc of sources)
          if (p < doc.getPageCount()) output.addPage((await output.copyPages(doc, [p]))[0]!)
    } else
      for (const doc of sources)
        for (const page of await output.copyPages(doc, doc.getPageIndices())) output.addPage(page)
  } else if (slug === 'pdf-split') {
    const files: KitFile[] = []
    for (const p of selected) {
      const doc = await PDFDocument.create()
      doc.addPage((await doc.copyPages(source, [p]))[0]!)
      files.push({
        name: `page-${p + 1}.pdf`,
        blob: new Blob([await doc.save()], { type: 'application/pdf' }),
      })
    }
    return { files }
  } else if (
    [
      'pdf-extract',
      'pdf-delete-pages',
      'pdf-reorder',
      'pdf-reverse',
      'pdf-duplicate',
      'pdf-extract-odd-even',
      'pdf-organizer',
      'pdf-studio',
    ].includes(slug)
  ) {
    let indices =
      slug === 'pdf-delete-pages'
        ? source.getPageIndices().filter((p) => !selected.includes(p))
        : slug === 'pdf-reverse'
          ? source.getPageIndices().reverse()
          : slug === 'pdf-duplicate'
            ? source.getPageIndices().flatMap((p) => (selected.includes(p) ? [p, p] : [p]))
            : slug === 'pdf-extract-odd-even'
              ? source
                  .getPageIndices()
                  .filter((p) => p % 2 === (opt(input, 'parity') === 'even' ? 1 : 0))
              : selected
    if (!indices.length) throw new Error('Keep at least one page.')
    output = await PDFDocument.create()
    for (const p of await output.copyPages(source, indices)) output.addPage(p)
  } else if (slug === 'pdf-remove-metadata') {
    source.setTitle('')
    source.setAuthor('')
    source.setSubject('')
    source.setKeywords([])
    source.setCreator('')
    source.setProducer('')
    source.context.trailerInfo.Info = undefined
    source.catalog.delete(PDFName.of('Metadata'))
  } else if (slug === 'pdf-flatten') source.getForm().flatten()
  else if (slug === 'pdf-n-up' || slug === 'pdf-booklet') {
    output = await PDFDocument.create()
    let indices = selected
    if (slug === 'pdf-booklet') {
      const padded = [...indices]
      while (padded.length % 4) padded.push(-1)
      indices = []
      let left = 0,
        right = padded.length - 1
      while (left < right) {
        indices.push(padded[right--]!, padded[left++]!, padded[left++]!, padded[right--]!)
      }
    }
    const columns =
        slug === 'pdf-booklet' ? 2 : Math.max(2, Math.min(16, num(input, 'columns', 2))),
      w = num(input, 'width', 842),
      h = num(input, 'height', 595)
    for (let x = 0; x < indices.length; x += columns) {
      const sheet = output.addPage([w, h])
      for (let n = 0; n < columns; n++) {
        const index = indices[x + n]
        if (index === undefined || index < 0) continue
        const embedded = await output.embedPage(source.getPage(index)),
          scale = Math.min(w / columns / embedded.width, h / embedded.height)
        sheet.drawPage(embedded, {
          x: (n * w) / columns + (w / columns - embedded.width * scale) / 2,
          y: (h - embedded.height * scale) / 2,
          width: embedded.width * scale,
          height: embedded.height * scale,
        })
      }
    }
  } else if (slug === 'pdf-resize' || slug === 'pdf-margins') {
    output = await PDFDocument.create()
    for (const p of source.getPageIndices()) {
      const original = source.getPage(p),
        margin = num(input, 'margin', 24),
        w = slug === 'pdf-margins' ? original.getWidth() + 2 * margin : num(input, 'width', 595),
        h = slug === 'pdf-margins' ? original.getHeight() + 2 * margin : num(input, 'height', 842),
        embedded = await output.embedPage(original),
        page = output.addPage([w, h]),
        scale = Math.min((w - 2 * margin) / embedded.width, (h - 2 * margin) / embedded.height)
      if (scale <= 0) throw new Error('Margins must leave space for page content.')
      page.drawPage(embedded, {
        x: (w - embedded.width * scale) / 2,
        y: (h - embedded.height * scale) / 2,
        width: embedded.width * scale,
        height: embedded.height * scale,
      })
    }
  } else {
    const fontSize = num(input, 'fontSize', 18)
    for (const p of selected) {
      const page = source.getPage(p)
      if (slug === 'pdf-rotate')
        page.setRotation(degrees((page.getRotation().angle + num(input, 'rotation', 90)) % 360))
      else if (slug === 'pdf-crop') {
        const m = num(input, 'margin', 24)
        if (page.getWidth() <= m * 2 || page.getHeight() <= m * 2)
          throw new Error('Crop inset is too large.')
        page.setCropBox(m, m, page.getWidth() - m * 2, page.getHeight() - m * 2)
      } else if (slug === 'pdf-sign' && input.files[1]) {
        const im = await loadImage(input.files[1]),
          c = canvas(im.width, im.height)
        ctx(c).drawImage(im, 0, 0)
        const image = await source.embedPng(
          new Uint8Array(await (await canvasBlob(c)).arrayBuffer()),
        )
        page.drawImage(image, {
          x: num(input, 'x', 40),
          y: num(input, 'y', 40),
          width: num(input, 'boxWidth', 180),
          height: (num(input, 'boxWidth', 180) * im.height) / im.width,
        })
      } else {
        const text =
          slug === 'pdf-page-numbers'
            ? String(p + 1)
            : slug === 'pdf-add-date'
              ? new Date().toISOString().slice(0, 10)
              : slug === 'pdf-bates'
                ? opt(input, 'caption') + String(p + 1).padStart(6, '0')
                : opt(input, 'caption') || input.text
        page.drawText(text, {
          x: slug === 'pdf-watermark' ? page.getWidth() * 0.2 : num(input, 'x', 40),
          y: slug === 'pdf-watermark' ? page.getHeight() * 0.5 : num(input, 'y', 40),
          size: fontSize,
          color: rgb(0.15, 0.15, 0.15),
          opacity: slug === 'pdf-watermark' ? 0.25 : 1,
          ...(slug === 'pdf-watermark' ? { rotate: degrees(35) } : {}),
        })
        if (slug === 'pdf-header-footer')
          page.drawText(input.secondary || text, {
            x: num(input, 'x', 40),
            y: page.getHeight() - num(input, 'y', 40),
            size: fontSize,
          })
      }
    }
  }
  // Save fully rewritten documents so dropped metadata and pages are not retained in an incremental revision.
  output.catalog.set(PDFName.of('PageMode'), PDFName.of('UseNone'))
  return fileResult(
    filename(file.name, '.pdf'),
    await output.save({ useObjectStreams: true }),
    'application/pdf',
  )
}
