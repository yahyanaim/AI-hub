import assert from 'node:assert/strict'
import {
  exportStudioTable,
  operateStudioTable,
  parseStudioCsv,
  parseStudioJson,
  profileStudioTable,
  replaceStudioJson,
  runDataStudio,
  selectedStudioRows,
  sortStudioJson,
} from '../lib/kits/data-studio'

let checks = 0
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log(`ok    ${label}`)
}

async function main() {
  const source = '\uFEFFName,Note,Score\r\nAmina,"Hello, world",9\r\nOmar,"Line 1\nLine 2",12'
  const table = parseStudioCsv(source)
  await check('quoted commas, BOM and multiline cells survive a CSV round trip', () => {
    assert.equal(table.columns[0]!.name, 'Name')
    assert.equal(table.rows[1]!.values[1], 'Line 1\nLine 2')
    assert.deepEqual(
      parseStudioCsv(exportStudioTable(table, 'csv')).rows.map((r) => r.values),
      table.rows.map((r) => r.values),
    )
  })
  await check('tab and semicolon files auto-detect their delimiter', () => {
    assert.equal(parseStudioCsv('Name\tAge\nAmina\t28\nOmar\t31').delimiter, '\t')
    assert.equal(parseStudioCsv('Name;Age\nAmina;28\nOmar;31').delimiter, ';')
  })
  await check(
    'numeric sorting and column filtering preserve row identities and original order',
    () => {
      const original = structuredClone(table)
      const sorted = selectedStudioRows(table, { sort: table.columns[2]!.id, descending: true })
      assert.equal(sorted[0]!.id, table.rows[1]!.id)
      assert.deepEqual(table, original)
      assert.equal(
        selectedStudioRows(table, { query: 'hello', column: table.columns[1]!.id })[0]!.id,
        table.rows[0]!.id,
      )
      assert.equal(
        selectedStudioRows(table, { query: 'hello', column: table.columns[0]!.id }).length,
        0,
      )
    },
  )
  await check('cleanup operations compose without mutating the imported table', () => {
    const raw = parseStudioCsv('Name,City,Empty\n Amina , ,\n Amina , ,\nOmar,Rabat,')
    const before = structuredClone(raw)
    const trimmed = operateStudioTable(raw, { kind: 'trim' })
    const distinct = operateStudioTable(trimmed, { kind: 'deduplicate' })
    const filled = operateStudioTable(distinct, {
      kind: 'fill',
      column: raw.columns[1]!.id,
      value: 'Casablanca',
    })
    const cleaned = operateStudioTable(filled, { kind: 'remove-empty-columns' })
    assert.deepEqual(
      cleaned.rows.map((r) => r.values),
      [
        ['Amina', 'Casablanca'],
        ['Omar', 'Rabat'],
      ],
    )
    assert.deepEqual(raw, before)
  })
  await check('split and merge retain the source column and align uneven rows', () => {
    const data = parseStudioCsv('Full,Score\nAmina Naim,9\nOmar,12')
    const split = operateStudioTable(data, {
      kind: 'split',
      column: data.columns[0]!.id,
      separator: ' ',
    })
    assert.deepEqual(split.rows[1]!.values, ['Omar', '12', 'Omar', ''])
    const merged = operateStudioTable(split, {
      kind: 'merge',
      columns: split.columns.slice(2).map((c) => c.id),
      name: 'Joined',
      separator: '-',
    })
    assert.equal(merged.rows[0]!.values.at(-1), 'Amina-Naim')
    assert.throws(
      () => operateStudioTable(data, { kind: 'split', column: data.columns[0]!.id, separator: '' }),
      /separator/,
    )
  })
  await check('profiles exclude missing values from numeric statistics', () => {
    const data = parseStudioCsv('Name,Score\nA,2\nB,\nC,4')
    const profile = profileStudioTable(data)[1]!
    assert.equal(profile.missing, 1)
    assert.equal(profile.mean, 3)
    assert.equal(profile.unique, 2)
  })
  await check('filtered column exports preserve values and order', () => {
    const exported = exportStudioTable(
      table,
      'json',
      selectedStudioRows(table, { query: 'Omar' }),
      [table.columns[2]!.id, table.columns[0]!.id],
    )
    assert.deepEqual(JSON.parse(exported), [{ Score: '12', Name: 'Omar' }])
  })
  await check('spreadsheet protection is explicit and can preserve raw formulas', () => {
    const formulas = parseStudioCsv('Value\n=1+1\n@SUM(A1)')
    assert.equal(parseStudioCsv(exportStudioTable(formulas, 'csv')).rows[0]!.values[0], "'=1+1")
    assert.equal(
      parseStudioCsv(exportStudioTable(formulas, 'csv', undefined, undefined, false)).rows[0]!
        .values[0],
      '=1+1',
    )
  })
  await check('duplicate headers remain editable and cannot silently overwrite JSON keys', () => {
    const duplicates = parseStudioCsv('Name,Name\nA,B')
    assert.equal(parseStudioCsv(exportStudioTable(duplicates, 'csv')).columns.length, 2)
    assert.throws(() => exportStudioTable(duplicates, 'json'), /duplicate columns/)
  })
  await check('SQL output quotes identifiers and literal apostrophes', () => {
    const data = parseStudioCsv("Name\nO'Brien")
    assert.equal(
      exportStudioTable(data, 'sql', undefined, undefined, true, 'test"table'),
      'INSERT INTO "test""table" ("Name") VALUES (\'O\'\'Brien\');',
    )
  })
  await check('invalid CSV and oversized column counts fail explicitly', () => {
    assert.throws(() => parseStudioCsv('A,B\n"missing end,2'), /Quoted field/)
    assert.throws(
      () => parseStudioCsv(Array.from({ length: 251 }, (_, n) => `C${n}`).join(',')),
      /250 columns/,
    )
  })
  await check(
    'JSON tree edits preserve prototype-like keys without polluting global objects',
    () => {
      const value = parseStudioJson('{"__proto__":{"safe":true},"list":[1,2]}')
      const updated = replaceStudioJson(value, ['__proto__', 'safe'], false)
      assert.equal((updated as any).__proto__.safe, false)
      assert.equal(({} as any).safe, undefined)
      assert.equal((value as any).__proto__.safe, true)
      assert.deepEqual(
        replaceStudioJson(updated, ['list', 1], 7),
        JSON.parse('{"__proto__":{"safe":false},"list":[1,7]}'),
      )
      assert.throws(() => replaceStudioJson(value, ['list', 3], 0), /no longer exists/)
    },
  )
  await check('recursive JSON key sorting retains array order and primitive types', () => {
    assert.equal(
      JSON.stringify(sortStudioJson({ z: [{ b: true, a: null }], a: 4 })),
      '{"a":4,"z":[{"a":null,"b":true}]}',
    )
  })
  await check('worker dispatcher performs JSONPath without executable expressions', async () => {
    assert.deepEqual(
      JSON.parse(
        (await runDataStudio({
          kind: 'json-convert',
          text: '{"items":[{"name":"A"},{"name":"B"}]}',
          operation: 'path',
          path: '$.items[*].name',
        })) as string,
      ),
      ['A', 'B'],
    )
    await assert.rejects(
      () =>
        runDataStudio({
          kind: 'json-convert',
          text: '{"items":[1,2]}',
          operation: 'path',
          path: '$.items[?(@ > 1)]',
        }),
      /Eval|eval/,
    )
  })
  await check('JSON conversions use actual parsers and preserve nested data', async () => {
    const text = '{"title":"Test","enabled":true,"items":[1,2]}'
    const yaml = (await runDataStudio({ kind: 'json-convert', text, operation: 'yaml' })) as string
    assert.deepEqual((await import('yaml')).parse(yaml), JSON.parse(text))
    assert.equal(
      await runDataStudio({ kind: 'json-convert', text: ' { "x": 2 } ', operation: 'minify' }),
      '{"x":2}',
    )
  })
  await check('a 10,000-row workflow filters, sorts and exports every matching row', async () => {
    const data = parseStudioCsv(
      'ID,Group,Score\n' +
        Array.from({ length: 10000 }, (_, n) => `${n},${n % 2 ? 'odd' : 'even'},${n}`).join('\n'),
    )
    const result = (await runDataStudio({
      kind: 'csv-export',
      table: data,
      format: 'json',
      selection: {
        column: data.columns[1]!.id,
        query: 'even',
        sort: data.columns[2]!.id,
        descending: true,
      },
    })) as string
    const rows = JSON.parse(result)
    assert.equal(rows.length, 5000)
    assert.equal(rows[0].ID, '9998')
    assert.equal(rows.at(-1).ID, '0')
  })
  console.log(`\n${checks} data studio scenarios passed`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
