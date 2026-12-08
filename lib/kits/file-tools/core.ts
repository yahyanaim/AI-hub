import type { KitFile, KitInput, KitResult } from '../types'
import { num, opt, textResult } from '../common'
export type ZipEntry = {
  name: string
  compressedBytes: number
  bytes: number
  method: number
  encrypted: boolean
  directory: boolean
  crc32: number
  localOffset: number
}
const maximumFiles = 2000,
  maximumEntry = 64 * 1024 * 1024,
  maximumTotal = 128 * 1024 * 1024
const decoder = new TextDecoder('utf-8', { fatal: false })
const cp437 =
  '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0'
export const safeFileName = (name: string) =>
  name
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .map((part) => part.replace(/[<>:"|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '') || 'file')
    .join('/') || 'file'
function checkedNumber(value: bigint, label: string) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label} is too large.`)
  return Number(value)
}
export function zipDirectory(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--)
    if (
      view.getUint32(offset, true) === 0x06054b50 &&
      offset + 22 + view.getUint16(offset + 20, true) === bytes.length
    ) {
      end = offset
      break
    }
  if (end < 0) throw new Error('This is not a complete ZIP archive.')
  if (view.getUint16(end + 4, true) !== 0 || view.getUint16(end + 6, true) !== 0)
    throw new Error('Multi-volume ZIP archives are not supported.')
  let count = view.getUint16(end + 10, true),
    directoryOffset = view.getUint32(end + 16, true),
    directorySize = view.getUint32(end + 12, true)
  if (count === 65535 || directoryOffset === 0xffffffff || directorySize === 0xffffffff) {
    const locator = end - 20
    if (locator < 0 || view.getUint32(locator, true) !== 0x07064b50)
      throw new Error('ZIP64 directory information is missing.')
    const at = checkedNumber(view.getBigUint64(locator + 8, true), 'ZIP64 offset')
    if (at + 56 > bytes.length || view.getUint32(at, true) !== 0x06064b50)
      throw new Error('Invalid ZIP64 directory.')
    count = checkedNumber(view.getBigUint64(at + 32, true), 'ZIP entry count')
    directorySize = checkedNumber(view.getBigUint64(at + 40, true), 'ZIP directory size')
    directoryOffset = checkedNumber(view.getBigUint64(at + 48, true), 'ZIP directory offset')
  }
  if (count > maximumFiles || directoryOffset + directorySize > end)
    throw new Error('Browse up to 2,000 entries in a valid ZIP archive.')
  const entries: ZipEntry[] = []
  let offset = directoryOffset
  for (let index = 0; index < count; index++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50)
      throw new Error('Invalid ZIP central directory.')
    const flags = view.getUint16(offset + 8, true),
      method = view.getUint16(offset + 10, true),
      nameSize = view.getUint16(offset + 28, true),
      extraSize = view.getUint16(offset + 30, true),
      commentSize = view.getUint16(offset + 32, true)
    if (offset + 46 + nameSize + extraSize + commentSize > bytes.length)
      throw new Error('A ZIP directory entry is truncated.')
    let size = view.getUint32(offset + 24, true),
      compressed = view.getUint32(offset + 20, true),
      localOffset = view.getUint32(offset + 42, true)
    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameSize)
    let name =
      flags & 0x800
        ? decoder.decode(nameBytes)
        : Array.from(nameBytes, (byte) =>
            byte < 128 ? String.fromCharCode(byte) : cp437[byte - 128]!,
          ).join('')
    for (let extra = offset + 46 + nameSize; extra + 4 <= offset + 46 + nameSize + extraSize; ) {
      const kind = view.getUint16(extra, true),
        length = view.getUint16(extra + 2, true),
        data = extra + 4
      if (data + length > offset + 46 + nameSize + extraSize)
        throw new Error('Invalid ZIP extra field.')
      if (kind === 1) {
        let next = data
        if (size === 0xffffffff) {
          if (next + 8 > data + length) throw new Error('Invalid ZIP64 size.')
          size = checkedNumber(view.getBigUint64(next, true), 'Expanded entry')
          next += 8
        }
        if (compressed === 0xffffffff) {
          if (next + 8 > data + length) throw new Error('Invalid ZIP64 size.')
          compressed = checkedNumber(view.getBigUint64(next, true), 'Compressed entry')
          next += 8
        }
        if (localOffset === 0xffffffff) {
          if (next + 8 > data + length) throw new Error('Invalid ZIP64 offset.')
          localOffset = checkedNumber(view.getBigUint64(next, true), 'Entry offset')
        }
      }
      if (
        kind === 0x7075 &&
        length >= 5 &&
        bytes[data] === 1 &&
        view.getUint32(data + 1, true) === crc32(nameBytes)
      )
        name = decoder.decode(bytes.subarray(data + 5, data + length))
      extra = data + length
    }
    entries.push({
      name,
      compressedBytes: compressed,
      bytes: size,
      method,
      encrypted: !!(flags & 1),
      directory:
        name.endsWith('/') || name.endsWith('\\') || !!(view.getUint32(offset + 38, true) & 16),
      crc32: view.getUint32(offset + 16, true),
      localOffset,
    })
    offset += 46 + nameSize + extraSize + commentSize
  }
  if (offset !== directoryOffset + directorySize)
    throw new Error('The ZIP directory size or entry count is inconsistent.')
  return entries
}
let crcTable: Uint32Array | undefined
export function crc32(bytes: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let value = n
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    return value >>> 0
  })
  let value = 0xffffffff
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255]! ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}
export async function extractZipEntries(bytes: Uint8Array, names?: string[]): Promise<KitFile[]> {
  const directory = zipDirectory(bytes),
    requested = names ? new Set(names) : null
  if (
    requested &&
    [...requested].some(
      (name) => !directory.some((entry) => entry.name === name && !entry.directory),
    )
  )
    throw new Error('A selected ZIP entry does not exist.')
  const selected = directory.filter(
    (entry) => !entry.directory && (!requested || requested.has(entry.name)),
  )
  if (!selected.length) throw new Error('Select at least one file to extract.')
  if (
    selected.length > maximumFiles ||
    selected.reduce((total, entry) => total + entry.bytes, 0) > maximumTotal ||
    selected.some((entry) => entry.bytes > maximumEntry)
  )
    throw new Error('Extraction is limited to 128 MB total, 64 MB per file and 2,000 entries.')
  const used = new Set<string>(),
    files: KitFile[] = []
  for await (const { entry, data } of inflateZipEntries(bytes, selected)) {
    let name = safeFileName(entry.name),
      n = 1
    while (used.has(name)) name = `${n++}-${safeFileName(entry.name)}`
    used.add(name)
    files.push({ name, blob: new Blob([data]) })
  }
  return files
}

async function* inflateZipEntries(bytes: Uint8Array, entries: ZipEntry[]) {
  const { inflateSync } = await import('fflate')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (const entry of entries) {
    if (entry.encrypted) throw new Error(`"${entry.name}" is encrypted. Open an unencrypted ZIP.`)
    if (![0, 8].includes(entry.method))
      throw new Error(`Compression method ${entry.method} is not supported for "${entry.name}".`)
    const local = entry.localOffset
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50)
      throw new Error('A ZIP file header is invalid.')
    if (
      !!(view.getUint16(local + 6, true) & 1) !== entry.encrypted ||
      view.getUint16(local + 8, true) !== entry.method
    )
      throw new Error('ZIP local and directory compression metadata disagree.')
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
      end = start + entry.compressedBytes
    if (end > bytes.length) throw new Error('A ZIP entry is truncated.')
    if (entry.method === 0 && entry.compressedBytes !== entry.bytes)
      throw new Error('Stored ZIP entry sizes disagree.')
    const compressed = bytes.subarray(start, end)
    const data =
      entry.method === 0
        ? compressed.slice()
        : inflateSync(compressed, { out: new Uint8Array(entry.bytes + 1) })
    if (data.length !== entry.bytes || crc32(data) !== entry.crc32)
      throw new Error(`"${entry.name}" failed its size or CRC integrity check.`)
    yield { entry, data }
  }
}

export async function readOfficeArchive(
  bytes: Uint8Array,
  maximumExpanded: number,
  validateEntries?: (entries: ReadonlyArray<ZipEntry>) => void,
) {
  const entries = zipDirectory(bytes)
  if (
    entries.some((entry) => entry.bytes > maximumEntry) ||
    entries.reduce((sum, entry) => sum + entry.bytes, 0) > maximumExpanded
  ) {
    throw new Error(
      `The expanded Office archive exceeds the ${maximumExpanded / 1048576} MB limit.`,
    )
  }
  validateEntries?.(entries)
  const parts: Record<string, Uint8Array> = Object.create(null)
  for await (const { entry, data } of inflateZipEntries(bytes, entries)) {
    if (entry.directory && !data.length) continue
    if (
      entry.directory ||
      entry.name !== safeFileName(entry.name) ||
      Object.hasOwn(parts, entry.name)
    ) {
      throw new Error('The Office archive contains an invalid or duplicate part name.')
    }
    parts[entry.name] = data
  }
  return parts
}
function splitName(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? { name: name.slice(0, dot), ext: name.slice(dot) } : { name, ext: '' }
}
export function renameFiles(input: KitInput): KitFile[] {
  const mode = opt(input, 'renameMode', 'pattern'),
    start = num(input, 'start', 1),
    step = num(input, 'step', 1)
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(step) || start < 0 || step < 1)
    throw new Error('Use a non-negative starting number and a positive integer step.')
  const used = new Set<string>()
  return input.files.map((file, index) => {
    const original = file.name,
      { name, ext } = splitName(original),
      number = start + index * step
    if (!Number.isSafeInteger(number))
      throw new Error('The rename sequence exceeds the safe integer range.')
    let renamed: string
    if (mode === 'pattern') {
      const pattern = opt(input, 'pattern', '{name}-{n:3}{ext}')
      if (/\{(?!name\}|ext\}|original\}|date\}|n(?::\d{1,2})?\})/.test(pattern))
        throw new Error('Use {name}, {ext}, {original}, {date} and {n} or {n:3} tokens.')
      renamed = pattern.replace(
        /\{(name|ext|original|date|n(?::\d{1,2})?)\}/g,
        (_, token: string) =>
          token === 'name'
            ? name
            : token === 'ext'
              ? ext
              : token === 'original'
                ? original
                : token === 'date'
                  ? new Date(file.lastModified).toISOString().slice(0, 10)
                  : String(number).padStart(Math.min(20, Number(token.split(':')[1] || 0)), '0'),
      )
    } else if (mode === 'replace') {
      const find = opt(input, 'find')
      if (!find) throw new Error('Enter text to replace in file names.')
      renamed = original.split(find).join(opt(input, 'replace'))
    } else if (mode === 'case') {
      const style = opt(input, 'nameCase', 'lowercase'),
        target = opt(input, 'keepExtension', 'true') === 'true' ? name : original
      let changed =
        style === 'lowercase'
          ? target.toLowerCase()
          : style === 'UPPERCASE'
            ? target.toUpperCase()
            : style === 'Title Case'
              ? target.replace(
                  /\p{L}[\p{L}\p{N}]*/gu,
                  (word) => word[0]!.toUpperCase() + word.slice(1).toLowerCase(),
                )
              : style === 'snake_case'
                ? target
                    .trim()
                    .replace(/[^\p{L}\p{N}]+/gu, '_')
                    .toLowerCase()
                : style === 'kebab-case'
                  ? target
                      .trim()
                      .replace(/[^\p{L}\p{N}]+/gu, '-')
                      .toLowerCase()
                  : ''
      if (!changed) throw new Error('Choose a supported file-name case.')
      renamed = changed + (opt(input, 'keepExtension', 'true') === 'true' ? ext : '')
    } else if (mode === 'sequence')
      renamed =
        opt(input, 'prefix', 'file-') +
        String(number).padStart(Math.max(0, Math.min(20, num(input, 'padding', 3))), '0') +
        ext
    else if (mode === 'prefix')
      renamed =
        opt(input, 'prefix', 'file-') +
        String(number).padStart(3, '0') +
        '-' +
        (opt(input, 'find')
          ? original.split(opt(input, 'find')).join(opt(input, 'replace'))
          : original)
    else throw new Error('Choose a supported rename mode.')
    if (opt(input, 'keepFolders') === 'true' && file.webkitRelativePath) {
      const path = file.webkitRelativePath.split('/').slice(0, -1).join('/')
      renamed = path + '/' + renamed
    }
    renamed = safeFileName(renamed)
    const candidate = renamed,
      parts = splitName(candidate)
    let suffix = 2
    while (used.has(renamed)) renamed = `${parts.name} (${suffix++})${parts.ext}`
    used.add(renamed)
    return { name: renamed, blob: file }
  })
}
export function folderSummary(files: File[], paths?: string[]) {
  const types = new Map<string, { extension: string; files: number; bytes: number }>(),
    mimeTypes = new Map<string, { mime: string; files: number; bytes: number }>()
  for (const file of files) {
    const ext = splitName(file.name).ext.slice(1).toLowerCase() || '(no extension)',
      type = types.get(ext) || { extension: ext, files: 0, bytes: 0 },
      mime = file.type || 'application/octet-stream',
      group = mimeTypes.get(mime) || { mime, files: 0, bytes: 0 }
    type.files++
    type.bytes += file.size
    group.files++
    group.bytes += file.size
    types.set(ext, type)
    mimeTypes.set(mime, group)
  }
  return {
    files: files.length,
    totalBytes: files.reduce((total, file) => total + file.size, 0),
    byType: [...types.values()].sort(
      (a, b) => b.files - a.files || a.extension.localeCompare(b.extension),
    ),
    byMIME: [...mimeTypes.values()].sort((a, b) => b.bytes - a.bytes),
    items: files
      .map((file, index) => ({
        name: paths?.[index] || file.webkitRelativePath || file.name,
        bytes: file.size,
        mime: file.type,
        modified: new Date(file.lastModified).toISOString(),
      }))
      .sort((a, b) => b.bytes - a.bytes),
  }
}
function searchBytes(bytes: Uint8Array, pattern: Uint8Array, start: number) {
  const matches: number[] = []
  if (!pattern.length) return { matches, truncated: false }
  const skip = new Uint32Array(256).fill(pattern.length)
  for (let i = 0; i < pattern.length - 1; i++) skip[pattern[i]!] = pattern.length - 1 - i
  let offset = start
  while (offset <= bytes.length - pattern.length) {
    let at = pattern.length - 1
    while (at >= 0 && bytes[offset + at] === pattern[at]) at--
    if (at < 0) {
      matches.push(offset)
      if (matches.length > 1000) return { matches: matches.slice(0, 1000), truncated: true }
      offset++
    } else offset += Math.max(1, skip[bytes[offset + pattern.length - 1]!]!)
  }
  return { matches, truncated: false }
}
export function inspectBytes(bytes: Uint8Array, offset: number, littleEndian = true) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= bytes.length) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.length - offset),
    remaining = bytes.length - offset
  return {
    offset,
    hexOffset: '0x' + offset.toString(16),
    uint8: view.getUint8(0),
    int8: view.getInt8(0),
    ...(remaining >= 2
      ? { uint16: view.getUint16(0, littleEndian), int16: view.getInt16(0, littleEndian) }
      : {}),
    ...(remaining >= 4
      ? {
          uint32: view.getUint32(0, littleEndian),
          int32: view.getInt32(0, littleEndian),
          float32: String(view.getFloat32(0, littleEndian)),
        }
      : {}),
    ...(remaining >= 8
      ? {
          uint64: view.getBigUint64(0, littleEndian).toString(),
          int64: view.getBigInt64(0, littleEndian).toString(),
          float64: String(view.getFloat64(0, littleEndian)),
        }
      : {}),
  }
}
export function hexView(
  bytes: Uint8Array,
  input: KitInput,
  cachedSearch?: { matches: number[]; truncated: boolean },
) {
  const offset = num(input, 'offset', 0),
    length = num(input, 'previewBytes', 512),
    inspect = num(input, 'inspectOffset', offset)
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > bytes.length ||
    !Number.isSafeInteger(length) ||
    length < 16 ||
    length > 262144
  )
    throw new Error('Choose a valid byte offset and a preview of 16–262,144 bytes.')
  const search = opt(input, 'search'),
    mode = opt(input, 'searchMode', 'text')
  let pattern = new Uint8Array()
  if (search) {
    if (mode === 'hex') {
      const hex = search.replace(/\s+/g, '')
      if (!/^(?:[\da-f]{2})+$/i.test(hex)) throw new Error('Enter complete hexadecimal byte pairs.')
      pattern = Uint8Array.from(hex.match(/../g)!, (value) => parseInt(value, 16))
    } else pattern = new TextEncoder().encode(search)
    if (pattern.length > 4096) throw new Error('Search for up to 4,096 bytes.')
  }
  const searchStart = num(input, 'searchStart', 0)
  if (!Number.isSafeInteger(searchStart) || searchStart < 0 || searchStart > bytes.length)
    throw new Error('Choose a valid search starting offset.')
  const found = cachedSearch || searchBytes(bytes, pattern, searchStart),
    rows = []
  for (let at = offset; at < Math.min(bytes.length, offset + length); at += 16) {
    const slice = bytes.subarray(at, Math.min(at + 16, offset + length))
    rows.push({
      offset: at,
      hex: [...slice].map((value) => value.toString(16).padStart(2, '0')).join(' '),
      ascii: [...slice]
        .map((value) => (value >= 32 && value <= 126 ? String.fromCharCode(value) : '.'))
        .join(''),
    })
  }
  return {
    bytes: bytes.length,
    offset,
    previewBytes: Math.min(length, bytes.length - offset),
    rows,
    matches: found.matches,
    matchesTruncated: found.truncated,
    inspector: inspectBytes(bytes, inspect, opt(input, 'endian', 'little') === 'little'),
  }
}
export async function runFileParity(
  slug: string,
  input: KitInput,
  bytes?: Uint8Array,
): Promise<KitResult | undefined> {
  if (slug === 'batch-rename') return { files: renameFiles(input) }
  if (slug === 'folder-inspector') return textResult(folderSummary(input.files))
  if ((slug === 'zip-tool' || slug === 'zip-browser') && bytes) {
    const directory = zipDirectory(bytes)
    if (slug === 'zip-browser')
      return textResult(
        directory.map(({ localOffset, crc32, ...entry }) => ({
          ...entry,
          crc32: crc32.toString(16).padStart(8, '0'),
        })),
      )
    let selected: string[] | undefined
    if (opt(input, 'entries').trim()) {
      const value = opt(input, 'entries').trim()
      selected = value.startsWith('[') ? JSON.parse(value) : value.split('\n').filter(Boolean)
      if (!Array.isArray(selected) || selected.some((name) => typeof name !== 'string'))
        throw new Error('Select ZIP names as a JSON array or one exact name per line.')
    }
    return { files: await extractZipEntries(bytes, selected) }
  }
  if (slug === 'hex-viewer' && bytes) {
    const result = hexView(bytes, input)
    if (opt(input, 'hexOutput') === 'json') return textResult(result)
    return textResult(
      result.rows
        .map(
          (row) =>
            row.offset.toString(16).padStart(8, '0') + '  ' + row.hex.padEnd(47) + '  ' + row.ascii,
        )
        .join('\n') +
        '\n\n' +
        JSON.stringify(
          {
            matches: result.matches,
            matchesTruncated: result.matchesTruncated,
            inspector: result.inspector,
          },
          null,
          2,
        ),
    )
  }
  return undefined
}
