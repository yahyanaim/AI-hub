import type { KitInput, KitResult } from '../types'
import {
  bytesToBase64,
  escapeHtml,
  fileResult,
  inputText,
  num,
  opt,
  requireFile,
  textResult,
} from '../common'
import { canvas, ctx, loadImage } from './image'

export const DESIGN_SLUGS =
  'ui-design-studio presentation-editor color-tools gradient-generator svg-tools palette-generator css-shadow border-radius contrast-checker font-pairing font-inspector svg-optimizer svg-inspector text-shadow-generator glassmorphism-generator neumorphism-generator neo-brutalism-generator css-button-generator css-blob-generator css-noise-generator qr-generator wifi-qr vcard-qr qr-scanner barcode-generator ean-barcode upc-barcode'.split(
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
function fromHsl(hue: number, saturation: number, lightness: number): [number, number, number] {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const h = (((hue % 360) + 360) % 360) / 60,
    x = chroma * (1 - Math.abs((h % 2) - 1)),
    m = lightness - chroma / 2
  const components =
    h < 1
      ? [chroma, x, 0]
      : h < 2
        ? [x, chroma, 0]
        : h < 3
          ? [0, chroma, x]
          : h < 4
            ? [0, x, chroma]
            : h < 5
              ? [x, 0, chroma]
              : [chroma, 0, x]
  return components.map((value) => Math.round((value + m) * 255)) as [number, number, number]
}
const hexColor = (rgb: number[]) =>
  '#' + rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')
const mixColor = (rgb: number[], target: number, amount: number) =>
  hexColor(rgb.map((value) => value + (target - value) * amount))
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
function gradientStops(raw: string, primary: string, secondary: string): string[] {
  let values: unknown[]
  if (!raw.trim()) values = [primary, secondary]
  else if (raw.trim().startsWith('[')) {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) throw new Error('Enter at least two color stops.')
    values = parsed
  } else
    values = raw
      .split(/[\n,]+/)
      .map((value) => value.trim())
      .filter(Boolean)
  if (values.length < 2 || values.length > 24) throw new Error('Use between 2 and 24 color stops.')
  let previous = -Infinity
  return values.map((value, index) => {
    const item =
        value && typeof value === 'object'
          ? (value as { color?: unknown; position?: unknown })
          : null,
      text = item
        ? `${String(item.color || '')}${item.position === undefined ? '' : ` ${item.position}%`}`
        : String(value),
      match = /^(#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8})(?:\s+([\d.]+)%?)?$/i.exec(text.trim())
    if (!match)
      throw new Error('Each stop needs a HEX color and optional percentage, e.g. #ff6b00 50%.')
    const position = match[2] === undefined ? (index / (values.length - 1)) * 100 : Number(match[2])
    if (!Number.isFinite(position) || position < 0 || position > 100 || position < previous)
      throw new Error('Stop percentages must run from 0 to 100 in ascending order.')
    previous = position
    return `${match[1]} ${position}%`
  })
}
function shadowLayers(
  input: KitInput,
  fallback: { x: number; y: number; blur: number; color: string; opacity: number },
  text = false,
): string {
  const raw = opt(input, 'layers').trim()
  if (!raw) {
    const spread = num(input, 'spread', 0)
    if (fallback.blur < 0 || fallback.opacity < 0 || fallback.opacity > 1)
      throw new Error('Blur must be positive and opacity must be between 0 and 100%.')
    return `${fallback.x}px ${fallback.y}px ${fallback.blur}px ${text ? '' : `${spread}px `}rgba(${color(fallback.color).join(',')}, ${fallback.opacity})`
  }
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed) || !parsed.length || parsed.length > 20)
    throw new Error('Enter a JSON array containing 1 to 20 shadow layers.')
  return parsed
    .map((entry: unknown) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        throw new Error('Each shadow layer must be an object.')
      const layer = entry as Record<string, unknown>,
        x = Number(layer.x ?? 0),
        y = Number(layer.y ?? 12),
        blur = Number(layer.blur ?? 24),
        spread = Number(layer.spread ?? 0),
        opacity = Number(layer.opacity ?? 0.25),
        rgb = color(String(layer.color ?? '#000000'))
      if (
        ![x, y, blur, spread, opacity].every(Number.isFinite) ||
        Math.max(Math.abs(x), Math.abs(y), blur, Math.abs(spread)) > 2048 ||
        blur < 0 ||
        opacity < 0 ||
        opacity > 1
      )
        throw new Error(
          'Use finite shadow sizes up to 2,048px, nonnegative blur and opacity from 0 to 1.',
        )
      if (layer.inset !== undefined && typeof layer.inset !== 'boolean')
        throw new Error('Shadow inset must be true or false.')
      if (text && (layer.inset || spread !== 0))
        throw new Error('Text shadows do not support inset or spread.')
      return `${layer.inset ? 'inset ' : ''}${x}px ${y}px ${blur}px ${text ? '' : `${spread}px `}rgba(${rgb.join(',')}, ${opacity})`
    })
    .join(', ')
}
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
      mode = opt(input, 'mode', 'harmony'),
      harmony = opt(input, 'harmony', 'analogous'),
      count = num(input, 'count', 8)
    if (!Number.isSafeInteger(count) || count < 2 || count > 24)
      throw new Error('Generate 2–24 colors.')
    const offsets: Record<string, number[]> = {
      analogous: [-30, 0, 30],
      complementary: [0, 180],
      'split-complementary': [0, 150, 210],
      triadic: [0, 120, 240],
      tetradic: [0, 90, 180, 270],
    }
    let hues: string[]
    if (mode === 'shades' || mode === 'tints')
      hues = Array.from({ length: count }, (_, index) =>
        mixColor(rgb, mode === 'shades' ? 0 : 255, index / (count - 1)),
      )
    else if (mode === 'scale' || (mode === 'harmony' && harmony === 'monochromatic'))
      hues = Array.from({ length: count }, (_, index) =>
        hexColor(fromHsl(c.h, c.s, 0.04 + (index / (count - 1)) * 0.92)),
      )
    else if (mode === 'harmony' && Object.hasOwn(offsets, harmony))
      hues = offsets[harmony]!.map((offset) => hexColor(fromHsl(c.h + offset, c.s, c.l)))
    else throw new Error('Choose a supported palette mode and harmony.')
    return {
      text: hues.map((c, n) => `--palette-${n + 1}: ${c};`).join('\n'),
      html: `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));min-height:220px">${hues.map((c) => `<div style="min-height:100px;background:${c};display:flex;align-items:end;padding:10px;box-sizing:border-box"><span style="background:#fff;color:#111;padding:3px 6px;border-radius:4px;font:12px monospace">${c}</span></div>`).join('')}</div>`,
    }
  }
  if (slug === 'gradient-generator') {
    const type = opt(input, 'gradientType', 'linear'),
      stops = gradientStops(opt(input, 'stops', opt(input, 'colors')), primary, secondary).join(
        ', ',
      ),
      angle = num(input, 'angle', 135),
      x = num(input, 'positionX', 50),
      y = num(input, 'positionY', 50),
      shape = opt(input, 'shape', 'ellipse')
    if (!['linear', 'radial', 'conic'].includes(type))
      throw new Error('Choose linear, radial or conic.')
    if (!['circle', 'ellipse'].includes(shape)) throw new Error('Choose a circle or ellipse shape.')
    if (x < 0 || x > 100 || y < 0 || y > 100)
      throw new Error('Gradient positions must be between 0 and 100%.')
    const gradient =
      type === 'linear'
        ? `linear-gradient(${angle}deg, ${stops})`
        : type === 'radial'
          ? `radial-gradient(${shape} at ${x}% ${y}%, ${stops})`
          : `conic-gradient(from ${angle}deg at ${x}% ${y}%, ${stops})`
    return cssResult(`background: ${gradient};`, '')
  }
  if (slug === 'css-shadow') {
    const shadows = shadowLayers(input, {
      x: num(input, 'offsetX'),
      y: num(input, 'offsetY', 12),
      blur,
      color: primary,
      opacity,
    })
    return cssResult(`background: ${secondary}; border-radius: ${size}px; box-shadow: ${shadows};`)
  }
  if (slug === 'text-shadow-generator') {
    const preset = opt(input, 'preset', 'custom'),
      depth = num(input, 'depth', 8)
    if (!['custom', '3d', 'neo-brutal'].includes(preset))
      throw new Error('Choose a supported text-shadow style.')
    if (!Number.isSafeInteger(depth) || depth < 1 || depth > 40)
      throw new Error('Use a 3D depth of 1–40.')
    const shadows =
      preset === '3d'
        ? Array.from(
            { length: depth },
            (_, index) => `${index + 1}px ${index + 1}px 0 ${secondary}`,
          ).join(', ')
        : preset === 'neo-brutal'
          ? `-1px -1px 0 ${secondary}, 1px -1px 0 ${secondary}, -1px 1px 0 ${secondary}, 1px 1px 0 ${secondary}, 5px 5px 0 ${secondary}`
          : shadowLayers(
              input,
              {
                x: num(input, 'offsetX', 2),
                y: num(input, 'offsetY', 4),
                blur,
                color: secondary,
                opacity,
              },
              true,
            )
    return cssResult(
      `color: ${primary}; font-size: 48px; font-weight: 800; text-shadow: ${shadows};`,
      input.text || 'AIHubTools',
    )
  }
  if (slug === 'border-radius') {
    const unit = opt(input, 'unit', 'px'),
      corners = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((key) =>
        num(input, key, size),
      )
    if (!['px', '%'].includes(unit)) throw new Error('Choose px or %.')
    if (corners.some((value) => value < 0 || value > (unit === '%' ? 100 : 2048)))
      throw new Error(`Corner radii must be between 0 and ${unit === '%' ? 100 : 2048}${unit}.`)
    return cssResult(
      `background: ${primary}; border-radius: ${corners.map((value) => value + unit).join(' ')}; color: white;`,
    )
  }
  if (slug === 'glassmorphism-generator')
    return cssResult(
      `background: rgba(${rgb.join(',')},${opacity}); backdrop-filter: blur(${blur}px) saturate(180%); -webkit-backdrop-filter: blur(${blur}px) saturate(180%); border: 1px solid rgba(255,255,255,.6); border-radius: ${size}px; box-shadow: 0 12px 32px #0f172a20, inset 0 1px 0 #ffffffaa;`,
    )
  if (slug === 'neumorphism-generator') {
    const surface = opt(input, 'surface', 'flat'),
      light = opt(input, 'light', 'top-left'),
      distance = num(input, 'distance', 12),
      intensity = num(input, 'intensity', 20) / 100
    if (
      !['flat', 'concave', 'convex', 'pressed'].includes(surface) ||
      !['top-left', 'top-right', 'bottom-right', 'bottom-left'].includes(light)
    )
      throw new Error('Choose a supported surface and light source.')
    if (
      distance < 0 ||
      distance > 100 ||
      intensity < 0 ||
      intensity > 1 ||
      blur < 0 ||
      blur > 200 ||
      size < 0 ||
      size > 256
    )
      throw new Error('Use the supported radius, distance, blur and intensity ranges.')
    const dark = mixColor(rgb, 0, intensity),
      bright = mixColor(rgb, 255, intensity)
    const x = distance * (light.endsWith('right') ? -1 : 1),
      y = distance * (light.startsWith('bottom') ? -1 : 1)
    const angle =
      light === 'top-left' ? 145 : light === 'top-right' ? 225 : light === 'bottom-right' ? 325 : 45
    const background =
      surface === 'concave'
        ? `linear-gradient(${angle}deg, ${dark}, ${bright})`
        : surface === 'convex'
          ? `linear-gradient(${angle}deg, ${bright}, ${dark})`
          : primary
    const inset = surface === 'pressed' ? 'inset ' : ''
    return cssResult(
      `background: ${background}; color: ${hsl(rgb).l > 0.5 ? '#1f2937' : '#ffffff'}; border-radius: ${size}px; box-shadow: ${inset}${x}px ${y}px ${blur}px ${dark}, ${inset}${-x}px ${-y}px ${blur}px ${bright};`,
    )
  }
  if (slug === 'neo-brutalism-generator')
    return cssResult(
      `background: ${primary}; border: 3px solid #111; border-radius: ${size}px; box-shadow: 8px 8px 0 #111; color: #111; font-weight: 700;`,
    )
  if (slug === 'css-button-generator') {
    const variant = opt(input, 'variant', 'solid'),
      fontSize = num(input, 'fontSize', 16),
      px = num(input, 'paddingX', 24),
      py = num(input, 'paddingY', 12)
    if (!['solid', 'outline', 'soft', 'neo-brutal'].includes(variant))
      throw new Error('Choose a supported button style.')
    if (
      size < 0 ||
      size > 256 ||
      fontSize < 8 ||
      fontSize > 100 ||
      px < 0 ||
      py < 0 ||
      px > 120 ||
      py > 120
    )
      throw new Error('Use the supported button size ranges.')
    const background =
      variant === 'outline'
        ? 'transparent'
        : variant === 'soft'
          ? `rgba(${rgb.join(',')}, 0.12)`
          : primary
    const foreground =
      variant === 'solid' ? secondary : variant === 'neo-brutal' ? '#111111' : primary
    const border =
      variant === 'neo-brutal'
        ? '2px solid #111111'
        : variant === 'outline'
          ? `2px solid ${primary}`
          : '2px solid transparent'
    const base = `background: ${background}; color: ${foreground}; border: ${border}; border-radius: ${size}px; padding: ${py}px ${px}px; cursor: pointer; font: 600 ${fontSize}px system-ui; transition: background 160ms, box-shadow 160ms, transform 160ms;${variant === 'neo-brutal' ? ' box-shadow: 4px 4px 0 #111111;' : ''}`
    const hover =
      variant === 'neo-brutal'
        ? 'transform: translate(-2px, -2px); box-shadow: 6px 6px 0 #111111;'
        : variant === 'outline' || variant === 'soft'
          ? `background: rgba(${rgb.join(',')}, 0.2);`
          : `background: ${mixColor(rgb, 0, 0.12)};`
    const css = `.button { ${base} }\n.button:hover { ${hover} }\n.button:focus-visible { outline: 3px solid ${primary}; outline-offset: 4px; }\n@media (prefers-reduced-motion: reduce) { .button { transition: none; } }`
    return {
      text: css,
      html: `<style>body{display:grid;place-items:center;min-height:230px;background:#f1f5f9;padding:24px;box-sizing:border-box}${css}</style><button class="button">${escapeHtml(input.text || 'Button')}</button>`,
    }
  }
  if (slug === 'css-blob-generator') {
    const defaults = [60, 40, 30, 70, 40, 30, 70, 60]
    const values = Array.from({ length: 8 }, (_, index) =>
      num(input, 'radius' + index, defaults[index]!),
    )
    const width = num(input, 'width', 260),
      height = num(input, 'height', 260),
      rotation = num(input, 'rotation')
    if (
      values.some((value) => value < 0 || value > 100) ||
      width < 16 ||
      height < 16 ||
      width > 2000 ||
      height > 2000
    )
      throw new Error('Use corner radii from 0–100% and dimensions from 16–2,000px.')
    return cssResult(
      `background: ${primary}; width: ${width}px; height: ${height}px; min-width: 0; min-height: 0; padding: 0; border-radius: ${values
        .slice(0, 4)
        .map((value) => value + '%')
        .join(' ')} / ${values
        .slice(4)
        .map((value) => value + '%')
        .join(' ')}; transform: rotate(${rotation}deg);`,
      '',
    )
  }
  if (slug === 'css-noise-generator')
    return cssResult(
      `background-color: ${primary}; background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' opacity='${opacity}' filter='url(%23n)'/%3E%3C/svg%3E");`,
    )
  if (slug === 'font-pairing') {
    const fonts: Record<string, string> = {
      Georgia: 'Georgia, serif',
      Arial: 'Arial, sans-serif',
      'Times New Roman': '"Times New Roman", serif',
      'Courier New': '"Courier New", monospace',
      Verdana: 'Verdana, sans-serif',
      'Trebuchet MS': '"Trebuchet MS", sans-serif',
      'system-ui': 'system-ui, sans-serif',
    }
    const heading = opt(input, 'headingFont', 'Georgia'),
      body = opt(input, 'bodyFont', 'system-ui')
    if (!Object.hasOwn(fonts, heading) || !Object.hasOwn(fonts, body))
      throw new Error('Choose a supported system font.')
    const headingSize = num(input, 'headingSize', 42),
      bodySize = num(input, 'bodySize', 17),
      lineHeight = num(input, 'lineHeight', 1.7)
    if (
      headingSize < 12 ||
      headingSize > 160 ||
      bodySize < 8 ||
      bodySize > 72 ||
      lineHeight < 1 ||
      lineHeight > 3
    )
      throw new Error('Use the supported type size and line-height ranges.')
    const css = `.heading { font-family: ${fonts[heading]}; font-size: ${headingSize}px; }\n.body { font-family: ${fonts[body]}; font-size: ${bodySize}px; line-height: ${lineHeight}; }`
    return {
      text: css,
      html: `<style>${css}</style><section style="padding:24px;color:#1e293b"><h1 class="heading" style="margin:0 0 16px">${escapeHtml(input.text || 'Good type, clearly paired.')}</h1><p class="body">${escapeHtml(input.secondary || 'Try your own text to compare rhythm, size and readability.')}</p></section>`,
    }
  }
  if (slug === 'font-inspector') {
    const file = requireFile(input)
    if (file.size > 16 * 1024 * 1024) throw new Error('Preview a font below 16 MB.')
    const bytes = new Uint8Array(await file.arrayBuffer()),
      { inspectFont } = await import('../font-inspection'),
      metadata = await inspectFont(bytes)
    if (typeof FontFace !== 'undefined') await new FontFace('KitLocalFontCheck', bytes).load()
    const specimen = opt(
        input,
        'specimen',
        'The quick brown fox jumps over the lazy dog.\nABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789',
      ),
      fontSize = num(input, 'fontSize', 42),
      spacing = num(input, 'letterSpacing')
    if (fontSize < 8 || fontSize > 160 || spacing < -10 || spacing > 30)
      throw new Error('Use a specimen size from 8–160px and supported letter spacing.')
    return {
      ...textResult({ name: file.name, bytes: file.size, ...metadata }),
      html: `<style>@font-face{font-family:KitLocalFont;src:url("data:font/${metadata.format};base64,${bytesToBase64(bytes)}") format("${metadata.format}")}body{padding:24px;background:#fff;color:#172033}.specimen{font-family:KitLocalFont,serif;font-size:${fontSize}px;letter-spacing:${spacing}px;white-space:pre-wrap;line-height:1.5}</style><p style="font:12px system-ui">${escapeHtml(metadata.fullName || file.name)}</p><div class="specimen">${escapeHtml(specimen)}</div>`,
    }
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
  if (slug === 'presentation-editor' || slug === 'ui-design-studio') {
    const content = (await inputText(input)).trim() || 'Canvas 1'
    return { html: `<section><p>${escapeHtml(content)}</p></section>`, text: content }
  }
  throw new Error(`Unknown design operation: ${slug}`)
}
