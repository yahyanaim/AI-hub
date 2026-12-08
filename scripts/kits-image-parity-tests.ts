import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import {
  cropRegion,
  resizeDimensions,
  constrainCrop,
  simulateVision,
  sobelPixels,
  meshPoints,
  patternCss,
} from '../lib/kits/image-tools/core'
import { stripImageMetadata } from '../lib/kits/image-tools/metadata'
import { IMAGE_EFFECTS, IMAGE_FILTERS, IMAGE_PATTERNS } from '../lib/kits/image-tools/config'
import { imageParityFields } from '../lib/kits/image-parity-fields'
import { runImage, canvasBlob } from '../lib/kits/engines/image'
import type { KitInput, KitResult } from '../lib/kits/types'
let checks = 0
async function check(label: string, test: () => unknown) {
  await test()
  checks++
  console.log('ok    ' + label)
}
const hash = (data: Uint8Array | Uint8ClampedArray) =>
  createHash('sha256')
    .update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    .digest('hex')
const input = (
  slug: string,
  files: File[] = [],
  options: Record<string, string> = {},
): KitInput => ({
  text: '',
  secondary: '',
  files,
  options: {
    ...Object.fromEntries(
      (imageParityFields({ slug }, options) || []).map((f) => [f.key, f.value]),
    ),
    ...options,
  },
})
const crc = (data: Uint8Array) => {
  let value = 0xffffffff
  for (const byte of data) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  }
  return (value ^ 0xffffffff) >>> 0
}
function pngChunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(data.length + 12),
    view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(Buffer.from(type), 4)
  out.set(data, 8)
  view.setUint32(out.length - 4, crc(out.slice(4, -4)))
  return out
}
async function main() {
  await check('percent resize and locked dimensions preserve the image aspect ratio', () => {
    assert.deepEqual(resizeDimensions(400, 200, { resizeMode: 'percent', percent: '25' }), {
      width: 100,
      height: 50,
    })
    assert.deepEqual(
      resizeDimensions(400, 200, { width: '120', height: '500', lockAspect: 'true' }),
      { width: 120, height: 60 },
    )
    assert.throws(
      () => resizeDimensions(400, 200, { resizeMode: 'percent', percent: '0' }),
      /Resize/,
    )
  })
  await check('aspect crops and constrained handle drags remain within the source', () => {
    assert.deepEqual(cropRegion(400, 200, { aspect: '1:1' }), {
      x: 0,
      y: 0,
      width: 200,
      height: 200,
    })
    const resized = constrainCrop({ x: 20, y: 20, width: 40, height: 40 }, 1, 'se', 200, 200)
    assert.deepEqual(resized, { x: 20, y: 20, width: 80, height: 80 })
    assert.equal(constrainCrop(resized, null, 'move', 100, -100).x, 20)
  })
  await check(
    'color-vision simulation preserves neutral colors and supplies four distinct models',
    () => {
      for (const mode of ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia']) {
        const neutral = simulateVision([128, 128, 128], mode)
        assert.ok(neutral.every((v) => Math.abs(v - 128) <= 1))
        assert.deepEqual(simulateVision([200, 30, 80], mode, 0), [200, 30, 80])
      }
      assert.equal(
        new Set(
          ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia'].map((mode) =>
            simulateVision([255, 0, 0], mode).join(','),
          ),
        ).size,
        4,
      )
    },
  )
  await check('Sobel uses both directional gradients and preserves alpha', () => {
    const pixels = new Uint8ClampedArray(5 * 5 * 4)
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 5; x++) {
        const p = (y * 5 + x) * 4
        pixels[p] = pixels[p + 1] = pixels[p + 2] = x < 2 ? 0 : 255
        pixels[p + 3] = 100
      }
    const edges = sobelPixels(pixels, 5, 5)
    assert.equal(edges[(2 * 5 + 2) * 4], 255)
    assert.equal(edges[(2 * 5 + 4) * 4], 0)
    assert.equal(edges[3], 100)
  })
  await check('mesh and pattern settings validate and accept a complete control-point grid', () => {
    assert.equal(meshPoints(Array.from({ length: 12 }, () => '#ff0000').join(',')).length, 12)
    assert.throws(
      () => meshPoints('[{"x":500,"color":"#000000"},{"color":"#ffffff"}]'),
      /positions/,
    )
    assert.throws(() => patternCss('grid', '#000000;bad', '#ffffff', 20), /HEX/)
    assert.equal(
      new Set(IMAGE_PATTERNS.map((pattern) => patternCss(pattern, '#000000', '#ffffff', 20))).size,
      7,
    )
  })
  const require = createRequire(import.meta.url)
  // Use the same bundled fonts on macOS and CI instead of platform font fallbacks.
  process.env.DISABLE_SYSTEM_FONTS_LOAD = '1'
  let native: any
  try {
    native = require('@napi-rs/canvas')
  } catch {
    try {
      native = require(
        path.join(process.cwd(), '../kits-reference/native-canvas/node_modules/@napi-rs/canvas'),
      )
    } catch {
      throw new Error('Native pixel tests require @napi-rs/canvas (test-only).')
    }
  }
  for (const family of ['Arial', 'Impact', 'sans-serif', 'system-ui']) {
    for (const weight of ['Regular', 'Bold']) {
      const file = path.resolve('public/fonts', `PlusJakartaSans-${weight}.ttf`)
      assert.ok(native.GlobalFonts.registerFromPath(file, family), `Could not register ${file}`)
    }
  }
  const registry = new Map<string, Blob>()
  const descriptor = Object.getOwnPropertyDescriptor(native.Image.prototype, 'src')!
  class TestImage extends native.Image {
    set src(value: any) {
      if (registry.has(value)) {
        void registry
          .get(value)!
          .arrayBuffer()
          .then((bytes) => descriptor.set!.call(this, Buffer.from(bytes)))
          .catch((error) => this.onerror?.(error))
      } else descriptor.set!.call(this, value)
    }
    get src() {
      return descriptor.get!.call(this)
    }
  }
  let forceFallback = false
  Object.assign(globalThis, {
    Image: TestImage,
    document: {
      createElement(name: string) {
        assert.equal(name, 'canvas')
        const c = native.createCanvas(1, 1)
        c.toBlob = (callback: (blob: Blob) => void, type: string, quality: number) => {
          const format = forceFallback ? 'png' : type.split('/')[1],
            encoded = c.encodeSync(
              format,
              format === 'avif'
                ? { quality: Math.round(quality * 100) }
                : Math.round(quality * 100),
            )
          callback(new Blob([encoded], { type: forceFallback ? 'image/png' : type }))
        }
        return c
      },
    },
  })
  URL.createObjectURL = (blob: Blob) => {
    const id = 'image-test:' + crypto.randomUUID()
    registry.set(id, blob)
    return id
  }
  URL.revokeObjectURL = (id: string) => {
    registry.delete(id)
  }
  const make = (name: string, width: number, height: number, draw: (c: any) => void) => {
    const c = native.createCanvas(width, height)
    draw(c.getContext('2d'))
    return new File([c.encodeSync('png')], name, { type: 'image/png' })
  }
  const red = make('red.png', 100, 80, (c) => {
      c.fillStyle = '#ff0000'
      c.fillRect(0, 0, 100, 80)
    }),
    blue = make('blue.png', 100, 80, (c) => {
      c.fillStyle = '#0000ff'
      c.fillRect(0, 0, 100, 80)
    })
  const quadrants = make('quadrants.png', 100, 80, (c) => {
    for (const [color, x, y] of [
      ['#ff0000', 0, 0],
      ['#00ff00', 50, 0],
      ['#0000ff', 0, 40],
      ['#ffff00', 50, 40],
    ]) {
      c.fillStyle = color
      c.fillRect(x, y, 50, 40)
    }
  })
  const decode = async (result: KitResult, index = 0) => {
    const image = await native.loadImage(
      Buffer.from(await result.files![index]!.blob.arrayBuffer()),
    )
    const c = native.createCanvas(image.width, image.height)
    c.getContext('2d').drawImage(image, 0, 0)
    return {
      width: image.width,
      height: image.height,
      pixels: c.getContext('2d').getImageData(0, 0, image.width, image.height)
        .data as Uint8ClampedArray,
    }
  }
  const pixel = (image: { width: number; pixels: Uint8ClampedArray }, x: number, y: number) =>
    Array.from(image.pixels.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4))
  await check('real percent resize exports the requested pixel dimensions', async () => {
    const result = await decode(
      await runImage(
        'image-resize',
        input('image-resize', [quadrants], { resizeMode: 'percent', percent: '50' }),
      ),
    )
    assert.equal(result.width, 50)
    assert.equal(result.height, 40)
    assert.deepEqual(pixel(result, 5, 5), [255, 0, 0, 255])
  })
  await check(
    'crop aspect and selection export source content at the selected coordinates',
    async () => {
      const result = await decode(
        await runImage(
          'image-crop',
          input('image-crop', [quadrants], {
            cropX: '50',
            cropY: '0',
            cropWidth: '50',
            cropHeight: '50',
            aspect: 'free',
          }),
        ),
      )
      assert.equal(result.width, 50)
      assert.equal(result.height, 40)
      assert.deepEqual(pixel(result, 20, 20), [0, 255, 0, 255])
    },
  )
  await check(
    'comparison exports follow the slider and actual pixel difference modes',
    async () => {
      const slider = await decode(
        await runImage(
          'image-compare',
          input('image-compare', [red, blue], { comparePosition: '25' }),
        ),
      )
      assert.deepEqual(pixel(slider, 10, 30), [0, 0, 255, 255])
      assert.deepEqual(pixel(slider, 70, 30), [255, 0, 0, 255])
      const diff = await decode(
        await runImage(
          'image-compare',
          input('image-compare', [red, blue], { compareMode: 'difference' }),
        ),
      )
      assert.deepEqual(pixel(diff, 50, 40), [255, 0, 255, 255])
    },
  )
  await check('selected-area pixelation changes only pixels inside the mask', async () => {
    const stripes = make('stripes.png', 40, 40, (c) => {
      for (let x = 0; x < 40; x++) {
        c.fillStyle = x % 2 ? '#ffffff' : '#000000'
        c.fillRect(x, 0, 1, 40)
      }
    })
    const before = await decode({ files: [{ name: 'stripes.png', blob: stripes }] }),
      after = await decode(
        await runImage(
          'image-pixelate',
          input('image-pixelate', [stripes], {
            region: 'selection',
            cropX: '50',
            cropY: '0',
            cropWidth: '50',
            cropHeight: '100',
            size: '10',
          }),
        ),
      )
    assert.deepEqual(pixel(after, 4, 4), pixel(before, 4, 4))
    assert.notDeepEqual(pixel(after, 24, 4), pixel(before, 24, 4))
    assert.deepEqual(pixel(after, 24, 4), pixel(after, 25, 4))
  })
  await check(
    'rotate plus flip changes dimensions and preserves the source color samples',
    async () => {
      const result = await decode(
        await runImage(
          'image-rotate',
          input('image-rotate', [quadrants], { rotation: '90', flip: 'horizontal' }),
        ),
      )
      assert.equal(result.width, 80)
      assert.equal(result.height, 100)
      assert.deepEqual(
        new Set([
          pixel(result, 10, 10).join(),
          pixel(result, 60, 10).join(),
          pixel(result, 10, 80).join(),
          pixel(result, 60, 80).join(),
        ]),
        new Set(['255,0,0,255', '0,255,0,255', '0,0,255,255', '255,255,0,255']),
      )
    },
  )
  await check(
    'film looks apply color transforms and strength zero preserves original pixels',
    async () => {
      const original = await decode({ files: [{ name: red.name, blob: red }] }),
        zero = await decode(
          await runImage(
            'image-filters',
            input('image-filters', [red], { filmLook: 'noir', amount: '0' }),
          ),
        ),
        noir = await decode(
          await runImage(
            'image-filters',
            input('image-filters', [red], { filmLook: 'noir', amount: '100' }),
          ),
        )
      assert.equal(hash(zero.pixels), hash(original.pixels))
      const p = pixel(noir, 30, 30)
      assert.equal(p[0], p[1])
      assert.equal(p[1], p[2])
      assert.ok(IMAGE_FILTERS.includes('warm') && IMAGE_FILTERS.includes('matte'))
    },
  )
  await check('all 21 image effects execute real pixel transformations', async () => {
    const fixture = make('gradient.png', 64, 48, (c) => {
      const g = c.createLinearGradient(0, 0, 64, 48)
      g.addColorStop(0, '#ff0000')
      g.addColorStop(0.5, '#00ff00')
      g.addColorStop(1, '#0000ff')
      c.fillStyle = g
      c.fillRect(0, 0, 64, 48)
    })
    const outputs = new Set<string>()
    for (const effect of IMAGE_EFFECTS) {
      const image = await decode(
        await runImage(
          'image-effects',
          input('image-effects', [fixture], { effect, amount: '75', size: '6' }),
        ),
      )
      assert.equal(image.width, 64)
      outputs.add(hash(image.pixels))
    }
    assert.ok(outputs.size >= 18, `only ${outputs.size} distinct effect outputs`)
  })
  await check('blue-screen removal keys the selected color and suppresses blue spill', async () => {
    const keyed = make('key.png', 20, 20, (c) => {
      c.fillStyle = '#0000ff'
      c.fillRect(0, 0, 10, 20)
      c.fillStyle = '#5064c8'
      c.fillRect(10, 0, 10, 20)
    })
    const result = await decode(
      await runImage(
        'green-screen-remover',
        input('green-screen-remover', [keyed], { screen: 'blue', amount: '10', spill: '100' }),
      ),
    )
    assert.equal(pixel(result, 2, 2)[3], 0)
    assert.ok(pixel(result, 15, 2)[2]! <= pixel(result, 15, 2)[1]!)
  })
  await check(
    'repeated watermark renders across the image and processes every selected file',
    async () => {
      const opts = {
        caption: 'TEST',
        tile: 'true',
        tileGap: '20',
        size: '14',
        color: '#ffffff',
        opacity: '100',
        watermarkRotation: '0',
      }
      const result = await runImage('image-watermark', input('image-watermark', [red, blue], opts))
      assert.equal(result.files?.length, 2)
      const rendered = await decode(result)
      let changed = 0
      for (let n = 0; n < rendered.pixels.length; n += 4) if (rendered.pixels[n + 1]! > 0) changed++
      assert.ok(changed > 100)
    },
  )
  await check('meme top and bottom text and a caption bar produce actual text pixels', async () => {
    const meme = await decode(
      await runImage(
        'meme-generator',
        input('meme-generator', [red], { topText: 'TOP', bottomText: 'BOTTOM', size: '16' }),
      ),
    )
    let top = 0,
      bottom = 0
    for (let y = 0; y < meme.height; y++)
      for (let x = 0; x < meme.width; x++) {
        const p = pixel(meme, x, y)
        if (p[1]! > 20) {
          if (y < 30) top++
          if (y > 50) bottom++
        }
      }
    assert.ok(top > 0 && bottom > 0)
    const bar = await decode(
      await runImage(
        'add-caption',
        input('add-caption', [red], {
          caption: 'CAPTION',
          captionPlacement: 'below',
          captionBarHeight: '40',
          size: '14',
        }),
      ),
    )
    assert.equal(bar.height, 120)
    assert.deepEqual(pixel(bar, 0, 110), [17, 17, 17, 255])
  })
  await check(
    'each generated pattern has a distinct raster output and CSS export is explicit',
    async () => {
      const hashes = new Set<string>()
      for (const pattern of IMAGE_PATTERNS) {
        const result = await decode(
          await runImage(
            'pattern-generator',
            input('pattern-generator', [], { pattern, width: '80', height: '60', size: '16' }),
          ),
        )
        hashes.add(hash(result.pixels))
      }
      assert.equal(hashes.size, 7)
      const css = await runImage(
        'css-pattern-generator',
        input('css-pattern-generator', [], { pattern: 'checks' }),
      )
      assert.match(css.text!, /conic-gradient/)
      assert.ok(css.html)
    },
  )
  await check(
    'mesh control points affect the blended raster and SVG remains vector output',
    async () => {
      const a = await decode(
        await runImage(
          'mesh-gradient-generator',
          input('mesh-gradient-generator', [], {
            width: '80',
            height: '60',
            mesh: '[{"x":0,"y":0,"color":"#ff0000","radius":100},{"x":100,"y":100,"color":"#0000ff","radius":100}]',
          }),
        ),
      )
      assert.notDeepEqual(pixel(a, 5, 5), pixel(a, 75, 55))
      const svg = await runImage(
        'mesh-gradient-generator',
        input('mesh-gradient-generator', [], { format: 'svg', width: '80', height: '60' }),
      )
      assert.equal(svg.files![0]!.blob.type, 'image/svg+xml')
      assert.match(await svg.files![0]!.blob.text(), /radialGradient/)
    },
  )
  await check(
    'SVG placeholder dimensions and label are escaped without loading an image',
    async () => {
      const result = await runImage(
        'placeholder-image',
        input('placeholder-image', [], {
          format: 'svg',
          width: '160',
          height: '90',
          caption: '<script>& text',
        }),
      )
      const svg = await result.files![0]!.blob.text()
      assert.ok(svg.includes('width="160"'))
      assert.ok(svg.includes('&lt;script&gt;&amp;'))
      assert.ok(!svg.includes('<script>'))
    },
  )
  await check(
    'contact sheets label filenames and sprite exports agree with actual tile positions',
    async () => {
      const sheet = await decode(
        await runImage(
          'contact-sheet',
          input('contact-sheet', [red, blue], {
            width: '50',
            height: '40',
            columns: '2',
            labels: 'true',
          }),
        ),
      )
      assert.equal(sheet.width, 100)
      assert.ok(sheet.height > 40)
      const sprite = await runImage(
        'sprite-sheet-generator',
        input('sprite-sheet-generator', [red, blue], { width: '40', height: '30', columns: '2' }),
      )
      assert.ok(sprite.files!.some((file) => file.name === 'sprites.css'))
      assert.match(sprite.text!, /background-position: -40px 0px/)
      const rendered = await decode(sprite)
      assert.deepEqual(pixel(rendered, 5, 5), [255, 0, 0, 255])
      assert.deepEqual(pixel(rendered, 45, 5), [0, 0, 255, 255])
    },
  )
  await check('favicon pack includes valid Apple, PNG, PWA and ICO sizes', async () => {
    const result = await runImage('favicon-generator', input('favicon-generator', [red]))
    for (const [name, size] of [
      ['apple-touch-icon.png', 180],
      ['android-chrome-192x192.png', 192],
      ['android-chrome-512x512.png', 512],
    ] as const) {
      const n = result.files!.findIndex((file) => file.name === name),
        image = await decode(result, n)
      assert.equal(image.width, size)
      assert.equal(image.height, size)
    }
    const ico = result.files!.find((file) => file.name === 'favicon.ico')!
    assert.equal(new DataView(await ico.blob.arrayBuffer()).getUint16(4, true), 6)
    assert.ok(result.files!.some((file) => file.name === 'site.webmanifest'))
  })
  await check('phone, laptop and Windows mockups export different device geometry', async () => {
    const outputs = []
    for (const slug of ['phone-mockup', 'laptop-mockup', 'windows-window-frame'])
      outputs.push(await decode(await runImage(slug, input(slug, [quadrants]))))
    assert.ok(outputs[0]!.height > outputs[0]!.width)
    assert.ok(outputs[1]!.width > outputs[1]!.height)
    assert.equal(new Set(outputs.map((image) => `${image.width}x${image.height}`)).size, 3)
  })
  await check(
    'social composition supports background-only headlines and platform preset dimensions',
    async () => {
      const blank = await decode(
        await runImage(
          'social-image-maker',
          input('social-image-maker', [], {
            platform: 'x-header',
            caption: 'HELLO',
            fontSize: '48',
            background: '#ffffff',
            overlayOpacity: '0',
            color: '#111111',
          }),
        ),
      )
      assert.equal(blank.width, 1500)
      assert.equal(blank.height, 500)
      const photo = await decode(
        await runImage(
          'social-image-resizer',
          input('social-image-resizer', [quadrants], { platform: 'youtube-thumbnail' }),
        ),
      )
      assert.equal(photo.width, 1280)
      assert.equal(photo.height, 720)
    },
  )
  await check(
    'ASCII blocks and colored HTML retain real sampled colors and downloadable output',
    async () => {
      const block = await runImage(
        'image-to-ascii',
        input('image-to-ascii', [quadrants], { asciiMode: 'blocks', columns: '20' }),
      )
      assert.match(block.text!, /[█▓▒░]/)
      const html = await runImage(
        'image-to-ascii',
        input('image-to-ascii', [quadrants], { asciiMode: 'colored-html', columns: '20' }),
      )
      assert.ok(html.files?.some((file) => file.name.endsWith('.html')))
      assert.match(html.html!, /color:rgb\(/)
    },
  )
  await check(
    'native WebP and AVIF exports keep their actual requested MIME types; fallback cannot masquerade as AVIF',
    async () => {
      for (const format of ['webp', 'avif']) {
        const result = await runImage('image-convert', input('image-convert', [red], { format }))
        assert.equal(result.files![0]!.blob.type, 'image/' + format)
        assert.equal((await decode(result)).width, 100)
      }
      forceFallback = true
      try {
        await assert.rejects(
          () => canvasBlob(document.createElement('canvas'), 'avif'),
          /cannot encode AVIF/,
        )
      } finally {
        forceFallback = false
      }
    },
  )
  await check(
    'PNG metadata stripping removes text and preserves the exact compressed pixels',
    async () => {
      const bytes = new Uint8Array(await red.arrayBuffer()),
        tag = pngChunk('tEXt', Buffer.from('Author\0PRIVATE PERSON')),
        injected = Buffer.concat([bytes.slice(0, 33), tag, bytes.slice(33)]),
        clean = stripImageMetadata(injected)
      assert.equal(Buffer.from(clean.bytes).includes(Buffer.from('PRIVATE PERSON')), false)
      assert.equal(hash(clean.bytes), hash(bytes))
      assert.equal(
        (
          await decode({
            files: [{ name: 'clean.png', blob: new Blob([clean.bytes], { type: clean.type }) }],
          })
        ).width,
        100,
      )
    },
  )
  await check(
    'JPEG EXIF is actually readable before stripping and encoded samples remain byte-identical afterward',
    async () => {
      const c = native.createCanvas(20, 20)
      c.getContext('2d').fillRect(0, 0, 20, 20)
      const original = new Uint8Array(c.encodeSync('jpeg', 90)),
        text = Buffer.from('PRIVATE PERSON\0'),
        tiff = new Uint8Array(26 + text.length),
        view = new DataView(tiff.buffer)
      tiff.set([73, 73, 42, 0, 8, 0, 0, 0])
      view.setUint16(8, 1, true)
      view.setUint16(10, 0x010e, true)
      view.setUint16(12, 2, true)
      view.setUint32(14, text.length, true)
      view.setUint32(18, 26, true)
      tiff.set(text, 26)
      const payload = Buffer.concat([Buffer.from('Exif\0\0'), tiff]),
        segment = Buffer.alloc(payload.length + 4)
      segment[0] = 255
      segment[1] = 225
      segment.writeUInt16BE(payload.length + 2, 2)
      segment.set(payload, 4)
      const injected = Buffer.concat([original.slice(0, 2), segment, original.slice(2)]),
        exifr = await import('exifr')
      assert.ok(JSON.stringify(await exifr.parse(injected)).includes('PRIVATE PERSON'))
      const clean = stripImageMetadata(injected)
      assert.equal(hash(clean.bytes), hash(original))
      assert.ok(!(JSON.stringify(await exifr.parse(clean.bytes)) || '').includes('PRIVATE PERSON'))
    },
  )
  await check(
    'WebP metadata flags/chunks are removed without changing decoded pixels',
    async () => {
      const c = native.createCanvas(20, 20)
      const original = new Uint8Array(c.encodeSync('webp', 90))
      const exif = Buffer.alloc(8 + 8)
      exif.write('EXIF')
      exif.writeUInt32LE(8, 4)
      exif.write('PRIVATE!', 8)
      const injected = Buffer.concat([original, exif])
      injected[20] = injected[20]! | 8
      injected.writeUInt32LE(injected.length - 8, 4)
      const clean = stripImageMetadata(injected)
      assert.ok(!Buffer.from(clean.bytes).includes(Buffer.from('PRIVATE!')))
      assert.equal(clean.bytes[20]! & 8, 0)
      assert.equal(hash(clean.bytes), hash(original))
      assert.equal(
        (
          await decode({
            files: [{ name: 'clean.webp', blob: new Blob([clean.bytes], { type: 'image/webp' }) }],
          })
        ).width,
        20,
      )
    },
  )
  await check('GIF comment removal preserves animation frames and loop metadata', async () => {
    const { GIFEncoder } = await import('gifenc'),
      gif = GIFEncoder()
    gif.writeFrame(new Uint8Array(4), 2, 2, {
      palette: [
        [255, 0, 0],
        [0, 0, 255],
      ],
      delay: 100,
      repeat: 0,
    })
    gif.writeFrame(new Uint8Array([1, 1, 1, 1]), 2, 2, {
      palette: [
        [255, 0, 0],
        [0, 0, 255],
      ],
      delay: 100,
    })
    gif.finish()
    const bytes = gif.bytes(),
      comment = Buffer.from([0x21, 0xfe, 7, ...Buffer.from('PRIVATE'), 0]),
      injected = Buffer.concat([bytes.slice(0, -1), comment, bytes.slice(-1)]),
      clean = stripImageMetadata(injected)
    assert.equal(hash(clean.bytes), hash(bytes))
    const parsed = (await import('gifuct-js')).parseGIF(clean.bytes.buffer)
    assert.equal(parsed.frames.filter((frame: any) => frame.image).length, 2)
  })
  await check(
    'metadata removal processes complete batches and never silently recompresses unsupported input',
    async () => {
      const result = await runImage('remove-metadata', input('remove-metadata', [red, blue]))
      assert.equal(result.files?.length, 2)
      assert.equal(
        hash(new Uint8Array(await result.files![0]!.blob.arrayBuffer())),
        hash(new Uint8Array(await red.arrayBuffer())),
      )
      assert.throws(() => stripImageMetadata(new Uint8Array([1, 2, 3])), /supports JPEG/)
    },
  )
  console.log(
    `\nImage parity: ${checks} pure geometry, metadata, actual pixel and export scenarios passed using @napi-rs/canvas.`,
  )
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
