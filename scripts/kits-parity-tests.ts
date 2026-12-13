import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { KITS } from '../lib/kits/catalog'
import { workspaceFields, updateKitOption } from '../lib/kits/workspace-config'
import { runCalculator } from '../lib/kits/engines/calculator'
import { runText } from '../lib/kits/engines/text'
import { runDeveloper, uuidV7 } from '../lib/kits/engines/developer'
import { runDesign } from '../lib/kits/engines/design'
import { runMedia } from '../lib/kits/engines/media'
import ledger from '../docs/kits-parity.json'
import type { KitInput, KitResult } from '../lib/kits/types'

let checks = 0
const check = (condition: unknown, message: string) => {
  assert.ok(condition, message)
  checks++
}
const near = (actual: number, expected: number, message: string, tolerance = 1e-8) =>
  check(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `${message}: ${actual} vs ${expected}`,
  )
const input = (
  slug: string,
  text = '',
  options: Record<string, string> = {},
  files: File[] = [],
): KitInput => {
  const kit = KITS.find((item) => item.slug === slug)!
  return {
    text,
    secondary: '',
    files,
    options: {
      ...Object.fromEntries(workspaceFields(kit, options).map((field) => [field.key, field.value])),
      ...options,
    },
  }
}
const object = (result: KitResult) => JSON.parse(result.text!) as Record<string, number>

async function calculatorChecks() {
  const convert = async (options: Record<string, string>) =>
    object(await runCalculator('unit-converter', input('unit-converter', '', options))).result!
  for (const [family, from, to, value, expected] of [
    ['length', 'miles', 'km', 1, 1.609344],
    ['mass', 'kg', 'pounds', 1, 2.2046226218488],
    ['temperature', 'Fahrenheit', 'Celsius', 32, 0],
    ['temperature', 'Kelvin', 'Fahrenheit', 0, -459.67],
    ['data', 'MiB', 'bytes', 1, 1048576],
    ['speed', 'km/h', 'mph', 100, 62.1371192237],
    ['area', 'acres', 'm²', 1, 4046.8564224],
    ['volume', 'US gallons', 'liters', 1, 3.785411784],
  ] as const) {
    const converted = await convert({ family, from, to, value: String(value) })
    near(converted, expected, `${family} conversion`)
    near(
      await convert({ family, from: to, to: from, value: String(converted) }),
      value,
      `${family} round trip`,
    )
  }
  await assert.rejects(
    () => convert({ family: 'temperature', from: 'Kelvin', to: 'Celsius', value: '-0.01' }),
    /absolute zero/,
  )
  checks++
  await assert.rejects(
    () => convert({ family: 'mass', from: 'm', to: 'kg', value: '1' }),
    /mass units/,
  )
  checks++
  const kit = KITS.find((item) => item.slug === 'unit-converter')!,
    changed = updateKitOption(
      kit,
      { family: 'length', from: 'miles', to: 'km', value: '15' },
      'family',
      'mass',
    ),
    fields = workspaceFields(kit, changed)
  check(
    changed.value === '15' && changed.from === 'kg' && changed.to === 'g',
    'changing family resets both unit selectors and preserves the number',
  )
  check(
    fields.find((field) => field.key === 'from')?.choices?.includes('pounds'),
    'mass controls expose mass units',
  )
  check(
    !fields.find((field) => field.key === 'from')?.choices?.includes('miles'),
    'mass controls do not expose length units',
  )
  const markup = object(
    await runCalculator(
      'markup-calculator',
      input('markup-calculator', '', { cost: '80', markup: '25' }),
    ),
  )
  near(markup.sellingPrice!, 100, 'markup calculates selling price from cost and markup')
  near(markup.profit!, 20, 'markup profit')
  near(markup.marginPercent!, 20, 'markup differs from margin')
  near(
    object(
      await runCalculator(
        'profit-margin',
        input('profit-margin', '', { cost: '80', price: '100' }),
      ),
    ).marginPercent!,
    20,
    'profit margin keeps its existing contract',
  )
  near(
    object(
      await runCalculator(
        'markup-calculator',
        input('markup-calculator', '', { cost: '0', markup: '25' }),
      ),
    ).sellingPrice!,
    0,
    'zero cost remains finite',
  )
  await assert.rejects(
    () => runCalculator('markup-calculator', input('markup-calculator', '', { cost: '-1' })),
    /zero or greater/,
  )
  checks++
  for (const [value, step, rounding, expected] of [
    [37, 8, 'nearest', 40],
    [37, 8, 'down', 32],
    [37, 8, 'up', 40],
    [7, 2.5, 'nearest', 7.5],
    [-9, 8, 'nearest', -8],
  ] as const)
    near(
      object(
        await runCalculator(
          'grid-calculator',
          input('grid-calculator', '', { value: String(value), step: String(step), rounding }),
        ),
      ).result!,
      expected,
      'grid snap',
    )
  await assert.rejects(
    () => runCalculator('grid-calculator', input('grid-calculator', '', { step: '0' })),
    /greater than zero/,
  )
  checks++
}

