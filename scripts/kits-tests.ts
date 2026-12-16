import assert from 'node:assert/strict'
import { KITS, KIT_CATEGORIES, kitHref } from '../lib/kits/catalog'
import { workspaceFields } from '../lib/kits/workspace-config'
import {
  KIT_SIDEBAR_STARTERS,
  workbenchAction,
  workbenchControls,
  workbenchProfile,
} from '../lib/kits/workbench'
import { TEXT_SLUGS, runText } from '../lib/kits/engines/text'
import { DATA_SLUGS, runData } from '../lib/kits/engines/data'
import { CALCULATOR_SLUGS, runCalculator, evaluateMath } from '../lib/kits/engines/calculator'
import { DEVELOPER_SLUGS, runDeveloper } from '../lib/kits/engines/developer'
import { SECURITY_SLUGS, runSecurity } from '../lib/kits/engines/security'
import { IMAGE_SLUGS } from '../lib/kits/engines/image'
import { PDF_SLUGS, pageIndices, runPDF } from '../lib/kits/engines/pdf'
import { DESIGN_SLUGS } from '../lib/kits/engines/design'
import { FILE_SLUGS, runFiles } from '../lib/kits/engines/files'
import { MEDIA_SLUGS, runMedia } from '../lib/kits/engines/media'
import { DOCUMENT_SLUGS, runDocument } from '../lib/kits/engines/document'
import type { KitEngine, KitInput, KitResult } from '../lib/kits/types'
import {
  handOffKitFiles,
  takeKitFiles,
  suggestedFileKits,
  validateKitFiles,
} from '../lib/kits/file-handoff'

const support: Record<KitEngine, string[]> = {
  text: TEXT_SLUGS,
  developer: DEVELOPER_SLUGS,
  data: DATA_SLUGS,
  calculator: CALCULATOR_SLUGS,
  security: SECURITY_SLUGS,
  image: IMAGE_SLUGS,
  pdf: PDF_SLUGS,
  design: DESIGN_SLUGS,
  files: FILE_SLUGS,
  media: MEDIA_SLUGS,
  document: DOCUMENT_SLUGS,
  recorder: ['screen-recorder', 'webcam-recorder', 'voice-recorder', 'webcam-photo', 'meeting-studio'],
  clock: ['stopwatch', 'timer', 'pomodoro-timer', 'countdown-timer', 'world-clock'],
}
const input = (
  slug: string,
  text = '',
  options: Record<string, string> = {},
  secondary = '',
  files: File[] = [],
): KitInput => ({
  text,
  secondary,
  files,
  options: {
    ...Object.fromEntries(
      workspaceFields(KITS.find((k) => k.slug === slug)!).map((f) => [f.key, f.value]),
    ),
    ...options,
  },
})
const parsed = (result: KitResult) => JSON.parse(result.text || 'null')
let checks = 0
const check = (condition: unknown, message: string) => {
  assert.ok(condition, message)
  checks++
}

