import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDFDocument, PDFDict, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib'
import {
  appendPdfEditorFiles,
  createBlankPdfEditorDocument,
  exportPdfEditorDocument,
  getPdfEditorFormFields,
  loadPdfEditorDocument,
  type PdfEditorDocument,
  type PdfEditorObject,
} from '../lib/kits/pdf-editor'

let checks = 0
function check(label: string, assertion: () => void) {
  assertion()
  checks++
  console.log(`ok    ${label}`)
}
async function rejects(label: string, action: () => Promise<unknown>, pattern: RegExp) {
  await assert.rejects(action, pattern)
  checks++
  console.log(`ok    ${label}`)
}
function decodedStreams(document: PDFDocument): string {
  return document.context
    .enumerateIndirectObjects()
    .flatMap(([, value]) => {
      if (!(value instanceof PDFRawStream)) return []
      try {
        return [Buffer.from(decodePDFRawStream(value).decode()).toString('latin1')]
      } catch {
        return []
      }
    })
    .join('\n')
}
const hex = (value: string) => Buffer.from(value).toString('hex').toUpperCase()
const object = (
  kind: PdfEditorObject['kind'],
  overrides: Partial<PdfEditorObject> = {},
): PdfEditorObject => ({
  id: crypto.randomUUID(),
  kind,
  x: 30,
  y: 40,
  width: 110,
  height: 25,
  color: '#ff6b00',
  fontSize: 12,
  strokeWidth: 2,
  ...overrides,
})
const clone = (value: PdfEditorDocument) => structuredClone(value)

