import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  rgb,
} from 'pdf-lib'
import * as native from '@napi-rs/canvas'
import { runPDF, openRenderedPDF } from '../lib/kits/engines/pdf'
import {
  embeddedImageRgba,
  inspectPdfResources,
  pageDetails,
  pdfVersionInfo,
} from '../lib/kits/pdf-tools/inspect'
import { nonWhiteBounds } from '../lib/kits/pdf-tools/geometry'
import { pdfParityFields } from '../lib/kits/pdf-parity-fields'
import type { KitInput, KitResult } from '../lib/kits/types'
import { preparePdfEdits } from '../lib/latex/pdf-edits'
import { importPdfAsLatex } from '../lib/latex/pdf-import'
import { exportLatexZip, importLatexFiles } from '../lib/latex/project'
const require = createRequire(import.meta.url)
if (!Promise.withResolvers)
  Promise.withResolvers = <T>() => {
    let resolve!: (value: T | PromiseLike<T>) => void, reject!: (reason?: unknown) => void
    const promise = new Promise<T>((yes, no) => {
      resolve = yes
      reject = no
    })
    return { promise, resolve, reject }
  }
Object.assign(globalThis, {
  DOMMatrix: native.DOMMatrix,
  Path2D: native.Path2D,
  ImageData: native.ImageData,
  document: {
    createElement(name: string) {
      assert.equal(name, 'canvas')
      const canvas: any = native.createCanvas(1, 1)
      canvas.toBlob = (callback: (value: Blob) => void, type = 'image/png', quality = 0.85) =>
        callback(
          new Blob([canvas.encodeSync(type.split('/')[1], Math.round(quality * 100))], { type }),
        )
      return canvas
    },
  },
})
const pdfjsReady = import('pdfjs-dist').then((pdfjs) => {
  pdfjs.GlobalWorkerOptions.workerSrc = require.resolve('pdfjs-dist/build/pdf.worker.mjs')
  return pdfjs
})
const render: typeof openRenderedPDF = async (file, password = '') =>
  (await pdfjsReady).getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password,
    isEvalSupported: false,
    standardFontDataUrl:
      path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts') +
      path.sep,
  }).promise
const input = (files: File[], options: Record<string, string> = {}): KitInput => ({
  text: '',
  secondary: '',
  files,
  options,
})
const load = async (result: KitResult, index = 0) =>
  PDFDocument.load(await result.files![index]!.blob.arrayBuffer())
