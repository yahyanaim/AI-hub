import type { PDFPageProxy } from 'pdfjs-dist'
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
  'pdf-to-text text-to-pdf markdown-to-pdf pdf-editor ocr-studio esign-studio pdf-studio pdf-compress images-to-pdf pdf-viewer pdf-merge pdf-split pdf-extract pdf-delete-pages pdf-reorder pdf-rotate pdf-duplicate pdf-reverse pdf-organizer pdf-annotate pdf-sign pdf-to-images pdf-to-markdown pdf-to-excel pdf-inspector pdf-remove-metadata pdf-size-analyzer pdf-watermark pdf-watermark-remover pdf-page-numbers pdf-images pdf-screenshot pdf-delete-blank pdf-compare pdf-redact pdf-header-footer pdf-add-date pdf-bates pdf-flatten pdf-structure pdf-page-counter pdf-page-dimensions pdf-version pdf-fonts pdf-attachments pdf-color-space docx-to-pdf pptx-to-pdf xlsx-to-pdf html-to-pdf pdf-word-counter pdf-to-html pdf-presentation pdf-to-webp pdf-to-jpg pdf-to-png pdf-extract-odd-even pdf-unlock pdf-protect pdf-change-password pdf-restrict pdf-n-up pdf-booklet pdf-crop pdf-resize pdf-margins pdf-interleave'.split(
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
  try {
    return await task.promise
  } catch (error) {
    await task.destroy().catch(() => {})
    throw error
  }
}
export async function readPDFPageText(page: Pick<PDFPageProxy, 'getTextContent'>) {
  const { items } = await page.getTextContent()
  return items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join('')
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
export async function runPDF(
  slug: string,
  input: KitInput,
  context: KitContext = {},
  renderPDF: typeof openRenderedPDF = openRenderedPDF,
): Promise<KitResult> {
  if (['text-to-pdf', 'markdown-to-pdf', 'html-to-pdf', 'docx-to-pdf', 'xlsx-to-pdf'].includes(slug)) {
    const { preparePrintDocument } = await import('../pdf-tools/print-document')
    const document = await preparePrintDocument(slug, input, {
      paper: opt(input, 'paper', 'A4'),
      landscape: opt(input, 'orientation') === 'landscape',
      margin: num(input, 'margin', 18),
      fontSize: num(input, 'fontSize', 12),
    })
    return {
      html: document.html,
      files: [
        { name: document.title + '.html', blob: new Blob([document.html], { type: 'text/html' }) },
      ],
      text: [
        'Use Print / Save PDF to save this formatted document through your browser.',
        ...document.warnings,
      ].join('\n'),
    }
  }
  if (slug === 'pptx-to-pdf') return (await import('../pdf-tools/pptx')).pptxToPdf(input)
  if (slug === 'pdf-to-markdown') {
    const file = requireFile(input)
    const { pdfToMarkdown } = await import('../pdf-tools/pdf-extract-pro')
    const out = await pdfToMarkdown(
      file,
      {
        password: opt(input, 'password'),
        pages: opt(input, 'pages'),
        pageBreaks: opt(input, 'pageBreaks', 'true') !== 'false',
      },
      renderPDF,
    )
    return {
      text: out.markdown,
      files: [
        {
          name: filename(file.name, '.md'),
          blob: new Blob([out.markdown], { type: 'text/markdown;charset=utf-8' }),
        },
      ],
    }
  }
  if (slug === 'pdf-to-excel') {
    const file = requireFile(input)
    const { pdfToExcel } = await import('../pdf-tools/pdf-extract-pro')
    const out = await pdfToExcel(
      file,
      { password: opt(input, 'password'), pages: opt(input, 'pages') },
      renderPDF,
    )
    return {
      text: `Extracted ${out.totalRows} rows across ${out.sheetsCount} sheet(s).\n\n${out.preview}`,
      files: [
        {
          name: filename(file.name, '.xlsx'),
          blob: new Blob([out.xlsx.slice().buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
        },
        {
          name: filename(file.name, '.csv'),
          blob: new Blob([out.csv], { type: 'text/csv;charset=utf-8' }),
        },
      ],
    }
  }
  if (slug === 'pdf-watermark-remover') {
    const file = requireFile(input)
    const { removePdfWatermark } = await import('../pdf-tools/pdf-extract-pro')
    const out = await removePdfWatermark(
      file,
      {
        password: opt(input, 'password'),
        pages: opt(input, 'pages'),
        mode: opt(input, 'watermarkMode', 'smart'),
        caption: opt(input, 'caption', ''),
        quality: num(input, 'quality', 75),
        scale: num(input, 'scale', 1.5),
      },
      renderPDF,
    )
    return {
      text: out.summary,
      files: [
        {
          name: filename(file.name, '-clean.pdf'),
          blob: new Blob([out.pdf.slice().buffer], { type: 'application/pdf' }),
        },
      ],
    }
  }
  const { PDFDocument, degrees, rgb, PDFName } = await import('pdf-lib')
  const { inspectPdfResources, pageDetails, pdfVersionInfo, PAPER_SIZES, embeddedImageRgba } =
    await import('../pdf-tools/inspect')
  const { fitPdfPage, nonWhiteBounds } = await import('../pdf-tools/geometry')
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
  if (slug === 'pdf-compress' && opt(input, 'compressionMode') === 'lossless') {
    const document = await PDFDocument.load(await decryptBytes(file, password)),
      result = await document.save({ useObjectStreams: true })
    return result.length >= file.size && opt(input, 'keepLarger') !== 'true'
      ? {
          files: [{ name: file.name, blob: file }],
          text: 'Lossless rewriting did not reduce this PDF. The original is retained.',
        }
      : fileResult(filename(file.name, '.pdf'), result, 'application/pdf')
  }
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
      const ownerPassword = opt(input, 'ownerPassword') || newPassword
      if (ownerPassword.length < 8)
        throw new Error('Use an owner password of at least 8 characters.')
      const permissions = Object.fromEntries(
        [
          'print',
          'printHighQuality',
          'copy',
          'modify',
          'annotate',
          'fillForms',
          'assemble',
          'accessibility',
        ].map((key) => [
          key,
          opt(
            input,
            'allow_' + key,
            slug === 'pdf-restrict' && key !== 'accessibility' ? 'false' : 'true',
          ) === 'true',
        ]),
      )
      doc.setProtection({
        userPassword: slug === 'pdf-restrict' ? '' : newPassword,
        ownerPassword,
        algorithm: 'AES-256',
        permissions,
      })
    }
    return fileResult(filename(file.name, '.pdf'), await doc.save(), 'application/pdf')
  }
  const renderedSlugs = new Set(
    'pdf-to-text pdf-to-html pdf-word-counter pdf-to-images pdf-to-webp pdf-to-jpg pdf-to-png pdf-screenshot pdf-images pdf-redact pdf-compress pdf-delete-blank pdf-compare'.split(
      ' ',
    ),
  )
  if (renderedSlugs.has(slug)) {
    const source = await renderPDF(file, password)
    try {
      const selectedIndices = pageIndices(opt(input, 'pages'), source.numPages)
      const indices =
        slug === 'pdf-redact'
          ? Array.from({ length: source.numPages }, (_, index) => index)
          : selectedIndices
      const textOnly = ['pdf-to-text', 'pdf-to-html', 'pdf-word-counter', 'pdf-compare'].includes(
        slug,
      )
      if (textOnly) {
        const pages: string[] = []
        for (const index of indices) {
          pages.push(await readPDFPageText(await source.getPage(index + 1)))
        }
        const text = pages.join('\n\n')
        if (slug === 'pdf-word-counter')
          return textResult({
            pages: source.numPages,
            words: text.match(/\p{L}[\p{L}\p{N}'’]*/gu)?.length || 0,
            characters: Array.from(text).length,
            readingMinutes: (text.match(/\p{L}[\p{L}\p{N}'’]*/gu)?.length || 0) / 200,
            perPage: pages.map((text, index) => ({
              page: indices[index]! + 1,
              words: text.match(/\p{L}[\p{L}\p{N}'’]*/gu)?.length || 0,
              characters: Array.from(text).length,
            })),
          })
        if (slug === 'pdf-to-html')
          return fileResult(
            'document.html',
            `<!doctype html><html lang="en"><meta charset="utf-8"><title>PDF text export</title><body>${pages.map((p, n) => `<section><h2>Page ${indices[n]! + 1}</h2><pre style="white-space:pre-wrap">${escapeHtml(p)}</pre></section>`).join('')}</body></html>`,
            'text/html',
          )
        if (slug === 'pdf-compare') {
          if (!input.files[1]) throw new Error('Choose two PDF files.')
          const other = await runPDF(
            'pdf-to-text',
            { ...input, files: [input.files[1]!] },
            context,
            renderPDF,
          )
          const { runText } = await import('./text')
          return runText('text-diff', { ...input, files: [], text, secondary: other.text || '' })
        }
        return textResult(
          text ||
            'No selectable text was found. Scanned pages require OCR, which this tool does not perform.',
        )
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
        try {
          await page.render({ canvasContext: context2d, viewport }).promise
          if (slug === 'pdf-delete-blank') {
            const pixels = context2d.getImageData(0, 0, c.width, c.height).data
            let dark = 0
            for (let p = 0; p < pixels.length; p += 16)
              if (pixels[p]! < 245 || pixels[p + 1]! < 245 || pixels[p + 2]! < 245) dark++
            if (dark / (pixels.length / 16) > 0.0005) kept.push(index)
            continue
          }
          if (slug === 'pdf-redact' && selectedIndices.includes(index)) {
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
              if (
                ops.fnArray[n] === pdfjs.OPS.paintImageXObject ||
                ops.fnArray[n] === pdfjs.OPS.paintInlineImageXObject
              ) {
                const objectId = ops.argsArray[n][0]
                const image =
                  ops.fnArray[n] === pdfjs.OPS.paintInlineImageXObject
                    ? objectId
                    : await new Promise<{
                        width: number
                        height: number
                        bitmap?: ImageBitmap
                        data?: Uint8ClampedArray
                        kind?: number
                      }>((resolve) => page.objs.get(objectId, resolve))
                if (image.bitmap || image.data) {
                  const target = canvas(image.width, image.height)
                  if (image.bitmap) ctx(target).drawImage(image.bitmap, 0, 0)
                  else {
                    const context = ctx(target),
                      pixels = context.createImageData(image.width, image.height)
                    pixels.data.set(embeddedImageRgba(image))
                    context.putImageData(pixels, 0, 0)
                  }
                  files.push({
                    name: `page-${index + 1}-image-${++imageNumber}.png`,
                    blob: await canvasBlob(target),
                  })
                  target.width = target.height = 1
                }
              }
            continue
          }
          const format =
            slug === 'pdf-to-images'
              ? opt(input, 'imageFormat', 'png')
              : slug === 'pdf-to-webp'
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
        } finally {
          c.width = c.height = 1
          page.cleanup()
        }
      }
      if (slug === 'pdf-delete-blank') {
        const original = await PDFDocument.load(await decryptBytes(file, password)),
          result = await PDFDocument.create()
        for (const page of original.getPageIndices())
          if (!selectedIndices.includes(page)) kept.push(page)
        kept.sort((a, b) => a - b)
        if (!kept.length)
          throw new Error('All selected pages were detected as blank. No output was created.')
        for (const p of await result.copyPages(original, kept)) result.addPage(p)
        return fileResult('nonblank-pages.pdf', await result.save(), 'application/pdf')
      }
      if (slug === 'pdf-redact' || slug === 'pdf-compress') {
        const bytes = await doc.save()
        if (
          slug === 'pdf-compress' &&
          bytes.length >= file.size &&
          opt(input, 'keepLarger') !== 'true'
        )
          return {
            files: [{ name: file.name, blob: file }],
            text: 'The selected settings did not reduce file size. The original file is retained; choose lower quality or scale to try again.',
          }
        return {
          ...fileResult(filename(file.name, '.pdf'), bytes, 'application/pdf'),
          text:
            slug === 'pdf-redact'
              ? 'All pages were rasterized and selected areas redacted so covered content and shared resources are removed from the exported PDF.'
              : 'Image-based export. Selectable text, forms and links are flattened. Compression depends on the source document.',
        }
      }
      return files.length
        ? { files, preview: 'image' }
        : textResult('No extractable embedded images were found.')
    } finally {
      await source.destroy()
    }
  }
  if (slug === 'pdf-version') {
    const original = new Uint8Array(await file.arrayBuffer())
    const document = await PDFDocument.load(original, {
      ignoreEncryption: true,
      updateMetadata: false,
    })
    return textResult({ ...pdfVersionInfo(document, original), encrypted: document.isEncrypted })
  }
  const bytes = await decryptBytes(file, password),
    source = await PDFDocument.load(bytes, { updateMetadata: false }),
    count = source.getPageCount(),
    selected = pageIndices(opt(input, 'pages'), count)
  if (slug === 'pdf-viewer' || slug === 'pdf-presentation')
    return {
      files: [{ name: file.name, blob: file }],
      text: `${count} pages. Open the PDF preview to read or present it.`,
    }
  if (slug === 'pdf-fonts' || slug === 'pdf-color-space') {
    const resources = inspectPdfResources(source)
    return textResult(
      slug === 'pdf-fonts'
        ? resources.fonts
        : { images: resources.images, annotations: resources.annotations },
    )
  }
  if (slug === 'pdf-page-counter')
    return textResult({
      pages: count,
      paperSizes: source.getPages().map((page, index) => pageDetails(page, index)),
    })
  if (
    ['pdf-inspector', 'pdf-page-dimensions', 'pdf-size-analyzer', 'pdf-structure'].includes(slug)
  ) {
    const resources = ['pdf-size-analyzer', 'pdf-structure'].includes(slug)
      ? inspectPdfResources(source)
      : {}
    if (slug === 'pdf-inspector' && opt(input, 'editMetadata') === 'true') {
      if (opt(input, 'title')) source.setTitle(opt(input, 'title'))
      if (opt(input, 'author')) source.setAuthor(opt(input, 'author'))
      if (opt(input, 'subject')) source.setSubject(opt(input, 'subject'))
      if (opt(input, 'keywords'))
        source.setKeywords(
          opt(input, 'keywords')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
        )
      if (opt(input, 'creator')) source.setCreator(opt(input, 'creator'))
      return {
        ...fileResult(filename(file.name, '.pdf'), await source.save(), 'application/pdf'),
        ...textResult({
          title: source.getTitle(),
          author: source.getAuthor(),
          subject: source.getSubject(),
          keywords: source.getKeywords(),
          creator: source.getCreator(),
        }),
      }
    }
    let attachments: { name: string; bytes?: number }[] | undefined
    if (slug === 'pdf-structure') {
      const { PDF } = await import('@libpdf/core')
      const document = await PDF.load(bytes)
      attachments = Array.from(document.getAttachments(), ([name, attachment]) => ({
        name,
        bytes: attachment.size,
      }))
    }
    return textResult({
      pages: count,
      bytes: file.size,
      attachments,
      title: source.getTitle(),
      author: source.getAuthor(),
      subject: source.getSubject(),
      creator: source.getCreator(),
      producer: source.getProducer(),
      dimensions: source.getPages().map(pageDetails),
      ...(['pdf-size-analyzer', 'pdf-structure'].includes(slug) ? resources : {}),
      ...(slug === 'pdf-structure'
        ? pdfVersionInfo(source, new Uint8Array(await file.arrayBuffer()))
        : {}),
      ...(slug === 'pdf-structure'
        ? {
            objects: source.context.enumerateIndirectObjects().map(([ref, object]) => ({
              ref: ref.toString(),
              type: object.constructor.name,
              serializedBytes: object.sizeInBytes(),
            })),
          }
        : {}),
    })
  }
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
    const mode = opt(input, 'splitMode', 'individual')
    const size = num(input, 'groupSize', 2)
    if (!Number.isSafeInteger(size) || size < 1 || size > 10000)
      throw new Error('Choose 1–10,000 pages per group.')
    const groups =
      mode === 'ranges'
        ? opt(input, 'groups')
            .split(/\n+/)
            .filter((group) => group.trim())
            .map((group) => pageIndices(group, count))
        : mode === 'every-n'
          ? Array.from({ length: Math.ceil(selected.length / size) }, (_, index) =>
              selected.slice(index * size, (index + 1) * size),
            )
          : mode === 'individual'
            ? selected.map((page) => [page])
            : null
    if (!groups?.length) throw new Error('Choose a split mode and at least one page group.')
    for (const [index, group] of groups.entries()) {
      const doc = await PDFDocument.create()
      for (const page of await doc.copyPages(source, group)) doc.addPage(page)
      files.push({
        name: mode === 'individual' ? `page-${group[0]! + 1}.pdf` : `group-${index + 1}.pdf`,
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
    const { removePdfMetadata } = await import('../pdf-tools/metadata')
    removePdfMetadata(source)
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
    const perSheet =
        slug === 'pdf-booklet' ? 2 : num(input, 'pagesPerSheet', num(input, 'columns', 2)),
      columns = Math.ceil(Math.sqrt(perSheet)),
      rows = Math.ceil(perSheet / columns),
      w = num(input, 'width', 842),
      h = num(input, 'height', 595),
      margin = num(input, 'margin', 12),
      gap = num(input, 'gap', 8)
    if (
      ![2, 4, 6, 9, 16].includes(perSheet) ||
      margin < 0 ||
      gap < 0 ||
      w <= margin * 2 ||
      h <= margin * 2
    )
      throw new Error('Choose a supported pages-per-sheet layout and valid margins.')
    for (let x = 0; x < indices.length; x += perSheet) {
      const sheet = output.addPage([w, h])
      for (let n = 0; n < perSheet; n++) {
        const index = indices[x + n]
        if (index === undefined || index < 0) continue
        const width = (w - margin * 2 - gap * (columns - 1)) / columns,
          height = (h - margin * 2 - gap * (rows - 1)) / rows
        await fitPdfPage(output, sheet, source.getPage(index), {
          x: margin + (n % columns) * (width + gap),
          y: h - margin - Math.floor(n / columns) * (height + gap) - height,
          width,
          height,
        })
      }
    }
  } else if (slug === 'pdf-resize' || slug === 'pdf-margins') {
    output = await PDFDocument.create()
    for (const p of source.getPageIndices()) {
      if (!selected.includes(p)) {
        output.addPage((await output.copyPages(source, [p]))[0]!)
        continue
      }
      const original = source.getPage(p),
        crop = original.getCropBox(),
        rotated = Math.abs(original.getRotation().angle) % 180 === 90,
        naturalWidth = rotated ? crop.height : crop.width,
        naturalHeight = rotated ? crop.width : crop.height,
        margin = num(input, 'margin', 24),
        sides =
          slug === 'pdf-margins'
            ? ['Top', 'Right', 'Bottom', 'Left'].map((side) => num(input, 'margin' + side, margin))
            : [margin, margin, margin, margin]
      if (sides.some((value) => value < 0 || value > 1000))
        throw new Error('Margins must be from 0–1,000pt.')
      let w = naturalWidth + sides[1]! + sides[3]!,
        h = naturalHeight + sides[0]! + sides[2]!
      if (slug === 'pdf-resize') {
        const paper = opt(input, 'paper', 'Custom'),
          size = PAPER_SIZES[paper]
        if (paper !== 'Custom' && !size) throw new Error('Choose a supported paper size.')
        ;[w, h] = size || [num(input, 'width', 595), num(input, 'height', 842)]
        const landscape =
          opt(input, 'orientation', 'auto') === 'landscape' ||
          (opt(input, 'orientation', 'auto') === 'auto' && naturalWidth > naturalHeight)
        if ((landscape && w < h) || (!landscape && w > h)) [w, h] = [h, w]
      }
      const page = output.addPage([w, h])
      await fitPdfPage(output, page, original, {
        x: sides[3]!,
        y: sides[2]!,
        width: w - sides[1]! - sides[3]!,
        height: h - sides[0]! - sides[2]!,
      })
    }
  } else {
    const fontSize = num(input, 'fontSize', 18)
    let stampFont: import('pdf-lib').PDFFont | undefined
    const autoCropSource =
      slug === 'pdf-crop' && opt(input, 'cropMode') === 'auto'
        ? await renderPDF(file, password)
        : null
    try {
      for (const [selectedIndex, p] of selected.entries()) {
        const page = source.getPage(p)
        if (slug === 'pdf-rotate')
          page.setRotation(degrees((page.getRotation().angle + num(input, 'rotation', 90)) % 360))
        else if (slug === 'pdf-crop') {
          const m = num(input, 'margin', 24)
          if (m < 0) throw new Error('Use a non-negative crop inset or padding.')
          if (opt(input, 'cropMode') === 'auto') {
            const rendered = autoCropSource!
            {
              const actual = await rendered.getPage(p + 1),
                natural = actual.getViewport({ scale: 1 }),
                scale = Math.min(1.5, 1800 / Math.max(natural.width, natural.height)),
                viewport = actual.getViewport({ scale }),
                target = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height)),
                context = ctx(target)
              await actual.render({ canvasContext: context, viewport }).promise
              const bounds = nonWhiteBounds(
                context.getImageData(0, 0, target.width, target.height).data,
                target.width,
                target.height,
              )
              if (bounds) {
                const padding = m * scale,
                  points = [
                    viewport.convertToPdfPoint(
                      Math.max(0, bounds.x - padding),
                      Math.max(0, bounds.y - padding),
                    ),
                    viewport.convertToPdfPoint(
                      Math.min(viewport.width, bounds.x + bounds.width + padding),
                      Math.min(viewport.height, bounds.y + bounds.height + padding),
                    ),
                  ]
                page.setCropBox(
                  Math.min(points[0]![0]!, points[1]![0]!),
                  Math.min(points[0]![1]!, points[1]![1]!),
                  Math.abs(points[0]![0]! - points[1]![0]!),
                  Math.abs(points[0]![1]! - points[1]![1]!),
                )
              }
            }
          } else {
            const box = page.getCropBox()
            if (box.width <= m * 2 || box.height <= m * 2)
              throw new Error('Crop inset is too large.')
            page.setCropBox(box.x + m, box.y + m, box.width - m * 2, box.height - m * 2)
          }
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
          if (
            slug === 'pdf-bates' &&
            (!Number.isSafeInteger(num(input, 'start', 1)) ||
              num(input, 'start', 1) < 0 ||
              !Number.isSafeInteger(num(input, 'digits', 6)) ||
              num(input, 'digits', 6) < 1 ||
              num(input, 'digits', 6) > 12)
          )
            throw new Error('Use a non-negative integer start and 1–12 digits.')
          const date =
            opt(input, 'date') ||
            `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
          const replace = (text: string) =>
            text
              .replace(/\{page\}/g, String(p + 1))
              .replace(/\{pages\}/g, String(count))
              .replace(/\{filename\}/g, file.name)
              .replace(/\{date\}/g, date)
          const text = replace(
            slug === 'pdf-page-numbers'
              ? opt(input, 'caption', '{page} / {pages}')
              : slug === 'pdf-add-date'
                ? date
                : slug === 'pdf-bates'
                  ? opt(input, 'caption') +
                    String(num(input, 'start', 1) + selectedIndex).padStart(
                      num(input, 'digits', 6),
                      '0',
                    ) +
                    opt(input, 'suffix')
                  : opt(input, 'caption', slug === 'pdf-header-footer' ? '{filename}' : '') ||
                    input.text,
          )
          const { stampPdfLine } = await import('../pdf-tools/stamp')
          const { StandardFonts } = await import('pdf-lib')
          stampFont ??= await source.embedFont(StandardFonts.Helvetica)
          const margin = num(input, 'margin', 24),
            opacity = num(input, 'opacity', 25) / 100
          if (fontSize < 6 || fontSize > 144 || margin < 0 || opacity < 0 || opacity > 1)
            throw new Error('Use a supported font size, margin and opacity.')
          const cssColor = opt(input, 'color', '#262626')
          if (!/^#[a-f\d]{6}$/i.test(cssColor)) throw new Error('Choose a valid HEX text color.')
          const red = parseInt(cssColor.slice(1, 3), 16) / 255
          const green = parseInt(cssColor.slice(3, 5), 16) / 255
          const blue = parseInt(cssColor.slice(5), 16) / 255
          const position = opt(
            input,
            'position',
            slug === 'pdf-watermark'
              ? 'center'
              : slug === 'pdf-header-footer'
                ? 'top-left'
                : 'bottom-center',
          )
          const stamp = { margin, size: fontSize, color: rgb(red, green, blue), cssColor }
          const watermark = slug === 'pdf-watermark'
          await stampPdfLine(source, page, stampFont, text, {
            ...stamp,
            position,
            opacity: watermark ? opacity : 1,
            angle: watermark ? num(input, 'angle', 35) : 0,
            x: input.options.x === undefined ? undefined : num(input, 'x'),
            y: input.options.y === undefined ? undefined : num(input, 'y'),
          })
          if (slug === 'pdf-header-footer') {
            const requested = opt(input, 'footerPosition', 'automatic')
            const footerPosition =
              requested === 'automatic'
                ? position.startsWith('bottom')
                  ? 'top-left'
                  : 'bottom-left'
                : requested
            if (footerPosition === position)
              throw new Error('Choose different header and footer positions.')
            await stampPdfLine(
              source,
              page,
              stampFont,
              replace(opt(input, 'footer', input.secondary || '{page} / {pages}')),
              { ...stamp, position: footerPosition, opacity: 1 },
            )
          }
        }
      }
    } finally {
      await autoCropSource?.destroy()
    }
  }
  // Write a new file, without an incremental revision of the input.
  output.catalog.set(PDFName.of('PageMode'), PDFName.of('UseNone'))
  return fileResult(
    filename(file.name, '.pdf'),
    await output.save({ useObjectStreams: true }),
    'application/pdf',
  )
}
