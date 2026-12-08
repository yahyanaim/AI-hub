import assert from 'node:assert/strict'
import { minify } from 'csso'
import { runText } from '../lib/kits/engines/text'
import { runDesign } from '../lib/kits/engines/design'
import { workspaceFields } from '../lib/kits/workspace-config'
import { KITS } from '../lib/kits/catalog'
import type { KitInput } from '../lib/kits/types'
const input = (slug: string, text = '', options: Record<string, string> = {}): KitInput => ({
  text,
  secondary: '',
  files: [],
  options: {
    ...Object.fromEntries(
      workspaceFields(KITS.find((kit) => kit.slug === slug)!, options).map((field) => [
        field.key,
        field.value,
      ]),
    ),
    ...options,
  },
})
let checks = 0
async function check(label: string, test: () => unknown) {
  await test()
  checks++
  console.log(`ok    ${label}`)
}
const json = async (slug: string, text: string) =>
  JSON.parse((await runText(slug, input(slug, text))).text!)
const colors = async (options: Record<string, string>) =>
  (await runDesign('palette-generator', input('palette-generator', '', options))).text!.match(
    /#[a-f\d]{6}/g,
  )!
async function main() {
  await check(
    'line metrics handle CRLF, blank lines, Unicode and a final newline consistently',
    async () => {
      const result = await json('line-counter', 'short\r\n  \r\nمرحبا 👋\r\n')
      assert.equal(result.lines, 4)
      assert.equal(result.blankLines, 2)
      assert.equal(result.nonBlankLines, 2)
      assert.equal(result.longestLineNumber, 3)
      assert.equal(result.longestLineCharacters, 7)
      assert.equal(result.longestLine, 'مرحبا 👋')
      assert.equal((await json('line-counter', '')).longestLineNumber, null)
    },
  )
  await check(
    'paragraph statistics preserve wrapped paragraphs and count words per paragraph',
    async () => {
      const result = await json('paragraph-counter', 'one two\nthree\r\n \r\nfour five')
      assert.equal(result.paragraphs, 2)
      assert.equal(result.averageWordsPerParagraph, 2.5)
      assert.deepEqual(
        result.details.map((part: any) => part.words),
        [3, 2],
      )
      assert.equal((await json('paragraph-counter', ' \n\n ')).paragraphs, 0)
    },
  )
  await check(
    'sentence counts handle Arabic punctuation and provide length statistics',
    async () => {
      const result = await json('sentence-counter', 'مرحبا بالعالم. كيف الحال؟')
      assert.equal(result.sentences, 2)
      assert.equal(result.averageWordsPerSentence, 2)
      assert.equal(result.readability.score, null)
    },
  )
  await check(
    'English readability uses the published formula and labels its syllable estimate',
    async () => {
      const result = await json('sentence-counter', 'The cat sat on the mat.')
      assert.ok(Math.abs(result.readability.score - (206.835 - 1.015 * 6 - 84.6)) < 0.01)
      assert.match(result.readability.method, /English.*estimated/)
      assert.equal((await json('sentence-counter', '')).averageWordsPerSentence, 0)
    },
  )
  await check(
    'Markdown extraction understands nested URLs, inline images, references and unused definitions',
    async () => {
      const source =
        '[link](https://example.test/a_(b))\n\n![alt][pic]\n\n[guide][doc]\n\n[pic]: https://example.test/p.png\n[doc]: https://example.test/docs\n[unused]: https://example.test/unused\n\n```md\n[not a link](https://example.test/code)\n```'
      const result = (
        await runText('markdown-link-extractor', input('markdown-link-extractor', source))
      ).text!
      assert.ok(result.includes('link\tlink\thttps://example.test/a_(b)'))
      assert.ok(result.includes('image\talt\thttps://example.test/p.png'))
      assert.ok(result.includes('link\tguide\thttps://example.test/docs'))
      assert.ok(result.includes('reference\tunused\thttps://example.test/unused'))
      assert.ok(!result.includes('https://example.test/code'))
    },
  )
  await check(
    'palette harmonies produce the expected complementary and triadic colors',
    async () => {
      assert.deepEqual(
        await colors({ color: '#ff0000', mode: 'harmony', harmony: 'complementary' }),
        ['#ff0000', '#00ffff'],
      )
      assert.deepEqual(await colors({ color: '#ff0000', mode: 'harmony', harmony: 'triadic' }), [
        '#ff0000',
        '#00ff00',
        '#0000ff',
      ])
    },
  )
  await check(
    'shade and tint scales preserve the base and reach their black/white endpoints',
    async () => {
      const shades = await colors({ color: '#804020', mode: 'shades', count: '5' }),
        tints = await colors({ color: '#804020', mode: 'tints', count: '5' })
      assert.equal(shades.length, 5)
      assert.equal(shades[0], '#804020')
      assert.equal(shades.at(-1), '#000000')
      assert.equal(tints[0], '#804020')
      assert.equal(tints.at(-1), '#ffffff')
      for (let n = 1; n < shades.length; n++)
        assert.ok(parseInt(shades[n]!.slice(1), 16) < parseInt(shades[n - 1]!.slice(1), 16))
    },
  )
  await check(
    'full palette scales export the requested number of parseable CSS tokens',
    async () => {
      const result = await runDesign(
        'palette-generator',
        input('palette-generator', '', { mode: 'scale', count: '12' }),
      )
      assert.equal(result.text!.match(/--palette-/g)?.length, 12)
      assert.ok(minify(`:root { ${result.text} }`).css)
    },
  )
  await check(
    'palette counts and unsupported modes cannot silently produce misleading output',
    async () => {
      await assert.rejects(() => colors({ count: '2.5' }), /2–24/)
      await assert.rejects(() => colors({ mode: 'unknown' }), /supported palette/)
    },
  )
  await check(
    'multiple text shadows export valid CSS without box-shadow spread components',
    async () => {
      const result = await runDesign(
        'text-shadow-generator',
        input('text-shadow-generator', '<script>text</script>', {
          layers:
            '[{"x":1,"y":2,"blur":3,"color":"#123456","opacity":0.5},{"x":-1,"y":0,"blur":0}]',
        }),
      )
      assert.ok(minify(`.text { ${result.text} }`).css)
      assert.match(result.text!, /1px 2px 3px rgba\(18,52,86, 0.5\)/)
      assert.ok(result.html!.includes('&lt;script&gt;'))
      await assert.rejects(
        () =>
          runDesign(
            'text-shadow-generator',
            input('text-shadow-generator', '', { layers: '[{"inset":true}]' }),
          ),
        /do not support/,
      )
    },
  )
  await check('3D and neo-brutal text presets produce distinct editable depth output', async () => {
    const a = await runDesign(
      'text-shadow-generator',
      input('text-shadow-generator', '', { preset: '3d', depth: '6' }),
    )
    const b = await runDesign(
      'text-shadow-generator',
      input('text-shadow-generator', '', { preset: 'neo-brutal' }),
    )
    assert.match(a.text!, /6px 6px 0/)
    assert.notEqual(a.text, b.text)
    assert.ok(minify(`.text { ${a.text} }`).css)
    assert.ok(minify(`.text { ${b.text} }`).css)
  })
  await check(
    'neumorphism surfaces have distinct gradients or inset geometry with valid CSS',
    async () => {
      const values: string[] = []
      for (const surface of ['flat', 'concave', 'convex', 'pressed']) {
        const result = await runDesign(
          'neumorphism-generator',
          input('neumorphism-generator', '', { surface }),
        )
        assert.ok(minify(`.surface { ${result.text} }`).css)
        values.push(result.text!)
      }
      assert.equal(new Set(values).size, 4)
      assert.ok(values[3]!.includes('inset '))
      assert.ok(!values[0]!.includes('linear-gradient'))
    },
  )
  await check('changing the light source reverses the neumorphic shadow direction', async () => {
    const result = await runDesign(
      'neumorphism-generator',
      input('neumorphism-generator', '', { light: 'bottom-right', distance: '10' }),
    )
    assert.match(result.text!, /box-shadow: -10px -10px/)
  })
  await check(
    'all button variants export valid hover/focus CSS and escaped preview labels',
    async () => {
      const values: string[] = []
      for (const variant of ['solid', 'outline', 'soft', 'neo-brutal']) {
        const result = await runDesign(
          'css-button-generator',
          input('css-button-generator', '<img src=x onerror=alert(1)>', {
            variant,
            size: '18',
            paddingX: '30',
          }),
        )
        assert.ok(minify(result.text!).css)
        assert.match(result.text!, /\.button:hover/)
        assert.match(result.text!, /focus-visible/)
        assert.match(result.text!, /border-radius: 18px/)
        assert.match(result.text!, /padding: 12px 30px/)
        assert.ok(result.html!.includes('&lt;img'))
        values.push(result.text!)
      }
      assert.equal(new Set(values).size, 4)
    },
  )
  await check(
    'font pairing exports the selected families, sizes and escaped specimen',
    async () => {
      const result = await runDesign(
        'font-pairing',
        input('font-pairing', '<h1>Sample</h1>', {
          headingFont: 'Courier New',
          bodyFont: 'Georgia',
          headingSize: '48',
          bodySize: '20',
          lineHeight: '1.5',
        }),
      )
      assert.ok(minify(result.text!).css)
      assert.ok(result.text!.includes('"Courier New", monospace'))
      assert.ok(result.text!.includes('line-height: 1.5'))
      assert.ok(result.html!.includes('&lt;h1&gt;'))
      await assert.rejects(
        () =>
          runDesign(
            'font-pairing',
            input('font-pairing', '', { headingFont: 'Arial; color: red' }),
          ),
        /supported system font/,
      )
    },
  )
  console.log(`\n${checks} text metrics, Markdown and design scenarios passed`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
