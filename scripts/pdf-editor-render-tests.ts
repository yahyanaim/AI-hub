// Optional integration test: requires Poppler's pdftoppm and pdftotext on PATH.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { exportPdfEditorDocument, loadPdfEditorDocument } from '../lib/kits/pdf-editor'

async function main() {
  const directory = mkdtempSync(path.join(tmpdir(), 'aihub-pdf-render-'))
  try {
    const source = await PDFDocument.create()
    const font = await source.embedFont(StandardFonts.Helvetica)
    source
      .addPage([300, 500])
      .drawText('CONFIDENTIAL ACCOUNT 123456', { x: 30, y: 450, size: 12, font })
    source
      .addPage([300, 500])
      .drawText('SECOND PAGE REMAINS VISIBLE', { x: 30, y: 450, size: 12, font })
    const document = await loadPdfEditorDocument([new File([await source.save()], 'private.pdf')])
    document.pages[0]!.objects.push({
      id: crypto.randomUUID(),
      kind: 'redact',
      x: 20,
      y: 30,
      width: 260,
      height: 40,
    })
    const result = await exportPdfEditorDocument(document, {
      async rasterizePage(bytes, index) {
        const input = path.join(directory, 'intermediate.pdf'),
          output = path.join(directory, `page-${index}`)
        writeFileSync(input, bytes)
        execFileSync('pdftoppm', [
          '-f',
          String(index + 1),
          '-l',
          String(index + 1),
          '-singlefile',
          '-r',
          '72',
          '-png',
          input,
          output,
        ])
        return readFileSync(output + '.png')
      },
    })
    const exported = path.join(directory, 'redacted.pdf')
    writeFileSync(exported, result)
    const output = await PDFDocument.load(result)
    assert.equal(output.getPageCount(), 2)
    assert.equal(execFileSync('pdftotext', [exported, '-'], { encoding: 'utf8' }).trim(), '')
    execFileSync('pdftoppm', [
      '-f',
      '1',
      '-l',
      '1',
      '-singlefile',
      '-r',
      '72',
      exported,
      path.join(directory, 'result'),
    ])
    const ppm = readFileSync(path.join(directory, 'result.ppm'))
    const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 64).toString('latin1'))!
    assert.ok(header, 'renderer should produce a P6 RGB image')
    const width = Number(header[1]),
      offset = header[0].length
    const pixel = (x: number, y: number) =>
      Array.from(ppm.subarray(offset + (y * width + x) * 3, offset + (y * width + x) * 3 + 3))
    assert.ok(
      pixel(60, 50).every((value) => value < 5),
      'redaction must be visibly black at the original text position',
    )
    assert.ok(
      pixel(10, 10).every((value) => value > 250),
      'unmasked paper remains white',
    )
    console.log(
      'PDF rendered export: real rasterization, permanent text removal, page count and mask pixels passed.',
    )
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
