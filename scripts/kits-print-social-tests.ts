import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { DOMParser as TestDOMParser } from 'linkedom'
import { zipSync, strToU8 } from 'fflate'
import { sanitizePrintHtml, preparePrintDocument } from '../lib/kits/pdf-tools/print-document'
import { fancyVariants, camelHashtags, socialCounts } from '../lib/kits/social-text'
import { runText } from '../lib/kits/engines/text'
import { workspaceFields } from '../lib/kits/workspace-config'
import { supportsLiveKitPreview } from '../lib/kits/live-preview'
Object.assign(globalThis, {
  document: new TestDOMParser().parseFromString('<html><body></body></html>', 'text/html'),
  DOMParser: class {
    parseFromString(source: string, type: string) {
      return new TestDOMParser().parseFromString(
        type === 'text/html' && !/<html[\s>]/i.test(source)
          ? `<!doctype html><html><head></head><body>${source}</body></html>`
          : source,
        type as 'text/html',
      )
    }
  },
})
const input = (text: string, files: File[] = []) => ({ text, secondary: '', options: {}, files })
const require = createRequire(import.meta.url)
let checks = 0
async function check(label: string, run: () => unknown) {
  await run()
  checks++
  console.log('ok    ' + label)
}
async function main() {
  await check('HTML preserves semantic tables, Unicode, embedded images and print styles', () => {
    const result = sanitizePrintHtml(
      '<html><head><title>مستند &amp; résumé</title><style>h1{color:red}td{padding:8px}</style></head><body><h1>مرحبا 世界</h1><table><tr><td rowspan="2">42</td></tr></table><img src="data:image/png;base64,AAAA" alt="Local"></body></html>',
      { paper: 'Letter', landscape: true, margin: 12, fontSize: 14 },
    )
    assert.match(result.html, /<h1>مرحبا 世界<\/h1>/)
    assert.match(result.html, /<table>/)
    assert.match(result.html, /rowspan="2"/)
    assert.match(result.html, /data:image\/png;base64,AAAA/)
    assert.match(result.html, /size:Letter landscape;margin:12mm/)
    assert.match(result.html, /h1\{color:red\}/)
    assert.equal(result.title, 'مستند & résumé')
  })
  await check(
    'active markup, events, external resources and CSS requests are removed or CSP-blocked',
    () => {
      const result = sanitizePrintHtml(
        '<html><head><link rel="stylesheet" href="https://evil.test/x"><style>@import "https://evil.test/a";p{background:url(https://evil.test/b)}</style></head><body onload="alert(1)"><script>alert(1)</script><svg onload="alert(2)"></svg><iframe srcdoc="x"></iframe><form action="https://evil.test"><input></form><img src="data:image/svg+xml;base64,AAAA" onerror="x"><img src="https://evil.test/i"><a href="javascript:x">link</a><div style="background:url(https://evil.test/j)">safe</div></body></html>',
      )
      const parsed = new DOMParser().parseFromString(result.html, 'text/html')
      assert.equal(
        parsed.querySelectorAll('script,svg,iframe,form,input,link,[onload],[onerror],[srcdoc]')
          .length,
        0,
      )
      assert.equal(parsed.querySelectorAll('img[src],a[href]').length, 0)
      assert.doesNotMatch(result.html, /https:\/\/evil/)
      assert.match(result.html, /script-src 'none'/)
      assert.match(result.html, /connect-src 'none'/)
      assert.equal(result.warnings.length, 2)
    },
  )
  await check(
    'sanitizer enforces bounded source, node count and printable numeric settings',
    () => {
      assert.throws(() => sanitizePrintHtml('x'.repeat(2_000_001)), /2 MB/)
      assert.throws(() => sanitizePrintHtml('<p>x</p>', { margin: -1 }), /margins/)
      assert.throws(() => sanitizePrintHtml('<p>x</p>', { fontSize: NaN }), /margins/)
      assert.throws(() => sanitizePrintHtml('<i></i>'.repeat(50_001)), /elements/)
    },
  )
  await check(
    'Markdown retains headings, code, GFM tables and Unicode without active HTML',
    async () => {
      const result = await preparePrintDocument(
        'markdown-to-pdf',
        input(
          '# العربية\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1\n```\n\n<script>alert(1)</script>',
        ),
      )
      assert.match(result.html, /<h1>العربية<\/h1>/)
      assert.match(result.html, /<table>/)
      assert.match(result.html, /<pre><code/)
      assert.doesNotMatch(result.html, /<script/)
      assert.match(result.html, /const x = 1/)
    },
  )
  await check(
    'plain text stays literal and supports any Unicode font in the native print surface',
    async () => {
      const result = await preparePrintDocument(
        'text-to-pdf',
        input('مرحبا\n<script>literal</script> 世界'),
      )
      assert.match(result.html, /&lt;script&gt;literal&lt;\/script&gt;/)
      assert.match(result.html, /مرحبا/)
      assert.match(result.html, /white-space:pre-wrap/)
    },
  )
  await check('a real DOCX archive retains headings, tables and explicit page breaks', async () => {
    const files: Record<string, string> = {
      '[Content_Types].xml':
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml':
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>مرحبا World</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Cell B</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>Next page</w:t></w:r></w:p></w:body></w:document>',
      'word/styles.xml':
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
      'word/_rels/document.xml.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    }
    const bytes = zipSync(
        Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])),
      ),
      mammoth = require('mammoth/mammoth.browser.js')
    const result = await preparePrintDocument(
      'docx-to-pdf',
      input('', [new File([bytes], 'fixture.docx')]),
      {},
      (arrayBuffer) =>
        mammoth.convertToHtml(
          { arrayBuffer },
          { styleMap: ["br[type='page'] => hr.page-break:fresh"] },
        ),
    )
    assert.match(result.html, /<h1>مرحبا World<\/h1>/)
    assert.match(result.html, /<table>/)
    assert.match(result.html, /Cell A/)
    assert.match(result.html, /<hr class="page-break"\s*\/?>/)
    assert.match(result.html, /Next page/)
  })
  await check('DOCX expanded archive size is checked before the converter is invoked', async () => {
    const bytes = zipSync({ 'word/document.xml': new Uint8Array(65 * 1024 * 1024) })
    let converted = false
    await assert.rejects(
      () =>
        preparePrintDocument(
          'docx-to-pdf',
          input('', [new File([bytes], 'bomb.docx')]),
          {},
          async () => {
            converted = true
            return { value: '', messages: [] }
          },
        ),
      /64 MB/,
    )
    assert.equal(converted, false)
  })
  await check(
    'fancy text offers thirty valid distinct Unicode styles and preserves non-Latin input',
    () => {
      const styles = fancyVariants('Hello World 123 العربية 😀')
      assert.equal(Object.keys(styles).length, 30)
      assert.equal(new Set(Object.values(styles)).size, 30)
      assert.equal(fancyVariants('h').Italic, 'ℎ')
      assert.match(styles.Script!, /ℋ/)
      assert.match(styles['Double struck']!, /𝕎/)
      for (const text of Object.values(styles)) {
        assert.doesNotMatch(text, /\p{Cs}/u)
        assert.ok(text.includes('ع') || text.includes('ع\u0336'))
      }
      assert.ok(styles.Bold!.includes('العربية'))
    },
  )
  await check('hashtag cleanup deduplicates case and joins phrase words in CamelCase', () => {
    assert.equal(
      camelHashtags('ai tools, AI tools, glass-design; #webDev'),
      '#AiTools #GlassDesign #WebDev',
    )
    assert.equal(camelHashtags('hello world #HELLO'), '#Hello #World')
    assert.equal(camelHashtags('### !!!'), '')
    assert.equal(camelHashtags('أدوات ذكاء, مرحبا'), '#أدواتذكاء #مرحبا')
  })
  await check(
    'SMS counts GSM extension septets, Unicode units and concatenated message overhead',
    () => {
      assert.deepEqual(socialCounts('^'.repeat(81)).SMS, {
        encoding: 'GSM-7',
        units: 162,
        segments: 2,
        unitsPerSegment: 153,
        remaining: 144,
      })
      assert.equal(socialCounts('x'.repeat(160)).SMS.segments, 1)
      assert.equal(socialCounts('x'.repeat(161)).SMS.segments, 2)
      assert.equal(socialCounts('😀'.repeat(36)).SMS.segments, 2)
      assert.equal(socialCounts('مرحبا').SMS.encoding, 'Unicode (UTF-16)')
      assert.equal(socialCounts('').SMS.segments, 0)
    },
  )
  await check(
    'all social targets report remaining/overflow and styled selection is wired live',
    async () => {
      const counts = socialCounts('a'.repeat(300))
      assert.equal(counts.remaining.X, -20)
      assert.equal(counts.platforms.length, 8)
      assert.equal(counts.platforms.find((p) => p.name === 'SEODescription')!.over, true)
      assert.equal(
        (await runText('fancy-text-generator', { ...input('Hello'), options: { style: 'Bold' } }))
          .text,
        fancyVariants('Hello').Bold,
      )
      assert.equal(workspaceFields({ slug: 'fancy-text-generator' } as any)[0]!.choices!.length, 31)
      assert.ok(supportsLiveKitPreview({ slug: 'fancy-text-generator' }))
      assert.ok(supportsLiveKitPreview({ slug: 'hashtag-formatter' }))
    },
  )
  console.log(
    `\n${checks} document sanitation/conversion and social text scenarios passed. Native print-dialog rendering still requires a browser.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
