// Preserve encoded image samples and animation blocks; only metadata containers
// are removed. Unsupported encodings fail instead of silently rasterizing them.
const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let n = 0
  for (const p of parts) {
    out.set(p, n)
    n += p.length
  }
  return out
}
const ascii = (data: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...data.subarray(start, start + length))
function jpeg(data: Uint8Array, preserveProfile: boolean) {
  const parts = [data.slice(0, 2)]
  let position = 2
  while (position < data.length) {
    const start = position
    if (data[position++] !== 255) throw new Error('Invalid JPEG marker.')
    while (data[position] === 255) position++
    const marker = data[position++]
    if (marker === undefined) throw new Error('Truncated JPEG.')
    if (marker === 0xd9) {
      parts.push(data.slice(start, position))
      return join(parts)
    }
    if (marker === 0xd8 || marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(data.slice(start, position))
      continue
    }
    if (position + 2 > data.length) throw new Error('Truncated JPEG segment.')
    const length = (data[position]! << 8) | data[position + 1]!
    if (length < 2 || position + length > data.length)
      throw new Error('Invalid JPEG segment length.')
    const end = position + length
    const app = marker >= 0xe0 && marker <= 0xef
    const keep =
      marker !== 0xfe &&
      (!app ||
        marker === 0xe0 ||
        marker === 0xee ||
        (preserveProfile && marker === 0xe2 && ascii(data, position + 2, 12) === 'ICC_PROFILE\0'))
    if (keep) parts.push(data.slice(start, end))
    position = end
    if (marker === 0xda) {
      const scanStart = position
      while (position < data.length) {
        if (data[position] !== 255) {
          position++
          continue
        }
        let next = position + 1
        while (data[next] === 255) next++
        const code = data[next]
        if (code === 0 || (code !== undefined && code >= 0xd0 && code <= 0xd7)) {
          position = next + 1
          continue
        }
        break
      }
      parts.push(data.slice(scanStart, position))
    }
  }
  throw new Error('JPEG end marker is missing.')
}
function png(data: Uint8Array, preserveProfile: boolean) {
  const parts = [data.slice(0, 8)]
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let position = 8
  const preserve = new Set([
    'IHDR',
    'PLTE',
    'IDAT',
    'IEND',
    'tRNS',
    'sBIT',
    'bKGD',
    'acTL',
    'fcTL',
    'fdAT',
    ...(preserveProfile ? ['cHRM', 'gAMA', 'iCCP', 'sRGB', 'cICP', 'mDCV', 'cLLI'] : []),
  ])
  while (position + 12 <= data.length) {
    const length = view.getUint32(position),
      tag = ascii(data, position + 4, 4),
      end = position + 12 + length
    if (end > data.length) throw new Error('Invalid PNG chunk length.')
    if (preserve.has(tag) || tag[0] === tag[0]?.toUpperCase()) parts.push(data.slice(position, end))
    position = end
    if (tag === 'IEND') return join(parts)
  }
  throw new Error('PNG end chunk is missing.')
}
function webp(data: Uint8Array, preserveProfile: boolean) {
  const parts: Uint8Array[] = []
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const declared = view.getUint32(4, true) + 8
  if (declared > data.length) throw new Error('Truncated WebP image.')
  const allowed = new Set([
    'VP8 ',
    'VP8L',
    'VP8X',
    'ALPH',
    'ANIM',
    'ANMF',
    ...(preserveProfile ? ['ICCP'] : []),
  ])
  let position = 12
  while (position + 8 <= declared) {
    const tag = ascii(data, position, 4),
      length = view.getUint32(position + 4, true),
      end = position + 8 + length + (length % 2)
    if (end > declared) throw new Error('Invalid WebP chunk length.')
    if (allowed.has(tag)) {
      const chunk = data.slice(position, end)
      if (tag === 'VP8X' && length >= 10)
        chunk[8] = chunk[8]! & ~(0x08 | 0x04 | (preserveProfile ? 0 : 0x20))
      parts.push(chunk)
    }
    position = end
  }
  if (position !== declared) throw new Error('Invalid WebP container.')
  const header = data.slice(0, 12),
    size = parts.reduce((sum, part) => sum + part.length, 0) + 4
  new DataView(header.buffer, header.byteOffset, header.byteLength).setUint32(4, size, true)
  return join([header, ...parts])
}
function gif(data: Uint8Array, preserveProfile: boolean) {
  if (data.length < 13) throw new Error('Truncated GIF image.')
  let position = 13 + (data[10]! & 128 ? 3 * 2 ** ((data[10]! & 7) + 1) : 0)
  if (position > data.length) throw new Error('Truncated GIF color table.')
  const parts = [data.slice(0, position)]
  const blocks = () => {
    while (position < data.length) {
      const size = data[position++]!
      if (!size) return
      if (position + size > data.length) throw new Error('Truncated GIF block.')
      position += size
    }
    throw new Error('GIF block terminator is missing.')
  }
  while (position < data.length) {
    const start = position,
      kind = data[position++]
    if (kind === 0x3b) {
      parts.push(data.slice(start, position))
      return join(parts)
    }
    if (kind === 0x2c) {
      if (position + 9 > data.length) throw new Error('Truncated GIF frame.')
      const packed = data[position + 8]!
      position += 9
      if (packed & 128) position += 3 * 2 ** ((packed & 7) + 1)
      position++
      blocks()
      parts.push(data.slice(start, position))
    } else if (kind === 0x21) {
      const label = data[position++]!
      const identifier = label === 0xff ? ascii(data, position + 1, data[position] || 0) : ''
      blocks()
      if (
        label === 0xf9 ||
        label === 0x01 ||
        (label === 0xff &&
          (identifier === 'NETSCAPE2.0' ||
            identifier === 'ANIMEXTS1.0' ||
            (preserveProfile && identifier === 'ICCRGBG1012')))
      )
        parts.push(data.slice(start, position))
    } else throw new Error('Invalid GIF block.')
  }
  throw new Error('GIF trailer is missing.')
}
export function stripImageMetadata(
  data: Uint8Array,
  preserveProfile = true,
): { bytes: Uint8Array; type: string; extension: string } {
  // Buffer.slice() is a view while Uint8Array.slice() is a copy. Normalize here
  // so container edits never mutate the caller or write through a pooled slab.
  data = new Uint8Array(data)
  if (data[0] === 255 && data[1] === 216)
    return { bytes: jpeg(data, preserveProfile), type: 'image/jpeg', extension: 'jpg' }
  if (ascii(data, 0, 8) === '\x89PNG\r\n\x1a\n')
    return { bytes: png(data, preserveProfile), type: 'image/png', extension: 'png' }
  if (ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 4) === 'WEBP')
    return { bytes: webp(data, preserveProfile), type: 'image/webp', extension: 'webp' }
  if (/^GIF8[79]a$/.test(ascii(data, 0, 6)))
    return { bytes: gif(data, preserveProfile), type: 'image/gif', extension: 'gif' }
  throw new Error(
    'Lossless metadata stripping supports JPEG, PNG, WebP and GIF. Convert other formats explicitly first.',
  )
}