async function textChecks() {
  const curly = '“Hello,” she said. ‘It’s fine.’',
    straight = "\"Hello,\" she said. 'It's fine.'",
    plain = await runText('smart-quotes', input('smart-quotes', curly))
  check(plain.text === straight, 'smart quotes default converts curly punctuation to straight')
  check(
    (await runText('smart-quotes', input('smart-quotes', plain.text, { mode: 'curly' }))).text ===
      curly,
    'smart quotes converts in both directions',
  )
  const original = ' alpha\n  beta\n\n12 monkeys',
    numbered = await runText('line-numbers', input('line-numbers', original, { start: '10' }))
  check(
    numbered.text?.startsWith('10   alpha\n11    beta'),
    'line numbering honors starting number and original indent',
  )
  check(
    (await runText('line-numbers', input('line-numbers', numbered.text, { mode: 'remove' })))
      .text === original,
    'line numbering add/remove round trip preserves content',
  )
  check(
    (
      await runText(
        'line-numbers',
        input('line-numbers', '1. one\n2) two\n3:\tthree', { mode: 'remove' }),
      )
    ).text === 'one\ntwo\nthree',
    'common line number separators are recognized',
  )
  for (const [mode, count] of [
    ['words', 9],
    ['sentences', 7],
    ['paragraphs', 4],
  ] as const) {
    const result = (
      await runText('lorem-ipsum', input('lorem-ipsum', '', { mode, count: String(count) }))
    ).text!
    check(
      (mode === 'words'
        ? result.split(/\s+/)
        : mode === 'sentences'
          ? result.match(/[^.!?]+[.!?]/g)!
          : result.split('\n\n')
      ).length === count,
      `Lorem Ipsum generates the requested ${mode}`,
    )
  }
}

