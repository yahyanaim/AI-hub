import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { PDFDocument, PDFRawStream, PDFName, decodePDFRawStream } from 'pdf-lib'
import { XMLValidator } from 'fast-xml-parser'
import Papa from 'papaparse'
import { runData } from '../lib/kits/engines/data'
import { runFiles } from '../lib/kits/engines/files'
import {
  analyzeColumn,
  cleanCsvRows,
  dataChart,
  flattenSpreadsheet,
} from '../lib/kits/data-parity/core'
import { mockRecords } from '../lib/kits/data-parity/mock'
import { businessDocument, BUSINESS_DOCUMENT_SLUGS } from '../lib/kits/document-parity/model'
import { renderBusinessDocument } from '../lib/kits/document-parity/render'
import {
  extractZipEntries,
  folderSummary,
  hexView,
  renameFiles,
  zipDirectory,
} from '../lib/kits/file-tools/core'
import type { KitInput } from '../lib/kits/types'

let checks = 0
const input = (text = '', options: Record<string, string> = {}, files: File[] = []): KitInput => ({
  text,
  secondary: '',
  options,
  files,
})
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log(`ok    ${label}`)
}
const parsed = (text: string) =>
  Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true }).data
function content(pdf: PDFDocument) {
  return pdf.context
    .enumerateIndirectObjects()
    .flatMap(([, value]) =>
      value instanceof PDFRawStream && !value.dict.has(PDFName.of('Subtype'))
        ? [Buffer.from(decodePDFRawStream(value).decode()).toString('latin1')]
        : [],
    )
    .join('\n')
}
async function main() {
  await check(
    'CSV cleaner trims/renames/types/splits and removes only requested empty and duplicate rows',
    async () => {
      const source =
        ' full name ,age,active,joined\n Ada Lovelace , 36 , yes ,2024-02-29\n Ada Lovelace , 36 , yes ,2024-02-29\n,,,\n'
      const result = await runData(
        'csv-cleaner',
        input(source, {
          rename: '{"full name":"name"}',
          splitColumn: 'name',
          splitSeparator: ' ',
          types: '{"age":"integer","active":"boolean","joined":"date"}',
          removeEmpty: 'true',
        }),
      )
      const rows = parsed(result.text!)
      assert.equal(rows.length, 1)
      assert.equal(rows[0]!.name, 'Ada Lovelace')
      assert.equal(rows[0]!.name_1, 'Ada')
      assert.equal(rows[0]!.age, '36')
      assert.equal(rows[0]!.active, 'true')
      assert.equal(rows[0]!.joined, '2024-02-29T00:00:00.000Z')
      assert.equal(
        parsed(
          (await runData('csv-cleaner', input('a,b\nx,y\n,\n', { removeEmpty: 'false' }))).text!,
        ).length,
        2,
      )
      assert.throws(
        () => cleanCsvRows([{ a: '1', b: '2' }], input('', { rename: '{"a":"b"}' })),
        /duplicate/,
      )
      assert.throws(
        () => cleanCsvRows([{ date: '2025-02-29' }], input('', { types: '{"date":"date"}' })),
        /calendar/,
      )
      assert.throws(
        () => cleanCsvRows([{ number: '1.25' }], input('', { types: '{"number":"integer"}' })),
        /cannot convert/,
      )
    },
  )
  await check(
    'CSV statistics calculate real quantiles, population deviation, histograms and selectable outliers',
    async () => {
      const rows = [1, 2, 3, 4, 100].map((value) => ({ value: String(value) })),
        stats = analyzeColumn(rows, 'value', 5) as ReturnType<typeof analyzeColumn> & {
          mean: number
          median: number
          q1: number
          q3: number
          histogram: { count: number }[]
          outliers: { row: number; value: number }[]
        }
      assert.equal(stats.mean, 22)
      assert.equal(stats.median, 3)
      assert.equal(stats.q1, 2)
      assert.equal(stats.q3, 4)
      assert.equal(
        stats.histogram.reduce((sum, bin) => sum + bin.count, 0),
        5,
      )
      assert.deepEqual(stats.outliers, [{ row: 5, value: 100 }])
      const result = JSON.parse(
        (
          await runData(
            'csv-analyzer',
            input('v,label\n1,x\n2,x\n3,y\n4,y\n100,z', {
              outlierMethod: 'z-score',
              outlierThreshold: '1.5',
            }),
          )
        ).text!,
      )
      assert.equal(result.columns[0].outlierCount, 1)
      assert.equal(result.columns[1].distribution[0].count, 2)
      assert.throws(() => analyzeColumn([{ x: '-1e308' }, { x: '1e308' }], 'x'), /numeric range/)
      assert.equal(
        (analyzeColumn([{ x: '1e308' }, { x: '1e308' }], 'x') as { mean: number }).mean,
        1e308,
      )
    },
  )
  await check(
    'all five SVG chart types preserve real series/aggregation and reject nonfinite ranges',
    () => {
      const rows = [
        { label: '<a>&', x: '1', a: '2', b: '4' },
        { label: '<a>&', x: '2', a: '4', b: '6' },
        { label: 'other', x: '3', a: '-1', b: '2' },
      ]
      for (const kind of ['bar', 'line', 'histogram', 'scatter', 'pie']) {
        const data =
          kind === 'pie'
            ? rows.map((row) => ({ ...row, a: String(Math.abs(Number(row.a))) }))
            : rows
        const svg = dataChart(
          data,
          Object.keys(rows[0]!),
          input('', {
            chartType: kind,
            xColumn: kind === 'scatter' ? 'x' : 'label',
            column: 'a',
            series: kind === 'pie' ? '' : 'b',
            chartTitle: '<script>bad</script>',
            aggregation: kind === 'bar' ? 'sum' : 'none',
            bins: '4',
          }),
        )
        assert.equal(XMLValidator.validate(svg), true)
        assert.ok(!/NaN|Infinity/.test(svg))
        assert.ok(svg.includes('&lt;script&gt;bad&lt;/script&gt;'))
        assert.ok(!svg.includes('<script>'))
        assert.ok(
          svg.includes(
            kind === 'line'
              ? '<polyline'
              : kind === 'pie'
                ? '<path'
                : kind === 'scatter'
                  ? '<circle'
                  : '<rect',
          ),
        )
      }
      assert.throws(
        () =>
          dataChart(
            [
              { x: '-1e308', y: 1 },
              { x: '1e308', y: 2 },
            ],
            ['x', 'y'],
            input('', { chartType: 'scatter', xColumn: 'x', column: 'y' }),
          ),
        /X range/,
      )
    },
  )
  await check(
    'CSV formatter preserves quoted delimiters and selected line endings and protects spreadsheet formulas',
    async () => {
      const output = (
        await runData(
          'csv-formatter',
          input('name;value\n"a;b";"=1+1"\n', {
            delimiter: ';',
            outputDelimiter: '\t',
            lineEnding: 'LF',
            quoting: 'all',
          }),
        )
      ).text!
      assert.ok(output.includes('"a;b"\t"\'=1+1"'))
      assert.ok(!output.includes('\r'))
      await assert.rejects(
        () => runData('csv-formatter', input('a,a\n1,2')),
        /duplicate CSV headers/,
      )
    },
  )
  await check(
    'CSV duplicate removal exports actual unique rows with positions in its report',
    async () => {
      const result = await runData(
          'csv-duplicates',
          input('a,b\nx,1\ny,2\nx,1', { duplicateMode: 'report-and-remove' }),
        ),
        report = JSON.parse(result.text!)
      assert.deepEqual(report.duplicates[0].rows, [1, 3])
      assert.equal(report.removedRows, 1)
      assert.equal(parsed(await result.files![0]!.blob.text()).length, 2)
    },
  )
  await check(
    'CSV to SQL executes escaped identifiers/values and NULL numeric blanks in a real SQL database',
    async () => {
      const sql = (
        await runData(
          'csv-to-sql',
          input('name,age,active\n"O\'Brien",42,true\nAda,,false', {
            table: 'people',
            createTable: 'true',
          }),
        )
      ).text!
      const result = execFileSync(
        'python3',
        [
          '-c',
          'import sqlite3,sys,json; db=sqlite3.connect(":memory:"); db.executescript(sys.stdin.read()); print(json.dumps(db.execute("select name, age from people order by name").fetchall()))',
        ],
        { input: sql, encoding: 'utf8' },
      )
      assert.deepEqual(JSON.parse(result), [
        ['Ada', null],
        ["O'Brien", 42],
      ])
    },
  )
  await check(
    'JSON formatter indentation/minification and safe nested CSV flattening preserve values',
    async () => {
      assert.equal(
        (await runData('json-formatter', input('{"a":{"b":1}}', { indent: 'tab' }))).text,
        '{\n\t"a": {\n\t\t"b": 1\n\t}\n}',
      )
      assert.equal(
        (await runData('json-formatter', input('{ "x": 1 }', { mode: 'minify' }))).text,
        '{"x":1}',
      )
      const result = await runData(
        'json-to-csv',
        input('[{"person":{"name":"Ada"},"items":[1,2],"formula":"=1+1"}]'),
      )
      const row = parsed(result.text!)[0]!
      assert.equal(row['person.name'], 'Ada')
      assert.equal(row['items.1'], '2')
      assert.equal(row.formula, "'=1+1")
      assert.throws(() => flattenSpreadsheet({ 'a.b': 1, a: { b: 2 } }), /collide/)
    },
  )
  await check(
    'seeded nested mock schemas produce deterministic typed bounds, dates, enums and RFC UUIDs',
    () => {
      const schema = {
        id: 'sequence',
        uuid: 'uuid',
        n: { type: 'integer', min: -2, max: 2 },
        fixed: { type: 'constant', value: 'a' },
        choice: { type: 'enum', values: ['x', 'y'] },
        nested: {
          type: 'object',
          properties: { active: 'boolean', items: { type: 'array', length: 2, items: 'word' } },
        },
        joined: { type: 'date', from: '2024-02-29', to: '2024-02-29' },
      }
      const records = mockRecords(schema, 100, 'fixture')
      assert.deepEqual(records, mockRecords(schema, 100, 'fixture'))
      assert.notDeepEqual(records, mockRecords(schema, 100, 'different'))
      records.forEach((row, index) => {
        assert.equal(row.id, index + 1)
        assert.match(
          String(row.uuid),
          /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
        )
        assert.ok(Number(row.n) >= -2 && Number(row.n) <= 2)
        assert.equal(row.joined, '2024-02-29T00:00:00.000Z')
        assert.equal((row.nested as { items: string[] }).items.length, 2)
      })
      assert.throws(
        () => mockRecords({ n: { type: 'float', min: -1e308, max: 1e308 } }, 1),
        /numeric range/,
      )
      assert.throws(
        () => mockRecords({ date: { type: 'date', from: '2025-02-29', to: '2026-01-01' } }, 1),
        /calendar/,
      )
      assert.throws(() => mockRecords({ n: 'integer' }, 1.5), /records/)
    },
  )
  await check(
    'mock presets export real JSON, CSV and SQL files with exact requested row counts',
    async () => {
      for (const format of ['json', 'csv', 'sql']) {
        const result = await runData(
          'mock-data-generator',
          input('', { template: 'orders', count: '3', outputFormat: format, seed: 'x' }),
        )
        assert.equal(result.files!.length, 1)
        assert.ok(result.files![0]!.name.endsWith('.' + format))
        const value = await result.files![0]!.blob.text()
        assert.equal(value, result.text)
        assert.equal(
          format === 'json'
            ? JSON.parse(value).length
            : format === 'csv'
              ? parsed(value).length
              : (value.match(/INSERT INTO/g) || []).length,
          3,
        )
      }
    },
  )

  const documentInputs: Record<string, KitInput> = Object.fromEntries(
    BUSINESS_DOCUMENT_SLUGS.map((slug) => [
      slug,
      input(
        slug === 'expense-report'
          ? '2026-12-01|Travel|Train ticket|25'
          : slug === 'invoice-hours'
            ? '2026-12-01|Consulting|1.5|100'
            : slug === 'purchase-order'
              ? 'SKU-01|Design service|2|100'
              : 'Design service|2|100',
        {
          business: 'Example Studio',
          customer: 'Ada Lovelace',
          reference: 'REF-42',
          date: '2026-12-01',
          tax: '10',
          discount: '10',
          discountType: 'percent',
          shipping: '5',
          invoiceReference: 'OLD-20',
          creditReason: 'Returned goods',
          transaction: 'TX-99',
          validUntil: '2027-01-01',
          employee: 'Ada',
          deliveryAddress: '10 Test Street',
          paymentMethod: 'Bank transfer',
          incoterms: 'DAP',
        },
      ),
    ]),
  )
  await check(
    'all ten business documents have their own actual model semantics and financial totals',
    () => {
      assert.equal(BUSINESS_DOCUMENT_SLUGS.length, 10)
      for (const slug of BUSINESS_DOCUMENT_SLUGS) {
        const model = businessDocument(slug, documentInputs[slug]!)
        assert.equal(model.kind, slug)
        assert.equal(model.items.length, 1)
        assert.equal(model.reference, 'REF-42')
        assert.equal(model.date, '2026-12-01')
        assert.ok(Number.isFinite(model.totals.total))
      }
      const invoice = businessDocument('invoice-generator', documentInputs['invoice-generator']!)
      assert.deepEqual(invoice.totals, {
        subtotal: 200,
        discount: 20,
        taxable: 180,
        tax: 18,
        shipping: 5,
        total: 203,
        paid: 0,
        balance: 203,
      })
      assert.equal(
        businessDocument('packing-slip', documentInputs['packing-slip']!).showPrices,
        false,
      )
      assert.equal(
        businessDocument('receipt-generator', documentInputs['receipt-generator']!).totals.balance,
        0,
      )
      assert.equal(
        businessDocument('invoice-hours', documentInputs['invoice-hours']!).items[0]!.quantity,
        1.5,
      )
      assert.equal(
        businessDocument('purchase-order', documentInputs['purchase-order']!).items[0]!.sku,
        'SKU-01',
      )
      assert.ok(
        businessDocument('credit-note', documentInputs['credit-note']!).details.some(
          ([label, value]) => label === 'Original invoice' && value === 'OLD-20',
        ),
      )
    },
  )
  await check(
    'hour/minute fallback, fixed discounts, receipt change and expense advances are computed',
    () => {
      assert.equal(
        businessDocument('invoice-hours', input('', { hours: '1', minutes: '30', rate: '100' }))
          .totals.total,
        150,
      )
      assert.equal(
        businessDocument(
          'invoice-generator',
          input('Item|2|100', { discountType: 'amount', discount: '50', tax: '20' }),
        ).totals.total,
        180,
      )
      assert.equal(
        businessDocument('receipt-generator', input('Item|1|10', { paid: '20' })).totals.balance,
        -10,
      )
      assert.equal(
        businessDocument('expense-report', input('2026-12-01|Travel|Train|25', { advance: '10' }))
          .totals.balance,
        15,
      )
      assert.throws(
        () => businessDocument('invoice-generator', input('Item|1|10', { date: '2025-02-29' })),
        /valid issue date/,
      )
      assert.throws(
        () => businessDocument('invoice-generator', input('Item|1|10', { discount: '101' })),
        /discount/,
      )
      assert.throws(
        () =>
          businessDocument(
            'expense-report',
            input('x|1|2', { periodStart: '2026-12-02', periodEnd: '2026-12-01' }),
          ),
        /period end/,
      )
    },
  )
  await check(
    'all ten business adapters export actual distinct PDF content and metadata',
    async () => {
      for (const slug of BUSINESS_DOCUMENT_SLUGS) {
        const result = await renderBusinessDocument(slug, documentInputs[slug]!),
          pdf = await PDFDocument.load(await result.files![0]!.blob.arrayBuffer()),
          model = businessDocument(slug, documentInputs[slug]!)
        assert.equal(pdf.getTitle(), model.title + ' REF-42')
        assert.ok(pdf.getPageCount() > 0)
        assert.equal(result.files![0]!.blob.type, 'application/pdf')
        const raw = content(pdf)
        assert.ok(raw.includes(model.title))
        assert.ok(
          raw.includes(
            slug === 'expense-report'
              ? 'Train ticket'
              : slug === 'invoice-hours'
                ? 'Consulting'
                : 'Design service',
          ),
        )
        if (slug === 'packing-slip') {
          assert.ok(raw.includes('Total units'))
          assert.ok(!raw.includes('(Unit price)'))
        }
      }
    },
  )
  await check('long document line items paginate without dropping final rows', async () => {
    const result = await renderBusinessDocument(
        'invoice-generator',
        input(
          Array.from({ length: 180 }, (_, i) => `LINE${String(i).padStart(3, '0')}|1|2`).join('\n'),
        ),
      ),
      pdf = await PDFDocument.load(await result.files![0]!.blob.arrayBuffer())
    assert.ok(pdf.getPageCount() > 2)
    const raw = content(pdf)
    assert.ok(raw.includes('LINE000'))
    assert.ok(raw.includes('LINE179'))
    assert.ok(raw.includes(`Page ${pdf.getPageCount()} of ${pdf.getPageCount()}`))
  })
  await check(
    'Arabic document content embeds the existing local font instead of writing corrupt Latin glyphs',
    async () => {
      const result = await renderBusinessDocument(
          'invoice-generator',
          input('تصميم|1|100', { business: 'شركة النور', customer: 'أحمد', reference: 'AR-1' }),
          { loadFont: async () => readFileSync('public/fonts/Amiri-Regular.ttf') },
        ),
        pdf = await PDFDocument.load(await result.files![0]!.blob.arrayBuffer())
      assert.ok(
        pdf.context
          .enumerateIndirectObjects()
          .some(
            ([, object]) =>
              object instanceof PDFRawStream && object.dict.has(PDFName.of('Length1')),
          ),
      )
      const directory = mkdtempSync(path.join(tmpdir(), 'aihub-document-'))
      try {
        const filename = path.join(directory, 'arabic.pdf')
        writeFileSync(filename, new Uint8Array(await result.files![0]!.blob.arrayBuffer()))
        const extracted = execFileSync(process.env.PDFTOTEXT || 'pdftotext', [filename, '-'], {
          encoding: 'utf8',
        })
        assert.ok(extracted.normalize('NFKC').includes('شركة النور'))
        assert.ok(extracted.normalize('NFKC').includes('تصميم'))
        assert.ok(!extracted.includes('undefined'))
      } finally {
        rmSync(directory, { recursive: true, force: true })
      }
    },
  )

  const archive = zipSync({
    'nested/hello.txt': strToU8('hello real bytes'),
    'other.txt': strToU8('other content'),
    '日本語.txt': strToU8('utf8 name'),
    'empty/': new Uint8Array(),
  })
  await check(
    'ZIP directory browsing is metadata only and preserves nested/Unicode names',
    async () => {
      const entries = zipDirectory(archive)
      assert.equal(entries.length, 4)
      assert.equal(entries.find((entry) => entry.name === 'nested/hello.txt')!.bytes, 16)
      assert.ok(entries.find((entry) => entry.name === '日本語.txt'))
      assert.equal(entries.find((entry) => entry.name === 'empty/')!.directory, true)
      const result = await runFiles(
        'zip-browser',
        input('', {}, [new File([archive], 'fixture.zip')]),
      )
      assert.equal(JSON.parse(result.text!).length, 4)
      assert.equal(result.files, undefined)
    },
  )
  await check(
    'ZIP extraction returns only selected entries with intact bytes and sanitized paths',
    async () => {
      const files = await extractZipEntries(archive, ['nested/hello.txt'])
      assert.equal(files.length, 1)
      assert.equal(files[0]!.name, 'nested/hello.txt')
      assert.equal(await files[0]!.blob.text(), 'hello real bytes')
      const unsafe = await extractZipEntries(zipSync({ '../../x.txt': strToU8('safe') }))
      assert.equal(unsafe[0]!.name, 'x.txt')
      const result = await runFiles(
        'zip-tool',
        input('', { entries: '["日本語.txt"]' }, [new File([archive], 'fixture.zip')]),
      )
      assert.equal(result.files!.length, 1)
      assert.equal(await result.files![0]!.blob.text(), 'utf8 name')
      await assert.rejects(() => extractZipEntries(archive, ['missing']), /does not exist/)
    },
  )
  await check(
    'ZIP integrity errors, mismatched metadata and oversized declared entries are rejected',
    async () => {
      const central = Buffer.from(archive).indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]))
      const corrupt = archive.slice()
      new DataView(corrupt.buffer).setUint32(central + 16, 0, true)
      await assert.rejects(() => extractZipEntries(corrupt), /CRC/)
      const mismatch = archive.slice()
      new DataView(mismatch.buffer).setUint16(8, 99, true)
      await assert.rejects(() => extractZipEntries(mismatch), /metadata disagree/)
      const huge = archive.slice()
      new DataView(huge.buffer).setUint32(central + 24, 65 * 1024 * 1024, true)
      await assert.rejects(() => extractZipEntries(huge), /64 MB/)
      assert.throws(() => zipDirectory(archive.subarray(0, archive.length - 3)), /complete ZIP/)
    },
  )
  await check(
    'hex paging, overlapping search and endian inspectors operate on actual selected bytes',
    () => {
      const bytes = Uint8Array.from([
          0x41, 0x42, 0x41, 0x42, 0x41, 0x42, 0, 0x80, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
        ]),
        little = hexView(
          bytes,
          input('', { offset: '2', previewBytes: '16', search: 'ABA', inspectOffset: '8' }),
        ),
        big = hexView(
          bytes,
          input('', { search: '41 42 41', searchMode: 'hex', inspectOffset: '8', endian: 'big' }),
        )
      assert.deepEqual(little.matches, [0, 2])
      assert.deepEqual(big.matches, [0, 2])
      assert.equal(little.rows[0]!.offset, 2)
      assert.equal(little.rows[0]!.ascii.slice(0, 4), 'ABAB')
      assert.equal(little.inspector!.uint32, 0x04030201)
      assert.equal(big.inspector!.uint32, 0x01020304)
      assert.throws(
        () => hexView(bytes, input('', { search: 'A', searchMode: 'hex' })),
        /byte pairs/,
      )
    },
  )
  await check(
    'batch rename supports pattern/date/sequence/case/replacement and resolves name collisions',
    () => {
      const files = [
        new File(['a'], 'My FILE.txt', { lastModified: Date.UTC(2026, 11, 1) }),
        new File(['b'], 'Other.txt', { lastModified: Date.UTC(2026, 11, 2) }),
      ]
      assert.deepEqual(
        renameFiles(
          input('', { pattern: '{date}-{n:3}-{name}{ext}', start: '4', step: '2' }, files),
        ).map((file) => file.name),
        ['2026-12-01-004-My FILE.txt', '2026-12-02-006-Other.txt'],
      )
      assert.deepEqual(
        renameFiles(input('', { renameMode: 'case', nameCase: 'snake_case' }, files)).map(
          (file) => file.name,
        ),
        ['my_file.txt', 'other.txt'],
      )
      assert.deepEqual(
        renameFiles(input('', { renameMode: 'pattern', pattern: 'same{ext}' }, files)).map(
          (file) => file.name,
        ),
        ['same.txt', 'same (2).txt'],
      )
      assert.deepEqual(
        renameFiles(input('', { renameMode: 'sequence', prefix: 'img-', padding: '2' }, files)).map(
          (file) => file.name,
        ),
        ['img-01.txt', 'img-02.txt'],
      )
      assert.equal(
        renameFiles(input('', { renameMode: 'replace', find: 'FILE', replace: 'image' }, files))[0]!
          .name,
        'My image.txt',
      )
    },
  )
  await check(
    'folder statistics preserve duplicate basenames in distinct paths and aggregate real bytes/types',
    () => {
      const files = [
          new File(['123'], 'same.txt', { type: 'text/plain' }),
          new File(['12345'], 'same.txt', { type: 'text/plain' }),
          new File(['1'], 'photo.PNG', { type: 'image/png' }),
        ],
        result = folderSummary(files, ['root/a/same.txt', 'root/b/same.txt', 'root/photo.PNG'])
      assert.equal(result.totalBytes, 9)
      assert.equal(result.byType.find((type) => type.extension === 'txt')!.bytes, 8)
      assert.equal(result.byMIME[0]!.files, 2)
      assert.deepEqual(
        result.items.map((item) => item.name),
        ['root/b/same.txt', 'root/a/same.txt', 'root/photo.PNG'],
      )
    },
  )
  console.log(`\n${checks} data/document/file semantic scenarios passed.`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