const streams = (document: PDFDocument) =>
  document.context
    .enumerateIndirectObjects()
    .flatMap(([, object]) =>
      object instanceof PDFRawStream
        ? [Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')]
        : [],
    )
    .join('\n')
const near = (a: number, b: number, tolerance = 0.1) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`)
let checks = 0
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log('ok    ' + label)
}
async function main() {
  await check(
    'default PDF import generates standalone article source with editable blocks',
    async () => {
      const doc = await PDFDocument.create()
      const page = doc.addPage([490, 630])
      const bold = await doc.embedFont(StandardFonts.HelveticaBold)
      const italic = await doc.embedFont(StandardFonts.HelveticaOblique)
      page.drawText('Research & design', { x: 36, y: 576, size: 26, font: bold })
      page.drawText('Summary', { x: 36, y: 510, size: 18, font: bold })
      page.drawText('A paragraph wraps across multiple lines in the original', {
        x: 36,
        y: 480,
        size: 12,
      })
      page.drawText('document and should be editable as a paragraph.', { x: 36, y: 464, size: 12 })
      page.drawText('• Time saved: 25%', { x: 36, y: 415, size: 12 })
      page.drawText('• More findings', { x: 36, y: 396, size: 12 })
      page.drawText('Review', { x: 36, y: 370, size: 12, font: italic })
      page.drawText('\\end{document}', { x: 36, y: 330, size: 12 })
      const { project, embeddedPages } = await importPdfAsLatex(
        new File([await doc.save()], 'article.pdf'),
        render,
      )
      assert.equal(embeddedPages, 0)
      assert.deepEqual(
        project.files.map((f) => f.path),
        ['main.tex'],
      )
      const source = project.files[0]!.text!
      assert.ok(source.includes('\\title{Research \\& design}'))
      assert.ok(source.includes('\\maketitle'))
      assert.ok(source.includes('\\section*{Summary}'))
      assert.ok(source.includes('original document and should'))
      assert.ok(source.includes('\\begin{itemize}'))
      assert.ok(source.includes('\\item Time saved: 25\\%'))
      assert.ok(source.includes('\\emph{Review}'))
      assert.equal(source.match(/\\end\{document\}/g)?.length, 1)
      assert.doesNotMatch(source, /original\.pdf|PDFText|PDFPage|includepdf/)
    },
  )

  await check('standalone LaTeX includes visible figures as portable PNG assets', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([360, 500])
    page.drawText('Photo with caption', { x: 35, y: 396, size: 14 })
    const art = native.createCanvas(120, 75)
    art.getContext('2d').fillRect(0, 0, 120, 75)
    page.drawImage(await doc.embedPng(art.encodeSync('png')), {
      x: 35,
      y: 245,
      width: 120,
      height: 75,
    })
    const { project } = await importPdfAsLatex(new File([await doc.save()], 'photo.pdf'), render)
    assert.deepEqual(
      project.files.map((f) => f.path),
      ['main.tex', 'figure-1.png'],
    )
    assert.match(project.files[0]!.text!, /\\includegraphics.*\{figure-1\.png\}/)
    assert.deepEqual(project.files[1]!.bytes!.slice(0, 4), Uint8Array.from([137, 80, 78, 71]))
    assert.deepEqual(
      await importLatexFiles([new File([exportLatexZip(project)], 'project.zip')]),
      project.files,
    )
  })

  await check('PDF to LaTeX exports editable text and preserves pages without a text layer', async () => {
    const input = await PDFDocument.create()
    input.addPage().drawText(String.raw`Café: 50% & {team} \end{document}`, { x: 40, y: 600 })
    input.addPage().drawRectangle({ x: 40, y: 500, width: 80, height: 30 })
    input.addPage().drawText('Final page', { x: 40, y: 600 })
    const file = new File([await input.save()], 'Example.pdf', { type: 'application/pdf' })
    const { project, embeddedPages } = await importPdfAsLatex(file, render, 'layout')
    const source = project.files[0]!.text!
    assert.equal(project.name, 'Example')
    assert.equal(project.engine, 'xelatex')
    assert.match(source, /Café: 50\\% \\& \\\{team\\\}/)
    assert.ok(source.includes('\\textbackslash{}end\\{document\\}'))
    assert.ok(source.includes('\\includepdf[pages=2,fitpaper=true]{original.pdf}'))
    assert.ok(source.includes('\\PDFPage{1}'))
    assert.ok(source.includes('\\PDFPage{3}'))
    assert.match(source, /Final page/)
    assert.equal(embeddedPages, 1)
    assert.deepEqual(project.files[1]!.bytes, new Uint8Array(await file.arrayBuffer()))
    const archive = new File([exportLatexZip(project)], 'Example.zip')
    assert.deepEqual(await importLatexFiles([archive]), project.files)
    const flow = await importPdfAsLatex(file, render, 'flow')
    assert.equal(flow.project.engine, 'xelatex')
    assert.equal(flow.embeddedPages, 1)
    assert.ok(flow.project.files[0]!.text!.includes('\\includepdf[pages=2,fitpaper=true]{original.pdf}'))
    assert.equal(flow.project.files.length, 2)
  })

  await check('PDF to LaTeX keeps page artwork and positions edits on colored and rotated pages', async () => {
    const input = await PDFDocument.create()
    const font = await input.embedFont(StandardFonts.HelveticaBold)
    const page = input.addPage([420, 520])
    page.drawRectangle({ x: 0, y: 400, width: 420, height: 120, color: rgb(0, 0, 1) })
    page.drawText('Heading', { font, size: 32, x: 30, y: 460, color: rgb(1, 1, 1) })
    const rotated = input.addPage([240, 361])
    rotated.setRotation(degrees(90))
    rotated.drawText('Rotated', { x: 60, y: 41, size: 19 })
    const file = new File([await input.save()], 'Styled.pdf')
    const { project, embeddedPages } = await importPdfAsLatex(file, render, 'layout')
    assert.equal(embeddedPages, 0)
    assert.equal(project.engine, 'pdflatex')
    const main = project.files[0]!.text!
    assert.ok(main.includes('\\PDFText{1}{Heading}'))
    assert.ok(main.includes('\\PDFText{2}{Rotated}'))
    assert.ok(!main.includes('margin=1in'))
    const data = project.files.find((f) => f.path === 'layout.def')!.text!
    assert.ok(data.includes('pages=#1,fitpaper=true'))
    assert.ok(data.includes('\\PDFRef{1}{30,460}{0}{32}'))
    assert.ok(data.includes('\\sffamily\\bfseries}{FFFFFF}{0000FF}{Heading}'))
    assert.ok(data.includes('\\PDFRef{2}{41,180}{-90}{19}'))
    assert.deepEqual(project.files.find((f) => f.path === 'original.pdf')!.bytes, new Uint8Array(await file.arrayBuffer()))
  })

  await check(
    'layout edits render exactly like the original font and artwork, including after ZIP export',
    async () => {
      const fixture = async (title: string, second: string) => {
        const doc = await PDFDocument.create()
        const font = await doc.embedFont(StandardFonts.HelveticaBoldOblique)
        const page = doc.addPage([400, 240])
        page.drawRectangle({ x: 0, y: 130, width: 400, height: 110, color: rgb(0.08, 0.28, 0.43) })
        page.drawCircle({ x: 96, y: 186, size: 49, color: rgb(0.16, 0.44, 0.54) })
        page.drawText(title, { font, x: 24, y: 175, size: 30, color: rgb(1, 1, 1) })
        page.drawText('Repeated', { x: 24, y: 90, size: 14 })
        page.drawText(second, { x: 24, y: 50, size: 14 })
        return doc.save()
      }
      const raster = async (bytes: Uint8Array) => {
        const pdf = await render(new Blob([new Uint8Array(bytes)]))
        try {
          const page = await pdf.getPage(1)
          const canvas = native.createCanvas(800, 480)
          await page.render({
            canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D,
            viewport: page.getViewport({ scale: 2 }),
          }).promise
          const text = (await page.getTextContent()).items.flatMap((i) =>
            'str' in i && i.str.trim() ? [i.str] : [],
          )
          return { text, pixels: canvas.data() }
        } finally {
          await pdf.destroy()
        }
      }
      const original = await fixture('Jane Doe', 'Repeated')
      const { project } = await importPdfAsLatex(new File([original], 'CV.pdf'), render, 'layout')
      assert.equal((await preparePdfEdits(project, render)).project, project)
      const source = project.files[0]!.text!
      project.files[0]!.text = source
        .replace('Jane Doe', 'Nora Bell')
        .replace('{3}{Repeated}', String.raw`{3}{Café \& 50\%}`)
      const result = await preparePdfEdits(project, render)
      assert.equal(result.native, 2)
      assert.equal(result.fitted, 0)
      assert.equal(result.fallback, 0)
      const zip = new File([exportLatexZip(result.project)], 'CV.zip')
      const files = await importLatexFiles([zip])
      const compiled = await raster(files.find((f) => f.path === 'original.pdf')!.bytes!)
      const expected = await raster(await fixture('Nora Bell', 'Café & 50%'))
      assert.deepEqual(compiled.text, ['Nora Bell', 'Repeated', 'Café & 50%'])
      assert.ok(
        compiled.pixels.equals(expected.pixels),
        'Every pixel should match the independently drawn reference',
      )
      assert.ok(files.find((f) => f.path === 'layout.def')!.text!.includes('{Nora Bell}'))
      assert.deepEqual(project.files[1]!.bytes, original)
      project.files[0]!.text = source
      assert.equal((await preparePdfEdits(project, render)).project, project)
    },
  )

  await check(
    'PDF edits fit a banner without changing font height and preserve rotated text and fallback artwork',
    async () => {
      const doc = await PDFDocument.create()
      const font = await doc.embedFont(StandardFonts.TimesRomanBold)
      const page = doc.addPage([420, 240])
      page.drawRectangle({ x: 12, y: 145, width: 112, height: 50, color: rgb(0.14, 0.2, 0.34) })
      page.drawText('Title', { font, size: 22, x: 24, y: 164, color: rgb(1, 1, 1) })
      page.drawText('One', { font, size: 15, x: 24, y: 90 })
      page.drawText('Keep', { font, size: 15, x: 146, y: 90 })
      const rotated = doc.addPage([340, 200])
      rotated.setRotation(degrees(90))
      rotated.drawText('Rotate', { x: 18, y: 40, font, size: 18 })
      const { project } = await importPdfAsLatex(new File([await doc.save()], 'banner.pdf'), render, 'layout')
      project.files[0]!.text = project.files[0]!.text!.replace('Title', 'Longer title here')
        .replace('{One}', String.raw`{\textit{Two}}`)
        .replace('Rotate', 'Turn')
      const output = await preparePdfEdits(project, render)
      assert.equal(output.native, 2)
      assert.equal(output.fitted, 1)
      assert.equal(output.fallback, 1)
      assert.match(output.project.files[2]!.text!, /\\csname PDFClear2\\endcsname/)
      const archive = new File([exportLatexZip(output.project)], 'restored.zip')
      const reopened = { ...project, files: await importLatexFiles([archive]) }
      reopened.files[0]!.text = reopened.files[0]!.text!.replace('\\textit{Two}', 'One')
      assert.equal((await preparePdfEdits(reopened, render)).fallback, 1)
      assert.match(reopened.files[2]!.text!, /\\PDFRef\{2\}.*\{\}$/m)
      const pdf = await render(new Blob([new Uint8Array(output.project.files[1]!.bytes!)]))
      try {
        const content = (await (await pdf.getPage(1)).getTextContent()).items
        const title = content.find((i) => 'str' in i && i.str === 'Longer title here')
        assert.ok(title && 'height' in title)
        near(title.height, 22)
        assert.ok(title.width <= 100)
        assert.ok(!content.some((i) => 'str' in i && i.str === 'One'))
        assert.ok(content.some((i) => 'str' in i && i.str === 'Keep' && i.transform[4] === 146))
        const page2 = await pdf.getPage(2)
        assert.equal(page2.rotate, 90)
        assert.ok((await page2.getTextContent()).items.some((i) => 'str' in i && i.str === 'Turn'))
      } finally {
        await pdf.destroy()
      }
    },
  )

  await check(
    'kerning, literal strings and two columns in one TJ keep the next field anchored',
    async () => {
      const doc = await PDFDocument.create()
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const page = doc.addPage([450, 180])
      page.node.setFontDictionary(PDFName.of('F'), font.ref)
      const stream = doc.context.flateStream(String.raw`% (unrelated) Tj
BT /F 16 Tf 30 110 Td [(Part \(A\)) -12000 (2024)] TJ ET`)
      page.node.set(PDFName.of('Contents'), doc.context.register(stream))
      const file = new File([await doc.save()], 'columns.pdf')
      const { project } = await importPdfAsLatex(file, render, 'layout')
      project.files[0]!.text = project.files[0]!.text!.replace('Part (A)', 'Section B').replace(
        '2024',
        '2026',
      )
      const output = await preparePdfEdits(project, render)
      assert.equal(output.native, 2)
      const pdf = await render(new Blob([new Uint8Array(output.project.files[1]!.bytes!)]))
      try {
        const content = (await (await pdf.getPage(1)).getTextContent()).items
        const right = content.find((i) => 'str' in i && i.str === '2026')
        assert.ok(right && 'transform' in right)
        near(right.transform[4], 30 + font.widthOfTextAtSize('Part (A)', 16) + 192)
        assert.ok(content.some((i) => 'str' in i && i.str === 'Section B'))
      } finally {
        await pdf.destroy()
      }
    },
  )

  await check('PDF to LaTeX rejects invalid PDFs and offers standalone flowing text', async () => {
    const input = await PDFDocument.create()
    input.addPage().drawText('Editable text', { x: 40, y: 600 })
    const file = new File([await input.save()], 'Text only.pdf')
    const { project, embeddedPages } = await importPdfAsLatex(file, render, 'flow')
    assert.equal(embeddedPages, 0)
    assert.equal(project.engine, 'pdflatex')
    assert.equal(project.files.length, 1)
    assert.match(project.files[0]!.text!, /Editable text/)
    await assert.rejects(
      importPdfAsLatex(new File(['invalid file'], 'broken.pdf'), render),
      /could not be opened/,
    )
  })

  const source = await PDFDocument.create(),
    font = await source.embedFont(StandardFonts.Helvetica)
  for (let index = 0; index < 17; index++) {
    const page = source.addPage([300, 400])
    page.drawRectangle({ x: 50, y: 100, width: 200, height: 160, color: rgb(0.8, 0.1, 0.1) })
    page.drawText(`Page ${index + 1} hello world`, { x: 60, y: 180, font, size: 12 })
    if (index === 1) page.setRotation(degrees(90))
  }
  source.setTitle('Original')
  source.setAuthor('Author')
  const metadata = source.context.register(
    source.context.flateStream('Kits XMP removal fixture', { Type: 'Metadata', Subtype: 'XML' }),
  )
  source.catalog.set(PDFName.of('Metadata'), metadata)
  source.getPage(0).node.set(PDFName.of('Metadata'), metadata)
  const image = await source.embedPng(native.createCanvas(8, 6).encodeSync('png'))
  source.getPage(0).drawImage(image, { x: 20, y: 20, width: 8, height: 6 })
  const link = source.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [10, 10, 40, 40],
    A: { Type: 'Action', S: 'URI', URI: 'https://example.com' },
  })
  source
    .getPage(0)
    .node.set(PDFName.of('Annots'), source.context.obj([source.context.register(link)]))
  const file = new File([await source.save()], 'original.pdf', { type: 'application/pdf' }),
    run = (slug: string, options: Record<string, string> = {}, files = [file]) =>
      runPDF(slug, input(files, options), {}, render)
  await check('page range grouping and every-N splits preserve ordered PDF pages', async () => {
    const groups = await run('pdf-split', { splitMode: 'ranges', groups: '3,1\n2-4' })
    assert.equal(groups.files!.length, 2)
    assert.equal((await load(groups)).getPageCount(), 2)
    assert.match(streams(await load(groups)), /506167652033/)
    const every = await run('pdf-split', { splitMode: 'every-n', groupSize: '8' })
    assert.deepEqual(
      await Promise.all(every.files!.map(async (_, i) => (await load(every, i)).getPageCount())),
      [8, 8, 1],
    )
    await assert.rejects(
      () => run('pdf-split', { splitMode: 'every-n', groupSize: '1.5' }),
      /group/,
    )
  })
  await check('all five N-up layouts retain every page and expected sheet count', async () => {
    for (const n of [2, 4, 6, 9, 16]) {
      const doc = await load(await run('pdf-n-up', { pagesPerSheet: String(n) }))
      assert.equal(doc.getPageCount(), Math.ceil(17 / n))
      assert.equal(doc.getPage(0).getWidth(), 842)
      assert.match(streams(doc), /50616765203137/)
    }
    await assert.rejects(() => run('pdf-n-up', { pagesPerSheet: '3' }), /supported/)
  })
  await check('booklet pads to multiples of four and imposes front/back sheets', async () => {
    const doc = await load(await run('pdf-booklet', { pages: '1-5' }))
    assert.equal(doc.getPageCount(), 4)
    assert.match(streams(doc), /506167652035/)
  })
  await check(
    'paper resizing supports named sizes/orientation while preserving unselected pages',
    async () => {
      for (const paper of ['A4', 'Letter', 'A3', 'A5', 'Legal']) {
        const doc = await load(
          await run('pdf-resize', { pages: '2', paper, orientation: 'portrait' }),
        )
        assert.equal(doc.getPageCount(), 17)
        assert.deepEqual(doc.getPage(0).getSize(), { width: 300, height: 400 })
        assert.ok(doc.getPage(1).getWidth() < doc.getPage(1).getHeight())
        assert.equal(doc.getPage(1).getRotation().angle, 0)
      }
      const doc = await load(
        await run('pdf-resize', { pages: '2', paper: 'Letter', orientation: 'landscape' }),
      )
      assert.deepEqual(doc.getPage(1).getSize(), { width: 792, height: 612 })
    },
  )
  await check('asymmetric margins account for displayed rotated-page dimensions', async () => {
    const doc = await load(
      await run('pdf-margins', {
        pages: '2',
        marginTop: '10',
        marginRight: '20',
        marginBottom: '30',
        marginLeft: '40',
      }),
    )
    assert.deepEqual(doc.getPage(1).getSize(), { width: 460, height: 340 })
    assert.equal(doc.getPage(0).getWidth(), 300)
  })
  await check('manual crop changes only the selected page box', async () => {
    const doc = await load(await run('pdf-crop', { pages: '1', margin: '20' }))
    assert.deepEqual(doc.getPage(0).getCropBox(), { x: 20, y: 20, width: 260, height: 360 })
    assert.equal(doc.getPage(1).getCropBox().width, 300)
  })
  await check(
    'automatic crop detects actual rendered ink and converts pixel bounds to PDF coordinates',
    async () => {
      const doc = await load(await run('pdf-crop', { pages: '3', cropMode: 'auto', margin: '5' })),
        box = doc.getPage(2).getCropBox()
      near(box.x, 45, 2)
      near(box.y, 95, 2)
      near(box.width, 210, 2)
      near(box.height, 170, 2)
    },
  )
  await check(
    'resource inspection reports font embedding, image color spaces, annotations and compressed weights',
    () => {
      const resources = inspectPdfResources(source)
      assert.ok(resources.fonts.some((font) => font.name === 'Helvetica' && !font.embedded))
      assert.equal(resources.images[0]!.width, 8)
      assert.equal(resources.images[0]!.colorSpace, 'DeviceRGB')
      assert.equal(resources.annotations[0]!.type, 'Link')
      assert.ok(resources.compressedImageBytes > 0)
      assert.ok(resources.streamBytes > 0)
      assert.equal(resources.pageContentBytes.length, 17)
      assert.ok(resources.pageContentBytes[0]!.compressedContentBytes > 0)
      assert.equal(pageDetails(source.getPage(1), 1).orientation, 'landscape')
      assert.equal(pageDetails(source.getPage(0), 0).orientation, 'portrait')
    },
  )
  await check(
    'metadata editing exports real updated fields; removal drops the metadata dictionary',
    async () => {
      const edited = await load(
        await run('pdf-inspector', {
          editMetadata: 'true',
          title: 'Updated',
          author: 'New author',
          keywords: 'one,two',
        }),
      )
      assert.equal(edited.getTitle(), 'Updated')
      assert.equal(edited.getAuthor(), 'New author')
      const clean = await PDFDocument.load(
        await (await run('pdf-remove-metadata')).files![0]!.blob.arrayBuffer(),
        { updateMetadata: false },
      )
      assert.equal(clean.catalog.has(PDFName.of('Metadata')), false)
      assert.equal(clean.context.trailerInfo.Info, undefined)
      assert.equal(clean.getTitle(), undefined)
      assert.equal(clean.getPage(0).node.has(PDFName.of('Metadata')), false)
      assert.doesNotMatch(streams(clean), /Kits XMP removal fixture/)
      assert.equal(clean.getPageCount(), source.getPageCount())
    },
  )
  await check(
    'page number, header/footer, dates and Bates templates contain real selected-page text',
    async () => {
      const asText = async (slug: string, options: Record<string, string>) => {
        const result = await run(slug, options),
          pdf = await render(result.files![0]!.blob)
        try {
          return (
            await Promise.all(
              [1, 2].map(async (n) =>
                (await (await pdf.getPage(n)).getTextContent()).items
                  .map((v) => ('str' in v ? v.str : ''))
                  .join(' '),
              ),
            )
          ).join('\n')
        } finally {
          await pdf.destroy()
        }
      }
      assert.match(
        await asText('pdf-page-numbers', { pages: '1-2', caption: '{page} of {pages}' }),
        /1 of 17/,
      )
      const headings = await asText('pdf-header-footer', {
        pages: '1',
        caption: '{filename} {date}',
        date: '2030-01-02',
        footer: 'Footer {page}',
      })
      assert.match(headings, /original.pdf 2030-01-02/)
      assert.match(headings, /Footer 1/)
      assert.match(await asText('pdf-add-date', { pages: '1', date: '2031-05-06' }), /2031-05-06/)
      assert.match(
        await asText('pdf-bates', {
          pages: '1-2',
          caption: 'CASE-',
          start: '25',
          digits: '4',
          suffix: '-A',
        }),
        /CASE-0026-A/,
      )
      await assert.rejects(() => run('pdf-bates', { digits: '1.5' }), /digits/)
    },
  )
  await check(
    'Unicode filenames and rotated PDF pages produce a positioned header and separate footer',
    async () => {
      const unicode = new File([file], 'وثيقة.pdf', { type: 'application/pdf' })
      const result = await run(
        'pdf-header-footer',
        { pages: '2', position: 'bottom-left', footer: 'Upper footer' },
        [unicode],
      )
      const doc = await load(result)
      assert.ok(inspectPdfResources(doc).images.some((image) => image.page === 2))
      const pdf = await render(result.files![0]!.blob)
      try {
        const page = await pdf.getPage(2)
        const text = await page.getTextContent()
        const footer = text.items.find((item) => 'str' in item && item.str === 'Upper footer')
        assert.ok(footer && 'transform' in footer)
        const viewport = page.getViewport({ scale: 1 })
        const [x, y] = viewport.convertToViewportPoint(footer.transform[4], footer.transform[5])
        near(x!, 24)
        near(y!, 42)
      } finally {
        await pdf.destroy()
      }
      await assert.rejects(
        () => run('pdf-header-footer', { position: 'top-left', footerPosition: 'top-left' }),
        /different/,
      )
    },
  )
  await check(
    'embedded image extraction exports actual PNG pixels and RGB/mono conversion is exact',
    async () => {
      const result = await run('pdf-images', { pages: '1' })
      assert.equal(result.files!.length, 1)
      const image = await native.loadImage(Buffer.from(await result.files![0]!.blob.arrayBuffer()))
      assert.equal(image.width, 8)
      assert.equal(image.height, 6)
      assert.deepEqual(
        Array.from(
          embeddedImageRgba({ width: 1, height: 1, data: new Uint8Array([1, 2, 3]), kind: 2 }),
        ),
        [1, 2, 3, 255],
      )
      assert.deepEqual(
        Array.from(
          embeddedImageRgba({ width: 1, height: 1, data: new Uint8Array([128]), kind: 1 }),
        ),
        [255, 255, 255, 255],
      )
    },
  )
  await check('PDF image export uses chosen real JPEG/PNG encoders', async () => {
    for (const format of ['jpeg', 'png']) {
      const result = await run('pdf-to-images', { pages: '1', imageFormat: format, scale: '.5' })
      assert.equal(result.files![0]!.blob.type, 'image/' + format)
      const image = await native.loadImage(Buffer.from(await result.files![0]!.blob.arrayBuffer()))
      assert.equal(image.width, 150)
      assert.equal(image.height, 200)
    }
  })
  await check('word count includes per-page statistics and reading time', async () => {
    const report = JSON.parse((await run('pdf-word-counter', { pages: '1-2' })).text!)
    assert.equal(report.perPage.length, 2)
    assert.equal(
      report.words,
      report.perPage.reduce((sum: number, row: any) => sum + row.words, 0),
    )
    near(report.readingMinutes, report.words / 200)
  })
  await check('lossless compression retains original bytes whenever rewriting grows', async () => {
    const result = await run('pdf-compress', { compressionMode: 'lossless' })
    assert.ok(result.files![0]!.blob.size <= file.size)
    if (result.text?.includes('original'))
      assert.deepEqual(
        new Uint8Array(await result.files![0]!.blob.arrayBuffer()),
        new Uint8Array(await file.arrayBuffer()),
      )
  })
  await check(
    'version reports tagged/linearized/encryption rather than a generic object listing',
    async () => {
      const report = JSON.parse((await run('pdf-version')).text!)
      assert.match(report.version, /1\.7/)
      assert.equal(report.encrypted, false)
      assert.equal(report.tagged, false)
      const fake = new TextEncoder().encode('%PDF-1.6\n1 0 obj<</Linearized 1>>')
      assert.equal(pdfVersionInfo(source, fake).fastWebView, true)
    },
  )
  await check(
    'AES-256 protection, permission changes and owner-authorized unlock survive reload',
    async () => {
      const { PDF } = await import('@libpdf/core')
      const protectedResult = await run('pdf-protect', {
        newPassword: 'open-test-123',
        ownerPassword: 'owner-test-456',
        allow_copy: 'false',
      })
      const protectedFile = new File(
        [await protectedResult.files![0]!.blob.arrayBuffer()],
        'protected.pdf',
      )
      const doc = await PDF.load(new Uint8Array(await protectedFile.arrayBuffer()), {
        credentials: 'open-test-123',
      })
      assert.ok(doc.isEncrypted && doc.isAuthenticated)
      assert.equal(doc.getPermissions().copy, false)
      await assert.rejects(
        () => run('pdf-unlock', { password: 'wrong' }, [protectedFile]),
        /password|credentials|authenticated/i,
      )
      const unlocked = await run('pdf-unlock', { password: 'owner-test-456' }, [protectedFile])
      assert.equal((await load(unlocked)).getPageCount(), 17)
      const restricted = await run('pdf-restrict', {
        newPassword: 'restriction-123',
        allow_print: 'true',
      })
      const restrictedPdf = await PDF.load(
        new Uint8Array(await restricted.files![0]!.blob.arrayBuffer()),
      )
      assert.ok(restrictedPdf.isAuthenticated)
      assert.equal(restrictedPdf.getPermissions().print, true)
      assert.equal(restrictedPdf.getPermissions().copy, false)
    },
  )
  await check(
    'pixel bounds ignore transparent and blank images, and tool fields expose actual engine choices',
    () => {
      const data = new Uint8ClampedArray(4 * 4 * 4)
      assert.equal(nonWhiteBounds(data, 4, 4), null)
      data.set([1, 2, 3, 255], (1 * 4 + 2) * 4)
      assert.deepEqual(nonWhiteBounds(data, 4, 4), { x: 2, y: 1, width: 1, height: 1 })
      assert.deepEqual(
        pdfParityFields({ slug: 'pdf-n-up' } as any, {})!.find((f) => f.key === 'pagesPerSheet')!
          .choices,
        ['2', '4', '6', '9', '16'],
      )
      assert.equal(
        pdfParityFields({ slug: 'pdf-watermark' } as any, {})!.find((f) => f.key === 'position')!
          .value,
        'center',
      )
    },
  )
  console.log(
    `\n${checks} PDF engine/render/export scenarios passed. Native Canvas/PDF.js are engine tests, not browser UI verification.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
