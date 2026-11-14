import 'server-only'
import { randomBytes } from 'node:crypto'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'

export type CvCreditRequest = {
  id: string
  username: string | null
  displayName: string | null
  createdAt: string
  status: 'pending' | 'approved' | 'dismissed'
}

const CREDIT_REQUESTS_KEY = 'aihunt:admin:cv_credit_requests'
const MAX_REQUESTS = 50
let memCreditRequests: CvCreditRequest[] = []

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

export async function createCvCreditRequest(input: {
  username: string | null
  displayName: string | null
}): Promise<{ ok: true; item: CvCreditRequest } | { ok: false; error: string }> {
  const all = await readAll()
  // Avoid duplicate pending request from the same signed-in username
  if (input.username) {
    const existing = all.find((r) => r.status === 'pending' && r.username === input.username)
    if (existing) {
      return { ok: true, item: existing }
    }
  }

  const item: CvCreditRequest = {
    id: randomBytes(8).toString('hex'),
    username: input.username,
    displayName: input.displayName,
    createdAt: new Date().toISOString(),
    status: 'pending',
  }

  const ok = await writeAll([item, ...all])
  if (!ok) {
    return { ok: false, error: 'Could not store credit request.' }
  }
  return { ok: true, item }
}

export async function listCvCreditRequests(): Promise<CvCreditRequest[]> {
  return readAll()
}

export async function resolveCvCreditRequest(
  id: string,
  status: 'approved' | 'dismissed'
): Promise<CvCreditRequest | null> {
  const all = await readAll()
  const idx = all.findIndex((r) => r.id === id)
  if (idx === -1) return null
  const updated: CvCreditRequest = { ...all[idx]!, status }
  all[idx] = updated
  await writeAll(all)
  return updated
}
