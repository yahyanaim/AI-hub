// Real-browser checks for OCR Studio (Chrome via playwright-core).
//   OCR_BASE_URL=http://localhost:3000 OCR_MODELS_DIR=/path/to/ketab-ocr-models OCR_FIXTURES=/path/to/fixtures \
//   CHROME_PATH=/usr/bin/google-chrome node scripts/ocr-studio-browser-tests.mjs
// OCR_MODELS_DIR holds the pinned Hugging Face files (models/v9.onnx, book/lines.onnx, ...). When it is set, requests to
// huggingface.co are answered from those files, so the app's own download, SHA-256 check and caching code runs
// unchanged (for machines without access to huggingface.co). Without it the browser downloads from the Hub.
// OCR_EXPECT (optional) is a JSON file { "<fixture>": ["line text", ...] } with the Python reference lines.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

const BASE = process.env.OCR_BASE_URL || 'http://localhost:3000'
const MODELS = process.env.OCR_MODELS_DIR
const FIXTURES = process.env.OCR_FIXTURES
const OUT = process.env.OCR_SCREENSHOTS || ''
const EXPECT = process.env.OCR_EXPECT ? JSON.parse(fs.readFileSync(process.env.OCR_EXPECT, 'utf8')) : {}
if (!FIXTURES) throw Error('Set OCR_FIXTURES to a folder with test documents')

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => {
  const t = Date.now()
  try { await fn(); results.push([name, 'pass', Date.now() - t]); console.log('✓', name) }
  catch (e) { results.push([name, 'FAIL', Date.now() - t, e.message]); console.log('✗', name, '\n ', e.message.split('\n').slice(0, 6).join('\n  ')) }
}

async function newPage({ mobile = false, dark = false } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, colorScheme: dark ? 'dark' : 'light',
  })
  const uploads = []
  if (MODELS) {
    await context.route(/^https:\/\/huggingface\.co\/iw4p\/ketab-ocr\/resolve\/[0-9a-f]{40}\/(.+)$/, async (route) => {
      const rel = new URL(route.request().url()).pathname.split('/resolve/')[1].split('/').slice(1).join('/')
      const file = path.join(MODELS, rel)
      if (!fs.existsSync(file)) return route.fulfill({ status: 404 })
      await route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': 'application/octet-stream', 'access-control-allow-origin': '*' } })
    })
  }
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.origin !== new URL(BASE).origin && r.method() !== 'GET') uploads.push(`${r.method()} ${u.origin}`)
    if (r.postData() && r.postData().length > 10000) uploads.push(`large POST to ${u.origin}`)
  })
  if (dark) await page.addInitScript(() => { try { localStorage.setItem('ai-hunt-theme', 'dark') } catch {} })
  await page.goto(BASE + '/kits/pdf/ocr-studio', { waitUntil: 'domcontentloaded', timeout: 180_000 })
  await page.getByText('Drop a scanned PDF or a page image').waitFor({ timeout: 180_000 })
  return { page, context, errors, uploads }
}

async function openFile(page, file) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Drop a scanned PDF or a page image' }).click()
  await (await chooser).setFiles(path.join(FIXTURES, file))
  await page.locator('canvas').first().waitFor({ timeout: 60_000 })
}

async function extract(page, timeout = 300_000) {
  await page.locator('section[aria-label="Extracted text"]').getByRole('button', { name: /^(Extract page|Re-read page)/ }).first().click().catch(async () => {
    await page.getByRole('button', { name: /^Extract page/ }).first().click()
  })
  await page.waitForFunction(() => document.querySelectorAll('[id^="ocr-line-"]').length > 0 || /No text lines/.test(document.body.innerText), null, { timeout })
}

const lineTexts = (page) => page.$$eval('[id^="ocr-line-"] textarea', (els) => els.map((e) => e.value))