async function developerChecks() {
  for (const version of ['v4', 'v7']) {
    const ids = (
      await runDeveloper(
        'uuid-generator',
        input('uuid-generator', '', { uuidVersion: version, count: '100' }),
      )
    ).text!.split('\n')
    check(
      ids.length === 100 && new Set(ids).size === 100,
      `${version} produces unique requested IDs`,
    )
    check(
      ids.every((id) =>
        new RegExp(
          `^[0-9a-f]{8}-[0-9a-f]{4}-${version.slice(1)}[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`,
        ).test(id),
      ),
      `${version} version and RFC variant bits`,
    )
  }
  const timestamp = 1645557742000,
    id = uuidV7(timestamp)
  check(
    parseInt(id.replace(/-/g, '').slice(0, 12), 16) === timestamp,
    'UUID v7 stores the 48-bit timestamp in network byte order',
  )
  check(
    uuidV7(timestamp).slice(0, 13) < uuidV7(timestamp + 1).slice(0, 13),
    'UUID v7 timestamp prefixes sort by time',
  )
  assert.throws(() => uuidV7(2 ** 48), /timestamp/)
  checks++
  const custom = (
    await runDeveloper(
      'nanoid-generator',
      input('nanoid-generator', '', { count: '20', length: '12', alphabet: 'AB🙂🙂' }),
    )
  ).text!.split('\n')
  check(
    custom.length === 20 && custom.every((id) => Array.from(id).length === 12),
    'Nano ID honors custom count and Unicode character length',
  )
  check(
    custom.every((id) => Array.from(id).every((char) => ['A', 'B', '🙂'].includes(char))),
    'Nano ID uses only the custom alphabet',
  )
  await assert.rejects(
    () => runDeveloper('nanoid-generator', input('nanoid-generator', '', { alphabet: '' })),
    /alphabet/,
  )
  checks++
  await assert.rejects(
    () => runDeveloper('uuid-generator', input('uuid-generator', '', { count: '1.5' })),
    /IDs/,
  )
  checks++
  const hmac = await runDeveloper(
    'hash-generator',
    input('hash-generator', 'what do ya want for nothing?', {
      mode: 'hmac',
      secret: 'Jefe',
      algorithm: 'SHA-256',
    }),
  )
  check(
    hmac.text === '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    'HMAC SHA-256 matches RFC 4231 test case 2',
  )
  check(
    (await runDeveloper('hash-generator', input('hash-generator', 'abc'))).text ===
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'plain SHA-256 remains unchanged',
  )
  await assert.rejects(
    () =>
      runDeveloper('hash-generator', input('hash-generator', 'abc', { mode: 'hmac', secret: '' })),
    /HMAC key/,
  )
  checks++
  check(
    workspaceFields(KITS.find((kit) => kit.slug === 'hash-generator')!, { mode: 'hmac' }).some(
      (field) => field.key === 'secret',
    ),
    'HMAC key control is visible in HMAC mode',
  )
  const encoded = await runDeveloper('base64', input('base64', 'مرحبا 👋', { mode: 'data-url' }))
  check(
    encoded.text?.startsWith('data:text/plain;charset=utf-8;base64,'),
    'Base64 exports data URLs',
  )
  check(
    (await runDeveloper('base64-decode', input('base64-decode', encoded.text))).text === 'مرحبا 👋',
    'UTF-8 data URL decoding round trip',
  )
  const bytes = new Uint8Array([0, 1, 2, 128, 255]),
    binary = await runDeveloper(
      'base64-decode',
      input('base64-decode', Buffer.from(bytes).toString('base64'), {
        mode: 'file',
        filename: 'sample.bin',
      }),
    )
  check(
    Buffer.from(await binary.files![0]!.blob.arrayBuffer()).equals(Buffer.from(bytes)),
    'Base64 decoder preserves arbitrary binary file bytes',
  )
}

