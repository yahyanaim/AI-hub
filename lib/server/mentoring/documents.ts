import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import type { MentoringDocument } from '@/types/mentoring'
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_BYTES,
  verifyFileMagicBytes,
} from '@/lib/server/mentoring/validation'
import {
  decryptSensitiveString,
  encryptSensitiveString,
} from '@/lib/server/mentoring/crypto'

function getCloudinaryCredentials(): {
  cloudName: string
  apiKey: string
  apiSecret: string
} | null {
  const urlRaw = process.env.CLOUDINARY_URL?.trim()
  if (urlRaw && urlRaw.startsWith('cloudinary://')) {
    try {
      const parsed = new URL(urlRaw)
      const cloudName = parsed.hostname.trim()
      const apiKey = decodeURIComponent(parsed.username || '').trim()
      const apiSecret = decodeURIComponent(parsed.password || '').trim()
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret }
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

function signCloudinaryParams(params: Record<string, string>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex')
}

export async function storePrivateMentoringDocument(input: {
  buffer: Buffer
  filename: string
  mimeType: string
  programId: string
  uploaderEmail: string
  uploaderUserId?: string
  applicationId?: string
}): Promise<{ ok: true; document: MentoringDocument } | { ok: false; error: string }> {
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(input.mimeType)) {
    return {
      ok: false,
      error: 'Unsupported file type. Allowed formats: PDF, DOC, DOCX, PNG, JPG, WEBP.',
    }
  }
  if (input.buffer.length === 0 || input.buffer.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      error: `File size must be between 1 byte and ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB.`,
    }
  }
  if (!verifyFileMagicBytes(input.buffer, input.mimeType)) {
    return {
      ok: false,
      error: 'File content does not match its declared MIME type.',
    }
  }

  const safeName = input.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120)
  const docId = `doc_${randomUUID().slice(0, 12)}`
  const now = new Date().toISOString()

  const creds = getCloudinaryCredentials()
  if (creds && process.env.NODE_ENV === 'production') {
    try {
      const timestamp = String(Math.floor(Date.now() / 1000))
      const folder = `aihubtools/mentoring-private/${input.programId}`
      const publicId = docId
      const params: Record<string, string> = {
        folder,
        public_id: publicId,
        timestamp,
        type: 'authenticated',
      }
      const signature = signCloudinaryParams(params, creds.apiSecret)

      const formData = new FormData()
      const dataUri = `data:${input.mimeType};base64,${input.buffer.toString('base64')}`
      formData.append('file', dataUri)
      formData.append('api_key', creds.apiKey)
      formData.append('timestamp', timestamp)
      formData.append('folder', folder)
      formData.append('public_id', publicId)
      formData.append('type', 'authenticated')
      formData.append('signature', signature)

      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${creds.cloudName}/raw/upload`,
        { method: 'POST', body: formData }
      )
      if (res.ok) {
        const json = (await res.json()) as { public_id?: string }
        return {
          ok: true,
          document: {
            id: docId,
            applicationId: input.applicationId,
            programId: input.programId,
            uploaderUserId: input.uploaderUserId,
            uploaderEmail: input.uploaderEmail.trim().toLowerCase(),
            originalFilename: safeName,
            mimeType: input.mimeType,
            sizeBytes: input.buffer.length,
            storageProvider: 'cloudinary_authenticated',
            cloudinaryPublicId: json.public_id || `${folder}/${publicId}`,
            createdAt: now,
          },
        }
      }
    } catch {
      // Handled below
    }
    // Fail closed in production instead of stuffing multi-MB blobs into Redis HSET
    return {
      ok: false,
      error: 'Document storage is temporarily unavailable. Please try uploading again shortly.',
    }
  }

  if (process.env.NODE_ENV === 'production' && !creds) {
    return {
      ok: false,
      error: 'Document storage is not configured in production.',
    }
  }

  // Encrypted-at-rest fallback (dev/test only)
  const encryptedContentBase64 = encryptSensitiveString(input.buffer.toString('base64'))
  return {
    ok: true,
    document: {
      id: docId,
      applicationId: input.applicationId,
      programId: input.programId,
      uploaderUserId: input.uploaderUserId,
      uploaderEmail: input.uploaderEmail.trim().toLowerCase(),
      originalFilename: safeName,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
      storageProvider: 'inline_encrypted',
      encryptedContentBase64,
      createdAt: now,
    },
  }
}

export async function readPrivateMentoringDocumentBuffer(
  doc: MentoringDocument
): Promise<Buffer | null> {
  if (doc.storageProvider === 'inline_encrypted' && doc.encryptedContentBase64) {
    try {
      const b64 = decryptSensitiveString(doc.encryptedContentBase64)
      return Buffer.from(b64, 'base64')
    } catch {
      return null
    }
  }
  if (doc.storageProvider === 'cloudinary_authenticated' && doc.cloudinaryPublicId) {
    const creds = getCloudinaryCredentials()
    if (!creds) return null
    const timestamp = String(Math.floor(Date.now() / 1000))
    const params: Record<string, string> = {
      public_id: doc.cloudinaryPublicId,
      timestamp,
      type: 'authenticated',
    }
    const signature = signCloudinaryParams(params, creds.apiSecret)
    const url = `https://api.cloudinary.com/v1_1/${creds.cloudName}/raw/download?public_id=${encodeURIComponent(
      doc.cloudinaryPublicId
    )}&type=authenticated&timestamp=${timestamp}&api_key=${encodeURIComponent(
      creds.apiKey
    )}&signature=${signature}`
    try {
      const res = await fetch(url)
      if (!res.ok) return null
      return Buffer.from(await res.arrayBuffer())
    } catch {
      return null
    }
  }
  return null
}