await check('desktop: open PNG, download models, OCR matches Python reference', async () => {
  const { page, context, errors, uploads } = await newPage()
  await openFile(page, 'Irshad_NH_000005.png')
  const t = Date.now()
  await page.getByRole('button', { name: /^Extract page/ }).first().click()
  await page.waitForFunction(() => document.querySelectorAll('[id^="ocr-line-"]').length > 0, null, { timeout: 300_000 })
  const ms = Date.now() - t
  const lines = await lineTexts(page)
  assert.ok(lines.length >= 20, `expected 20+ lines, got ${lines.length}`)
  const expected = EXPECT['Irshad_NH_000005.png']
  if (expected) assert.deepEqual([...lines].sort(), [...expected].sort(), 'browser lines differ from the Python reference')
  const boxes = await page.locator('[id^="ocr-box-"]').count()
  assert.equal(boxes, lines.length)
  // synchronised selection: box -> line
  await page.locator('#ocr-box-3').click()
  assert.equal(await page.locator('#ocr-line-3').getAttribute('data-selected'), 'true')
  // stats are shown from the result
  const stats = await page.locator('dl[aria-label="Page statistics"]').innerText()
  assert.match(stats, /Lines\s+\d+/)
  assert.match(stats, /Model confidence\s+\d+\.\d%/)
  if (OUT) await page.screenshot({ path: path.join(OUT, 'desktop-light.png') })
  assert.deepEqual(uploads, [], 'no document may be uploaded')
  assert.deepEqual(errors.filter((e) => !/Download the React DevTools|favicon|ERR_TUNNEL_CONNECTION_FAILED|_vercel\/|Failed to load resource.*(404|google)/i.test(e)), [])
  console.log(`   first page incl. model download: ${(ms / 1000).toFixed(1)} s, ${lines.length} lines`)
  // exports
  for (const [label, ext] of [['TXT', '.txt'], ['MD', '.md'], ['JSON', '.json'], ['HTML', '.html'], ['DOCX', '.docx'], ['EPUB', '.epub'], ['Searchable PDF', '-searchable.pdf']]) {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: label, exact: true }).click()
    const d = await download
    assert.ok(d.suggestedFilename().endsWith(ext), d.suggestedFilename())
    if (OUT) await d.saveAs(path.join(OUT, 'export-' + d.suggestedFilename()))
  }
  // edit a line: the edit is kept
  const first = page.locator('[id^="ocr-line-"] textarea').first()
  await first.fill('سطر مصحح')
  assert.equal(await first.inputValue(), 'سطر مصحح')
  // offline: the page, runtime and models come from the local caches
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration('/kits/pdf/ocr-studio'))?.active, null, { timeout: 30_000 })
  await page.waitForTimeout(4000) // let the service worker finish precaching
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByText('Drop a scanned PDF or a page image').waitFor({ timeout: 60_000 })
  await openFile(page, 'Irshad_NH_000012.png')
  await page.getByRole('button', { name: /^Extract page/ }).first().click()
  await page.waitForFunction(() => document.querySelectorAll('[id^="ocr-line-"]').length > 0, null, { timeout: 300_000 })
  console.log(`   offline run: ${(await lineTexts(page)).length} lines`)
  await context.close()
})

await check('scanned PDF: two pages, page range, cancel, results kept across pages', async () => {
  const { page, context } = await newPage()
  await openFile(page, 'irshad-scan.pdf')
  await page.getByLabel(/Pages to extract/).fill('1-2')
  await page.getByRole('button', { name: 'Extract pages' }).click()
  await page.waitForFunction(() => /2 pages done in/.test(document.body.innerText), null, { timeout: 400_000 })
  const p1 = await lineTexts(page)
  await page.getByRole('button', { name: 'Next page' }).click()
  await page.waitForFunction(() => document.querySelectorAll('[id^="ocr-line-"]').length > 0, null, { timeout: 30_000 })
  const p2 = await lineTexts(page)
  assert.ok(p1.length > 10 && p2.length > 10 && p1[0] !== p2[0])
  await page.getByRole('button', { name: 'Previous page' }).click()
  assert.deepEqual(await lineTexts(page), p1, 'page 1 results must be kept')
  // cancel: start a long run and stop it
  await page.getByRole('button', { name: /^All 2/ }).click()
  await page.getByRole('button', { name: 'Stop' }).first().click()
  await page.getByText(/Stopped\. Pages already read are kept\./).first().waitFor({ timeout: 20_000 })
  assert.deepEqual(await lineTexts(page), p1)
  await context.close()
})

await check('mobile layout: tabs, no horizontal overflow, dark mode', async () => {
  const { page, context } = await newPage({ mobile: true, dark: true })
  await openFile(page, 'Irshad_NH_000012.png')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`)
  await page.getByRole('button', { name: /^Extract page/ }).first().click()
  await page.waitForFunction(() => document.querySelectorAll('[id^="ocr-line-"]').length > 0, null, { timeout: 300_000 })
  assert.equal(await page.getByRole('tab', { name: /Extracted text/ }).getAttribute('aria-selected'), 'true')
  if (OUT) await page.screenshot({ path: path.join(OUT, 'mobile-dark-text.png') })
  await page.getByRole('tab', { name: 'Document' }).click()
  if (OUT) await page.screenshot({ path: path.join(OUT, 'mobile-dark-document.png') })
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow2 <= 1, `horizontal overflow after OCR ${overflow2}px`)
  await context.close()
})

await check('rejects a file that is not what its name says', async () => {
  const { page, context } = await newPage()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Drop a scanned PDF or a page image' }).click()
  await (await chooser).setFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<script>alert(1)</script>') })
  await page.getByText(/not a valid PDF, PNG, JPEG or WebP/).waitFor({ timeout: 10_000 })
  await context.close()
})

await browser.close()
const failed = results.filter((r) => r[1] !== 'pass')
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`)
if (failed.length) process.exit(1)