async function designChecks() {
  for (const gradientType of ['linear', 'radial', 'conic']) {
    const result = await runDesign(
      'gradient-generator',
      input('gradient-generator', '', {
        gradientType,
        stops: '#ff0000 0%\n#00ff00 50%\n#0000ff 100%',
        angle: '45',
        positionX: '20',
        positionY: '30',
        shape: 'circle',
      }),
    )
    check(
      result.text?.includes(`${gradientType}-gradient(`) && result.text?.includes('#00ff00 50%'),
      `${gradientType} retains all color stops`,
    )
    if (gradientType === 'radial')
      check(result.text?.includes('circle at 20% 30%'), 'radial shape and center')
    if (gradientType === 'conic')
      check(result.text?.includes('from 45deg at 20% 30%'), 'conic angle and center')
  }
  await assert.rejects(
    () =>
      runDesign(
        'gradient-generator',
        input('gradient-generator', '', { stops: '#fff 70%, #000 20%' }),
      ),
    /ascending/,
  )
  checks++
  await assert.rejects(
    () =>
      runDesign(
        'gradient-generator',
        input('gradient-generator', '', { stops: '#fff;}</style><script>x</script>\n#000' }),
      ),
    /HEX/,
  )
  checks++
  const corners = await runDesign(
    'border-radius',
    input('border-radius', '', { topLeft: '1', topRight: '2', bottomRight: '3', bottomLeft: '4' }),
  )
  check(
    corners.text?.includes('border-radius: 1px 2px 3px 4px;'),
    'independent corner values export in CSS order',
  )
  await assert.rejects(
    () => runDesign('border-radius', input('border-radius', '', { unit: '%', topLeft: '101' })),
    /between/,
  )
  checks++
  const layers = await runDesign(
    'css-shadow',
    input('css-shadow', '', {
      layers: JSON.stringify([
        { x: 0, y: 8, blur: 16, spread: 0, color: '#000000', opacity: 0.2 },
        { x: 1, y: 2, blur: 4, spread: -1, color: '#ff0000', opacity: 0.1, inset: true },
      ]),
    }),
  )
  check(
    layers.text?.includes(
      '0px 8px 16px 0px rgba(0,0,0, 0.2), inset 1px 2px 4px -1px rgba(255,0,0, 0.1)',
    ),
    'multiple shadow layers preserve order and inset',
  )
  await assert.rejects(
    () =>
      runDesign('css-shadow', input('css-shadow', '', { layers: '[{"color":"#000; color:red"}]' })),
    /HEX/,
  )
  checks++
}

function wav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let rate = 0,
    bits = 0,
    channels = 0,
    offset = 0,
    size = 0
  for (let at = 12; at + 8 <= bytes.length; ) {
    const type = new TextDecoder().decode(bytes.subarray(at, at + 4)),
      length = view.getUint32(at + 4, true)
    if (type === 'fmt ') {
      channels = view.getUint16(at + 10, true)
      rate = view.getUint32(at + 12, true)
      bits = view.getUint16(at + 22, true)
    }
    if (type === 'data') {
      offset = at + 8
      size = Math.min(length, bytes.length - offset)
      break
    }
    at += 8 + length + (length % 2)
  }
  assert.ok(rate && bits && channels && size, 'readable PCM WAV')
  const duration = size / ((rate * channels * bits) / 8)
  let rising = 0
  if (bits === 16)
    for (let at = offset + channels * 2; at < offset + size; at += channels * 2)
      if (view.getInt16(at - channels * 2, true) <= 0 && view.getInt16(at, true) > 0) rising++
  const rms = (from: number, until: number) => {
    const first = Math.floor(from * rate),
      last = Math.min(Math.floor(until * rate), Math.floor(size / (channels * 2)))
    let sum = 0
    if (bits !== 16 || last <= first) return 0
    for (let sample = first; sample < last; sample++)
      sum += (view.getInt16(offset + sample * channels * 2, true) / 32768) ** 2
    return Math.sqrt(sum / (last - first))
  }
  return { rate, bits, duration, frequency: rising / duration, rms }
}

