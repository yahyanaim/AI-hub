export type FontInspection = {
  format: 'truetype' | 'opentype' | 'woff' | 'woff2'
  family?: string
  style?: string
  fullName?: string
  version?: string
  copyright?: string
  variable: boolean
  tables: { tag: string; offset: number; bytes: number }[]
}
const tagAt = (bytes: Uint8Array, offset: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4))
function nameRecords(bytes: Uint8Array): Record<number, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    output: Record<number, string> = {}
  if (bytes.length < 6) return output
  const count = view.getUint16(2),
    start = view.getUint16(4)
  for (let index = 0; index < count; index++) {
    const at = 6 + index * 12
    if (at + 12 > bytes.length) break
    const platform = view.getUint16(at),
      language = view.getUint16(at + 4),
      name = view.getUint16(at + 6),
      length = view.getUint16(at + 8),
      offset = start + view.getUint16(at + 10)
    if (offset + length > bytes.length || ![0, 1, 2, 4, 5, 16, 17].includes(name)) continue
    const text =
      platform === 0 || platform === 3
        ? new TextDecoder('utf-16be').decode(bytes.subarray(offset, offset + length))
        : new TextDecoder('macintosh').decode(bytes.subarray(offset, offset + length))
    if (!output[name] || language === 0x409) output[name] = text.replace(/\u0000/g, '')
  }
  return output
}
export async function inspectFont(bytes: Uint8Array): Promise<FontInspection> {
  if (bytes.length < 12) throw new Error('Choose a valid TTF, OTF, WOFF or WOFF2 font.')
  const tag = tagAt(bytes, 0),
    view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const format =
    tag === 'wOFF'
      ? 'woff'
      : tag === 'wOF2'
        ? 'woff2'
        : tag === 'OTTO'
          ? 'opentype'
          : view.getUint32(0) === 0x00010000 || tag === 'true'
            ? 'truetype'
            : null
  if (!format) throw new Error('Choose a valid TTF, OTF, WOFF or WOFF2 font.')
  const tables: FontInspection['tables'] = []
  let names: Record<number, string> = {}
  if (format === 'woff2') {
    if (bytes.length < 48 || view.getUint32(8) !== bytes.length)
      throw new Error('The WOFF2 header is incomplete.')
  } else {
    if (format === 'woff' && bytes.length < 44) throw new Error('The WOFF header is incomplete.')
    const count = view.getUint16(format === 'woff' ? 12 : 4),
      base = format === 'woff' ? 44 : 12,
      stride = format === 'woff' ? 20 : 16
    if (count > 4096 || base + count * stride > bytes.length)
      throw new Error('The font table directory is incomplete.')
    for (let index = 0; index < count; index++) {
      const at = base + index * stride,
        tag = tagAt(bytes, at),
        offset = view.getUint32(at + (format === 'woff' ? 4 : 8)),
        length = view.getUint32(at + (format === 'woff' ? 8 : 12))
      if (offset + length > bytes.length) throw new Error('A font table extends beyond the file.')
      tables.push({ tag, offset, bytes: length })
      if (tag === 'name') {
        let data = bytes.subarray(offset, offset + length)
        if (format === 'woff' && length < view.getUint32(at + 12)) {
          const original = view.getUint32(at + 12)
          if (original > 4 * 1024 * 1024) throw new Error('The font name table is too large.')
          const { unzlibSync } = await import('fflate')
          data = unzlibSync(data)
          if (data.length !== original)
            throw new Error('The font name table has an invalid length.')
        }
        names = nameRecords(data)
      }
    }
  }
  return {
    format,
    family: names[16] || names[1],
    style: names[17] || names[2],
    fullName: names[4],
    version: names[5],
    copyright: names[0],
    variable: tables.some((table) => table.tag === 'fvar'),
    tables,
  }
}