async function run() {
  const source = await PDFDocument.create()
  const font = await source.embedFont(StandardFonts.Helvetica)
  source.addPage([300, 500]).drawText('SECRET ORIGINAL PAGE ONE', { x: 20, y: 450, font })
  source.addPage([400, 200]).drawText('PAGE TWO', { x: 20, y: 150, font })
  source.setTitle('Original title')
  const file = new File([await source.save()], 'fixture.pdf', { type: 'application/pdf' })
  const document = await loadPdfEditorDocument([file])

  check('loads page dimensions, metadata and independent source references', () => {
    assert.equal(document.pages.length, 2)
    assert.equal(document.pages[0]!.width, 300)
    assert.equal(document.pages[1]!.height, 200)
    assert.equal(document.pages[1]!.sourceIndex, 1)
    assert.equal(document.metadata.title, 'Original title')
    assert.notEqual(document.pages[0]!.id, document.pages[1]!.id)
  })
  const blank = await createBlankPdfEditorDocument()
  check('blank document is a valid single A4 page', () => {
    assert.equal(blank.pages.length, 1)
    assert.ok(Math.abs(blank.pages[0]!.width - 595.28) < 0.01)
  })
  const appended = await appendPdfEditorFiles(document, [file])
  check('appending keeps existing page identity and editor state', () => {
    assert.equal(appended.pages.length, 4)
    assert.equal(appended.pages[0]!.id, document.pages[0]!.id)
    assert.equal(appended.pages[2]!.sourceIndex, 2)
    assert.equal(appended.filename, 'fixture.pdf')
  })

  const edited = clone(document)
  edited.metadata = {
    title: 'Edited title',
    author: 'Test author',
    subject: 'Review',
    keywords: 'pdf, editor',
  }
  edited.pages = [
    { ...edited.pages[1]!, rotation: 90, crop: { top: 10, right: 15, bottom: 20, left: 5 } },
    { ...edited.pages[0]!, id: crypto.randomUUID() },
    { ...blank.pages[0]!, id: crypto.randomUUID(), sourceIndex: null },
  ]
  edited.decorations = {
    ...edited.decorations,
    pageNumbers: true,
    header: 'Page {page} / {pages}',
    footer: 'Audit',
    watermark: 'DRAFT',
    border: true,
    background: '#f0f0f0',
    margin: 5,
  }
  const exported = await PDFDocument.load(await exportPdfEditorDocument(edited))
  check('page order, blank insert, absolute rotation and crop survive export', () => {
    assert.equal(exported.getPageCount(), 3)
    assert.equal(exported.getPage(0).getRotation().angle, 90)
    assert.deepEqual(exported.getPage(0).getCropBox(), { x: 0, y: 15, width: 390, height: 180 })
    assert.equal(exported.getPage(1).getWidth(), 310)
  })
  check('metadata and decorations are written into the exported PDF', () => {
    assert.equal(exported.getTitle(), 'Edited title')
    assert.equal(exported.getAuthor(), 'Test author')
    assert.equal(exported.getSubject(), 'Review')
    const streams = decodedStreams(exported)
    assert.ok(streams.includes(hex('DRAFT')))
    assert.ok(streams.includes(hex('Page 1 / 3')))
  })
  const selected = await PDFDocument.load(
    await exportPdfEditorDocument(document, { pageIds: [document.pages[1]!.id] }),
  )
  check('extract/split export includes only selected pages', () => {
    assert.equal(selected.getPageCount(), 1)
    assert.equal(selected.getPage(0).getWidth(), 400)
    assert.ok(!decodedStreams(selected).includes(hex('SECRET ORIGINAL PAGE ONE')))
  })

  const annotated = clone(document)
  const png = readFileSync('public/icons/favicon-192.png')
  annotated.pages[0]!.objects = [
    object('text', { text: 'Added paragraph', bold: true }),
    object('replace-text', {
      y: 80,
      text: 'Visual replacement',
      fontFamily: 'Times',
      italic: true,
    }),
    object('pen', {
      points: [
        { x: 30, y: 110 },
        { x: 80, y: 130 },
        { x: 130, y: 115 },
      ],
    }),
    object('marker', {
      points: [
        { x: 30, y: 140 },
        { x: 130, y: 140 },
      ],
    }),
    object('highlight', { y: 150 }),
    object('underline', { y: 180 }),
    object('strike', { y: 210 }),
    object('rectangle', { y: 240, fill: '#eeeeee' }),
    object('ellipse', { y: 270 }),
    object('line', {
      points: [
        { x: 20, y: 330 },
        { x: 130, y: 310 },
      ],
    }),
    object('arrow', {
      points: [
        { x: 20, y: 350 },
        { x: 130, y: 330 },
      ],
    }),
    object('comment', { y: 360, text: 'A real PDF note' }),
    object('link', { y: 390, url: 'https://example.com/a?b=1' }),
    object('image', {
      y: 420,
      width: 20,
      height: 20,
      dataUrl: `data:image/png;base64,${png.toString('base64')}`,
    }),
    object('signature', { x: 150, y: 420, text: 'Test Signature', fontSize: 12 }),
  ]
  const marked = await PDFDocument.load(await exportPdfEditorDocument(annotated))
  check('text, paths, shapes, images and typed signatures produce PDF drawing operators', () => {
    const streams = decodedStreams(marked)
    assert.ok(streams.includes(hex('Added paragraph')))
    assert.ok(streams.includes(hex('Visual replacement')))
    assert.ok(streams.includes(' l\n'))
    assert.ok(streams.includes(' Do\n'))
  })
  check('comments and links are actual PDF annotations', () => {
    const annots = marked.getPage(0).node.Annots()!
    assert.equal(annots.size(), 2)
    const note = marked.context.lookup(annots.get(0))
    const link = marked.context.lookup(annots.get(1))
    assert.ok(note!.toString().includes('/Text'))
    assert.ok(link!.toString().includes('/URI'))
    assert.ok(link!.toString().includes('https://example.com/a?b=1'))
  })

  const forms = await PDFDocument.create()
  const formPage = forms.addPage([300, 500])
  const form = forms.getForm()
  const name = form.createTextField('fullName')
  name.setText('Before')
  name.addToPage(formPage, { x: 20, y: 400, width: 200, height: 22 })
  const consent = form.createCheckBox('consent')
  consent.addToPage(formPage, { x: 20, y: 350, width: 15, height: 15 })
  const team = form.createDropdown('team')
  team.addOptions(['Blue', 'Orange'])
  team.select('Blue')
  team.addToPage(formPage, { x: 20, y: 300, width: 150, height: 22 })
  const role = form.createRadioGroup('role')
  role.addOptionToPage('Reviewer', formPage, { x: 20, y: 250, width: 15, height: 15 })
  role.addOptionToPage('Author', formPage, { x: 50, y: 250, width: 15, height: 15 })
  const formDocument = await loadPdfEditorDocument([new File([await forms.save()], 'form.pdf')])
  const detected = await getPdfEditorFormFields(formDocument)
  check('detects text, checkbox, dropdown and radio widgets in editor coordinates', () => {
    assert.equal(detected.length, 4)
    assert.equal(detected.find((field) => field.name === 'fullName')!.value, 'Before')
    assert.deepEqual(detected.find((field) => field.name === 'team')!.options, ['Blue', 'Orange'])
    const widget = detected.find((field) => field.name === 'fullName')!.widgets[0]!
    assert.equal(widget.pageId, formDocument.pages[0]!.id)
    assert.ok(widget.y > 70 && widget.y < 85)
  })
  formDocument.formValues = {
    fullName: 'After filling',
    consent: true,
    team: 'Orange',
    role: 'Reviewer',
  }
  const filled = await PDFDocument.load(await exportPdfEditorDocument(formDocument))
  check('filled form values are preserved as static appearances on export', () => {
    assert.equal(filled.getForm().getFields().length, 0)
    assert.ok(decodedStreams(filled).includes(hex('After filling')))
    assert.ok(decodedStreams(filled).includes(hex('Orange')))
  })

  const redacted = clone(document)
  redacted.pages[0]!.objects = [object('redact', { x: 10, y: 25, width: 270, height: 45 })]
  await rejects(
    'redaction cannot silently export a black overlay without renderer',
    () => exportPdfEditorDocument(redacted),
    /requires the PDF renderer/,
  )
  const rasterCalls: number[] = []
  const safeBytes = await exportPdfEditorDocument(redacted, {
    rasterizePage: async (bytes, index) => {
      rasterCalls.push(index)
      assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2)
      // This synthetic bitmap validates export structure, not visual redaction.
      // The UI integration test uses PDF.js to burn the actual edited page.
      return png
    },
  })
  const safe = await PDFDocument.load(safeBytes)
  check(
    'redaction rebuilds every selected page from bitmap, with no source text/fonts/annotations',
    () => {
      assert.deepEqual(rasterCalls, [0, 1])
      assert.equal(safe.getPageCount(), 2)
      assert.ok(!decodedStreams(safe).includes(hex('SECRET ORIGINAL PAGE ONE')))
      for (const page of safe.getPages()) {
        assert.equal(page.node.Annots()?.size() || 0, 0)
        const resources = page.node.Resources()
        assert.equal(resources?.lookupMaybe(PDFName.of('Font'), PDFDict)?.keys().length || 0, 0)
      }
    },
  )
  const unsafe = clone(document)
  unsafe.pages[0]!.objects = [object('link', { url: 'javascript:alert(1)' })]
  await rejects(
    'rejects executable link schemes',
    () => exportPdfEditorDocument(unsafe),
    /Links must use/,
  )
  const badCrop = clone(document)
  badCrop.pages[0]!.crop.left = 400
  await rejects(
    'rejects crop that removes the entire page',
    () => exportPdfEditorDocument(badCrop),
    /Cropping must leave/,
  )
  await rejects(
    'rejects empty page selections',
    () => exportPdfEditorDocument(document, { pageIds: [] }),
    /at least one page/,
  )
  await rejects(
    'rejects excessive input file count before parsing',
    () => loadPdfEditorDocument(Array.from({ length: 101 }, () => file)),
    /up to 100/,
  )
  console.log(
    `PDF editor: ${checks} document, annotation, form, export and redaction checks passed.`,
  )
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message.slice(0, 2000) : String(error))
  process.exitCode = 1
})
