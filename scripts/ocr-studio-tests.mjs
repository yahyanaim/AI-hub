// OCR Studio engine tests: node --import tsx scripts/ocr-studio-tests.mjs
// Reference values in scripts/fixtures/ocr/reference.json come from upstream Ketab OCR (Python) and OpenCV.
// With OCR_MODELS_DIR set (folder with models/v9.onnx and book/lines.onnx of the pinned Hugging Face revision) the
// real models also run in ONNX Runtime Web (WebAssembly) on a test page and are compared with the Python output.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import * as P from '../public/ocr-studio/imgproc.mjs'
import { logicalFromVisual, visualLabel } from '../public/ocr-studio/bidi.mjs'
import { boxesFromMap, axisBox, unclip } from '../public/ocr-studio/detector.mjs'
import { decodeCTC, batches, onnxMetadata, scaleToHeight, textBands } from '../public/ocr-studio/reader.mjs'
import { layout, columns, spanningLines, splitSpread, isVerse } from '../public/ocr-studio/layout.mjs'
import { MODELS, HUB_REVISION } from '../public/ocr-studio/models.mjs'
import { tableCells } from '../public/ocr-studio/page.mjs'
import { coupletPairs, englishDecode, layoutRegions } from '../public/ocr-studio/extras.mjs'
import * as DocModule from '../lib/kits/ocr/document.ts'
import * as ExpModule from '../lib/kits/ocr/exports.ts'
import * as ClientModule from '../lib/kits/ocr/client.ts'

// tsx may load the TypeScript modules as CommonJS: take the exports from either shape
const named = (m) => (m.default && typeof m.default === 'object' ? { ...m.default, ...m } : m)
const Doc = named(DocModule), Exp = named(ExpModule), { parsePageRange } = named(ClientModule)

const here = path.dirname(new URL(import.meta.url).pathname)
const ref = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/ocr/reference.json'), 'utf8'))
let checks = 0
const test = async (name, fn) => { await fn(); checks++; console.log('ok   ', name) }

await test('bidi reconstruction matches upstream bidi.py on 300 mixed strings', () => {
  for (const [visual, logical, v1, v0] of ref.bidi) {
    assert.equal(logicalFromVisual(visual), logical, JSON.stringify(visual))
    assert.equal(visualLabel(visual, 1), v1)
    assert.equal(visualLabel(visual, 0), v0)
  }
  assert.equal(logicalFromVisual('ﺏ abc'), logicalFromVisual('ﺏ abc')) // stable
})

await test('image operations follow OpenCV (resize, median, morphology, box blur, Otsu, percentiles)', () => {
  const o = ref.imgproc, img = P.image(o.w, o.h, Uint8Array.from(Buffer.from(o.data, 'hex')))
  const near = (a, hex, tol, label) => {
    const b = Buffer.from(hex, 'hex'); assert.equal(a.length, b.length, label)
    let bad = 0
    for (let i = 0; i < b.length; i++) if (Math.abs(a[i] - b[i]) > tol) bad++
    assert.equal(bad, 0, `${label}: ${bad} pixels off by more than ${tol}`)
  }
  near(P.resizeLinear(img, 30, 11).data, o.resize_linear_30x11, 1, 'linear')
  near(P.resizeArea(img, 30, 11).data, o.resize_area_30x11, 1, 'area')
  near(P.median3(img).data, o.median3, 0, 'median')
  const closed = P.closeEllipse(img, o.k)
  near(closed.data, o.close, 0, 'close')
  near(P.boxBlur(closed, o.k).data, o.blur, 0, 'blur')
  assert.equal(P.otsu(img.data), o.otsu)
  P.percentiles(img.data, [1, 50, 99]).forEach((v, k) => assert.ok(Math.abs(v - o.pct[k]) < 1e-9))
  const r = P.rotate(P.image(3, 2, Uint8Array.of(1, 2, 3, 4, 5, 6)), 90)
  assert.deepEqual([r.width, r.height, [...r.data]], [2, 3, [4, 1, 5, 2, 6, 3]])
})

await test('DBNet post-processing reproduces upstream boxes_from_map exactly', () => {
  const d = ref.db, prob = new Float32Array(Uint8Array.from(Buffer.from(d.prob, 'base64')).buffer)
  const quads = boxesFromMap(prob, d.w, d.h, d.out_w, d.out_h)
  const key = (q) => q.map((p) => p.join(',')).join(' ')
  assert.deepEqual(quads.map(key).sort(), d.quads.map(key).sort())
  assert.deepEqual(axisBox([[1, 5], [9, 2], [4, 8]]), [1, 2, 9, 8])
  assert.ok(unclip([[0, 0], [10, 0], [10, 4], [0, 4]], 1.5).length > 4)
})

