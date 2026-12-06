import type { KitContext, KitFile, KitInput, KitResult } from '../types'
import { bytesToBase64, fileResult, filename, num, opt, requireFile, textResult } from '../common'

export const IMAGE_SLUGS =
  'color-extractor image-palette favicon-generator text-favicon sprite-sheet-generator placeholder-image image-to-ascii gif-maker contact-sheet meme-generator add-caption photo-editor screenshot-studio image-compress image-convert image-resize image-crop image-rotate image-metadata remove-metadata image-optimizer batch-resize batch-convert batch-compress image-redact image-pixelate image-split image-combine image-dimensions image-compare image-watermark image-filters image-effects grayscale-image sepia-filter invert-image duotone-generator posterize-image threshold-image emboss-image edge-detection photo-to-sketch halftone-generator pixel-art-maker colorize-image vignette-effect film-grain blur-image sharpen-image gamma-correction hue-shift solarize-image image-color-blindness image-viewer image-transform image-flip batch-rotate batch-crop image-border rounded-corners circle-crop screenshot-stitch-vertical screenshot-stitch-horizontal browser-mockup macos-window-frame windows-window-frame phone-mockup laptop-mockup jpg-to-png png-to-jpg jpg-to-webp png-to-webp webp-to-jpg webp-to-png avif-to-jpg avif-to-png bmp-to-png gif-to-png image-to-ico app-icon-generator remove-background remove-white-background signature-extractor green-screen-remover add-text-to-image image-to-base64 svg-to-png color-blindness-simulator background-generator mesh-gradient-generator pattern-generator noise-texture-generator css-pattern-generator social-image-maker social-image-resizer instagram-post-image instagram-story-image x-post-image x-header-image linkedin-post-image linkedin-banner-image youtube-thumbnail-image youtube-banner-image og-image-maker profile-picture-maker batch-images exif-viewer exif-remover'.split(
    ' ',
  )
