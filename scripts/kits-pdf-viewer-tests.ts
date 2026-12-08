// Native PDF rendering and pixel-analysis tests. No browser or UI automation.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import {
  analyzePdfComparison,
  comparePdfRasters,
  pdfExportScale,
  screenshotBounds,
  type PdfRaster,
} from '../lib/kits/pdf-tools/compare'
const require = createRequire(path.join(process.cwd(), 'package.json'))
let native: typeof import('@napi-rs/canvas')
try {
  native = require('@napi-rs/canvas')
} catch {
  native = require(path.resolve('../kits-reference/native-canvas/node_modules/@napi-rs/canvas'))
}
let checks = 0
function test(name: string, action: () => void) {
  action()
  checks++
  console.log('PASS ' + name)
}
const pixel = (...values: number[]) => new Uint8ClampedArray(values)
const white: PdfRaster = { width: 1, height: 1, data: pixel(255, 255, 255, 255) }
test('identical pages have zero differences and no changed bounds', () => {
  const result = comparePdfRasters(white, white, 0)
  assert.equal(result.score.changedPixels, 0)
  assert.equal(result.score.bounds, null)
  assert.deepEqual([...result.difference], [0, 0, 0, 255])
})
test('pixel tolerance is strict and difference channels are true RGB deltas', () => {
  const second = { width: 1, height: 1, data: pixel(240, 250, 255, 255) }
  assert.equal(comparePdfRasters(white, second, 15).score.changedPixels, 0)
  const result = comparePdfRasters(white, second, 14)
  assert.equal(result.score.changedPixels, 1)
  assert.deepEqual([...result.difference], [15, 5, 0, 255])
  assert.equal(result.score.meanAbsoluteDifference, 6.66667)
})
test('transparency is composited onto white before comparing', () => {
  assert.equal(
    comparePdfRasters(white, { width: 1, height: 1, data: pixel(0, 0, 0, 0) }).score.changedPixels,
    0,
  )
  assert.equal(
    comparePdfRasters(white, { width: 1, height: 1, data: pixel(0, 0, 0, 128) }).score
      .maximumDifference,
    128,
  )
})
test('different page extents are padded with white in their top-left coordinates', () => {
  const second = {
    width: 2,
    height: 2,
    data: pixel(255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255),
  }
  const result = comparePdfRasters(white, second)
  assert.equal(result.score.changePercent, 25)
  assert.deepEqual(result.score.bounds, { x: 1, y: 1, width: 1, height: 1 })
})
test('invalid or excessive rasters and tolerance are rejected', () => {
  assert.throws(() => comparePdfRasters({ ...white, width: 0 }, white))
  assert.throws(() => comparePdfRasters({ ...white, width: 24000001 }, white))
  assert.throws(() => comparePdfRasters(white, white, -1))
  assert.throws(() => comparePdfRasters(white, white, NaN))
})
test('region capture stays inside the page and preserves minimum one pixel', () => {
  assert.deepEqual(screenshotBounds({ x: 25, y: 25, width: 50, height: 50 }, 200, 160), {
    x: 50,
    y: 40,
    width: 100,
    height: 80,
  })
  assert.deepEqual(screenshotBounds({ x: 100, y: 100, width: 0, height: 0 }, 200, 160), {
    x: 199,
    y: 159,
    width: 1,
    height: 1,
  })
})
test('screenshot export dpi maps PDF points to pixels and enforces memory bounds', () => {
  assert.equal(pdfExportScale(612, 792, 144), 2)
  assert.equal(pdfExportScale(612, 792, 300), 300 / 72)
  assert.throws(() => pdfExportScale(2000, 3000, 600))
  assert.throws(() => pdfExportScale(200, 300, 0))
})
async function main() {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'aihub-pdf-viewer-'))
  try {
    async function fixture(name: string, changed = false) {
      const doc = await PDFDocument.create(),
        font = await doc.embedFont(StandardFonts.Helvetica)
      for (let index = 0; index < 3; index++) {
        const page = doc.addPage([200, 160])
        page.drawRectangle({ x: 0, y: 0, width: 200, height: 160, color: rgb(1, 1, 1) })
        if (index < 2) {
          page.drawRectangle({
            x: 30,
            y: 40,
            width: 50,
            height: 40,
            color: changed && index === 1 ? rgb(1, 0, 0) : rgb(0, 0, 1),
          })
          page.drawText('Searchable text on page ' + (index + 1), {
            x: 10,
            y: 130,
            size: 10,
            font,
            color: rgb(0, 0, 0),
          })
        }
      }
      await writeFile(path.join(temporary, name + '.pdf'), await doc.save())
    }
    await fixture('first')
    await fixture('second', true)
    async function render(name: string, index: number, ppi = 72): Promise<PdfRaster> {
      const prefix = path.join(temporary, `${name}-${index}-${ppi}`)
      execFileSync(
        process.env.PDFTOPPM || 'pdftoppm',
        [
          '-f',
          String(index + 1),
          '-singlefile',
          '-r',
          String(ppi),
          '-png',
          path.join(temporary, name + '.pdf'),
          prefix,
        ],
        { stdio: 'pipe' },
      )
      const image = await native.loadImage(await readFile(prefix + '.png')),
        canvas = native.createCanvas(image.width, image.height)
      canvas.getContext('2d').drawImage(image, 0, 0)
      return {
        width: image.width,
        height: image.height,
        data: canvas.getContext('2d').getImageData(0, 0, image.width, image.height).data,
      }
    }
    const first = await render('first', 0),
      same = await render('second', 0),
      original = await render('first', 1),
      changed = await render('second', 1)
    test('real PDF text and vectors render identically across equivalent documents', () => {
      assert.equal(first.width, 200)
      assert.equal(first.height, 160)
      assert.equal(comparePdfRasters(first, same).score.changedPixels, 0)
    })
    test('real PDF changed vector is localized to the exact rectangle bounds', () => {
      const result = comparePdfRasters(original, changed, 0)
      assert.equal(result.score.changedPixels, 2000)
      assert.deepEqual(result.score.bounds, { x: 30, y: 80, width: 50, height: 40 })
      assert.equal(result.score.changePercent, 6.25)
      assert.equal(result.score.maximumDifference, 255)
    })
    const progress: number[] = [],
      report = await analyzePdfComparison({
        files: [
          { name: 'first.pdf', pages: 3 },
          { name: 'second.pdf', pages: 2 },
        ],
        tolerance: 12,
        maximumRenderSide: 200,
        render: (which, index) => render(which === 0 ? 'first' : 'second', index),
        progress: (page) => progress.push(page),
      })
    test('all-page analysis includes real changed page and a structurally missing blank page', () => {
      assert.deepEqual(progress, [1, 2, 3])
      assert.equal(report.summary.pagesCompared, 3)
      assert.equal(report.summary.pagesChanged, 2)
      assert.equal(report.summary.missingPages, 1)
      assert.equal(report.pages[1]!.score.changePercent, 6.25)
      assert.equal(report.pages[2]!.missing, 'second')
      assert.equal(report.pages[2]!.changed, true)
      assert.equal(report.pages[2]!.score.changePercent, 0)
      assert.deepEqual(JSON.parse(JSON.stringify(report)), report)
    })
    const hi = await render('first', 0, 144),
      bounds = screenshotBounds({ x: 15, y: 50, width: 25, height: 25 }, hi.width, hi.height),
      canvas = native.createCanvas(bounds.width, bounds.height),
      source = native.createCanvas(hi.width, hi.height)
    source
      .getContext('2d')
      .putImageData(new native.ImageData(new Uint8ClampedArray(hi.data), hi.width, hi.height), 0, 0)
    canvas
      .getContext('2d')
      .drawImage(
        source,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        0,
        0,
        bounds.width,
        bounds.height,
      )
    const encoded = canvas.encodeSync('png'),
      decoded = await native.loadImage(encoded)
    test('region screenshot rerender yields a crisp real PNG at twice the PDF dimensions', () => {
      assert.equal(hi.width, 400)
      assert.equal(hi.height, 320)
      assert.equal(decoded.width, 100)
      assert.equal(decoded.height, 80)
      assert.deepEqual(
        [...canvas.getContext('2d').getImageData(30, 30, 1, 1).data],
        [0, 0, 255, 255],
      )
      assert.deepEqual([...encoded.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    })
    const controller = new AbortController()
    let calls = 0
    await assert.rejects(
      analyzePdfComparison({
        files: [
          { name: 'a', pages: 3 },
          { name: 'b', pages: 3 },
        ],
        tolerance: 0,
        maximumRenderSide: 1,
        signal: controller.signal,
        render: async () => {
          calls++
          controller.abort()
          return white
        },
      }),
      /cancelled/,
    )
    test('cancelled analysis never emits a completed report', () => assert.equal(calls, 1))
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
  console.log(`${checks} PDF viewer native scenarios passed`)
}
void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
