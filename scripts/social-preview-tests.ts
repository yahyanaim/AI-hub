import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { SITE_HERO_IMAGE, SITE_URL, buildItemOgImage } from '../lib/site'
import { loadLogoCandidates, logoDataUri, logoFallbackUrls } from '../lib/server/og-logo'
import sources from '../public/logos/catalog/sources.json'

async function main() {
  const png = await readFile('public/logos/catalog/sharp.png')
  assert(logoDataUri(png)?.startsWith('data:image/png;base64,'))

  // Favicon URLs and MIME headers need not identify the actual encoding.
  const ico = Buffer.alloc(22 + png.length)
  ico.writeUInt16LE(1, 2)
  ico.writeUInt16LE(1, 4)
  ico.writeUInt32LE(png.length, 14)
  ico.writeUInt32LE(22, 18)
  png.copy(ico, 22)
  assert.equal(logoDataUri(ico), logoDataUri(png), 'Use embedded PNG frame from ICO')
  ico.writeUInt32LE(0xffffffff, 18)
  assert.equal(logoDataUri(ico), null, 'Reject invalid ICO frame offsets')
  assert.equal(logoDataUri(Buffer.alloc(20)), null)
  assert.equal(logoDataUri(Buffer.alloc(1_500_001)), null)
  assert.equal(logoDataUri(Buffer.from('<!doctype html><html><svg viewBox="0 0 1 1"></svg></html>')), null)
  assert.equal(logoDataUri(Buffer.from('RIFFxxxxxxxxWEBPxxxxxxxxxxxxxxxxxxxx')), null)
  assert(logoDataUri(Buffer.from('<?xml version="1.0"?><!-- logo --><svg viewBox="0 0 10 10"></svg>'))?.startsWith('data:image/svg+xml;'))

  assert.deepEqual(
    logoFallbackUrls('https://icons.duckduckgo.com/ip3/sharp.pixelplumbing.com.ico', 'https://github.com/lovell/sharp'),
    ['https://www.google.com/s2/favicons?domain=sharp.pixelplumbing.com&sz=256'],
    'Do not replace a project logo with the generic GitHub icon'
  )
  assert.deepEqual(logoFallbackUrls('', 'javascript:alert(1)'), [])
  assert.equal(SITE_HERO_IMAGE, `${SITE_URL}/og-hero-v2.png`)
  for (const kind of ['tool', 'devtool', 'edittool', 'course', 'offer'] as const) {
    const image = buildItemOgImage(kind, 'an item & more')
    const url = new URL(image.url)
    assert.equal(url.searchParams.get('slug'), 'an item & more')
    assert.equal(url.searchParams.get('type'), kind)
    assert.equal(url.searchParams.get('v'), '2', 'Refresh the old social card cache')
    assert.equal(image.width, 1200)
    assert.equal(image.height, 630)
  }

  const originalFetch = globalThis.fetch
  let fetches = 0
  globalThis.fetch = async () => { fetches++; throw new Error('No external network in tests') }
  try {
    for (const asset of sources.assets) {
      const candidates = loadLogoCandidates(`/logos/catalog/${asset.file}`)
      const first = await candidates.next()
      assert(!first.done && first.value.startsWith('data:image/png;base64,'), asset.file)
      await candidates.return(undefined)
    }
    assert.equal(fetches, 0, 'Repaired icons must render without an external dependency')
    for (const invalid of ['/../package.json', '//example.com/logo.png', '/missing-logo.png']) {
      assert.equal((await loadLogoCandidates(invalid).next()).done, true, invalid)
    }
  } finally {
    globalThis.fetch = originalFetch
  }
  console.log(`PASS: social preview URLs, ICO/SVG handling, invalid-image guards, and ${sources.assets.length} local logos`)
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
