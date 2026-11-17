import 'server-only'
import { createHash } from 'node:crypto'

type CloudinaryConfig = {
  cloudName: string
  apiKey: string
  apiSecret: string
}

function getCloudinaryConfig(): CloudinaryConfig | null {
  const url = process.env.CLOUDINARY_URL?.trim()
  if (url) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'cloudinary:' && parsed.username && parsed.password && parsed.hostname) {
        return {
          cloudName: parsed.hostname,
          apiKey: decodeURIComponent(parsed.username),
          apiSecret: decodeURIComponent(parsed.password),
        }
      }
    } catch {
      // Fall through to individual env vars
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim()
  if (!cloudName || !apiKey || !apiSecret) return null
  return { cloudName, apiKey, apiSecret }
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null
}

function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return createHash('sha1')
    .update(`${sorted}${apiSecret}`)
    .digest('hex')
}

export async function cloudinaryUploadRaw(
  publicId: string,
  buf: Buffer,
  mime = 'application/octet-stream'
): Promise<string | null> {
  const cfg = getCloudinaryConfig()
  if (!cfg) return null

  try {
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signParams: Record<string, string> = {
      invalidate: 'true',
      overwrite: 'true',
      public_id: publicId,
      timestamp,
    }
    const signature = signCloudinaryParams(signParams, cfg.apiSecret)

    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: mime }), publicId.split('/').pop() || 'file')
    form.append('api_key', cfg.apiKey)
    form.append('timestamp', timestamp)
    form.append('public_id', publicId)
    form.append('overwrite', 'true')
    form.append('invalidate', 'true')
    form.append('signature', signature)

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/raw/upload`, {
      method: 'POST',
      body: form,
      cache: 'no-store',
    })
    if (!res.ok) return null
    const json = (await res.json()) as { secure_url?: string }
    return typeof json.secure_url === 'string' ? json.secure_url : null
  } catch {
    return null
  }
}

export async function cloudinaryDownloadUrl(url: string): Promise<Buffer | null> {
  if (!url.startsWith('https://res.cloudinary.com/')) return null
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null
    const ab = await res.arrayBuffer()
    return Buffer.from(ab)
  } catch {
    return null
  }
}

export async function cloudinaryDestroyRaw(publicId: string): Promise<boolean> {
  const cfg = getCloudinaryConfig()
  if (!cfg) return false

  try {
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = signCloudinaryParams({ invalidate: 'true', public_id: publicId, timestamp }, cfg.apiSecret)

    const form = new FormData()
    form.append('public_id', publicId)
    form.append('api_key', cfg.apiKey)
    form.append('timestamp', timestamp)
    form.append('invalidate', 'true')
    form.append('signature', signature)

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/raw/destroy`, {
      method: 'POST',
      body: form,
      cache: 'no-store',
    })
    return res.ok
  } catch {
    return false
  }
}
