import type { KitContext, KitFile, KitInput, KitResult } from '../types'
import { bytesToBase64, fileResult, filename, num, opt, requireFile, textResult } from '../common'
import {
  cropRegion,
  resizeDimensions,
  simulateVision,
  sobelPixels,
  imageHex,
  xmlEscape,
  meshPoints,
  meshSvg,
  patternCss,
  clamp,
} from '../image-tools/core'
import { stripImageMetadata } from '../image-tools/metadata'
import { IMAGE_EFFECTS, SYSTEM_IMAGE_FONTS, socialPreset } from '../image-tools/config'

export const IMAGE_SLUGS =
  'color-extractor image-palette favicon-generator text-favicon sprite-sheet-generator placeholder-image image-to-ascii gif-maker contact-sheet meme-generator add-caption photo-editor screenshot-studio image-compress image-convert image-resize image-crop image-rotate image-metadata remove-metadata image-optimizer batch-resize batch-convert batch-compress image-redact image-pixelate image-split image-combine image-dimensions image-compare image-watermark image-watermark-remover image-filters image-effects grayscale-image sepia-filter invert-image duotone-generator posterize-image threshold-image emboss-image edge-detection photo-to-sketch halftone-generator pixel-art-maker colorize-image vignette-effect film-grain blur-image sharpen-image gamma-correction hue-shift solarize-image image-color-blindness image-viewer image-transform image-flip batch-rotate batch-crop image-border rounded-corners circle-crop screenshot-stitch-vertical screenshot-stitch-horizontal browser-mockup macos-window-frame windows-window-frame phone-mockup laptop-mockup jpg-to-png heic-to-jpg png-to-jpg jpg-to-webp png-to-webp webp-to-jpg webp-to-png avif-to-jpg avif-to-png bmp-to-png gif-to-png image-to-ico app-icon-generator remove-background remove-white-background signature-extractor green-screen-remover add-text-to-image image-to-base64 svg-to-png color-blindness-simulator background-generator mesh-gradient-generator pattern-generator noise-texture-generator css-pattern-generator social-image-maker social-image-resizer instagram-post-image instagram-story-image x-post-image x-header-image linkedin-post-image linkedin-banner-image youtube-thumbnail-image youtube-banner-image og-image-maker profile-picture-maker batch-images exif-viewer exif-remover'.split(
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
  if (!['png', 'jpeg', 'webp', 'avif'].includes(format))
    return Promise.reject(new Error('Choose PNG, JPEG, WebP or AVIF.'))
  return new Promise((resolve, reject) =>
    c.toBlob(
      (blob) =>
        blob?.type === 'image/' + format
          ? resolve(blob)
          : reject(
              new Error(
                `This browser cannot encode ${format.toUpperCase()}. Choose another output format.`,
              ),
            ),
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
    else
      d.set(
        sobelPixels(
          d,
          c.width,
          c.height,
          slug === 'photo-to-sketch' || opt(input, 'invert') === 'true',
        ),
      )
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
            ? opt(input, 'screen', 'green') === 'blue'
              ? [0, 0, 255]
              : opt(input, 'screen') === 'custom'
                ? color
                : [0, 255, 0]
            : slug === 'remove-background'
              ? color
              : [255, 255, 255]
        const distance = Math.hypot(r - target[0]!, g - target[1]!, b - target[2]!),
          threshold = 15 + amount * 180
        if (distance < threshold)
          d[i + 3] = Math.round(
            d[i + 3]! * Math.max(0, (distance - threshold * 0.6) / (threshold * 0.4)),
          )
        if (slug === 'green-screen-remover') {
          const channel = opt(input, 'screen', 'green') === 'blue' ? 2 : 1,
            spill = clamp(num(input, 'spill', 60) / 100, 0, 1)
          const otherMax = channel === 1 ? Math.max(r, b) : Math.max(r, g)
          d[i + channel] = d[i + channel]! - Math.max(0, d[i + channel]! - otherMax) * spill
        }
        if (slug === 'signature-extractor') d[i] = d[i + 1] = d[i + 2] = 0
      } else if (slug === 'image-color-blindness' || slug === 'color-blindness-simulator') {
        const simulated = simulateVision(
          [r, g, b],
          opt(input, 'vision', 'deuteranopia'),
          clamp(num(input, 'severity', 100) / 100, 0, 1),
        )
        d[i] = simulated[0]!
        d[i + 1] = simulated[1]!
        d[i + 2] = simulated[2]!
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
function drawSocialPhoto(
  c: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  input: KitInput,
) {
  const fit = opt(input, 'fit', 'cover'),
    base =
      fit === 'contain'
        ? Math.min(width / image.width, height / image.height)
        : Math.max(width / image.width, height / image.height)
  const scale = base * clamp(num(input, 'photoScale', 100) / 100, 0.1, 4),
    w = image.width * scale,
    h = image.height * scale
  c.drawImage(
    image,
    (width - w) * clamp(num(input, 'photoX', 50) / 100, 0, 1),
    (height - h) * clamp(num(input, 'photoY', 50) / 100, 0, 1),
    w,
    h,
  )
}
function drawPattern(c: CanvasRenderingContext2D, width: number, height: number, input: KitInput) {
  const pattern = opt(input, 'pattern', 'dots'),
    size = num(input, 'size', 32),
    stroke = num(input, 'stroke', 2),
    foreground = opt(input, 'color', '#ff6b00'),
    background = opt(input, 'background', '#ffffff')
  patternCss(pattern, foreground, background, size, stroke)
  c.fillStyle = background
  c.fillRect(0, 0, width, height)
  c.fillStyle = c.strokeStyle = foreground
  c.lineWidth = stroke
  if (pattern === 'dots')
    for (let y = size / 2; y < height; y += size)
      for (let x = size / 2; x < width; x += size) {
        c.beginPath()
        c.arc(x, y, Math.min(stroke, size / 2), 0, Math.PI * 2)
        c.fill()
      }
  else if (pattern === 'grid') {
    c.beginPath()
    for (let x = 0; x <= width; x += size) {
      c.moveTo(x, 0)
      c.lineTo(x, height)
    }
    for (let y = 0; y <= height; y += size) {
      c.moveTo(0, y)
      c.lineTo(width, y)
    }
    c.stroke()
  } else if (pattern === 'stripes') {
    c.beginPath()
    for (let x = -height; x <= width; x += size) {
      c.moveTo(x, 0)
      c.lineTo(x + height, height)
    }
    c.stroke()
  } else if (pattern === 'waves') {
    c.beginPath()
    for (let y = -size; y <= height + size; y += size)
      for (let x = 0; x <= width; x += 2) {
        const v = y + (Math.sin((x / size) * Math.PI * 2) * size) / 4
        x ? c.lineTo(x, v) : c.moveTo(x, v)
      }
    c.stroke()
  } else if (pattern === 'checks') {
    for (let y = 0; y < height; y += size)
      for (let x = 0; x < width; x += size)
        if ((Math.floor(x / size) + Math.floor(y / size)) % 2 === 0) c.fillRect(x, y, size, size)
  } else if (pattern === 'diamonds') {
    c.beginPath()
    for (let y = 0; y < height + size; y += size)
      for (let x = 0; x < width + size; x += size) {
        c.moveTo(x, y - size / 2)
        c.lineTo(x + size / 2, y)
        c.lineTo(x, y + size / 2)
        c.lineTo(x - size / 2, y)
        c.closePath()
      }
    c.stroke()
  } else {
    const radius = size / 2,
      dy = Math.sqrt(3) * radius
    c.beginPath()
    for (let row = -1; row < height / dy + 1; row++)
      for (let col = -1; col < width / (radius * 1.5) + 1; col++) {
        const x = col * radius * 1.5,
          y = row * dy + (col % 2 ? dy / 2 : 0)
        for (let n = 0; n < 6; n++) {
          const px = x + radius * Math.cos((n * Math.PI) / 3),
            py = y + radius * Math.sin((n * Math.PI) / 3)
          n ? c.lineTo(px, py) : c.moveTo(px, py)
        }
        c.closePath()
      }
    c.stroke()
  }
}
function wrappedLines(c: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (text.length > 50000) throw new Error('Keep image captions below 50,000 characters.')
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line + ' ' + word : word
      if (line && c.measureText(next).width > maxWidth) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  return lines
}
function drawWrapped(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  outline = false,
) {
  const lines = wrappedLines(c, text, maxWidth)
  lines.forEach((line, index) => {
    if (outline) c.strokeText(line, x, y + index * lineHeight, maxWidth)
    c.fillText(line, x, y + index * lineHeight, maxWidth)
  })
  return lines.length
}
function captionFont(input: KitInput) {
  const font = opt(input, 'font', 'Arial')
  if (!SYSTEM_IMAGE_FONTS.includes(font)) throw new Error('Choose a supported font.')
  return font.includes(' ') ? `"${font}"` : font
}
function captionImage(source: HTMLCanvasElement, slug: string, input: KitInput): HTMLCanvasElement {
  const size = clamp(num(input, 'size', 32), 8, 512),
    text = input.text || opt(input, 'caption'),
    placement = opt(input, 'captionPlacement', 'overlay')
  let output = source
  const measure = ctx(source)
  measure.font = `bold ${size}px ${captionFont(input)}`
  const captionLines = wrappedLines(measure, text, source.width - 24).length
  const memeLines =
    slug === 'meme-generator'
      ? Math.max(
          wrappedLines(measure, opt(input, 'topText', text), source.width - 24).length,
          wrappedLines(measure, opt(input, 'bottomText'), source.width - 24).length,
        )
      : 0
  const bar = Math.max(
    clamp(num(input, 'captionBarHeight', 120), 20, 1000),
    Math.ceil((memeLines || captionLines) * size * 1.2 + 16),
  )
  if (slug !== 'image-watermark' && placement !== 'overlay') {
    output = canvas(source.width, source.height + bar * (slug === 'meme-generator' ? 2 : 1))
    const c = ctx(output)
    c.fillStyle = opt(input, 'background', '#111111')
    c.fillRect(0, 0, output.width, output.height)
    c.drawImage(source, 0, placement === 'above' || slug === 'meme-generator' ? bar : 0)
  }
  const c = ctx(output)
  c.save()
  c.font = `bold ${size}px ${captionFont(input)}`
  c.fillStyle = opt(input, 'color', '#ffffff')
  c.strokeStyle = opt(input, 'strokeColor', '#000000')
  c.lineWidth = clamp(num(input, 'strokeWidth', slug === 'meme-generator' ? 3 : 0), 0, 20)
  c.lineJoin = 'round'
  c.textAlign = 'center'
  c.textBaseline = 'top'
  if (slug === 'image-watermark') {
    c.globalAlpha = clamp(num(input, 'opacity', 40) / 100, 0, 1)
    const rotation = (num(input, 'watermarkRotation', 0) * Math.PI) / 180
    if (opt(input, 'tile') === 'true') {
      const extent = Math.hypot(output.width, output.height),
        gap = clamp(num(input, 'tileGap', 100), 10, 1000),
        dx = Math.max(size * 2, c.measureText(text).width + gap),
        dy = size * 1.5 + gap
      if (((extent * 2) / dx + 1) * ((extent * 2) / dy + 1) > 50000)
        throw new Error(
          'Increase watermark size or spacing to keep the repeat grid below 50,000 items.',
        )
      c.translate(output.width / 2, output.height / 2)
      c.rotate(rotation)
      for (let y = -extent; y < extent; y += dy)
        for (let x = -extent; x < extent; x += dx) c.fillText(text, x, y)
    } else {
      c.translate(
        (output.width * num(input, 'textX', 50)) / 100,
        (output.height * num(input, 'textY', 90)) / 100,
      )
      c.rotate(rotation)
      c.textBaseline = 'middle'
      c.fillText(text, 0, 0, output.width * 0.95)
    }
  } else if (slug === 'meme-generator') {
    drawWrapped(
      c,
      opt(input, 'topText', text),
      output.width / 2,
      placement === 'bars'
        ? Math.max(
            8,
            (bar -
              wrappedLines(c, opt(input, 'topText', text), output.width - 24).length *
                size *
                1.15) /
              2,
          )
        : Math.max(10, size * 0.2),
      output.width - 24,
      size * 1.15,
      c.lineWidth > 0,
    )
    const bottom = opt(input, 'bottomText')
    const lines = wrappedLines(c, bottom, output.width - 24).length
    drawWrapped(
      c,
      bottom,
      output.width / 2,
      placement === 'bars'
        ? bar + source.height + Math.max(8, (bar - lines * size * 1.15) / 2)
        : output.height - 12 - lines * size * 1.15,
      output.width - 24,
      size * 1.15,
      c.lineWidth > 0,
    )
  } else {
    const position = opt(input, 'position', 'bottom'),
      x = position === 'custom' ? (output.width * num(input, 'textX', 50)) / 100 : output.width / 2
    const y =
      placement === 'above'
        ? Math.max(8, (bar - captionLines * size * 1.2) / 2)
        : placement === 'below'
          ? source.height + Math.max(8, (bar - captionLines * size * 1.2) / 2)
          : position === 'top'
            ? 12
            : position === 'center'
              ? output.height / 2 - (captionLines * size * 1.2) / 2
              : position === 'custom'
                ? (output.height * num(input, 'textY', 90)) / 100
                : output.height - captionLines * size * 1.2 - 12
    drawWrapped(c, text, x, y, output.width - 24, size * 1.2, c.lineWidth > 0)
  }
  c.restore()
  return output
}
function drawSocialHeadline(output: HTMLCanvasElement, input: KitInput) {
  const c = ctx(output),
    size = clamp(num(input, 'fontSize', 64), 8, 256),
    x = (output.width * num(input, 'headlineX', 8)) / 100,
    y = (output.height * num(input, 'headlineY', 65)) / 100,
    max = output.width * clamp(num(input, 'headlineWidth', 84) / 100, 0.1, 1)
  c.fillStyle = `rgba(0,0,0,${clamp(num(input, 'overlayOpacity', 25) / 100, 0, 1)})`
  c.fillRect(0, 0, output.width, output.height)
  c.font = `bold ${size}px ${captionFont(input)}`
  c.textBaseline = 'top'
  c.fillStyle = opt(input, 'color', '#ffffff')
  const lines = drawWrapped(c, input.text || opt(input, 'caption'), x, y, max, size * 1.2)
  if (opt(input, 'subheading')) {
    c.font = `${size * 0.45}px ${captionFont(input)}`
    drawWrapped(c, opt(input, 'subheading'), x, y + lines * size * 1.2 + 12, max, size * 0.6)
  }
}
function drawImageFrame(base: HTMLCanvasElement, slug: string, input: KitInput): HTMLCanvasElement {
  const width = base.width,
    height = base.height,
    pad = clamp(num(input, 'size', slug === 'image-border' ? 32 : 48), 0, 512),
    device = opt(input, 'deviceColor', '#1f2937'),
    background = opt(input, 'background', '#e2e8f0')
  if (slug === 'image-border') {
    const shadow = clamp(num(input, 'shadow'), 0, 200),
      sx = clamp(num(input, 'shadowX'), -200, 200),
      sy = clamp(num(input, 'shadowY', 8), -200, 200),
      extra = shadow ? Math.ceil(shadow * 2 + Math.max(Math.abs(sx), Math.abs(sy))) : 0
    const out = canvas(width + pad * 2 + extra * 2, height + pad * 2 + extra * 2),
      c = ctx(out),
      radius = clamp(num(input, 'radius'), 0, Math.min(width, height) / 2)
    c.save()
    c.shadowColor = opt(input, 'shadowColor', '#1f2937')
    c.shadowBlur = shadow
    c.shadowOffsetX = sx
    c.shadowOffsetY = sy
    c.fillStyle = background
    c.beginPath()
    c.roundRect(extra, extra, width + pad * 2, height + pad * 2, radius + pad)
    c.fill()
    c.restore()
    c.save()
    c.beginPath()
    c.roundRect(extra + pad, extra + pad, width, height, radius)
    c.clip()
    c.drawImage(base, extra + pad, extra + pad)
    c.restore()
    return out
  }
  const phone = slug === 'phone-mockup',
    laptop = slug === 'laptop-mockup',
    windows = slug === 'windows-window-frame',
    bar = phone ? 0 : laptop ? 0 : 38,
    bezel = phone ? 12 : laptop ? 12 : 4,
    bottom = phone ? 16 : laptop ? 26 : 4,
    notch = phone ? 24 : 0,
    lip = laptop ? 46 : 0
  const extra = laptop ? 50 : 0,
    out = canvas(width + 2 * (pad + bezel + extra), height + 2 * pad + bezel + bottom + bar + lip),
    c = ctx(out),
    left = pad + bezel + extra,
    top = pad + bezel + bar
  c.fillStyle = background
  c.fillRect(0, 0, out.width, out.height)
  c.fillStyle = device
  c.beginPath()
  c.roundRect(
    left - bezel,
    top - bezel - bar,
    width + bezel * 2,
    height + bezel + bottom + bar,
    phone ? 42 : laptop ? 16 : 10,
  )
  c.fill()
  c.save()
  c.beginPath()
  c.roundRect(left, top, width, height, phone ? 32 : laptop ? 4 : 0)
  c.clip()
  c.drawImage(base, left, top)
  c.restore()
  if (phone) {
    c.fillStyle = device
    c.beginPath()
    c.roundRect(left + width * 0.3, top - 1, width * 0.4, notch, [0, 0, 16, 16])
    c.fill()
    c.fillStyle = '#ffffffaa'
    c.beginPath()
    c.roundRect(left + width * 0.35, top + height - 13, width * 0.3, 4, 2)
    c.fill()
    c.fillStyle = device
    c.fillRect(left - bezel - 3, top + height * 0.2, 3, 50)
    c.fillRect(left + width + bezel, top + height * 0.25, 3, 65)
  } else if (laptop) {
    c.fillStyle = '#94a3b8'
    c.beginPath()
    const y = top + height + bottom
    c.moveTo(left - bezel, y)
    c.lineTo(left + width + bezel, y)
    c.lineTo(out.width - pad, y + lip * 0.7)
    c.quadraticCurveTo(out.width - pad, y + lip, pad + out.width / 2 - pad, y + lip)
    c.lineTo(pad, y + lip)
    c.lineTo(pad, y + lip * 0.7)
    c.closePath()
    c.fill()
    c.fillStyle = '#64748b'
    c.beginPath()
    c.roundRect(out.width / 2 - width * 0.12, y, width * 0.24, 8, [0, 0, 6, 6])
    c.fill()
    c.fillStyle = '#94a3b8'
    c.beginPath()
    c.arc(out.width / 2, pad + 6, 2, 0, Math.PI * 2)
    c.fill()
  } else if (windows) {
    c.fillStyle = '#e2e8f0'
    c.font = '13px Arial'
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    c.fillText(opt(input, 'title', 'Preview'), left + 12, top - bar / 2, width - 130)
    c.strokeStyle = '#e2e8f0'
    c.lineWidth = 1.2
    const y = top - bar / 2,
      x = left + width - 100
    c.beginPath()
    c.moveTo(x, y + 3)
    c.lineTo(x + 11, y + 3)
    c.stroke()
    c.strokeRect(x + 36, y - 5, 10, 10)
    c.beginPath()
    c.moveTo(x + 72, y - 5)
    c.lineTo(x + 82, y + 5)
    c.moveTo(x + 82, y - 5)
    c.lineTo(x + 72, y + 5)
    c.stroke()
  } else {
    ;['#fb7185', '#fbbf24', '#34d399'].forEach((v, n) => {
      c.fillStyle = v
      c.beginPath()
      c.arc(left + 16 + n * 19, top - 19, 5, 0, Math.PI * 2)
      c.fill()
    })
  }
  return out
}
export async function runImage(
  slug: string,
  input: KitInput,
  context: KitContext = {},
): Promise<KitResult> {
  if (slug === 'image-effects') {
    const effect = opt(input, 'effect', 'duotone')
    if (!IMAGE_EFFECTS.includes(effect)) throw new Error('Choose a supported image effect.')
    slug = (
      {
        duotone: 'duotone-generator',
        halftone: 'halftone-generator',
        sketch: 'photo-to-sketch',
        emboss: 'emboss-image',
        edges: 'edge-detection',
        posterize: 'posterize-image',
        threshold: 'threshold-image',
        grayscale: 'grayscale-image',
        sepia: 'sepia-filter',
        invert: 'invert-image',
        pixelate: 'image-pixelate',
        blur: 'blur-image',
        sharpen: 'sharpen-image',
        colorize: 'colorize-image',
        vignette: 'vignette-effect',
        grain: 'film-grain',
        gamma: 'gamma-correction',
        hue: 'hue-shift',
        solarize: 'solarize-image',
        saturation: 'color-saturation',
        brightness: 'color-brightness',
      } as Record<string, string>
    )[effect]!
  }
  const sequentialBatch =
    slug.startsWith('batch-') ||
    ['batch-images', 'image-transform', 'image-watermark', 'image-convert'].includes(slug) ||
    /-to-(png|jpg|webp)$/.test(slug)
  if (sequentialBatch && input.files.length > 1) {
    const files: KitFile[] = []
    for (const [index, file] of input.files.entries()) {
      if (context.signal?.aborted) throw new Error('Processing cancelled.')
      context.progress?.(`Processing image ${index + 1} of ${input.files.length}`)
      const result = await runImage(slug, { ...input, files: [file] }, context)
      for (const entry of result.files || []) {
        const duplicate = files.some((other) => other.name === entry.name)
        files.push({ ...entry, name: duplicate ? `${index + 1}-${entry.name}` : entry.name })
      }
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { files, preview: 'image' }
  }
  if (['remove-metadata', 'exif-remover'].includes(slug)) {
    requireFile(input)
    const files: KitFile[] = [],
      summary: unknown[] = []
    for (const file of input.files) {
      const original = new Uint8Array(await file.arrayBuffer()),
        clean = stripImageMetadata(original, opt(input, 'preserveProfile', 'true') === 'true')
      files.push({
        name: filename(file.name, '.' + clean.extension),
        blob: new Blob([clean.bytes], { type: clean.type }),
      })
      summary.push({
        file: file.name,
        originalBytes: original.length,
        outputBytes: clean.bytes.length,
        removedBytes: original.length - clean.bytes.length,
      })
    }
    return { files, preview: 'image', text: JSON.stringify(summary, null, 2) }
  }
  let paletteResult: KitResult | undefined
  if (
    ['image-color-blindness', 'color-blindness-simulator'].includes(slug) &&
    opt(input, 'palette').trim()
  ) {
    const values = opt(input, 'palette')
      .split(/[\s,;]+/)
      .filter(Boolean)
    if (values.length > 100) throw new Error('Compare up to 100 palette colors.')
    const entries = values.map((value) => {
      const original = imageHex(value),
        simulated = simulateVision(
          hex(original),
          opt(input, 'vision', 'deuteranopia'),
          clamp(num(input, 'severity', 100) / 100, 0, 1),
        )
      return {
        original,
        simulated: '#' + simulated.map((c) => c.toString(16).padStart(2, '0')).join(''),
      }
    })
    paletteResult = {
      text: JSON.stringify(entries, null, 2),
      html: `<div style="display:grid;gap:8px">${entries.map((p) => `<div style="display:flex;min-height:60px"><span style="flex:1;background:${p.original};padding:10px;color:#111;text-shadow:0 0 3px white">${p.original}</span><span style="flex:1;background:${p.simulated};padding:10px;color:#111;text-shadow:0 0 3px white">${p.simulated}</span></div>`).join('')}</div>`,
    }
    if (!input.files.length) return paletteResult
  }
  if (slug === 'css-pattern-generator') {
    const css = patternCss(
      opt(input, 'pattern', 'dots'),
      opt(input, 'color', '#ff6b00'),
      opt(input, 'background', '#ffffff'),
      num(input, 'size', 32),
      num(input, 'stroke', 2),
    )
    return { text: css, html: `<div style="min-height:280px;${css}"></div>` }
  }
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
  if (slug === 'heic-to-jpg') {
    if (!input.files.length) throw new Error('Choose one or more iPhone HEIC / HEIF photos.')
    const quality = clamp(num(input, 'quality', 92) / 100, 0.1, 1)
    const targetFmt = opt(input, 'format', 'jpeg') === 'png' ? 'image/png' : 'image/jpeg'
    const ext = targetFmt === 'image/png' ? '.png' : '.jpg'
    const outFiles: KitFile[] = []
    for (const f of input.files) {
      if (context.signal?.aborted) throw new Error('Processing cancelled.')
      let blob: Blob
      const looksHeic = /\.(heic|heif)$/i.test(f.name) || /heic|heif/i.test(f.type)
      if (looksHeic) {
        try {
          const { heicTo } = await import('heic-to')
          blob = await heicTo({ blob: f, type: targetFmt, quality })
        } catch {
          // Fallback to native browser decoding (Safari / macOS)
          const img = await loadImage(f)
          const c = canvas(img.width, img.height)
          const g = ctx(c)
          if (targetFmt === 'image/jpeg') {
            g.fillStyle = '#ffffff'
            g.fillRect(0, 0, c.width, c.height)
          }
          g.drawImage(img, 0, 0)
          blob = await canvasBlob(c, targetFmt, quality)
        }
      } else {
        const img = await loadImage(f)
        const c = canvas(img.width, img.height)
        const g = ctx(c)
        if (targetFmt === 'image/jpeg') {
          g.fillStyle = '#ffffff'
          g.fillRect(0, 0, c.width, c.height)
        }
        g.drawImage(img, 0, 0)
        blob = await canvasBlob(c, targetFmt, quality)
      }
      outFiles.push({ name: filename(f.name, ext), blob })
    }
    return {
      files: outFiles,
      preview: 'image',
      text: `Converted ${outFiles.length} photo${outFiles.length > 1 ? 's' : ''} locally in your browser.`,
    }
  }
  const generated = generators.has(slug) || slug === 'social-image-maker',
    images: HTMLImageElement[] = []
  let sourcePixels = 0
  for (const f of input.files) {
    if (context.signal?.aborted) throw new Error('Processing cancelled.')
    const image = await loadImage(f)
    sourcePixels += image.width * image.height
    if (sourcePixels > 128000000)
      throw new Error(
        'Open images totaling less than 128 megapixels, or process them in smaller batches.',
      )
    images.push(image)
  }
  if (context.signal?.aborted) throw new Error('Processing cancelled.')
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
  const region = first
    ? cropRegion(first.width, first.height, cropping ? input.options : {})
    : undefined
  const dimensions = resizeDimensions(
    cropping ? region?.width || 1200 : first?.width || 1200,
    cropping ? region?.height || 630 : first?.height || 630,
    input.options,
  )
  const preset = socialSizes[slug] ? socialPreset(slug, input.options) : undefined
  const width = preset?.width || (slug === 'text-favicon' ? 256 : dimensions.width)
  const height = preset?.height || (slug === 'text-favicon' ? 256 : dimensions.height)
  if (
    opt(input, 'format') === 'svg' &&
    (slug === 'placeholder-image' || slug === 'mesh-gradient-generator')
  ) {
    if (width > 8192 || height > 8192 || width * height > 24000000)
      throw new Error('Use dimensions up to 8192 px and 24 megapixels.')
    const svg =
      slug === 'mesh-gradient-generator'
        ? meshSvg(
            width,
            height,
            meshPoints(opt(input, 'mesh', '#f9a8d4,#a5b4fc,#fdba74')),
            opt(input, 'background', '#ffffff'),
          )
        : `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${imageHex(opt(input, 'background', '#e2e8f0'))}"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="${num(input, 'size', 48)}" fill="${imageHex(opt(input, 'color', '#64748b'))}">${xmlEscape(opt(input, 'caption') || `${width} × ${height}`)}</text></svg>`
    return fileResult(slug + '.svg', svg, 'image/svg+xml', 'image')
  }
  const base = canvas(width, height),
    baseContext = ctx(base)
  baseContext.fillStyle = opt(input, 'background', '#ffffff')
  if (generated || opt(input, 'format') === 'jpeg') baseContext.fillRect(0, 0, width, height)
  if (slug === 'social-image-maker') {
    baseContext.fillRect(0, 0, width, height)
    if (first) drawSocialPhoto(baseContext, first, width, height, input)
  } else if (generated) {
    if (slug.includes('gradient') || slug === 'background-generator') {
      const gradient = baseContext.createLinearGradient(0, 0, width, height)
      gradient.addColorStop(0, opt(input, 'color', '#ff6b00'))
      gradient.addColorStop(1, opt(input, 'background', '#ffffff'))
      baseContext.fillStyle = gradient
      baseContext.fillRect(0, 0, width, height)
      if (slug === 'mesh-gradient-generator') {
        baseContext.fillStyle = opt(input, 'background', '#ffffff')
        baseContext.fillRect(0, 0, width, height)
        for (const point of meshPoints(opt(input, 'mesh', '#f9a8d4,#a5b4fc,#fdba74'))) {
          const radial = baseContext.createRadialGradient(
            (width * point.x) / 100,
            (height * point.y) / 100,
            0,
            (width * point.x) / 100,
            (height * point.y) / 100,
            (Math.max(width, height) * point.radius) / 100,
          )
          radial.addColorStop(0, point.color)
          radial.addColorStop(1, point.color + '00')
          baseContext.fillStyle = radial
          baseContext.fillRect(0, 0, width, height)
        }
      }
    } else if (slug === 'noise-texture-generator') {
      const d = baseContext.getImageData(0, 0, width, height)
      for (let i = 0; i < d.data.length; i += 4) {
        d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255
        d.data[i + 3] = 255
      }
      baseContext.putImageData(d, 0, 0)
    } else if (slug.includes('pattern')) {
      drawPattern(baseContext, width, height, input)
    } else {
      baseContext.fillStyle = opt(input, 'color')
      baseContext.textAlign = 'center'
      baseContext.textBaseline = 'middle'
      baseContext.font = `bold ${slug === 'text-favicon' ? Math.min(width, height) * 0.65 : num(input, 'size', 32)}px sans-serif`
      baseContext.fillText(
        slug === 'text-favicon'
          ? (input.text || opt(input, 'caption')).slice(0, 3)
          : opt(input, 'caption') || `${width} × ${height}`,
        width / 2,
        height / 2,
      )
    }
    if (slug === 'css-pattern-generator')
      return textResult(
        `background-color: ${opt(input, 'background')};\nbackground-image: radial-gradient(${opt(input, 'color')} 1px, transparent 1px);\nbackground-size: ${num(input, 'size', 32)}px ${num(input, 'size', 32)}px;`,
      )
  } else if (first) {
    if (slug.includes('crop') || slug === 'photo-editor' || slug === 'image-transform')
      baseContext.drawImage(
        first,
        region!.x,
        region!.y,
        region!.width,
        region!.height,
        0,
        0,
        width,
        height,
      )
    else if (socialSizes[slug]) {
      drawSocialPhoto(baseContext, first, width, height, input)
    } else if (slug.includes('mockup')) drawSocialPhoto(baseContext, first, width, height, input)
    else baseContext.drawImage(first, 0, 0, width, height)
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
      Math.min(240, Math.max(10, num(input, 'columns', 80))),
      Math.max(
        1,
        Math.min(
          4096,
          Math.round(
            (base.height / base.width) *
              Math.min(240, Math.max(10, num(input, 'columns', 80))) *
              0.5,
          ),
        ),
      ),
    )
    ctx(small).fillStyle = '#ffffff'
    ctx(small).fillRect(0, 0, small.width, small.height)
    ctx(small).drawImage(base, 0, 0, small.width, small.height)
    const data = ctx(small).getImageData(0, 0, small.width, small.height).data,
      mode = opt(input, 'asciiMode', 'ascii'),
      chars = mode === 'blocks' ? '█▓▒░ ' : '@%#*+=-:. '
    let out = ''
    let html = ''
    for (let y = 0; y < small.height; y++) {
      for (let x = 0; x < small.width; x++) {
        const p = (y * small.width + x) * 4
        const raw = (data[p]! * 0.2126 + data[p + 1]! * 0.7152 + data[p + 2]! * 0.0722) / 255,
          brightness = opt(input, 'invert') === 'true' ? 1 - raw : raw
        const char = chars[Math.min(chars.length - 1, Math.floor(brightness * (chars.length - 1)))]!
        out += char
        html += `<span style="color:rgb(${data[p]},${data[p + 1]},${data[p + 2]})">${char === ' ' ? '&nbsp;' : char}</span>`
      }
      out += '\n'
      html += '\n'
    }
    if (mode === 'colored-html') {
      const document = `<!doctype html><meta charset="utf-8"><title>ASCII image</title><pre style="margin:0;background:#111;white-space:pre;font:${clamp(num(input, 'fontSize', 10), 5, 32)}px/1 monospace">${html}</pre>`
      return {
        text: out,
        html: document,
        files: [
          {
            name: 'ascii-image.html',
            blob: new Blob([document], { type: 'text/html;charset=utf-8' }),
          },
        ],
      }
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
      rows = Math.ceil(images.length / columns),
      labelHeight =
        slug === 'contact-sheet' && opt(input, 'labels', 'true') === 'true'
          ? clamp(num(input, 'labelSize', 14), 8, 72) * 1.8
          : 0
    output = canvas(width * columns, (height + labelHeight) * rows)
    const c = ctx(output)
    c.fillStyle = opt(input, 'background')
    if (!(slug === 'sprite-sheet-generator' && opt(input, 'transparent', 'true') === 'true'))
      c.fillRect(0, 0, output.width, output.height)
    images.forEach((image, n) => {
      const x = (n % columns) * width,
        y = Math.floor(n / columns) * (height + labelHeight)
      if (slug === 'contact-sheet') {
        const ratio = Math.min(width / image.width, height / image.height)
        c.drawImage(
          image,
          x + (width - image.width * ratio) / 2,
          y + (height - image.height * ratio) / 2,
          image.width * ratio,
          image.height * ratio,
        )
      } else c.drawImage(image, x, y, width, height)
      if (labelHeight) {
        c.font = `${num(input, 'labelSize', 14)}px Arial`
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillStyle = opt(input, 'color', '#1f2937')
        c.fillText(input.files[n]!.name, x + width / 2, y + height + labelHeight / 2, width - 8)
      }
    })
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
    const flip = opt(input, 'flip', 'none')
    c.scale(
      flip === 'horizontal' || flip === 'both' ? -1 : 1,
      flip === 'vertical' || flip === 'both' ? -1 : 1,
    )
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
    output = drawImageFrame(base, slug, input)
  } else if (['image-pixelate', 'pixel-art-maker', 'image-redact'].includes(slug)) {
    const factor = Math.max(2, num(input, 'size', 16)),
      small = canvas(
        Math.max(1, Math.floor(width / factor)),
        Math.max(1, Math.floor(height / factor)),
      )
    ctx(small).drawImage(base, 0, 0, small.width, small.height)
    baseContext.imageSmoothingEnabled = false
    if (
      slug === 'image-redact' ||
      (slug === 'image-pixelate' && opt(input, 'region') === 'selection')
    ) {
      const x = (width * num(input, 'cropX')) / 100,
        y = (height * num(input, 'cropY')) / 100,
        w = (width * num(input, 'cropWidth', 100)) / 100,
        h = (height * num(input, 'cropHeight', 100)) / 100
      baseContext.save()
      baseContext.beginPath()
      baseContext.rect(x, y, w, h)
      baseContext.clip()
      if (slug === 'image-redact' && opt(input, 'redaction') === 'blur') {
        baseContext.filter = `blur(${factor}px)`
        baseContext.drawImage(first!, 0, 0, width, height)
      } else if (slug === 'image-pixelate' || opt(input, 'redaction') === 'pixelate')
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
    slug === 'color-saturation' ||
    slug === 'color-brightness' ||
    slug === 'image-filters' ||
    slug === 'image-effects'
  ) {
    output = canvas(width, height)
    const c = ctx(output)
    const looks: Record<string, string> = {
      none: 'none',
      noir: 'grayscale(1) contrast(1.25)',
      warm: 'sepia(.28) saturate(1.2)',
      cool: 'hue-rotate(15deg) saturate(.85)',
      matte: 'contrast(.85) brightness(1.08) saturate(.8)',
      vintage: 'sepia(.5) contrast(.9)',
      fade: 'contrast(.75) brightness(1.15)',
      dramatic: 'contrast(1.5) saturate(.75)',
      grayscale: 'grayscale(1)',
      sepia: 'sepia(1)',
      invert: 'invert(1)',
    }
    const look = opt(input, 'filmLook', 'none')
    if (slug === 'image-filters' && !Object.hasOwn(looks, look))
      throw new Error('Choose a supported film look.')
    c.filter =
      slug === 'blur-image'
        ? `blur(${num(input, 'amount', 50) / 5}px)`
        : slug === 'hue-shift'
          ? `hue-rotate(${num(input, 'amount', 50) * 3.6}deg)`
          : slug === 'image-filters'
            ? looks[look]!
            : slug === 'color-saturation'
              ? `saturate(${num(input, 'amount', 50) * 2}%)`
              : slug === 'color-brightness'
                ? `brightness(${num(input, 'amount', 50) * 2}%)`
                : `saturate(${100 + num(input, 'amount', 50) * 3}%) contrast(120%)`
    if (slug === 'image-filters') {
      c.filter = 'none'
      c.drawImage(base, 0, 0)
      c.filter = looks[look]!
      c.globalAlpha = clamp(num(input, 'amount', 100) / 100, 0, 1)
    }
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
  if (['meme-generator', 'add-caption', 'add-text-to-image', 'image-watermark'].includes(slug))
    output = captionImage(output, slug, input)
  if (slug === 'social-image-maker') drawSocialHeadline(output, input)
  if (slug === 'image-compare') {
    if (images.length !== 2) throw new Error('Choose exactly two images to compare.')
    const c = ctx(output),
      position = clamp(num(input, 'comparePosition', 50), 0, 100) / 100
    c.save()
    if (opt(input, 'compareMode', 'slider') === 'difference') {
      c.globalCompositeOperation = 'difference'
      c.drawImage(images[1]!, 0, 0, width, height)
    } else {
      c.beginPath()
      c.rect(0, 0, width * position, height)
      c.clip()
      c.drawImage(images[1]!, 0, 0, width, height)
    }
    c.restore()
  }
  if (slug === 'favicon-generator' || slug === 'image-to-ico' || slug === 'text-favicon') {
    const files: KitFile[] = []
    let icoBase: HTMLCanvasElement | undefined
    for (const size of [16, 32, 48, 64, 128, 180, 192, 256, 512]) {
      const icon = canvas(size, size),
        c = ctx(icon)
      if (opt(input, 'transparent', 'true') !== 'true') {
        c.fillStyle = opt(input, 'background', '#ffffff')
        c.fillRect(0, 0, size, size)
      }
      const scale =
        opt(input, 'iconFit', 'contain') === 'cover'
          ? Math.max(size / output.width, size / output.height)
          : Math.min(size / output.width, size / output.height)
      c.drawImage(
        output,
        (size - output.width * scale) / 2,
        (size - output.height * scale) / 2,
        output.width * scale,
        output.height * scale,
      )
      if (size === 256) icoBase = icon
      files.push({
        name:
          size === 180
            ? 'apple-touch-icon.png'
            : size === 192 || size === 512
              ? `android-chrome-${size}x${size}.png`
              : `favicon-${size}x${size}.png`,
        blob: await canvasBlob(icon),
      })
    }
    files.push({ name: 'favicon.ico', blob: await ico(icoBase!) })
    files.push({
      name: 'site.webmanifest',
      blob: new Blob(
        [
          JSON.stringify(
            {
              name: 'Your website',
              short_name: 'Website',
              icons: [
                { src: 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
              ],
              theme_color: '#ffffff',
              background_color: '#ffffff',
              display: 'standalone',
            },
            null,
            2,
          ),
        ],
        { type: 'application/manifest+json' },
      ),
    })
    return { files, preview: 'image' }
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
  if (['image-compress', 'batch-compress'].includes(slug)) format = opt(input, 'format', 'jpeg')
  if (slug === 'image-optimizer') format = 'webp'
  if (format === 'jpeg') {
    const c = ctx(output)
    c.save()
    c.globalCompositeOperation = 'destination-over'
    c.fillStyle = opt(input, 'background', '#ffffff')
    c.fillRect(0, 0, output.width, output.height)
    c.restore()
  }
  const blob = await canvasBlob(output, format, num(input, 'quality', 85) / 100),
    actual = blob.type.split('/')[1] || 'png'
  const files: KitFile[] = [{ name: filename(input.files[0]?.name || slug, '.' + actual), blob }]
  let spriteText: string | undefined
  if (slug === 'sprite-sheet-generator') {
    files[0]!.name = 'sprites.' + actual
    const columns = clamp(Math.floor(num(input, 'columns', 3)), 1, 32)
    const entries = images.map((_, index) => ({
      name: input.files[index]!.name,
      className: `sprite-${index + 1}-${input.files[index]!.name.replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')}`,
      x: (index % columns) * width,
      y: Math.floor(index / columns) * height,
      width,
      height,
    }))
    const css =
      `.sprite { display: inline-block; background-image: url("${files[0]!.name.replace(/["\\\r\n]/g, '-')}"); background-repeat: no-repeat; }\n` +
      entries
        .map(
          (entry) =>
            `.${entry.className} { width: ${width}px; height: ${height}px; background-position: ${-entry.x}px ${-entry.y}px; }`,
        )
        .join('\n')
    spriteText = css
    files.push(
      { name: 'sprites.css', blob: new Blob([css], { type: 'text/css' }) },
      {
        name: 'sprites.json',
        blob: new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }),
      },
    )
  }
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
    ...paletteResult,
    files,
    preview: 'image',
    ...(spriteText ? { text: spriteText } : {}),
    ...(['image-compress', 'batch-compress'].includes(slug)
      ? {
          text: JSON.stringify(
            {
              originalBytes: input.files[0]!.size,
              outputBytes: blob.size,
              savedPercent: Number((100 - (blob.size / input.files[0]!.size) * 100).toFixed(1)),
            },
            null,
            2,
          ),
        }
      : {}),
  }
}