export function canvas(width: number, height: number) {
  width = Math.round(width)
  height = Math.round(height)
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 24000000
  )
    throw new Error('Choose positive dimensions up to 8192 px and 24 megapixels.')
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c
}
export const ctx = (c: HTMLCanvasElement) => {
  const context = c.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Your browser does not support Canvas 2D.')
  return context
}
export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      if (image.width * image.height > 64000000)
        reject(new Error('Use an image smaller than 64 megapixels.'))
      else resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This image could not be opened. Try PNG, JPEG, WebP or SVG.'))
    }
    image.src = url
  })
}
export function canvasBlob(c: HTMLCanvasElement, format = 'png', quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be exported.'))),
      'image/' + format,
      quality,
    ),
  )
}
const hex = (s: string) => {
  const h = /^#([\da-f]{6})$/i.exec(s)?.[1] || 'ff6b00'
  return [0, 2, 4].map((n) => parseInt(h.slice(n, n + 2), 16))
}
function convolution(data: Uint8ClampedArray, w: number, h: number, kernel: number[], offset = 0) {
  const copy = new Uint8ClampedArray(data)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++)
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0
        for (let ky = -1; ky <= 1; ky++)
          for (let kx = -1; kx <= 1; kx++)
            sum += copy[((y + ky) * w + x + kx) * 4 + ch]! * kernel[(ky + 1) * 3 + kx + 1]!
        data[(y * w + x) * 4 + ch] = sum + offset
      }
}
function pixelEffect(c: HTMLCanvasElement, slug: string, input: KitInput) {
  const context = ctx(c),
    image = context.getImageData(0, 0, c.width, c.height),
    d = image.data,
    amount = num(input, 'amount', 50) / 100,
    color = hex(opt(input, 'color', '#ff6b00')),
    background = hex(opt(input, 'background', '#ffffff'))
  if (['emboss-image', 'edge-detection', 'sharpen-image', 'photo-to-sketch'].includes(slug)) {
    if (slug === 'emboss-image')
      convolution(d, c.width, c.height, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 128)
    else if (slug === 'sharpen-image')
      convolution(d, c.width, c.height, [0, -1, 0, -1, 5, -1, 0, -1, 0])
    else {
      convolution(d, c.width, c.height, [-1, -1, -1, -1, 8, -1, -1, -1, -1])
      if (slug === 'photo-to-sketch')
        for (let i = 0; i < d.length; i += 4)
          d[i] = d[i + 1] = d[i + 2] = 255 - (d[i]! + d[i + 1]! + d[i + 2]!) / 3
    }
  } else
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]!,
        g = d[i + 1]!,
        b = d[i + 2]!,
        l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      if (slug === 'grayscale-image') d[i] = d[i + 1] = d[i + 2] = l
      else if (slug === 'sepia-filter') {
        d[i] = 0.393 * r + 0.769 * g + 0.189 * b
        d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b
        d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b
      } else if (slug === 'invert-image') {
        d[i] = 255 - r
        d[i + 1] = 255 - g
        d[i + 2] = 255 - b
      } else if (slug === 'threshold-image')
        d[i] = d[i + 1] = d[i + 2] = l >= amount * 255 ? 255 : 0
      else if (slug === 'posterize-image') {
        const levels = 2 + Math.round(amount * 14)
        for (let k = 0; k < 3; k++)
          d[i + k] = (Math.round((d[i + k]! / 255) * (levels - 1)) * 255) / (levels - 1)
      } else if (slug === 'duotone-generator')
        for (let k = 0; k < 3; k++)
          d[i + k] = color[k]! * (1 - l / 255) + (background[k]! * l) / 255
      else if (slug === 'colorize-image')
        for (let k = 0; k < 3; k++)
          d[i + k] = d[i + k]! * (1 - amount) + ((color[k]! * l) / 255) * amount
      else if (slug === 'film-grain') {
        const grain = (Math.random() - 0.5) * amount * 100
        d[i] = r + grain
        d[i + 1] = g + grain
        d[i + 2] = b + grain
      } else if (slug === 'gamma-correction')
        for (let k = 0; k < 3; k++) d[i + k] = 255 * (d[i + k]! / 255) ** (1 / (0.2 + amount * 3))
      else if (slug === 'solarize-image') {
        for (let k = 0; k < 3; k++) if (d[i + k]! > amount * 255) d[i + k] = 255 - d[i + k]!
      } else if (
        [
          'remove-background',
          'remove-white-background',
          'signature-extractor',
          'green-screen-remover',
        ].includes(slug)
      ) {
        const target =
          slug === 'green-screen-remover'
            ? [0, 255, 0]
            : slug === 'remove-background'
              ? color
              : [255, 255, 255]
        const distance = Math.hypot(r - target[0]!, g - target[1]!, b - target[2]!),
          threshold = 15 + amount * 180
        if (distance < threshold)
          d[i + 3] = Math.round(255 * Math.max(0, (distance - threshold * 0.6) / (threshold * 0.4)))
        if (slug === 'signature-extractor') d[i] = d[i + 1] = d[i + 2] = 0
      } else if (slug === 'image-color-blindness' || slug === 'color-blindness-simulator') {
        d[i] = 0.625 * r + 0.375 * g
        d[i + 1] = 0.7 * r + 0.3 * g
        d[i + 2] = 0.3 * g + 0.7 * b
      } else if (slug === 'vignette-effect') {
        const x = (((i / 4) % c.width) / c.width) * 2 - 1,
          y = (Math.floor(i / 4 / c.width) / c.height) * 2 - 1,
          factor = 1 - Math.min(0.9, (x * x + y * y) * amount * 0.65)
        d[i] = r * factor
        d[i + 1] = g * factor
        d[i + 2] = b * factor
      }
    }
  context.putImageData(image, 0, 0)
}
async function ico(c: HTMLCanvasElement, sizes = [16, 32, 48, 64, 128, 256]): Promise<Blob> {
  const blobs: Uint8Array[] = []
  for (const size of sizes) {
    const small = canvas(size, size)
    ctx(small).drawImage(c, 0, 0, size, size)
    blobs.push(new Uint8Array(await (await canvasBlob(small)).arrayBuffer()))
  }
  const header = new Uint8Array(6 + sizes.length * 16)
  const view = new DataView(header.buffer)
  view.setUint16(2, 1, true)
  view.setUint16(4, sizes.length, true)
  let offset = header.length
  sizes.forEach((size, i) => {
    const p = 6 + i * 16
    header[p] = size === 256 ? 0 : size
    header[p + 1] = header[p]!
    view.setUint16(p + 4, 1, true)
    view.setUint16(p + 6, 32, true)
    view.setUint32(p + 8, blobs[i]!.length, true)
    view.setUint32(p + 12, offset, true)
    offset += blobs[i]!.length
  })
  return new Blob([header, ...blobs], { type: 'image/x-icon' })
}
const socialSizes: Record<string, [number, number]> = {
  'instagram-post-image': [1080, 1080],
  'instagram-story-image': [1080, 1920],
  'x-post-image': [1600, 900],
  'x-header-image': [1500, 500],
  'linkedin-post-image': [1200, 627],
  'linkedin-banner-image': [1584, 396],
  'youtube-thumbnail-image': [1280, 720],
  'youtube-banner-image': [2560, 1440],
  'og-image-maker': [1200, 630],
  'profile-picture-maker': [512, 512],
  'social-image-maker': [1080, 1080],
  'social-image-resizer': [1080, 1080],
}
const generators = new Set(
  'text-favicon placeholder-image background-generator mesh-gradient-generator pattern-generator noise-texture-generator css-pattern-generator'.split(
    ' ',
  ),
)
export async function runImage(
  slug: string,
  input: KitInput,
  context: KitContext = {},
): Promise<KitResult> {
  if (slug === 'image-to-base64') {
    const f = requireFile(input)
    return textResult(
      `data:${f.type || 'application/octet-stream'};base64,${bytesToBase64(new Uint8Array(await f.arrayBuffer()))}`,
    )
  }
  if (['image-metadata', 'exif-viewer'].includes(slug)) {
    const exifr = await import('exifr')
    const file = requireFile(input),
      image = await loadImage(file)
    return textResult({
      file: file.name,
      type: file.type,
      bytes: file.size,
      width: image.width,
      height: image.height,
      metadata: await exifr.parse(file).catch(() => null),
    })
  }
  const generated = generators.has(slug),
    images: HTMLImageElement[] = []
  for (const f of input.files) {
    if (context.signal?.aborted) throw new Error('Processing cancelled.')
    images.push(await loadImage(f))
  }
  if (!generated && !images.length) throw new Error('Choose an image first.')
  const first = images[0]
  if (slug === 'image-dimensions')
    return textResult(
      images.map((im, n) => ({
        file: input.files[n]!.name,
        width: im.width,
        height: im.height,
        ratio: im.width / im.height,
        megapixels: (im.width * im.height) / 1e6,
      })),
    )
  const cropping = slug.includes('crop') || slug === 'photo-editor' || slug === 'image-transform'
  const croppedWidth =
    first && cropping
      ? Math.min(
          (first.width * num(input, 'cropWidth', 100)) / 100,
          first.width * (1 - num(input, 'cropX') / 100),
        )
      : first?.width
  const croppedHeight =
    first && cropping
      ? Math.min(
          (first.height * num(input, 'cropHeight', 100)) / 100,
          first.height * (1 - num(input, 'cropY') / 100),
        )
      : first?.height
  const width =
    socialSizes[slug]?.[0] ||
    num(input, 'width') ||
    croppedWidth ||
    (slug === 'text-favicon' ? 256 : 1200)
  const height =
    socialSizes[slug]?.[1] ||
    num(input, 'height') ||
    (first
      ? Math.round((croppedHeight! * width) / croppedWidth!)
      : slug === 'text-favicon'
        ? 256
        : 630)
  const base = canvas(width, height),
    baseContext = ctx(base)
  baseContext.fillStyle = opt(input, 'background', '#ffffff')
  if (generated || opt(input, 'format') === 'jpeg') baseContext.fillRect(0, 0, width, height)
  if (generated) {
    if (slug.includes('gradient') || slug === 'background-generator') {
      const gradient = baseContext.createLinearGradient(0, 0, width, height)
      gradient.addColorStop(0, opt(input, 'color'))
      gradient.addColorStop(1, opt(input, 'background'))
      baseContext.fillStyle = gradient
      baseContext.fillRect(0, 0, width, height)
      if (slug === 'mesh-gradient-generator') {
        const radial = baseContext.createRadialGradient(
          width * 0.7,
          height * 0.2,
          0,
          width * 0.7,
          height * 0.2,
          width * 0.7,
        )
        radial.addColorStop(0, '#ffffffaa')
        radial.addColorStop(1, '#ffffff00')
        baseContext.fillStyle = radial
        baseContext.fillRect(0, 0, width, height)
      }
    } else if (slug === 'noise-texture-generator') {
      const d = baseContext.getImageData(0, 0, width, height)
      for (let i = 0; i < d.data.length; i += 4) {
        d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255
        d.data[i + 3] = 255
      }
      baseContext.putImageData(d, 0, 0)
    } else if (slug.includes('pattern')) {
      const size = Math.max(4, num(input, 'size', 32))
      baseContext.fillStyle = opt(input, 'color')
      for (let y = size / 2; y < height; y += size)
        for (let x = size / 2; x < width; x += size) {
          baseContext.beginPath()
          baseContext.arc(x, y, Math.max(1, size / 8), 0, Math.PI * 2)
          baseContext.fill()
        }
    } else {
      baseContext.fillStyle = opt(input, 'color')
      baseContext.textAlign = 'center'
      baseContext.textBaseline = 'middle'
      baseContext.font = `bold ${slug === 'text-favicon' ? Math.min(width, height) * 0.65 : num(input, 'size', 32)}px sans-serif`
      baseContext.fillText(
        slug === 'text-favicon'
          ? (input.text || opt(input, 'caption')).slice(0, 3)
          : opt(input, 'caption'),
        width / 2,
        height / 2,
      )
    }
    if (slug === 'css-pattern-generator')
      return textResult(
        `background-color: ${opt(input, 'background')};\nbackground-image: radial-gradient(${opt(input, 'color')} 1px, transparent 1px);\nbackground-size: ${num(input, 'size', 32)}px ${num(input, 'size', 32)}px;`,
      )
  } else if (first) {
    const sx = (num(input, 'cropX') / 100) * first.width,
      sy = (num(input, 'cropY') / 100) * first.height
    const sw = Math.min(first.width - sx, (first.width * num(input, 'cropWidth', 100)) / 100),
      sh = Math.min(first.height - sy, (first.height * num(input, 'cropHeight', 100)) / 100)
    if (slug.includes('crop') || slug === 'photo-editor' || slug === 'image-transform')
      baseContext.drawImage(first, sx, sy, sw, sh, 0, 0, width, height)
    else if (socialSizes[slug]) {
      const scale = Math.max(width / first.width, height / first.height)
      baseContext.drawImage(
        first,
        (width - first.width * scale) / 2,
        (height - first.height * scale) / 2,
        first.width * scale,
        first.height * scale,
      )
    } else baseContext.drawImage(first, 0, 0, width, height)
  }
  if (['color-extractor', 'image-palette'].includes(slug)) {
    const small = canvas(100, 100)
    ctx(small).drawImage(base, 0, 0, 100, 100)
    const { quantize } = await import('gifenc')
    const colors = quantize(ctx(small).getImageData(0, 0, 100, 100).data, 8).map(
      (p) =>
        '#' +
        p
          .slice(0, 3)
          .map((v) => v.toString(16).padStart(2, '0'))
          .join(''),
    )
    return textResult(
      slug === 'image-palette'
        ? colors.map((c, n) => `--color-${n + 1}: ${c};`).join('\n')
        : colors,
    )
  }
  if (slug === 'image-to-ascii') {
    const small = canvas(
      Math.min(160, num(input, 'columns', 80)),
      Math.max(
        1,
        Math.round((base.height / base.width) * Math.min(160, num(input, 'columns', 80)) * 0.5),
      ),
    )
    ctx(small).drawImage(base, 0, 0, small.width, small.height)
    const data = ctx(small).getImageData(0, 0, small.width, small.height).data,
      chars = '@%#*+=-:. '
    let out = ''
    for (let y = 0; y < small.height; y++) {
      for (let x = 0; x < small.width; x++) {
        const p = (y * small.width + x) * 4
        out += chars[Math.min(9, Math.floor(((data[p]! + data[p + 1]! + data[p + 2]!) / 765) * 9))]
      }
      out += '\n'
    }
    return textResult(out)
  }
  if (slug === 'gif-maker') {
    const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
    const gif = GIFEncoder()
    for (const image of images) {
      baseContext.clearRect(0, 0, width, height)
      baseContext.drawImage(image, 0, 0, width, height)
      const rgba = baseContext.getImageData(0, 0, width, height).data,
        palette = quantize(rgba, 256)
      gif.writeFrame(applyPalette(rgba, palette), width, height, {
        palette,
        delay: Math.max(20, num(input, 'size', 100)),
        repeat: 0,
      })
      await new Promise((r) => setTimeout(r, 0))
    }
    gif.finish()
    return fileResult('animation.gif', gif.bytes(), 'image/gif', 'image')
  }
  let output = base
  const grid = ['contact-sheet', 'sprite-sheet-generator'].includes(slug)
  if (
    grid ||
    ['image-combine', 'screenshot-stitch-vertical', 'screenshot-stitch-horizontal'].includes(slug)
  ) {
    const vertical =
        slug === 'screenshot-stitch-vertical' || opt(input, 'direction') === 'vertical',
      columns = grid
        ? Math.min(32, Math.max(1, num(input, 'columns', 3)))
        : vertical
          ? 1
          : images.length,
      rows = Math.ceil(images.length / columns)
    output = canvas(width * columns, height * rows)
    const c = ctx(output)
    c.fillStyle = opt(input, 'background')
    c.fillRect(0, 0, output.width, output.height)
    images.forEach((image, n) =>
      c.drawImage(image, (n % columns) * width, Math.floor(n / columns) * height, width, height),
    )
  } else if (['image-rotate', 'batch-rotate', 'image-transform', 'photo-editor'].includes(slug)) {
    const angle =
      (num(input, 'rotation', slug === 'photo-editor' || slug === 'image-transform' ? 0 : 90) *
        Math.PI) /
      180
    output = canvas(
      Math.round(Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle))),
      Math.round(Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle))),
    )
    const c = ctx(output)
    c.translate(output.width / 2, output.height / 2)
    c.rotate(angle)
    c.drawImage(base, -width / 2, -height / 2)
  } else if (slug === 'image-flip') {
    baseContext.save()
    baseContext.translate(
      opt(input, 'direction') === 'horizontal' ? width : 0,
      opt(input, 'direction') === 'vertical' ? height : 0,
    )
    baseContext.scale(
      opt(input, 'direction') === 'horizontal' ? -1 : 1,
      opt(input, 'direction') === 'vertical' ? -1 : 1,
    )
    baseContext.clearRect(0, 0, width, height)
    baseContext.drawImage(first!, 0, 0, width, height)
    baseContext.restore()
  } else if (['rounded-corners', 'circle-crop', 'profile-picture-maker'].includes(slug)) {
    output = canvas(width, height)
    const c = ctx(output)
    c.beginPath()
    if (slug === 'rounded-corners')
      c.roundRect(0, 0, width, height, Math.min(width / 2, height / 2, num(input, 'size', 32)))
    else c.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
    c.clip()
    c.drawImage(base, 0, 0)
  } else if (
    slug === 'image-border' ||
    slug.includes('mockup') ||
    slug.includes('window-frame') ||
    slug === 'screenshot-studio'
  ) {
    const pad = slug === 'image-border' ? num(input, 'size', 32) : 48,
      titlebar =
        slug.includes('window') || slug.includes('browser') || slug === 'screenshot-studio' ? 38 : 0
    output = canvas(width + pad * 2, height + pad * 2 + titlebar)
    const c = ctx(output)
    c.fillStyle = opt(input, 'background')
    c.fillRect(0, 0, output.width, output.height)
    c.fillStyle = '#1e293b'
    c.beginPath()
    c.roundRect(
      pad - 4,
      pad - 4,
      width + 8,
      height + titlebar + 8,
      slug.includes('phone') ? 28 : 10,
    )
    c.fill()
    if (titlebar) {
      ;['#fb7185', '#fbbf24', '#34d399'].forEach((color, n) => {
        c.fillStyle = color
        c.beginPath()
        c.arc(pad + 16 + n * 19, pad + 17, 5, 0, 7)
        c.fill()
      })
    }
    c.drawImage(base, pad, pad + titlebar)
  } else if (['image-pixelate', 'pixel-art-maker', 'image-redact'].includes(slug)) {
    const factor = Math.max(2, num(input, 'size', 16)),
      small = canvas(
        Math.max(1, Math.floor(width / factor)),
        Math.max(1, Math.floor(height / factor)),
      )
    ctx(small).drawImage(base, 0, 0, small.width, small.height)
    baseContext.imageSmoothingEnabled = false
    if (slug === 'image-redact') {
      const x = (width * num(input, 'cropX')) / 100,
        y = (height * num(input, 'cropY')) / 100,
        w = (width * num(input, 'cropWidth', 100)) / 100,
        h = (height * num(input, 'cropHeight', 100)) / 100
      baseContext.save()
      baseContext.beginPath()
      baseContext.rect(x, y, w, h)
      baseContext.clip()
      if (opt(input, 'redaction') === 'blur') {
        baseContext.filter = `blur(${factor}px)`
        baseContext.drawImage(first!, 0, 0, width, height)
      } else if (opt(input, 'redaction') === 'pixelate')
        baseContext.drawImage(small, 0, 0, width, height)
      else {
        baseContext.fillStyle = '#111111'
        baseContext.fillRect(x, y, w, h)
      }
      baseContext.restore()
    } else baseContext.drawImage(small, 0, 0, width, height)
  } else if (
    slug === 'blur-image' ||
    slug === 'hue-shift' ||
    slug === 'image-filters' ||
    slug === 'image-effects'
  ) {
    output = canvas(width, height)
    const c = ctx(output)
    c.filter =
      slug === 'blur-image'
        ? `blur(${num(input, 'amount', 50) / 5}px)`
        : slug === 'hue-shift'
          ? `hue-rotate(${num(input, 'amount', 50) * 3.6}deg)`
          : slug === 'image-filters'
            ? `sepia(${num(input, 'amount', 50)}%) contrast(110%)`
            : `saturate(${100 + num(input, 'amount', 50) * 3}%) contrast(120%)`
    c.drawImage(base, 0, 0)
  } else if (slug === 'halftone-generator') {
    const original = baseContext.getImageData(0, 0, width, height).data,
      size = Math.max(3, num(input, 'size', 12))
    baseContext.fillStyle = '#ffffff'
    baseContext.fillRect(0, 0, width, height)
    baseContext.fillStyle = '#000000'
    for (let y = 0; y < height; y += size)
      for (let x = 0; x < width; x += size) {
        const p = (Math.min(height - 1, y) * width + Math.min(width - 1, x)) * 4,
          radius = ((1 - (original[p]! + original[p + 1]! + original[p + 2]!) / 765) * size) / 2
        baseContext.beginPath()
        baseContext.arc(x + size / 2, y + size / 2, radius, 0, Math.PI * 2)
        baseContext.fill()
      }
  } else pixelEffect(base, slug, input)
  if (slug === 'photo-editor' || slug === 'image-transform') {
    const filtered = canvas(output.width, output.height),
      c = ctx(filtered),
      filter = opt(input, 'filter', 'none'),
      amount = num(input, 'amount', 50)
    c.filter = ['grayscale', 'sepia', 'invert'].includes(filter)
      ? `${filter}(${amount}%)`
      : filter === 'brightness' || filter === 'contrast'
        ? `${filter}(${50 + amount * 2}%)`
        : 'none'
    const flip = opt(input, 'flip', 'none')
    c.translate(
      flip === 'horizontal' ? filtered.width : 0,
      flip === 'vertical' ? filtered.height : 0,
    )
    c.scale(flip === 'horizontal' ? -1 : 1, flip === 'vertical' ? -1 : 1)
    c.drawImage(output, 0, 0)
    output = filtered
    const caption = opt(input, 'caption')
    if (caption && slug === 'photo-editor') {
      c.resetTransform()
      c.filter = 'none'
      c.font = `bold ${num(input, 'size', 32)}px sans-serif`
      c.fillStyle = opt(input, 'color', '#ff6b00')
      c.fillText(caption, 20, Math.max(30, output.height - 20), output.width - 40)
    }
  }
  if (
    [
      'meme-generator',
      'add-caption',
      'add-text-to-image',
      'image-watermark',
      'social-image-maker',
    ].includes(slug)
  ) {
    const c = ctx(output)
    c.font = `bold ${num(input, 'size', 32)}px sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'bottom'
    const text = input.text || opt(input, 'caption')
    c.lineWidth = 4
    c.strokeStyle = '#000000'
    c.fillStyle = opt(input, 'color')
    c.strokeText(text, output.width / 2, output.height - 24, output.width - 32)
    c.fillText(text, output.width / 2, output.height - 24, output.width - 32)
  }
  if (slug === 'image-compare') {
    if (!images[1]) throw new Error('Choose two images to compare.')
    const c = ctx(output)
    c.drawImage(
      images[1],
      images[1].width / 2,
      0,
      images[1].width / 2,
      images[1].height,
      width / 2,
      0,
      width / 2,
      height,
    )
    c.strokeStyle = '#ff6b00'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(width / 2, 0)
    c.lineTo(width / 2, height)
    c.stroke()
  }
  if (slug === 'favicon-generator' || slug === 'image-to-ico' || slug === 'text-favicon') {
    const icon = canvas(192, 192)
    ctx(icon).drawImage(output, 0, 0, 192, 192)
    return {
      files: [
        { name: 'favicon-192.png', blob: await canvasBlob(icon) },
        { name: 'favicon.ico', blob: await ico(output) },
      ],
      preview: 'image',
    }
  }
  if (slug === 'app-icon-generator') {
    const files: KitFile[] = []
    for (const size of [20, 29, 40, 48, 60, 72, 76, 96, 120, 144, 152, 180, 192, 512, 1024]) {
      const icon = canvas(size, size)
      ctx(icon).drawImage(output, 0, 0, size, size)
      files.push({ name: `icon-${size}.png`, blob: await canvasBlob(icon) })
    }
    return { files, preview: 'image' }
  }
  if (slug === 'image-split') {
    const columns = Math.max(1, Math.min(32, num(input, 'columns', 3))),
      rows = Math.max(1, Math.min(32, num(input, 'rows', 3))),
      files: KitFile[] = []
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < columns; x++) {
        const tile = canvas(Math.ceil(width / columns), Math.ceil(height / rows))
        ctx(tile).drawImage(
          output,
          (x * width) / columns,
          (y * height) / rows,
          width / columns,
          height / rows,
          0,
          0,
          tile.width,
          tile.height,
        )
        files.push({ name: `tile-${y + 1}-${x + 1}.png`, blob: await canvasBlob(tile) })
      }
    return { files, preview: 'image' }
  }
  let format = opt(input, 'format', 'png')
  const target = /-to-(png|jpg|webp)$/.exec(slug)?.[1]
  if (target) format = target === 'jpg' ? 'jpeg' : target
  if (['image-compress', 'batch-compress'].includes(slug)) format = 'jpeg'
  if (slug === 'image-optimizer') format = 'webp'
  const blob = await canvasBlob(output, format, num(input, 'quality', 85) / 100),
    actual = blob.type.split('/')[1] || 'png'
  const files: KitFile[] = [{ name: filename(input.files[0]?.name || slug, '.' + actual), blob }]
  const batches =
    slug.startsWith('batch-') || slug === 'batch-images' || slug === 'image-transform' || !!target
  if (batches && input.files.length > 1)
    for (let n = 1; n < input.files.length; n++) {
      context.progress?.(`Processing image ${n + 1} of ${input.files.length}`)
      const result = await runImage(slug, { ...input, files: [input.files[n]!] }, context)
      files.push(...(result.files || []))
      await new Promise((r) => setTimeout(r, 0))
    }
  return {
    files,
    preview: 'image',
    ...(slug === 'sprite-sheet-generator'
      ? {
          text: JSON.stringify(
            images.map((im, n) => ({
              name: input.files[n]!.name,
              x: (n % num(input, 'columns', 3)) * width,
              y: Math.floor(n / num(input, 'columns', 3)) * height,
              width,
              height,
            })),
            null,
            2,
          ),
        }
      : {}),
  }
}