await test('greedy CTC decoding uses the alphabet, drops blanks and repeats, keeps per-letter confidence', () => {
  const alphabet = ['ا', 'ب', ' ']
  const steps = [[0.1, 0.8, 0.05, 0.05], [0.1, 0.8, 0.05, 0.05], [0.9, 0.05, 0.03, 0.02], [0.1, 0.8, 0.05, 0.05], [0.05, 0.05, 0.85, 0.05]]
  const logp = Float32Array.from(steps.flat().map(Math.log))
  const out = decodeCTC(logp, 0, steps.length, 4, alphabet)
  assert.equal(out.visual, 'ااب')
  assert.equal(out.confidences.length, 3)
  assert.ok(Math.abs(out.confidences[0] - 0.8) < 1e-6)
  assert.throws(() => decodeCTC(logp, 0, 5, 4, ['x']), /alphabet/)
})

await test('reader helpers: width batches, line height scaling, text bands', () => {
  const groups = batches([100, 1600, 50, 1600, 900])
  assert.deepEqual(groups.flat().sort(), [0, 1, 2, 3, 4])
  for (const g of groups) assert.ok(g.length === 1 || g.length * 1600 <= 64 * 1024)
  const s = scaleToHeight(P.image(200, 40, new Uint8Array(8000).fill(255)), 48)
  assert.equal(s.height, 48); assert.equal(s.width, 240); assert.ok(s.data.every((v) => v === 0))
  const ink = new Uint8Array(20 * 30); for (let y = 5; y < 12; y++) for (let x = 2; x < 28; x++) ink[y * 30 + x] = 1
  assert.deepEqual(textBands(ink, 30, 20), [[5, 12]])
})

await test('ONNX metadata is read from the protobuf without loading the model', () => {
  const str = (field, s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([(field << 3) | 2, b.length]), b]) }
  const entry = Buffer.concat([str(1, 'line_height'), str(2, '48')])
  const model = Buffer.concat([Buffer.from([0x08, 0x07]), Buffer.from([(14 << 3) | 2, entry.length]), entry])
  assert.deepEqual(onnxMetadata(model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength)), { line_height: '48' })
})

await test('layout rules: columns right to left, a title over two columns, spreads, verse check', () => {
  const lines = []
  for (let k = 0; k < 6; k++) { lines.push([520, 200 + 50 * k, 900, 230 + 50 * k]); lines.push([60, 200 + 50 * k, 440, 230 + 50 * k]) }
  lines.push([350, 100, 650, 140]) // centred title across both columns
  const words = ['کتاب', 'دریا', 'آسمان', 'درخت', 'باران', 'خورشید', 'کوه', 'شهر', 'دوست', 'گل', 'راه', 'سنگ', 'عنوان']
  const texts = lines.map((_, i) => `متن ${words[i]}`) // prose, not rhyming couplets
  assert.deepEqual(columns([0, 1, 2], lines, 30).length, 2)
  assert.deepEqual([...spanningLines(lines.map((_, i) => i), lines, 30)], [12])
  const out = layout(lines, texts, 1000, 1400)
  const right = [0, 2, 4, 6, 8, 10], left = [1, 3, 5, 7, 9, 11]
  assert.deepEqual(out.order, [12, ...right, ...left])
  assert.equal(splitSpread(lines, 1000, 1400), null)
  assert.equal(isVerse([[0, 1], [2, 3]], ['a', 'b', 'c', 'd']), null)
})

await test('tables from text positions, couplet pairs, English decode, layout regions', () => {
  const cells = tableCells([[300, 10, 380, 30], [100, 10, 180, 30], [300, 50, 380, 70], [100, 50, 180, 70]], ['a', 'b', 'c', 'd'])
  assert.deepEqual(cells, [['a', 'b'], ['c', 'd']])
  const scores = Float32Array.from([0, 5, 0, /* */ 5, 0, 0])
  assert.deepEqual(coupletPairs(scores, 2, [[500, 0, 900, 20], [0, 0, 400, 20]]), [[0, 1]])
  const probs = Float32Array.from([0.1, 0.9, 0, /**/ 0.9, 0.05, 0.05, /**/ 0.1, 0.1, 0.8])
  const en = englishDecode(probs, 3, 3, ['', 'a', ' '])
  assert.equal(en.text, 'a'); assert.ok(Math.abs(en.confidence - 0.85) < 1e-6)
  const regions = layoutRegions(Float32Array.from([5, -5, -5, -5]), Float32Array.from([0.5, 0.5, 0.2, 0.2, 0, 0, 0, 0]), 2, 2, ['table', 'text'], 100, 200)
  assert.equal(regions.length, 1); assert.equal(regions[0].label, 'table'); assert.deepEqual(regions[0].box.map(Math.round), [40, 80, 60, 120])
})

