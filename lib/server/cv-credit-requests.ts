import 'server-only'
import { randomBytes } from 'node:crypto'
import {
  CV_CREDIT_PURCHASE_MONTHLY_LIMIT,
  PORTFOLIO_PURCHASE_MONTHLY_LIMIT,
  reserveCvCreditPurchaseSlot,
  reservePortfolioPurchaseSlot,
} from '@/lib/server/quota'
import {
  cloudinaryDownloadUrl,
  cloudinaryUploadRaw,
  isCloudinaryConfigured,
} from '@/lib/server/cloudinary'
import { isRedisConfigured, redisCommand, redisCommandResult } from '@/lib/server/redis'

export type CreditRequestKind = 'cv_credits' | 'portfolio' | 'bundle'

export function normalizeCreditRequestKind(raw: unknown): CreditRequestKind {
  if (raw === 'portfolio') return 'portfolio'
  if (raw === 'bundle') return 'bundle'
  return 'cv_credits'
}

export type CvCreditRequest = {
  id: string
  username: string | null
  displayName: string | null
  createdAt: string
  status: 'pending' | 'approved' | 'dismissed'
  kind?: CreditRequestKind
  promoCode?: string | null
  deviceHash?: string | null
  note?: string | null
  hasReceipt?: boolean
  receiptMime?: string | null
  receiptName?: string | null
}

export type CvCreditReceipt = {
  mime: string
  name: string
  base64: string
}