async function mediaChecks() {
  Object.assign(globalThis, {
    self: globalThis,
    location: { href: 'file:///parity-worker.js' },
    window: { location: { href: 'http://127.0.0.1:3017/kits' } },
  })
  const require = createRequire(path.join(process.cwd(), 'scripts/kits-parity-tests.ts')),
    create = require('@ffmpeg/core'),
    core = await create({
      wasmBinary: readFileSync(
        path.join(path.dirname(require.resolve('@ffmpeg/core')), 'ffmpeg-core.wasm'),
      ),
    })
  const factory = async () =>
    ({
      on: (event: string, fn: unknown) => {
        if (event === 'log') core.setLogger(fn)
        else if (event === 'progress') core.setProgress(fn)
      },
      load: async () => true,
      terminate: () => core.reset(),
      writeFile: async (name: string, data: Uint8Array) => {
        core.FS.writeFile(name, data)
        return true
      },
      readFile: async (name: string) => core.FS.readFile(name).slice(),
      exec: async (args: string[], timeout?: number) => {
        core.setTimeout(timeout || 180000)
        const code = core.exec(...args)
        core.reset()
        return code
      },
      listDir: async (directory: string) =>
        core.FS.readdir(directory).map((name: string) => ({
          name,
          isDir: core.FS.isDir(core.FS.stat(directory + '/' + name).mode),
        })),
    }) as unknown as Awaited<ReturnType<NonNullable<Parameters<typeof runMedia>[3]>>>
  const tone = (
      await runMedia(
        'tone-generator',
        input('tone-generator', '', { frequency: '440', duration: '1' }),
      )
    ).files![0]!.blob,
    source = new File([tone], 'tone.wav', { type: 'audio/wav' })
  for (const bits of ['16', '24', '32']) {
    const output = await runMedia(
        'audio-converter',
        input('audio-converter', '', { bitDepth: bits, sampleRate: '48000' }, [source]),
        {},
        factory,
      ),
      info = wav(new Uint8Array(await output.files![0]!.blob.arrayBuffer()))
    check(info.bits === Number(bits) && info.rate === 48000, `real WAV export ${bits}-bit at 48kHz`)
    near(info.duration, 1, 'resampling preserves duration', 0.01)
  }
  for (const [slug, frequency, duration] of [
    ['audio-speed', 880, 0.5],
    ['audio-tempo', 440, 0.5],
    ['audio-pitch', 880, 1],
  ] as const) {
    const output = await runMedia(
        slug,
        input(slug, '', { speed: '2', pitchMode: 'semitones', semitones: '12' }, [source]),
        {},
        factory,
      ),
      info = wav(new Uint8Array(await output.files![0]!.blob.arrayBuffer()))
    near(info.duration, duration, `${slug} output duration`, 0.05)
    near(info.frequency, frequency, `${slug} pitch behavior`, 0.06)
  }
  const clipped = await runMedia(
    'extract-audio',
    input(
      'extract-audio',
      '',
      {
        trim: 'true',
        start: '0.2',
        duration: '0.4',
        fadeIn: '0.1',
        fadeOut: '0.1',
      },
      [source],
    ),
    {},
    factory,
  )
  const clip = wav(new Uint8Array(await clipped.files![0]!.blob.arrayBuffer()))
  near(clip.duration, 0.4, 'extracted audio uses the requested clip range', 0.01)
  check(clip.rms(0, 0.01) < clip.rms(0.15, 0.25) * 0.2, 'extracted clip fades in at its beginning')
  check(clip.rms(0.39, 0.4) < clip.rms(0.15, 0.25) * 0.2, 'extracted clip fades out at its end')
  core.setLogger(() => {})
  core.exec(
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=orange:s=96x64:d=1',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=1',
    '-shortest',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-pix_fmt',
    'yuv420p',
    'with-audio.mp4',
  )
  const video = new File([core.FS.readFile('with-audio.mp4').slice()], 'video.mp4', {
    type: 'video/mp4',
  })
  core.reset()
  const faster = await runMedia(
    'video-speed',
    input('video-speed', '', { speed: '2' }, [video]),
    {},
    factory,
  )
  core.FS.writeFile('faster.mp4', new Uint8Array(await faster.files![0]!.blob.arrayBuffer()))
  check(
    core.exec('-y', '-i', 'faster.mp4', '-vn', '-acodec', 'pcm_s16le', 'retained-audio.wav') === 0,
    'video speed retains a decodable audio track',
  )
  const retained = wav(core.FS.readFile('retained-audio.wav').slice())
  near(retained.frequency, 440, 'video speed preserves audio pitch', 0.07)
  near(retained.duration, 0.5, 'video audio duration follows speed', 0.08)
  core.reset()
  core.setLogger(() => {})
  core.exec(
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=orange:s=96x64:d=1',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    'silent.mp4',
  )
  const silent = new File([core.FS.readFile('silent.mp4').slice()], 'silent.mp4', {
    type: 'video/mp4',
  })
  core.reset()
  check(
    (
      await runMedia(
        'video-speed',
        input('video-speed', '', { speed: '0.5' }, [silent]),
        {},
        factory,
      )
    ).files![0]!.blob.size > 0,
    'video speed also supports files without audio',
  )
}

