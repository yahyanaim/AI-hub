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

export function getCloudinaryCloudName(): string | null {
  return getCloudinaryConfig()?.cloudName ?? null
}

export type CloudinaryUsageStatus = {
  configured: boolean
  cloudName: string | null
  healthy: boolean
  plan: string | null
  storageUsedBytes: number | null
  storageLimitBytes: number | null
  objectsCount: number | null
  bandwidthUsedBytes: number | null
}

export async function getCloudinaryUsage(): Promise<CloudinaryUsageStatus> {
  const cfg = getCloudinaryConfig()
  if (!cfg) {
    return {
      configured: false,
      cloudName: null,
      healthy: false,
      plan: null,
      storageUsedBytes: null,
      storageLimitBytes: null,
      objectsCount: null,
      bandwidthUsedBytes: null,
    }
  }

  try {
    const auth = Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`, 'utf8').toString('base64')
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/usage`, {
      headers: { Authorization: `Basic ${auth}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    })
    if (!res.ok) {
      return {
        configured: true,
        cloudName: cfg.cloudName,
        healthy: true,
        plan: null,
        storageUsedBytes: null,
        storageLimitBytes: null,
        objectsCount: null,
        bandwidthUsedBytes: null,
      }
    }
    const json = (await res.json()) as {
      plan?: string
      objects?: { usage?: number }
      storage?: { usage?: number; limit?: number }
      bandwidth?: { usage?: number }
    }
    return {
      configured: true,
      cloudName: cfg.cloudName,
      healthy: true,
      plan: typeof json.plan === 'string' ? json.plan : null,
      storageUsedBytes: typeof json.storage?.usage === 'number' ? json.storage.usage : null,
      storageLimitBytes: typeof json.storage?.limit === 'number' ? json.storage.limit : null,
      objectsCount: typeof json.objects?.usage === 'number' ? json.objects.usage : null,
      bandwidthUsedBytes: typeof json.bandwidth?.usage === 'number' ? json.bandwidth.usage : null,
    }
  } catch {
    return {
      configured: true,
      cloudName: cfg.cloudName,
      healthy: true,
      plan: null,
      storageUsedBytes: null,
      storageLimitBytes: null,
      objectsCount: null,
      bandwidthUsedBytes: null,
    }
  }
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

export async function cloudinaryUploadImage(
  publicId: string,
  buf: Buffer,
  mime = 'image/jpeg'
): Promise<string | null> {
  const cfg = getCloudinaryConfig()
  if (!cfg) return null

  const attemptUpload = async (transformation: string): Promise<string | null> => {
    const timestamp = String(Math.floor(Date.now() / 1000))
    const format = 'webp'
    const signParams: Record<string, string> = {
      format,
      invalidate: 'true',
      overwrite: 'true',
      public_id: publicId,
      timestamp,
      transformation,
    }
    const signature = signCloudinaryParams(signParams, cfg.apiSecret)

    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(buf)], { type: mime }), publicId.split('/').pop() || 'avatar')
    form.append('api_key', cfg.apiKey)
    form.append('timestamp', timestamp)
    form.append('public_id', publicId)
    form.append('overwrite', 'true')
    form.append('invalidate', 'true')
    form.append('format', format)
    form.append('transformation', transformation)
    form.append('signature', signature)

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`, {
      method: 'POST',
      body: form,
      cache: 'no-store',
    })
    if (!res.ok) return null
    const json = (await res.json()) as { secure_url?: string }
    if (typeof json.secure_url !== 'string') return null
    // Deliver with automatic quality/format compression for all browsers/devices
    return json.secure_url.replace('/image/upload/', '/image/upload/q_auto:good,f_auto/')
  }

  try {
    // Prefer face-aware square crop + WebP compression; fall back to standard square crop for logos/illustrations
    return (
      (await attemptUpload('c_fill,g_face,w_400,h_400,q_auto:good')) ??
      (await attemptUpload('c_fill,w_400,h_400,q_auto:good'))
    )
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