async function main() {
  // Browser bundle checks XHR capability at import time; these tests never make network requests.
  Object.defineProperty(globalThis, 'XMLHttpRequest', {
    configurable: true,
    value: class {
      withCredentials = true
      open() {}
    },
  })
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: new URL('https://kits-tests.invalid/'),
  })
  check(KITS.length === 563, 'Verified 563-tool inventory')
  check(new Set(KITS.map((k) => k.slug)).size === KITS.length, 'Unique slugs')
  check(new Set(KITS.map(kitHref)).size === KITS.length, 'Unique URLs')
  for (const kit of KITS) {
    const fields = workspaceFields(kit)
    const groups = workbenchControls(kit, fields)
    assert.deepEqual(
      groups.flatMap((group) => group.fields.map((field) => field.key)).sort(),
      fields.map((field) => field.key).sort(),
      kit.slug + ' retains all controls in its workspace',
    )
    checks++
    check(!!workbenchProfile(kit), kit.slug + ' opens in a supported workbench')
  }
  for (const [category, slugs] of Object.entries(KIT_SIDEBAR_STARTERS)) {
    for (const slug of slugs)
      check(
        KITS.some((kit) => kit.slug === slug && kit.category === category),
        'Sidebar shortcut resolves: ' + slug,
      )
  }
  check(
    workbenchAction(KITS.find((kit) => kit.slug === 'photo-editor')!) === 'Apply changes',
    'Photo editor is not misclassified as a converter',
  )
  check(
    workbenchAction(KITS.find((kit) => kit.slug === 'jpg-to-png')!) === 'Convert',
    'Image conversions retain their conversion action',
  )
  // The dashboard must preserve the actual file across navigation, without storing or uploading it.
  const handoffFile = new File(['name,value\nAmina,3'], 'fixture.CSV')
  handOffKitFiles('csv-studio', [handoffFile])
  check(takeKitFiles('photo-editor').length === 0, 'Unrelated workspaces cannot take pending files')
  check(
    takeKitFiles('csv-studio')[0] === handoffFile,
    'Navigation retains the original file object',
  )
  check(takeKitFiles('csv-studio').length === 0, 'Pending files are consumed once')
  check(
    suggestedFileKits([handoffFile])[0] === 'csv-studio',
    'Uppercase extensions work without a MIME type',
  )
  check(
    suggestedFileKits([new File(['PK'], 'pitch.pptx')])[0] === 'presentation-editor',
    'PPTX files suggest presentation-editor first',
  )
  const originalNow = Date.now
  try {
    handOffKitFiles('csv-studio', [handoffFile])
    Date.now = () => originalNow() + 61000
    check(takeKitFiles('csv-studio').length === 0, 'Abandoned file handoffs expire')
  } finally {
    Date.now = originalNow
  }
  check(!!validateKitFiles([]), 'Empty file selections are rejected')
  check(
    !!validateKitFiles(Array(101).fill(handoffFile)),
    'Dashboard enforces the workspace file count limit',
  )
  check(
    !!validateKitFiles([{ size: 129 * 1024 * 1024 } as File]),
    'Dashboard enforces the workspace size limit',
  )
  for (const [name, type] of [
    ['image.png', 'image/png'],
    ['document.pdf', 'application/pdf'],
    ['sound.wav', 'audio/wav'],
    ['clip.mp4', 'video/mp4'],
    ['data.json', 'application/json'],
    ['archive.zip', 'application/zip'],
    ['unknown.bin', ''],
  ]) {
    for (const slug of suggestedFileKits([{ name: name!, type: type! }])) {
      check(
        KITS.some((kit) => kit.slug === slug),
        `File suggestion ${slug} has a canonical workspace`,
      )
    }
  }
  for (const kit of KITS) {
    check(support[kit.engine]?.includes(kit.slug), `${kit.slug} has a processor`)
    check(
      KIT_CATEGORIES.some((c) => c.slug === kit.category),
      `${kit.slug} has a category`,
    )
    check(
      new Set(workspaceFields(kit).map((f) => f.key)).size === workspaceFields(kit).length,
      `${kit.slug} has unique settings`,
    )
  }
  assert.equal(evaluateMath('sqrt(144) + 2^3 * 2'), 28)
  checks++
  assert.equal(evaluateMath('2^3^2'), 512)
  checks++
  assert.equal(evaluateMath('-2^2'), -4)
  checks++
  assert.throws(() => evaluateMath('globalThis.process.exit()'))
  checks++
  assert.throws(() => evaluateMath('1/0'))
  checks++
  assert.equal(
    (await runText('word-counter', input('word-counter', 'مرحبا بالعالم hello world'))).text,
    '4 words',
  )
  checks++
  assert.equal(
    (await runText('camel-case', input('camel-case', 'Hello AI Hub'))).text,
    'helloAiHub',
  )
  checks++
  assert.equal(
    (await runText('remove-duplicate-lines', input('remove-duplicate-lines', 'a\nb\na'))).text,
    'a\nb',
  )
  checks++
  assert.equal(
    (
      await runText(
        'find-replace',
        input('find-replace', 'a.b aXb', { find: 'a.b', replace: 'OK', caseSensitive: 'false' }),
      )
    ).text,
    'OK aXb',
  )
  checks++
  for (const slug of TEXT_SLUGS.filter((s) => s !== 'latex-editor')) {
    const result = await runText(
      slug,
      input(
        slug,
        '# Hello\nOne two three.\nOne two three.\nhttps://example.com',
        { find: 'One', replace: 'Two' },
        'Other text',
      ),
    )
    check(result.text !== undefined || result.markdown !== undefined, slug + ' processes text')
  }
  assert.equal(
    (await runDeveloper('base64', input('base64', 'مرحبا 👋'))).text,
    '2YXYsdit2KjYpyDwn5GL',
  )
  checks++
  assert.equal(
    (await runDeveloper('base64-decode', input('base64-decode', '2YXYsdit2KjYpyDwn5GL'))).text,
    'مرحبا 👋',
  )
  checks++
  assert.equal(
    (await runDeveloper('hash-generator', input('hash-generator', 'abc'))).text,
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  checks++
  const jwt = await runDeveloper(
    'jwt-generator',
    input('jwt-generator', '{"sub":"123"}', { secret: 'test-secret' }),
  )
  assert.equal(
    parsed(
      await runDeveloper('jwt-decoder', input('jwt-decoder', jwt.text, { secret: 'test-secret' })),
    ).signatureVerified,
    true,
  )
  checks++
  const base64URL = (text: string) => Buffer.from(text).toString('base64url')
  const rawJWT = `${base64URL('{ "alg": "HS256", "typ": "JWT" }')}.${base64URL('{ "sub": "123", "name": "test" }')}`
  const signingKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('test-secret'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const rawSignature = Buffer.from(
    await crypto.subtle.sign('HMAC', signingKey, new TextEncoder().encode(rawJWT)),
  ).toString('base64url')
  assert.equal(
    parsed(
      await runDeveloper(
        'jwt-decoder',
        input('jwt-decoder', `${rawJWT}.${rawSignature}`, { secret: 'test-secret' }),
      ),
    ).signatureVerified,
    true,
  )
  checks++
  assert.equal(
    parsed(
      await runDeveloper(
        'jwt-decoder',
        input('jwt-decoder', `${rawJWT}.${rawSignature}`, { secret: 'wrong-secret' }),
      ),
    ).signatureVerified,
    false,
  )
  checks++
  await assert.rejects(() =>
    runDeveloper(
      'jwt-decoder',
      input('jwt-decoder', `${base64URL('{"alg":"none"}')}.${base64URL('{}')}.`, {
        secret: 'test-secret',
      }),
    ),
  )
  checks++
  const subnet = parsed(
    await runDeveloper('subnet-calculator', input('subnet-calculator', '192.168.1.42/24')),
  )
  assert.equal(subnet.CIDR, '192.168.1.0/24')
  assert.equal(subnet.end, '192.168.1.255')
  checks += 2
  const devSamples: Record<string, string> = {
    'css-formatter': 'a{color:red}',
    'css-minifier': 'a { color: red; }',
    'html-formatter': '<p>Hello</p>',
    'html-minifier': '<div> Hello </div>',
    'xml-formatter': '<root><x>1</x></root>',
    'xml-validator': '<root/>',
    'yaml-formatter': 'name: test',
    'url-parser': 'https://example.com/a?q=b',
    'url-cleaner': 'https://example.com/?utm_source=test&a=b',
    'utm-cleaner': 'https://example.com/?utm_source=test&a=b',
    'utm-builder': 'https://example.com',
    'github-url-parser': 'https://github.com/yahyanaim/AI-hub',
    'query-string-builder': '{"a":"b c"}',
    'query-string-parser': 'a=b&a=c',
    'hex-decoder': '6869',
    'jwt-generator': '{"sub":"123"}',
    'jwt-decoder': jwt.text!,
    'semver-parser': '1.2.3-beta.1',
    'semver-calculator': '1.2.3',
    'subnet-calculator': '192.168.1.1/24',
    'cidr-splitter': '192.168.1.0/24',
    'ipv6-calculator': '2001:db8::1/64',
    'ip-range-to-cidr': '192.168.1.0',
    'ip-converter': '192.168.1.1',
    'chmod-calculator': '755',
    'timestamp-converter': '1735689600',
    'base64-decode': 'aGk=',
    'cron-helper': '*/5 * * * *',
    'curl-converter': 'curl https://example.com',
    'curl-generator': 'https://example.com',
    'fetch-generator': 'https://example.com',
    'axios-generator': 'https://example.com',
    'httpie-generator': 'https://example.com',
  }
  const browserOnly = ['http-client', 'browser-info', 'user-agent', 'keyboard-tester']
  for (const slug of DEVELOPER_SLUGS.filter((s) => !browserOnly.includes(s))) {
    const result = await runDeveloper(
      slug,
      input(
        slug,
        devSamples[slug] || 'Hello world',
        { secret: 'test-secret' },
        slug === 'ip-range-to-cidr' ? '192.168.1.255' : 'Other',
      ),
    )
    check(result.text !== undefined || result.files || result.html, slug + ' has output')
  }
  assert.deepEqual(
    parsed(await runData('csv-to-json', input('csv-to-json', 'name,note\n"A, B","a ""quote"""'))),
    [{ name: 'A, B', note: 'a "quote"' }],
  )
  checks++
  assert.equal(({} as { polluted?: boolean }).polluted, undefined)
  await assert.rejects(() =>
    runData('json-unflatten', input('json-unflatten', '{"__proto__.polluted":true}')),
  )
  checks++
  for (const slug of DATA_SLUGS) {
    let text =
      slug.includes('csv') && !slug.startsWith('json-')
        ? 'name,value\nAmina,10\nOmar,20'
        : '{"name":"test","value":12}'
    if (slug.startsWith('mock-')) text = '{"id":1,"name":"name","email":"email"}'
    if (['json-to-csv', 'json-to-sql', 'sql-insert-generator'].includes(slug))
      text = '[{"name":"test","value":12}]'
    if (slug === 'json-unescape') text = '\\"hello\\"'
    if (slug === 'tsv-to-csv') text = 'name\tvalue\nAmina\t10'
    if (slug === 'json-path') text = '{"value":12}'
    const result = await runData(
      slug,
      input(
        slug,
        text,
        { column: slug === 'json-path' ? '$.value' : 'value', secondColumn: 'name' },
        '{"name":"changed"}',
      ),
    )
    check(result.text !== undefined || result.files, slug + ' processes structured data')
  }
  for (const slug of CALCULATOR_SLUGS) {
    const text = slug.includes('scientific')
      ? 'sqrt(144) + 2^3'
      : slug === 'random-picker'
        ? 'A\nB'
        : '10,20,30'
    const result = await runCalculator(slug, input(slug, text, {}, '1,2,3'))
    check(
      result.text && !/NaN|Infinity|undefined/.test(result.text),
      slug + ' returns valid numeric output',
    )
  }
  const emi = parsed(
    await runCalculator(
      'loan-calculator',
      input('loan-calculator', '', { value: '1200', rate: '0', years: '1' }),
    ),
  )
  assert.equal(emi.monthlyPayment, 100)
  checks++
  const cipher = await runSecurity(
    'encrypt-text',
    input('encrypt-text', 'Private مرحبا', { password: 'test-password' }),
  )
  assert.equal(
    (
      await runSecurity(
        'decrypt-text',
        input('decrypt-text', cipher.text, { password: 'test-password' }),
      )
    ).text,
    'Private مرحبا',
  )
  checks++
  await assert.rejects(() =>
    runSecurity('decrypt-text', input('decrypt-text', cipher.text, { password: 'wrong-password' })),
  )
  checks++
  const password = await runSecurity('password-generator', input('password-generator'))
  check(
    /[a-z]/.test(password.text!) &&
      /[A-Z]/.test(password.text!) &&
      /\d/.test(password.text!) &&
      /[^\da-z]/i.test(password.text!),
    'Password includes requested groups',
  )
  const file = new File(['hello'], 'hello.txt', { type: 'text/plain' })
  const archive = await runFiles('zip-create', input('zip-create', '', {}, '', [file, file]))
  const unzipped = await runFiles(
    'zip-tool',
    input('zip-tool', '', {}, '', [new File([archive.files![0]!.blob], 'test.zip')]),
  )
  assert.equal(unzipped.files!.length, 2)
  assert.equal(await unzipped.files![0]!.blob.text(), 'hello')
  checks += 2
  const { PDFDocument, StandardFonts } = await import('pdf-lib'),
    doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica)
  for (let n = 1; n <= 3; n++)
    doc.addPage([400, 600]).drawText(`Page ${n}`, { x: 50, y: 500, font })
  const pdf = new File([await doc.save()], 'test.pdf', { type: 'application/pdf' })
  assert.deepEqual(pageIndices('3,1-2', 3), [2, 0, 1])
  assert.throws(() => pageIndices('0,5', 3))
  checks += 2
  const split = await runPDF('pdf-split', input('pdf-split', '', {}, '', [pdf]))
  assert.equal(split.files?.length, 3)
  checks++
  const reordered = await runPDF(
    'pdf-reorder',
    input('pdf-reorder', '', { pages: '3,1' }, '', [pdf]),
  )
  assert.equal(
    (await PDFDocument.load(await reordered.files![0]!.blob.arrayBuffer())).getPageCount(),
    2,
  )
  checks++
  const merged = await runPDF('pdf-merge', input('pdf-merge', '', {}, '', [pdf, pdf]))
  assert.equal(
    (await PDFDocument.load(await merged.files![0]!.blob.arrayBuffer())).getPageCount(),
    6,
  )
  checks++
  const protectedPDF = await runPDF(
    'pdf-protect',
    input('pdf-protect', '', { newPassword: 'test-password' }, '', [pdf]),
  )
  const protectedFile = new File([protectedPDF.files![0]!.blob], 'protected.pdf')
  await assert.rejects(() =>
    runPDF('pdf-unlock', input('pdf-unlock', '', { password: 'incorrect' }, '', [protectedFile])),
  )
  checks++
  const unlocked = await runPDF(
    'pdf-unlock',
    input('pdf-unlock', '', { password: 'test-password' }, '', [protectedFile]),
  )
  assert.equal(
    (await PDFDocument.load(await unlocked.files![0]!.blob.arrayBuffer())).getPageCount(),
    3,
  )
  checks++
  for (const slug of DOCUMENT_SLUGS) {
    const result = await runDocument(slug, input(slug, 'Design | 2 | 50'))
    check(
      (await PDFDocument.load(await result.files![0]!.blob.arrayBuffer())).getPageCount() > 0,
      slug + ' exports a PDF',
    )
  }
  for (const slug of [
    'tone-generator',
    'noise-generator',
    'metronome',
    'frequency-sweep',
    'binaural-beats',
    'dtmf-generator',
  ]) {
    const result = await runMedia(slug, input(slug, '1234', { duration: '.1' }))
    check(
      new TextDecoder().decode((await result.files![0]!.blob.arrayBuffer()).slice(0, 4)) === 'RIFF',
      slug + ' creates WAV audio',
    )
  }
  console.log(`Kits: ${KITS.length} entries mapped; ${checks} checks passed.`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
