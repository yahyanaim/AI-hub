import type { KitInput, KitResult } from '../types'
import { escapeHtml, fileResult, inputText, num, opt, requireFile, textResult } from '../common'
import { canvas, ctx, loadImage } from './image'

export const DESIGN_SLUGS =
  'color-tools gradient-generator svg-tools palette-generator css-shadow border-radius contrast-checker font-pairing font-inspector svg-optimizer svg-inspector text-shadow-generator glassmorphism-generator neumorphism-generator neo-brutalism-generator css-button-generator css-blob-generator css-noise-generator qr-generator wifi-qr vcard-qr qr-scanner barcode-generator ean-barcode upc-barcode'.split(
    ' ',
  )
function color(value: string): [number, number, number] {
  const match = /^#?([\da-f]{6}|[\da-f]{3})$/i.exec(value.trim())
  if (!match) throw new Error('Enter a HEX color, e.g. #ff6b00.')
  const hex = match[1]!.length === 3 ? Array.from(match[1]!, (c) => c + c).join('') : match[1]!
  return [0, 2, 4].map((n) => parseInt(hex.slice(n, n + 2), 16)) as [number, number, number]
}
function hsl(rgb: number[]) {
  const [r, g, b] = rgb.map((x) => x / 255) as [number, number, number],
    max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    delta = max - min,
    l = (max + min) / 2
  let h = delta
    ? max === r
      ? ((g - b) / delta) % 6
      : max === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4
    : 0
  h = (h * 60 + 360) % 360
  return {
    h,
    s: delta ? delta / (1 - Math.abs(2 * l - 1)) : 0,
    l,
    v: max,
    hsvS: max ? delta / max : 0,
  }
}
const linear = (v: number) =>
  v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4