export const CREDIT_REQUESTS_KEY = 'aihunt:admin:cv_credit_requests'
const RECEIPT_KEY_PREFIX = 'aihunt:admin:cv_credit_receipt:'
const REQUEST_LOCK_PREFIX = 'aihunt:admin:cv_req_lock:'
const LIST_WRITE_LOCK_KEY = 'aihunt:admin:cv_req_list_lock'
const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`
const RECEIPT_TTL_SECONDS = 60 * 60 * 24 * 30 // 30 days
const MAX_REQUESTS = 200
let memCreditRequests: CvCreditRequest[] = []
const memReceipts = new Map<string, CvCreditReceipt>()
const memRequestLocks = new Set<string>()
let memListWriteChain: Promise<unknown> = Promise.resolve()

async function withRequestsWriteLock<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  if (!isRedisConfigured()) {
    let result!: T
    const next = memListWriteChain.then(async () => {
      result = await fn()
    })
    memListWriteChain = next.catch(() => {})
    await next
    return { ok: true, value: result }
  }

  const token = randomBytes(12).toString('hex')
  let acquired = false
  for (let attempt = 0; attempt < 25; attempt++) {
    const res = await redisCommandResult<string | null>([
      'SET',
      LIST_WRITE_LOCK_KEY,
      token,
      'PX',
      '4000',
      'NX',
    ])
    if (res.ok && res.result === 'OK') {
      acquired = true
      break
    }
    await new Promise((r) => setTimeout(r, 40 + attempt * 10))
  }
  if (!acquired) return { ok: false }

  try {
    const value = await fn()
    return { ok: true, value }
  } finally {
    await redisCommandResult(['EVAL', RELEASE_LOCK_LUA, '1', LIST_WRITE_LOCK_KEY, token]).catch(() => null)
  }
}

async function readAll(): Promise<CvCreditRequest[]> {
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', CREDIT_REQUESTS_KEY])
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? (parsed as CvCreditRequest[]) : []
      } catch {
        return []
      }
    }
    return []
  }
  return memCreditRequests
}

async function writeAll(items: CvCreditRequest[]): Promise<boolean> {
  const trimmed = items.slice(0, MAX_REQUESTS)
  if (isRedisConfigured()) {
    const res = await redisCommand<string>(['SET', CREDIT_REQUESTS_KEY, JSON.stringify(trimmed)])
    return res !== null
  }
  memCreditRequests = trimmed
  return true
}

async function saveReceipt(id: string, receipt: CvCreditReceipt): Promise<boolean> {
  let payloadToStore: string = JSON.stringify(receipt)
  if (isCloudinaryConfigured() && isRedisConfigured()) {
    const cloudUrl = await cloudinaryUploadRaw(
      `aihunt/receipts/${id}.json`,
      Buffer.from(payloadToStore, 'utf8'),
      'application/json'
    )
    if (cloudUrl) {
      payloadToStore = JSON.stringify({ url: cloudUrl })
    }
  }
  if (isRedisConfigured()) {
    const res = await redisCommand<string>([
      'SET',
      `${RECEIPT_KEY_PREFIX}${id}`,
      payloadToStore,
      'EX',
      String(RECEIPT_TTL_SECONDS),
    ])
    return res !== null
  }
  memReceipts.set(id, receipt)
  return true
}

export async function getCvCreditReceipt(id: string): Promise<CvCreditReceipt | null> {
  if (!/^[a-f0-9]{8,32}$/.test(id)) return null
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', `${RECEIPT_KEY_PREFIX}${id}`])
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as Partial<CvCreditReceipt> & { url?: string }
        if (parsed && typeof parsed.url === 'string') {
          const buf = await cloudinaryDownloadUrl(parsed.url)
          if (buf) {
            const fromCloud = JSON.parse(buf.toString('utf8')) as CvCreditReceipt
            if (fromCloud && typeof fromCloud.base64 === 'string' && typeof fromCloud.mime === 'string') {
              return fromCloud
            }
          }
          return null
        }
        if (parsed && typeof parsed.base64 === 'string' && typeof parsed.mime === 'string') {
          return parsed as CvCreditReceipt
        }
      } catch {
        return null
      }
    }
    return null
  }
  return memReceipts.get(id) ?? null
}

export async function createCvCreditRequest(input: {
  username: string | null
  displayName: string | null
  kind?: CreditRequestKind
  promoCode?: string | null
  deviceHash?: string | null
  note?: string | null
  receipt?: CvCreditReceipt | null
}): Promise<{ ok: true; item: CvCreditRequest } | { ok: false; error: string; status?: number }> {
  const kind = normalizeCreditRequestKind(input.kind)
  const cleanPromoCode = input.promoCode ? input.promoCode.trim().slice(0, 32) : null
  const cleanDeviceHash = input.deviceHash ? input.deviceHash.trim().slice(0, 128) : null
  const cleanNote = input.note ? input.note.trim().slice(0, 160) : null

  // Pre-upload receipt for a new request ID if needed; if updating an existing pending
  // request we reuse its existing ID inside the locked critical section.
  const locked = await withRequestsWriteLock<
    { ok: true; item: CvCreditRequest } | { ok: false; error: string; status?: number }
  >(async () => {
    const all = await readAll()

    // If the same signed-in user already has a pending request of this kind, update it when a new receipt/note is provided
    if (input.username) {
      const existingIdx = all.findIndex(
        (r) => r.status === 'pending' && r.username === input.username && (r.kind ?? 'cv_credits') === kind
      )
      if (existingIdx !== -1) {
        const existing = all[existingIdx]!
        if (input.receipt) {
          const saved = await saveReceipt(existing.id, input.receipt)
          if (!saved) {
            return { ok: false, error: 'Could not store payment receipt.', status: 503 }
          }
        }
        const updated: CvCreditRequest = {
          ...existing,
          kind,
          promoCode: cleanPromoCode ?? existing.promoCode ?? null,
          deviceHash: cleanDeviceHash ?? existing.deviceHash ?? null,
          createdAt: new Date().toISOString(),
          note: cleanNote ?? existing.note ?? null,
          hasReceipt: Boolean(input.receipt) || Boolean(existing.hasReceipt),
          receiptMime: input.receipt?.mime ?? existing.receiptMime ?? null,
          receiptName: input.receipt?.name ?? existing.receiptName ?? null,
        }
        const nextAll = [updated, ...all.filter((_, idx) => idx !== existingIdx)]
        const ok = await writeAll(nextAll)
        if (!ok) {
          return { ok: false, error: 'Could not update credit request.', status: 503 }
        }
        return { ok: true, item: updated }
      }

      // Enforce monthly purchase cap per kind
      const slot =
        kind === 'portfolio'
          ? await reservePortfolioPurchaseSlot(input.username)
          : await reserveCvCreditPurchaseSlot(input.username)
      if (!slot.ok) {
        if (slot.unavailable) {
          return { ok: false, error: 'Credit request service is temporarily unavailable.', status: 503 }
        }
        const limit = kind === 'portfolio' ? PORTFOLIO_PURCHASE_MONTHLY_LIMIT : CV_CREDIT_PURCHASE_MONTHLY_LIMIT
        return {
          ok: false,
          error:
            kind === 'portfolio'
              ? `Monthly limit reached: you can request portfolio generation up to ${limit} times per month.`
              : `Monthly limit reached: you can only buy extra CV credits ${limit} times per month.`,
          status: 429,
        }
      }
    }

    const id = randomBytes(8).toString('hex')
    if (input.receipt) {
      const saved = await saveReceipt(id, input.receipt)
      if (!saved) {
        return { ok: false, error: 'Could not store payment receipt.', status: 503 }
      }
    }

    const item: CvCreditRequest = {
      id,
      username: input.username,
      displayName: input.displayName,
      createdAt: new Date().toISOString(),
      status: 'pending',
      kind,
      promoCode: cleanPromoCode,
      deviceHash: cleanDeviceHash,
      note: cleanNote,
      hasReceipt: Boolean(input.receipt),
      receiptMime: input.receipt?.mime ?? null,
      receiptName: input.receipt?.name ?? null,
    }

    const ok = await writeAll([item, ...all])
    if (!ok) {
      return { ok: false, error: 'Could not store credit request.', status: 503 }
    }
    return { ok: true, item }
  })

  if (!locked.ok) {
    return { ok: false, error: 'Credit request queue is busy. Please retry in a moment.', status: 503 }
  }
  return locked.value
}

export async function listCvCreditRequests(): Promise<CvCreditRequest[]> {
  return readAll()
}

export async function acquireCreditRequestLock(id: string): Promise<boolean> {
  if (!id) return false
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string | null>([
      'SET',
      `${REQUEST_LOCK_PREFIX}${id}`,
      '1',
      'EX',
      '30',
      'NX',
    ])
    return res.ok && res.result === 'OK'
  }
  if (memRequestLocks.has(id)) return false
  memRequestLocks.add(id)
  return true
}

export async function releaseCreditRequestLock(id: string): Promise<void> {
  if (!id) return
  if (isRedisConfigured()) {
    await redisCommand(['DEL', `${REQUEST_LOCK_PREFIX}${id}`]).catch(() => null)
    return
  }
  memRequestLocks.delete(id)
}

export async function resolveCvCreditRequest(
  id: string,
  status: 'pending' | 'approved' | 'dismissed'
): Promise<CvCreditRequest | null> {
  const locked = await withRequestsWriteLock<CvCreditRequest | null>(async () => {
    const all = await readAll()
    const idx = all.findIndex((r) => r.id === id)
    if (idx === -1) return null
    const updated: CvCreditRequest = { ...all[idx]!, status }
    all[idx] = updated
    const saved = await writeAll(all)
    return saved ? updated : null
  })
  return locked.ok ? locked.value : null
}