async function additionalTextAndDeveloperChecks() {
  const literal = await runText(
    'find-replace',
    input('find-replace', 'a.b A.B aXb', {
      find: 'a.b',
      replace: '$&',
      mode: 'literal',
      caseSensitive: 'false',
    }),
  )
  check(
    literal.text === '$& $& aXb',
    'literal search escapes patterns and keeps replacement dollar signs literal',
  )
  const regex = await runText(
    'find-replace',
    input('find-replace', 'A12 b34', {
      find: '([a-z])(\\d+)',
      replace: '$2:$1',
      mode: 'regex',
      flags: 'g',
      caseSensitive: 'false',
    }),
  )
  check(
    regex.text === '12:A 34:b',
    'regex search supports capture replacements and case-insensitive matching',
  )
  await assert.rejects(
    () => runText('find-replace', input('find-replace', 'x', { find: '[', mode: 'regex' })),
    /regular expression|Unterminated/i,
  )
  checks++
  for (const text of ['Hello مرحبا 👩‍💻', 'a\\u0041\\b\nnew line', '\u0000\uD800']) {
    const encoded = await runDeveloper(
      'unicode-converter',
      input('unicode-converter', text, { direction: 'encode', unicodeFormat: 'javascript' }),
    )
    check(
      (
        await runDeveloper(
          'unicode-converter',
          input('unicode-converter', encoded.text, { direction: 'decode' }),
        )
      ).text === text,
      'JavaScript unicode escape round trip preserves Unicode, literal escapes and UTF-16',
    )
  }
  check(
    (
      await runDeveloper(
        'unicode-converter',
        input('unicode-converter', '\\u{1f600}\\u0020\\u0041', { direction: 'decode' }),
      )
    ).text === '😀 A',
    'braced code points and four-digit unicode escapes can be mixed',
  )
  check(
    (await runDeveloper('unicode-converter', input('unicode-converter', 'U+1F600 U+0041'))).text ===
      '😀A',
    'existing U+ code point decoding remains available',
  )
  await assert.rejects(
    () =>
      runDeveloper(
        'unicode-converter',
        input('unicode-converter', '\\u{110000}', { direction: 'decode' }),
      ),
    /10FFFF/,
  )
  checks++
  const converted = await runDeveloper(
    'yaml-formatter',
    input('yaml-formatter', 'project: AIHubTools\nactive: true\nitems: [1, 2]', { format: 'json' }),
  )
  check(
    JSON.stringify(JSON.parse(converted.text!)) ===
      JSON.stringify({ project: 'AIHubTools', active: true, items: [1, 2] }),
    'YAML formatter exports parsed JSON with correct types',
  )
  const sql = await runDeveloper(
    'sql-formatter',
    input('sql-formatter', "select name::text from users where name='a  b'", {
      dialect: 'postgresql',
    }),
  )
  check(
    sql.text?.includes('name::text') && sql.text?.includes("'a  b'"),
    'SQL dialect formatting accepts PostgreSQL casts and preserves string whitespace',
  )
  await assert.rejects(
    () => runDeveloper('sql-formatter', input('sql-formatter', 'select 1', { dialect: 'unknown' })),
    /supported SQL/,
  )
  checks++
  const ascii = JSON.parse((await runDeveloper('ascii-table', input('ascii-table'))).text!)
  check(
    ascii[65].octal === '101' && ascii[65].binary === '01000001' && ascii[65].character === 'A',
    'ASCII table includes correct binary and octal columns',
  )
  for (const [slug, key] of [
    ['sql-formatter', 'dialect'],
    ['yaml-formatter', 'format'],
    ['unicode-converter', 'unicodeFormat'],
    ['find-replace', 'mode'],
  ])
    check(
      workspaceFields(KITS.find((kit) => kit.slug === slug)!).some((field) => field.key === key),
      `${slug} exposes its new mode in the workspace`,
    )
}

