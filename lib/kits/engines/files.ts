import type { KitFile, KitInput, KitResult } from '../types'
import { bytesToHex, hash, opt, requireFile, textResult } from '../common'
import { runFileParity } from '../file-tools/core'

export const FILE_SLUGS =
  'file-inspector zip-tool zip-create file-type-detector file-size-analyzer batch-rename duplicate-files file-compare folder-inspector zip-browser hex-viewer'.split(
    ' ',
  )
const safeName = (name: string) =>
  name
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/') || 'file'
export function detectType(bytes: Uint8Array): string {
  const hex = bytesToHex(bytes.slice(0, 12)),
    text = new TextDecoder().decode(bytes.slice(0, 100))
  if (hex.startsWith('89504e47')) return 'PNG image'
  if (hex.startsWith('ffd8ff')) return 'JPEG image'
  if (text.startsWith('GIF8')) return 'GIF image'
  if (text.startsWith('%PDF')) return 'PDF document'
  if (hex.startsWith('504b0304')) return 'ZIP archive / ZIP-based document'
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'WebP image'
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WAVE') return 'WAV audio'
  if (text.slice(4, 8) === 'ftyp') return 'ISO base media (MP4 / HEIF / AVIF)'
  if (/^\s*(<\?xml[^>]*>\s*)?<svg/.test(text)) return 'SVG image'
  return 'Unknown binary or text format'
}
export async function zipFiles(files: KitFile[]): Promise<Blob> {
  const { zip } = await import('fflate'),
    entries: Record<string, Uint8Array> = Object.create(null),
    used = new Set<string>()
  for (const file of files) {
    let name = safeName(file.name),
      n = 1
    while (used.has(name)) name = `${n++}-${safeName(file.name)}`
    used.add(name)
    entries[name] = new Uint8Array(await file.blob.arrayBuffer())
  }
  return new Promise((resolve, reject) =>
    zip(entries, { level: 6 }, (error, data) =>
      error ? reject(error) : resolve(new Blob([data], { type: 'application/zip' })),
    ),
  )
}
export async function runFiles(slug: string, input: KitInput): Promise<KitResult> {
  if (!input.files.length) throw new Error('Choose one or more files.')
  if (['batch-rename', 'folder-inspector'].includes(slug))
    return (await runFileParity(slug, input))!
  if (slug === 'zip-create')
    return {
      files: [
        {
          name: 'archive.zip',
          blob: await zipFiles(
            input.files.map((f) => ({ name: f.webkitRelativePath || f.name, blob: f })),
          ),
        },
      ],
    }
  if (slug === 'batch-rename')
    return {
      files: input.files.map((file, n) => ({
        blob: file,
        name: safeName(
          opt(input, 'prefix', 'file-') +
            String(n + 1).padStart(3, '0') +
            '-' +
            (opt(input, 'find')
              ? file.name.split(opt(input, 'find')).join(opt(input, 'replace'))
              : file.name),
        ),
      })),
    }
  if (slug === 'duplicate-files') {
    const groups = new Map<string, string[]>()
    for (const f of input.files) {
      const digest = await hash(await f.arrayBuffer())
      groups.set(digest, [...(groups.get(digest) || []), f.name])
    }
    return textResult(
      [...groups]
        .filter(([, names]) => names.length > 1)
        .map(([sha256, files]) => ({ sha256, files })),
    )
  }
  if (['folder-inspector', 'file-size-analyzer'].includes(slug))
    return textResult({
      files: input.files.length,
      totalBytes: input.files.reduce((n, f) => n + f.size, 0),
      items: input.files
        .map((f) => ({
          name: f.webkitRelativePath || f.name,
          bytes: f.size,
          mime: f.type,
          modified: new Date(f.lastModified).toISOString(),
        }))
        .sort((a, b) => b.bytes - a.bytes),
    })
  const file = requireFile(input),
    bytes = new Uint8Array(await file.arrayBuffer())
  const enhanced = await runFileParity(slug, input, bytes)
  if (enhanced) return enhanced
  if (['zip-tool', 'zip-browser'].includes(slug)) {
    const { unzip } = await import('fflate')
    let total = 0,
      count = 0
    const extracted = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
      unzip(
        bytes,
        {
          filter: (entry) => {
            total += entry.originalSize
            count++
            if (total > 128 * 1024 * 1024 || count > 2000 || entry.originalSize > 64 * 1024 * 1024)
              throw new Error(
                'Archive exceeds the limit of 128 MB extracted, 64 MB per file or 2,000 entries.',
              )
            return !entry.name.endsWith('/')
          },
        },
        (error, data) => (error ? reject(error) : resolve(data)),
      ),
    )
    if (slug === 'zip-browser')
      return textResult(Object.entries(extracted).map(([name, b]) => ({ name, bytes: b.length })))
    return {
      files: Object.entries(extracted).map(([name, b]) => ({
        name: safeName(name),
        blob: new Blob([b]),
      })),
    }
  }
  if (slug === 'file-compare') {
    const second = input.files[1]
    if (!second) throw new Error('Choose two files.')
    const other = new Uint8Array(await second.arrayBuffer()),
      sameSize = bytes.length === other.length
    let differences = 0
    const positions: number[] = []
    for (let n = 0; n < Math.max(bytes.length, other.length); n++)
      if (bytes[n] !== other[n]) {
        differences++
        if (positions.length < 100) positions.push(n)
      }
    return textResult({
      identical: sameSize && differences === 0,
      firstBytes: bytes.length,
      secondBytes: other.length,
      differentBytes: differences,
      firstDifferencesAtOffsets: positions,
    })
  }
  if (slug === 'hex-viewer') {
    const lines: string[] = []
    for (let n = 0; n < Math.min(bytes.length, 262144); n += 16) {
      const slice = bytes.slice(n, n + 16)
      lines.push(
        n.toString(16).padStart(8, '0') +
          '  ' +
          [...slice]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join(' ')
            .padEnd(47) +
          '  ' +
          [...slice].map((v) => (v >= 32 && v <= 126 ? String.fromCharCode(v) : '.')).join(''),
      )
    }
    return textResult(
      lines.join('\n') + (bytes.length > 262144 ? '\nPreview limited to the first 256 KiB.' : ''),
    )
  }
  if (slug === 'file-type-detector')
    return textResult({ name: file.name, detected: detectType(bytes), reportedMIME: file.type })
  if (slug === 'file-inspector')
    return textResult({
      name: file.name,
      bytes: file.size,
      mime: file.type || 'Not reported',
      detected: detectType(bytes),
      modified: new Date(file.lastModified).toISOString(),
      sha256: await hash(bytes),
      signatureHex: bytesToHex(bytes.slice(0, 32)),
    })
  throw new Error(`Unknown file operation: ${slug}`)
}
