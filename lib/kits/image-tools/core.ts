export type CropRegion = { x: number; y: number; width: number; height: number }
export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}
export function cropRegion(
  width: number,
  height: number,
  options: Record<string, string>,
): CropRegion {
  const number = (key: string, fallback: number) => {
    const value = Number(options[key] ?? fallback)
    if (!Number.isFinite(value)) throw new Error('Enter valid crop coordinates.')
    return value
  }
  const x = (clamp(number('cropX', 0), 0, 99.99) * width) / 100,
    y = (clamp(number('cropY', 0), 0, 99.99) * height) / 100
  let w = (clamp(number('cropWidth', 100), 0.01, 100) * width) / 100,
    h = (clamp(number('cropHeight', 100), 0.01, 100) * height) / 100
  w = Math.min(w, width - x)
  h = Math.min(h, height - y)
  const aspect = options.aspect || 'free'
  if (aspect !== 'free') {
    const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspect)
    if (!match || Number(match[2]) === 0) throw new Error('Choose a valid crop aspect ratio.')
    const ratio = Number(match[1]) / Number(match[2])
    if (ratio <= 0) throw new Error('Choose a positive crop aspect ratio.')
    if (w / h > ratio) w = h * ratio
    else h = w / ratio
  }
  return { x, y, width: w, height: h }
}
export function resizeDimensions(width: number, height: number, options: Record<string, string>) {
  const n = (key: string, fallback = 0) => {
    const value = Number(options[key] ?? fallback)
    if (!Number.isFinite(value)) throw new Error('Enter valid image dimensions.')
    return value
  }
  if (options.resizeMode === 'percent') {
    const percent = n('percent', 100)
    if (percent <= 0 || percent > 1000) throw new Error('Resize between 0 and 1,000%.')
    return {
      width: Math.max(1, Math.round((width * percent) / 100)),
      height: Math.max(1, Math.round((height * percent) / 100)),
    }
  }
  let w = n('width'),
    h = n('height')
  if (w < 0 || h < 0) throw new Error('Dimensions cannot be negative.')
  if (!w && !h) {
    w = width
    h = height
  } else if (!w) w = (h * width) / height
  else if (!h || options.lockAspect === 'true') h = (w * height) / width
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
}
export function constrainCrop(
  region: CropRegion,
  aspect: number | null,
  handle: 'move' | 'nw' | 'ne' | 'sw' | 'se',
  dx: number,
  dy: number,
): CropRegion {
  if (handle === 'move')
    return {
      ...region,
      x: clamp(region.x + dx, 0, 100 - region.width),
      y: clamp(region.y + dy, 0, 100 - region.height),
    }
  const east = handle.includes('e'),
    south = handle.includes('s'),
    anchorX = east ? region.x : region.x + region.width,
    anchorY = south ? region.y : region.y + region.height
  let width = clamp(region.width + (east ? dx : -dx), 1, east ? 100 - anchorX : anchorX),
    height = clamp(region.height + (south ? dy : -dy), 1, south ? 100 - anchorY : anchorY)
  if (aspect) {
    height = width / aspect
    const max = south ? 100 - anchorY : anchorY
    if (height > max) {
      height = max
      width = height * aspect
    }
  }
  return {
    x: east ? anchorX : anchorX - width,
    y: south ? anchorY : anchorY - height,
    width,
    height,
  }
}
const matrices: Record<string, number[]> = {
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
}
export function simulateVision(rgb: number[], type: string, strength = 1): number[] {
  const matrix = matrices[type]
  if (!matrix) throw new Error('Choose a supported color-vision simulation.')
  const linear = rgb.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  )
  return [0, 1, 2].map((channel) => {
    const value = clamp(
      matrix[channel * 3]! * linear[0]! +
        matrix[channel * 3 + 1]! * linear[1]! +
        matrix[channel * 3 + 2]! * linear[2]!,
      0,
      1,
    )
    const s = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055
    return Math.round(clamp(rgb[channel]! + (s * 255 - rgb[channel]!) * strength, 0, 255))
  })
}
export function sobelPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  invert = false,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length),
    light = new Float32Array(width * height)
  for (let n = 0; n < light.length; n++)
    light[n] = data[n * 4]! * 0.2126 + data[n * 4 + 1]! * 0.7152 + data[n * 4 + 2]! * 0.0722
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4
      let gx = 0,
        gy = 0
      for (let ky = -1; ky <= 1; ky++)
        for (let kx = -1; kx <= 1; kx++) {
          const v = light[clamp(y + ky, 0, height - 1) * width + clamp(x + kx, 0, width - 1)]!
          gx += v * kx * (ky === 0 ? 2 : 1)
          gy += v * ky * (kx === 0 ? 2 : 1)
        }
      const value = clamp(Math.hypot(gx, gy), 0, 255)
      out[p] = out[p + 1] = out[p + 2] = invert ? 255 - value : value
      out[p + 3] = data[p + 3]!
    }
  return out
}
export const imageHex = (value: string) => {
  if (!/^#[\da-f]{6}$/i.test(value)) throw new Error('Use six-digit HEX colors.')
  return value
}
export const xmlEscape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  )
export type MeshPoint = { x: number; y: number; color: string; radius: number }
export function meshPoints(raw: string): MeshPoint[] {
  let values: unknown
  try {
    values = JSON.parse(raw)
  } catch {
    values = raw
      .split(/[\n,]+/)
      .map((v) => v.trim())
      .filter(Boolean)
  }
  if (!Array.isArray(values) || values.length < 2 || values.length > 12)
    throw new Error('Use 2–12 mesh colors or JSON control points.')
  return values.map((value, index) => {
    const object =
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
    const columns = Math.ceil(Math.sqrt(values.length)),
      rows = Math.ceil(values.length / columns)
    const x = Number(object.x ?? ((index % columns) / Math.max(1, columns - 1)) * 100),
      y = Number(object.y ?? (Math.floor(index / columns) / Math.max(1, rows - 1)) * 100),
      radius = Number(object.radius ?? 75),
      color = imageHex(String(object.color ?? value))
    if (
      ![x, y, radius].every(Number.isFinite) ||
      x < 0 ||
      x > 100 ||
      y < 0 ||
      y > 100 ||
      radius < 1 ||
      radius > 200
    )
      throw new Error('Mesh positions must be 0–100%; radii must be 1–200%.')
    return { x, y, color, radius }
  })
}
export function meshSvg(width: number, height: number, points: MeshPoint[], background: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${points.map((point, index) => `<radialGradient id="p${index}" cx="${point.x}%" cy="${point.y}%" r="${point.radius}%"><stop offset="0" stop-color="${point.color}"/><stop offset="1" stop-color="${point.color}" stop-opacity="0"/></radialGradient>`).join('')}</defs><rect width="100%" height="100%" fill="${imageHex(background)}"/>${points.map((_, index) => `<rect width="100%" height="100%" fill="url(#p${index})"/>`).join('')}</svg>`
}
export function patternCss(
  pattern: string,
  foreground: string,
  background: string,
  size: number,
  stroke = 2,
): string {
  const color = imageHex(foreground),
    bg = imageHex(background)
  if (
    !Number.isFinite(size) ||
    size < 4 ||
    size > 512 ||
    !Number.isFinite(stroke) ||
    stroke < 1 ||
    stroke > 64
  )
    throw new Error('Choose a pattern size of 4–512px and stroke of 1–64px.')
  const line = Math.min(stroke, size / 2)
  const images: Record<string, string> = {
    dots: `radial-gradient(${color} ${line}px, transparent ${line}px)`,
    grid: `linear-gradient(${color} ${line}px, transparent ${line}px), linear-gradient(90deg, ${color} ${line}px, transparent ${line}px)`,
    stripes: `repeating-linear-gradient(45deg, ${color} 0 ${line}px, transparent ${line}px ${size}px)`,
    waves: `radial-gradient(ellipse at 50% 0, transparent 45%, ${color} 46% 50%, transparent 51%), radial-gradient(ellipse at 50% 100%, transparent 45%, ${color} 46% 50%, transparent 51%)`,
    checks: `conic-gradient(${color} 25%, transparent 0 50%, ${color} 0 75%, transparent 0)`,
    diamonds: `linear-gradient(45deg, transparent 46%, ${color} 47% 53%, transparent 54%),linear-gradient(-45deg, transparent 46%, ${color} 47% 53%, transparent 54%)`,
    hexagons: `linear-gradient(30deg,${color} 12%,transparent 12.5%,transparent 87%,${color} 87.5%,${color}),linear-gradient(150deg,${color} 12%,transparent 12.5%,transparent 87%,${color} 87.5%,${color}),linear-gradient(30deg,${color} 12%,transparent 12.5%,transparent 87%,${color} 87.5%,${color}),linear-gradient(150deg,${color} 12%,transparent 12.5%,transparent 87%,${color} 87.5%,${color}),linear-gradient(60deg,${color}77 25%,transparent 25.5%,transparent 75%,${color}77 75%,${color}77)`,
  }
  if (!Object.hasOwn(images, pattern)) throw new Error('Choose a supported pattern.')
  return `background-color: ${bg};\nbackground-image: ${images[pattern]};\nbackground-size: ${size}px ${size}px;`
}