async function additionalCalculatorChecks() {
  for (const [unit, pixels] of [
    ['vw', 144],
    ['vh', 90],
    ['vmin', 90],
    ['vmax', 144],
  ] as const) {
    const converted = object(
      await runCalculator(
        'viewport-calculator',
        input('viewport-calculator', '', {
          value: '10',
          width: '1440',
          height: '900',
          unit,
          direction: 'viewport to pixels',
        }),
      ),
    )
    near(converted.result!, pixels, `${unit} to pixels`)
    const back = object(
      await runCalculator(
        'viewport-calculator',
        input('viewport-calculator', '', { value: String(pixels), width: '1440', height: '900' }),
      ),
    )
    near(back[unit]!, 10, `${unit} round trip`)
  }
  for (const slug of ['spacing-calculator', 'type-scale']) {
    const result = await runCalculator(
      slug,
      input(slug, '', { base: '16', ratio: '1.25', steps: '3', format: 'css' }),
    )
    check(
      result.text?.includes('--step-0: 16px;') && result.text.includes('--step-2: 25px;'),
      `${slug} exports usable CSS tokens`,
    )
  }
  const golden = JSON.parse(
    (
      await runCalculator(
        'golden-ratio',
        input('golden-ratio', '', { value: '16', mode: 'type scale', steps: '4' }),
      )
    ).text!,
  )
  near(
    golden.scale[2] / golden.scale[1],
    (1 + Math.sqrt(5)) / 2,
    'golden type scale preserves phi between steps',
  )
  const breakEven = object(
    await runCalculator(
      'break-even-calculator',
      input('break-even-calculator', '', { fixed: '100', price: '30', cost: '7' }),
    ),
  )
  near(breakEven.breakEvenRevenue!, (100 / 23) * 30, 'break-even revenue uses exact contribution')
  check(
    breakEven.unitsToBreakEven === 5 && breakEven.minimumWholeUnitsRevenue === 150,
    'break-even separately shows minimum whole-unit revenue',
  )
  const commission = object(
    await runCalculator(
      'commission-calculator',
      input('commission-calculator', '', { value: '1000', rate: '10', base: '500' }),
    ),
  )
  near(commission.totalEarnings!, 600, 'commission includes base earnings')
  const projected = JSON.parse(
    (
      await runCalculator(
        'revenue-calculator',
        input('revenue-calculator', '', { price: '10', quantity: '10', growth: '10', months: '3' }),
      )
    ).text!,
  )
  near(projected.totalRevenue, 331, 'monthly revenue projection compounds growth')
  near(projected.projection[2].revenue, 121, 'projection shows each month separately')
  await assert.rejects(
    () => runCalculator('revenue-calculator', input('revenue-calculator', '', { months: '2.5' })),
    /months/,
  )
  checks++
  await assert.rejects(
    () => runCalculator('type-scale', input('type-scale', '', { ratio: '0' })),
    /Scale ratio/,
  )
  checks++
}

async function main() {
  assert.deepEqual(
    [...ledger.tools, ...ledger.nativeTools].map((tool) => tool.slug).sort(),
    KITS.map((kit) => kit.slug).sort(),
    'parity ledger must cover every registered tool exactly once',
  )
  check(
    ledger.summary.implementationsUpdated ===
      ledger.tools.filter((tool) => 'implemented' in tool).length &&
      ledger.summary.toolsWithKnownRemainingGaps ===
        ledger.tools.filter((tool) => tool.knownRemainingGaps.length).length,
    'parity coverage figures match the complete per-tool ledger',
  )
  await calculatorChecks()
  await additionalCalculatorChecks()
  await textChecks()
  await developerChecks()
  await designChecks()
  await additionalTextAndDeveloperChecks()
  await mediaChecks()
  console.log(
    `Kits parity: ${checks} numeric, round-trip, control and real WebAssembly media checks passed.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