function colorInfo(rgb: [number, number, number]) {
  const c = hsl(rgb),
    [r, g, b] = rgb.map(linear) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return {
    HEX: '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join(''),
    RGB: `rgb(${rgb.join(' ')})`,
    HSL: `hsl(${c.h.toFixed(2)} ${(c.s * 100).toFixed(2)}% ${(c.l * 100).toFixed(2)}%)`,
    HSV: {
      hue: +c.h.toFixed(2),
      saturation: +(c.hsvS * 100).toFixed(2),
      value: +(c.v * 100).toFixed(2),
    },
    OKLCH: `oklch(${(L * 100).toFixed(3)}% ${Math.hypot(a, bb).toFixed(4)} ${(((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360).toFixed(2)})`,
  }
}
const cssResult = (css: string, label = 'Preview'): KitResult => ({
  text: css,
  html: `<style>body{display:grid;place-items:center;min-height:230px;background:#f1f5f9;font:16px system-ui;padding:30px;box-sizing:border-box}.preview{padding:32px;min-width:140px;min-height:80px;display:grid;place-items:center;${css}}</style><div class="preview">${escapeHtml(label)}</div>`,
})
export async function runDesign(slug: string, input: KitInput): Promise<KitResult> {
  const primary = opt(input, 'color', '#ff6b00'),
    secondary = opt(input, 'background', '#ffffff'),
    size = num(input, 'size', 24),
    blur = num(input, 'blur', 24),
    opacity = num(input, 'opacity', 25) / 100
  const rgb = color(primary),
    other = color(secondary)
  if (slug === 'color-tools') return textResult(colorInfo(color(input.text.trim() || primary)))
  if (slug === 'contrast-checker') {
    const l = (c: number[]) =>
      0.2126 * linear(c[0]!) + 0.7152 * linear(c[1]!) + 0.0722 * linear(c[2]!)
    const a = l(rgb),
      b = l(other),
      ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    return {
      ...textResult({
        ratio: +ratio.toFixed(3),
        normalTextAA: ratio >= 4.5,
        normalTextAAA: ratio >= 7,
        largeTextAA: ratio >= 3,
        largeTextAAA: ratio >= 4.5,
      }),
      html: `<div style="padding:32px;background:${secondary};color:${primary};font:24px system-ui">Preview text — ${ratio.toFixed(2)}:1</div>`,
    }
  }
  if (slug === 'palette-generator') {
    const c = hsl(rgb),
      hues = [0, 30, -30, 120, 180, 240].map(
        (n) => `hsl(${(c.h + n + 360) % 360} ${Math.round(c.s * 100)}% ${Math.round(c.l * 100)}%)`,
      )
    return {
      text: hues.map((c, n) => `--palette-${n + 1}: ${c};`).join('\n'),
      html: `<div style="display:flex;height:220px">${hues.map((c) => `<div style="flex:1;background:${c}"></div>`).join('')}</div>`,
    }
  }
  if (slug === 'gradient-generator')
    return cssResult(
      `background: linear-gradient(${num(input, 'angle', 135)}deg, ${primary}, ${secondary});`,
      '',
    )
  if (slug === 'css-shadow')
    return cssResult(
      `background: ${secondary}; border-radius: ${size}px; box-shadow: ${num(input, 'offsetX')}px ${num(input, 'offsetY', 12)}px ${blur}px rgba(${rgb.join(',')}, ${opacity});`,
    )
  if (slug === 'text-shadow-generator')
    return cssResult(
      `color: ${primary}; text-shadow: ${num(input, 'offsetX')}px ${num(input, 'offsetY', 12)}px ${blur}px ${secondary};`,
      input.text || 'AIHubTools',
    )
  if (slug === 'border-radius')
    return cssResult(`background: ${primary}; border-radius: ${size}px; color: white;`)
  if (slug === 'glassmorphism-generator')
    return cssResult(
      `background: rgba(${rgb.join(',')},${opacity}); backdrop-filter: blur(${blur}px) saturate(180%); -webkit-backdrop-filter: blur(${blur}px) saturate(180%); border: 1px solid rgba(255,255,255,.6); border-radius: ${size}px; box-shadow: 0 12px 32px #0f172a20, inset 0 1px 0 #ffffffaa;`,
    )
  if (slug === 'neumorphism-generator')
    return cssResult(
      `background: ${secondary}; border-radius: ${size}px; box-shadow: ${size / 2}px ${size / 2}px ${blur}px #00000025, -${size / 2}px -${size / 2}px ${blur}px #ffffffdd;`,
    )
  if (slug === 'neo-brutalism-generator')
    return cssResult(
      `background: ${primary}; border: 3px solid #111; border-radius: ${size}px; box-shadow: 8px 8px 0 #111; color: #111; font-weight: 700;`,
    )
  if (slug === 'css-button-generator')
    return cssResult(
      `background: ${primary}; color: ${secondary}; border: 0; border-radius: ${size}px; padding: 12px 24px; cursor: pointer; font: 600 16px system-ui;`,
      input.text || 'Button',
    )
  if (slug === 'css-blob-generator')
    return {
      ...fileResult(
        'blob.svg',
        `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500"><path fill="${primary}" d="M250 30 C${450 - size} 10 490 160 450 270 C420 430 280 500 150 440 C10 400 0 220 60 110 C100 30 180 60 250 30Z"/></svg>`,
        'image/svg+xml',
        'image',
      ),
    }
  if (slug === 'css-noise-generator')
    return cssResult(
      `background-color: ${primary}; background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' opacity='${opacity}' filter='url(%23n)'/%3E%3C/svg%3E");`,
    )
  if (slug === 'font-pairing')
    return {
      text: 'Heading: Georgia, serif\nBody: system-ui, sans-serif',
      html: `<section style="padding:24px;color:#1e293b"><h1 style="font:42px Georgia,serif;margin:0 0 16px">${escapeHtml(input.text || 'Good type, clearly paired.')}</h1><p style="font:17px/1.7 system-ui,sans-serif">${escapeHtml(input.secondary || 'A serif headline and a clear sans serif body. Try your own text to compare rhythm, size and readability.')}</p></section>`,
    }
  if (slug === 'font-inspector') {
    const file = requireFile(input),
      bytes = await file.arrayBuffer(),
      view = new DataView(bytes)
    if (bytes.byteLength < 12) throw new Error('Choose an OpenType or TrueType font.')
    const tables = view.getUint16(4),
      out: unknown[] = []
    for (let n = 0; n < tables; n++) {
      const offset = 12 + n * 16
      if (offset + 16 > bytes.byteLength) break
      const tag = String.fromCharCode(...new Uint8Array(bytes, offset, 4)),
        tableOffset = view.getUint32(offset + 8),
        length = view.getUint32(offset + 12)
      out.push({ tag, offset: tableOffset, bytes: length })
    }
    return textResult({ name: file.name, bytes: file.size, tables: out })
  }
  if (['svg-tools', 'svg-optimizer', 'svg-inspector'].includes(slug)) {
    const text = await inputText(input),
      document = new DOMParser().parseFromString(text, 'image/svg+xml')
    if (document.querySelector('parsererror') || document.documentElement.localName !== 'svg')
      throw new Error('Enter a valid SVG document.')
    if (slug === 'svg-inspector')
      return textResult({
        width: document.documentElement.getAttribute('width'),
        height: document.documentElement.getAttribute('height'),
        viewBox: document.documentElement.getAttribute('viewBox'),
        elements: document.querySelectorAll('*').length,
        paths: document.querySelectorAll('path').length,
        ids: Array.from(document.querySelectorAll('[id]'), (e) => e.id),
        bytes: new TextEncoder().encode(text).length,
      })
    document.querySelectorAll('script,foreignObject,metadata').forEach((e) => e.remove())
    document.querySelectorAll('*').forEach((e) => {
      for (const attr of [...e.attributes])
        if (/^on/i.test(attr.name) || (/(?:href|src)$/.test(attr.name) && !/^#/.test(attr.value)))
          e.removeAttribute(attr.name)
    })
    const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT),
      comments: Node[] = []
    while (walker.nextNode()) comments.push(walker.currentNode)
    comments.forEach((e) => e.parentNode?.removeChild(e))
    return fileResult(
      'optimized.svg',
      new XMLSerializer().serializeToString(document.documentElement),
      'image/svg+xml',
      'image',
    )
  }
  if (['qr-generator', 'wifi-qr', 'vcard-qr'].includes(slug)) {
    const qr = await import('qrcode')
    let value = input.text
    const escape = (v: string) => v.replace(/[\\;,:]/g, '\\$&')
    if (slug === 'wifi-qr')
      value = `WIFI:T:${opt(input, 'wifiSecurity', 'WPA')};S:${escape(input.text)};P:${escape(opt(input, 'password'))};;`
    if (slug === 'vcard-qr') {
      const [name, phone, email] = input.text.split('\n')
      value = `BEGIN:VCARD\nVERSION:3.0\nFN:${escape(name || '')}\nTEL:${escape(phone || '')}\nEMAIL:${escape(email || '')}\nEND:VCARD`
    }
    if (!value) throw new Error('Enter the content to encode.')
    const svg = await qr.toString(value, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      color: { dark: primary, light: secondary },
    })
    return fileResult('qrcode.svg', svg, 'image/svg+xml', 'image')
  }
  if (slug === 'qr-scanner') {
    const image = await loadImage(requireFile(input)),
      c = canvas(image.width, image.height)
    ctx(c).drawImage(image, 0, 0)
    const jsQR = (await import('jsqr')).default,
      pixels = ctx(c).getImageData(0, 0, c.width, c.height),
      result = jsQR(pixels.data, c.width, c.height)
    return textResult(result ? result.data : 'No readable QR code was found in this image.')
  }
  if (['barcode-generator', 'ean-barcode', 'upc-barcode'].includes(slug)) {
    const barcode = (await import('jsbarcode')).default,
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    barcode(svg, input.text.trim(), {
      format:
        slug === 'ean-barcode'
          ? 'EAN13'
          : slug === 'upc-barcode'
            ? 'UPC'
            : opt(input, 'barcode', 'CODE128'),
      lineColor: primary,
      background: secondary,
      height: 100,
      displayValue: true,
    })
    return fileResult(
      'barcode.svg',
      new XMLSerializer().serializeToString(svg),
      'image/svg+xml',
      'image',
    )
  }
  throw new Error(`Unknown design operation: ${slug}`)
}
