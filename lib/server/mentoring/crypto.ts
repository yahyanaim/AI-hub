import 'server-only'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { isFailClosedMode } from '@/lib/server/redis'

const ALGO = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16
const DEV_FALLBACK_KEY = createHash('sha256')
  .update('aihubtools-mentoring-dev-fallback-key-v1')
  .digest()

let warnedFallback = false

function getEncryptionKey(): Buffer {
  const dedicated = process.env.MENTORING_ENCRYPTION_KEY?.trim()
  if (dedicated && dedicated.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(dedicated)) {
      return Buffer.from(dedicated, 'hex')
    }
    return createHash('sha256').update(dedicated).digest()
  }

  const authSecret = process.env.AUTH_SECRET?.trim()
  if (authSecret && authSecret.length >= 32) {
    if (!warnedFallback) {
      warnedFallback = true
      console.warn(
        '[mentoring/crypto] MENTORING_ENCRYPTION_KEY is not set; deriving AES-256-GCM key from AUTH_SECRET. Set a dedicated MENTORING_ENCRYPTION_KEY in production.'
      )
    }
    return createHash('sha256').update(`mentoring-aes-key:${authSecret}`).digest()
  }

  if (isFailClosedMode()) {
    throw new Error(
      'MENTORING_ENCRYPTION_KEY (or AUTH_SECRET >= 32 chars) must be configured in production.'
    )
  }

  return DEV_FALLBACK_KEY
}

export function encryptSensitiveString(plaintext: string): string {
  const key = getEncryptionKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGO, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptSensitiveString(ciphertext: string): string {
  const parts = ciphertext.split('.')
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format')
  }
  const [ivB64, tagB64, dataB64] = parts as [string, string, string]
  const key = getEncryptionKey()
  const iv = Buffer.from(ivB64, 'base64url')
  const tag = Buffer.from(tagB64, 'base64url')
  const data = Buffer.from(dataB64, 'base64url')
  const decipher = createDecipheriv(ALGO, key, iv, { authTagLength: AUTH_TAG_LENGTH })
  decipher.setAuthTag(tag)
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()])
  return decrypted.toString('utf8')
}

export function maskVoucherCode(last4: string): string {
  const clean = last4.trim().slice(-4)
  return `****-****-${clean || '****'}`
}

export function extractLast4(code: string): string {
  const compact = code.replace(/[^a-zA-Z0-9]/g, '')
  return compact.slice(-4).toUpperCase() || 'XXXX'
}

export function hashIdentifier(value: string): string {
  return createHash('sha256')
    .update(value.trim().toLowerCase())
    .digest('hex')
}

/**
 * Generates a short-lived HMAC-signed download token for private applicant documents.
 */
export function signDocumentDownloadToken(
  docId: string,
  ttlSeconds = 300
): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + Math.max(30, Math.min(900, ttlSeconds))
  const sig = createHmac('sha256', getEncryptionKey())
    .update(`mentoring-doc:${docId}:${exp}`)
    .digest('hex')
    .slice(0, 32)
  return { token: `${exp}.${sig}`, exp }
}

export function verifyDocumentDownloadToken(docId: string, token: string): boolean {
  const dot = token.indexOf('.')
  if (dot <= 0) return false
  const expStr = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false
  const expected = createHmac('sha256', getEncryptionKey())
    .update(`mentoring-doc:${docId}:${exp}`)
    .digest('hex')
    .slice(0, 32)
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}
