import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const MAX_LOGO_BYTES = 1_500_000
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

/** ICO files may contain PNG frames, which ImageResponse can decode directly. */
function extractIcoPng(buffer: Buffer): Buffer | null {
  if (buffer.length < 6 || buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) return null
  const count = buffer.readUInt16LE(4)
  if (count > 256 || 6 + count * 16 > buffer.length) return null
  const frames: { pixels: number; data: Buffer }[] = []
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16
    const length = buffer.readUInt32LE(entry + 8)
    const offset = buffer.readUInt32LE(entry + 12)
    if (offset < 6 + count * 16 || offset + length > buffer.length || length < 24) continue
    const data = buffer.subarray(offset, offset + length)
    if (data.subarray(0, 8).equals(PNG_SIGNATURE)) {
      frames.push({ pixels: (buffer[entry] || 256) * (buffer[entry + 1] || 256), data })
    }
  }
  return frames.sort((a, b) => b.pixels - a.pixels)[0]?.data ?? null
}

/** Sniff bytes instead of trusting extensions or favicon-server MIME headers. */
export function logoDataUri(buffer: Buffer): string | null {
  if (buffer.length < 24 || buffer.length > MAX_LOGO_BYTES) return null
  let bytes = buffer
  let mime: string
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) mime = 'image/png'
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mime = 'image/jpeg'
  else if (/^GIF8[79]a/.test(bytes.subarray(0, 6).toString('ascii'))) mime = 'image/gif'
  else if (/^\s*<svg\b/i.test(bytes.subarray(0, 1000).toString('utf8')
    .replace(/^\uFEFF/, '').replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, ''))) mime = 'image/svg+xml'
  else {
    const png = extractIcoPng(bytes)
    if (!png) return null // BMP ICO, WebP and AVIF are not supported by Next 14's renderer.
    bytes = png
    mime = 'image/png'
  }
  return `data:${mime};base64,${bytes.toString('base64')}`
}

export function logoFallbackUrls(logoUrl?: string, itemUrl?: string): string[] {
  const domains = new Set<string>()
  try {
    const logo = new URL(logoUrl ?? '')
    if (logo.hostname === 'icons.duckduckgo.com') {
      const domain = logo.pathname.match(/^\/ip3\/([a-z0-9.-]+)\.ico$/i)?.[1]
      if (domain) domains.add(domain)
    } else if (logo.hostname === 'www.google.com' && logo.pathname === '/s2/favicons') {
      const domain = logo.searchParams.get('domain')
      if (domain && /^[a-z0-9.-]+$/i.test(domain)) domains.add(domain)
    }
  } catch {
    // Local paths do not supply an external favicon domain.
  }
  try {
    const item = new URL(itemUrl ?? '')
    if (item.protocol === 'https:' || item.protocol === 'http:') domains.add(item.hostname)
  } catch {
    // A catalog entry may omit its external URL.
  }
  // An open-source project's repository URL must not substitute GitHub's logo
  // for the product's own logo if its project domain is already known.
  if (domains.size > 1) domains.delete('github.com')
  return [...domains].map((domain) =>
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=256`
  )
}

async function fetchLogo(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(2000),
      headers: { Accept: 'image/png,image/jpeg,image/svg+xml,image/*;q=0.8' },
      next: { revalidate: 86400 },
    })
    if (!response.ok) return null
    const declaredSize = Number(response.headers.get('content-length') || '0')
    if (declaredSize > MAX_LOGO_BYTES) return null
    return logoDataUri(Buffer.from(await response.arrayBuffer()))
  } catch {
    return null
  }
}

/** Lazy candidates let the renderer retry a corrupt SVG without losing the preview. */
export async function* loadLogoCandidates(logoUrl?: string, itemUrl?: string): AsyncGenerator<string> {
  const raw = logoUrl?.trim()
  if (raw && !raw.includes('placeholder')) {
    if (raw.startsWith('/') && !raw.startsWith('//')) {
      const publicDir = path.resolve(process.cwd(), 'public')
      const cleanPath = raw.split(/[?#]/)[0]!
      const filename = path.resolve(publicDir, cleanPath.replace(/^\/+/, ''))
      if (filename.startsWith(publicDir + path.sep)) {
        try {
          const logo = logoDataUri(await readFile(filename))
          if (logo) yield logo
        } catch {
          // Missing local asset: try the resource's favicon next.
        }
      }
    } else if (/^https?:\/\//i.test(raw)) {
      const logo = await fetchLogo(raw)
      if (logo) yield logo
    }
  }
  for (const url of logoFallbackUrls(raw, itemUrl)) {
    if (url === raw) continue
    const logo = await fetchLogo(url)
    if (logo) yield logo
  }
}