const sample = () => ({
  page: 1, width: 1000, height: 1400, source: 'ocr', rotation: 0, scale: 1, elapsed: 1200, columns: 1, spread: false,
  lines: [
    { box: [300, 50, 700, 90], text: 'عنوان <script>alert(1)</script>', visual: 'x', role: 'heading', start: true, reader: 'ketab', confidence: 0.99 },
    { box: [100, 120, 900, 150], text: 'سطر اول', visual: 'لوا رطس', role: 'body', start: true, reader: 'ketab', confidence: 0.95 },
    { box: [100, 160, 900, 190], text: 'ادامه', visual: 'همادا', role: 'body', start: false, reader: 'ketab', confidence: 0.9 },
    { box: [500, 1300, 560, 1330], text: '۱۲', visual: '۱۲', role: 'pagenum', start: false, reader: 'ketab', confidence: 0.99 },
    { box: [100, 1200, 900, 1230], text: 'پانویس', visual: 'سیوناپ', role: 'footnote', start: true, reader: 'ketab', confidence: 0.9 },
  ],
  order: [0, 1, 2, 4, 3], pairs: [], entries: [], assets: [],
})

await test('document model, text formats and HTML escaping', () => {
  const p = sample()
  const blocks = Doc.pageBlocks(p)
  assert.deepEqual(blocks.map((b) => b.kind), ['heading', 'paragraph', 'footnote'])
  assert.equal(blocks[1].text, 'سطر اول ادامه')
  assert.ok(!Doc.markdown([p]).includes('۱۲'), 'page numbers stay out of the text')
  const html = Doc.htmlDocument([p], 'T<i>', 'fa')
  assert.ok(!html.includes('<script>alert') && html.includes('&lt;script&gt;') && html.includes("default-src 'none'"))
  assert.equal(Doc.plainText([p]).split('\n').length, 5)
  assert.equal(Doc.arabicLetterForms('کتابی ۱۲'), 'كتابي ١٢')
  const json = JSON.parse(Doc.jsonDocument([p], { file: 'x' }))
  assert.equal(json.pages[0].reading_order_text.length, 5)
  assert.deepEqual(parsePageRange('1-3, 5', 9), [1, 2, 3, 5])
  assert.throws(() => parsePageRange('4-2', 9)); assert.throws(() => parsePageRange('1-10', 9)); assert.throws(() => parsePageRange('x', 9))
})

await test('DOCX and EPUB packages are well formed', async () => {
  const { unzipSync, strFromU8 } = await import('fflate')
  const docx = unzipSync(new Uint8Array(await (await Exp.docxBlob([sample()], 'کتاب')).arrayBuffer()))
  const xml = strFromU8(docx['word/document.xml'])
  assert.ok(xml.includes('<w:bidi/>') && xml.includes('&lt;script&gt;') && !xml.includes('<script>'))
  assert.ok(docx['[Content_Types].xml'] && docx['word/styles.xml'])
  const epubBytes = new Uint8Array(await (await Exp.epubBlob([sample()], 'کتاب', 'fa')).arrayBuffer())
  assert.equal(new TextDecoder().decode(epubBytes.slice(30, 38)), 'mimetype', 'mimetype must be the first, stored entry')
  const epub = unzipSync(epubBytes)
  assert.equal(strFromU8(epub.mimetype), 'application/epub+zip')
  assert.ok(strFromU8(epub['OEBPS/content.opf']).includes('page-progression-direction="rtl"'))
})

await test('searchable PDF: invisible text layer in visual order, extractable by PDF.js', async () => {
  const { PDFDocument } = await import('pdf-lib')
  const base = await PDFDocument.create(); base.addPage([500, 700])
  const p = sample()
  const blob = await Exp.searchablePdf({ pdfBytes: await base.save() }, [{ result: p, matrix: [0.5, 0, 0, -0.5, 0, 700] }])
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, isEvalSupported: false }).promise
  const items = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str)
  const all = items.join(' ')
  for (const word of ['سطر', 'اول', 'ادامه', 'پانویس']) assert.ok(all.includes(word), `${word} missing from the text layer`)
  // a line's run starts at its left edge, baseline inside its box
  const runs = Exp.textRuns(p)
  assert.equal(runs[1].x0, 100); assert.ok(runs[1].top > 120 && runs[1].bottom < 150)
  assert.deepEqual(Exp.imagePageMatrix(100, 50, 0).map((v) => +v.toFixed(4)), [0.48, 0, 0, -0.48, 0, 24])
  const inv = Exp.invertViewport([2, 0, 0, -2, 0, 100]).map((v) => v + 0); assert.deepEqual(inv, [0.5, 0, 0, -0.5, 0, 50])
})

await test('pinned model manifest: revision, sizes and SHA-256 values', () => {
  assert.match(HUB_REVISION, /^[0-9a-f]{40}$/)
  for (const [name, m] of Object.entries(MODELS)) { assert.match(m.sha256, /^[0-9a-f]{64}$/, name); assert.ok(m.bytes > 1e6, name) }
  const total = MODELS.reader.bytes + MODELS.lines.bytes
  assert.ok(total < 30e6, 'core download stays under 30 MB')
})

// ---------------------------------------------------------------- real models (optional)
const MODELS_DIR = process.env.OCR_MODELS_DIR
if (MODELS_DIR) {
  await test('real Ketab OCR models in ONNX Runtime Web: checksums, page OCR vs Python and ground truth', async () => {
    const ort = await import('onnxruntime-web/wasm')
    ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'
    const read = (rel, spec) => {
      const b = fs.readFileSync(path.join(MODELS_DIR, rel))
      assert.equal(createHash('sha256').update(b).digest('hex'), spec.sha256, rel)
      return b
    }
    const rb = read('models/v9.onnx', MODELS.reader), lb = read('book/lines.onnx', MODELS.lines)
    const meta = onnxMetadata(rb.buffer.slice(rb.byteOffset, rb.byteOffset + rb.byteLength))
    const reader = await ort.InferenceSession.create(rb), det = await ort.InferenceSession.create(lb)
    const { analyzePage } = await import('../public/ocr-studio/page.mjs')
    const models = {
      runLines: async (data, dims) => { const t = Object.values(await det.run({ x: new ort.Tensor('float32', data, dims) }))[0]; return { data: t.data, dims: t.dims } },
      reader: { alphabet: JSON.parse(meta.alphabet), lineHeight: Number(meta.line_height), run: (data, dims, widths) => reader.run({ image: new ort.Tensor('float32', data, dims), widths: new ort.Tensor('int64', BigInt64Array.from(widths.map(BigInt)), [widths.length]) }) },
    }
    const png = decodeGrayPng(fs.readFileSync(path.join(here, 'fixtures/ocr/ar-two-columns.png')))
    const expected = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/ocr/ar-two-columns.json'), 'utf8'))
    const t = performance.now(), page = await analyzePage(png, models)
    const texts = page.order.map((i) => page.lines[i].text)
    assert.deepEqual([...texts].sort(), [...expected.python_lines].sort(), 'same lines as upstream Python')
    const fold = (s) => s.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x660 + 0x6f0)).replace(/\s+/g, ' ').trim()
    assert.deepEqual(texts.map(fold).filter((s, k) => fold(expected.ground_truth[k]) !== s).length <= 1, true, 'reading order and text follow the page')
    assert.equal(page.columns, 2)
    console.log(`      ${page.lines.length} lines in ${((performance.now() - t) / 1000).toFixed(1)} s (WebAssembly, 1 thread)`)
  })
} else console.log('skip  real-model test (set OCR_MODELS_DIR)')

console.log(`\nOCR Studio: ${checks} checks passed.`)

function decodeGrayPng(buf) {
  assert.equal(buf.toString('latin1', 1, 4), 'PNG')
  let p = 8, width = 0, height = 0, idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); assert.equal(data[8], 8); assert.equal(data[9], 0); assert.equal(data[12], 0) }
    if (type === 'IDAT') idat.push(data)
    p += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat)), out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (width + 1)], row = raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1))
    for (let x = 0; x < width; x++) {
      const a = x ? out[y * width + x - 1] : 0, b = y ? out[(y - 1) * width + x] : 0, c = x && y ? out[(y - 1) * width + x - 1] : 0
      let v = row[x]
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      out[y * width + x] = v & 255
    }
  }
  return P.image(width, height, out)
}
