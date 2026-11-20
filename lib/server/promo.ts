import 'server-only'
import {
  getPortfolioCredits,
  grantPromoCvCredits,
  grantPromoPortfolioCredits,
} from '@/lib/server/quota'
import { isFailClosedMode, isRedisConfigured, redisCommand, redisCommandResult } from '@/lib/server/redis'
import { hmacIdentifier } from '@/lib/server/visitor'

export type PromoCodeRecord = {
  code: string
  displayCode: string
  credits: number
  cvCredits?: number
  createdAt: string
  expiresAt: string
  active: boolean
  redemptions: number
  maxRedemptions?: number | null
}

const PROMO_LIST_KEY = 'aihunt:promo:codes'
const PROMO_SEEDED_KEY = 'aihunt:promo:seeded_welcome2026_v2'
const PROMO_USED_USER_PREFIX = 'aihunt:promo:used:usr:'
const PROMO_USED_DEV_PREFIX = 'aihunt:promo:used:dev:'

// Valid for 3 days (72 hours): 5 ATS CV credits + 1 Portfolio (unused promo quota expires to 0)
const DEFAULT_WELCOME_PROMO: PromoCodeRecord = {
  code: 'WELCOME2026',
  displayCode: 'Welcome2026',
  credits: 1,
  cvCredits: 5,
  createdAt: '2026-11-19T14:15:00.000Z',
  expiresAt: '2026-11-22T14:15:00.000Z',
  active: true,
  redemptions: 0,
  maxRedemptions: null,
}

let memPromos: PromoCodeRecord[] | null = null
const memUsedKeys = new Set<string>()

export function __resetPromoForTests(): void {
  memPromos = null
  memUsedKeys.clear()
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
}

async function readPromos(): Promise<PromoCodeRecord[]> {
  if (isRedisConfigured()) {
    const res = await redisCommand<Array<string | null>>(['MGET', PROMO_LIST_KEY, PROMO_SEEDED_KEY])
    const rawList = Array.isArray(res) ? res[0] : null
    const seeded = Array.isArray(res) ? res[1] : null
    let list: PromoCodeRecord[] = []
    if (typeof rawList === 'string' && rawList.trim()) {
      try {
        const parsed = JSON.parse(rawList)
        if (Array.isArray(parsed)) list = parsed as PromoCodeRecord[]
      } catch {
        list = []
      }
    }
    if (!seeded) {
      list = [{ ...DEFAULT_WELCOME_PROMO }, ...list.filter((p) => p.code !== DEFAULT_WELCOME_PROMO.code)]
      await redisCommand(['MSET', PROMO_LIST_KEY, JSON.stringify(list), PROMO_SEEDED_KEY, '1'])
    }
    return list
  }

  if (memPromos === null) {
    memPromos = [{ ...DEFAULT_WELCOME_PROMO }]
  }
  return memPromos
}

async function writePromos(list: PromoCodeRecord[]): Promise<boolean> {
  const trimmed = list.slice(0, 30)
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['SET', PROMO_LIST_KEY, JSON.stringify(trimmed)])
    await redisCommand(['SET', PROMO_SEEDED_KEY, '1'])
    return res.ok
  }
  if (isFailClosedMode()) return false
  memPromos = trimmed
  return true
}

export async function listPromoCodes(): Promise<PromoCodeRecord[]> {
  return readPromos()
}

export async function createOrUpdatePromoCode(input: {
  code: string
  credits?: number
  cvCredits?: number
  validDays?: number
  active?: boolean
  maxRedemptions?: number | null
}): Promise<{ ok: true; promo: PromoCodeRecord } | { ok: false; error: string }> {
  const displayCode = input.code.trim().slice(0, 32)
  const code = normalizePromoCode(displayCode)
  if (code.length < 3) {
    return { ok: false, error: 'Promo code must be at least 3 letters/numbers.' }
  }
  const credits = Math.max(0, Math.min(10, Math.floor(input.credits ?? 1)))
  const cvCredits = Math.max(0, Math.min(100, Math.floor(input.cvCredits ?? 0)))
  const validDays = Math.max(1, Math.min(90, Math.floor(input.validDays ?? 3)))
  const now = Date.now()
  const expiresAt = new Date(now + validDays * 24 * 60 * 60 * 1000).toISOString()

  const list = await readPromos()
  const existing = list.find((p) => p.code === code)
  const promo: PromoCodeRecord = {
    code,
    displayCode: displayCode || code,
    credits,
    cvCredits,
    createdAt: existing?.createdAt ?? new Date(now).toISOString(),
    expiresAt,
    active: input.active ?? true,
    redemptions: existing?.redemptions ?? 0,
    maxRedemptions:
      typeof input.maxRedemptions === 'number' && input.maxRedemptions > 0
        ? Math.floor(input.maxRedemptions)
        : null,
  }
  const next = [promo, ...list.filter((p) => p.code !== code)]
  const ok = await writePromos(next)
  if (!ok) return { ok: false, error: 'Could not save promo code.' }
  return { ok: true, promo }
}

export async function togglePromoCodeActive(
  rawCode: string,
  active: boolean
): Promise<{ ok: true; promo: PromoCodeRecord } | { ok: false; error: string }> {
  const code = normalizePromoCode(rawCode)
  const list = await readPromos()
  const idx = list.findIndex((p) => p.code === code)
  if (idx === -1) return { ok: false, error: 'Promo code not found.' }
  const updated: PromoCodeRecord = { ...list[idx]!, active }
  list[idx] = updated
  const ok = await writePromos(list)
  if (!ok) return { ok: false, error: 'Could not update promo code.' }
  return { ok: true, promo: updated }
}

export async function deletePromoCode(rawCode: string): Promise<boolean> {
  const code = normalizePromoCode(rawCode)
  const list = await readPromos()
  const next = list.filter((p) => p.code !== code)
  if (next.length === list.length) return false
  return writePromos(next)
}

async function hasClaimKey(key: string): Promise<'free' | 'exists' | 'unavailable'> {
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string | null>(['GET', key])
    if (!res.ok) return 'unavailable'
    return res.result ? 'exists' : 'free'
  }
  if (isFailClosedMode()) return 'unavailable'
  return memUsedKeys.has(key) ? 'exists' : 'free'
}

async function claimKeyOnce(key: string, ttlSeconds: number): Promise<'ok' | 'exists' | 'unavailable'> {
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string | null>([
      'SET',
      key,
      '1',
      'NX',
      'EX',
      String(Math.max(60, ttlSeconds)),
    ])
    if (!res.ok) return 'unavailable'
    return res.result === 'OK' ? 'ok' : 'exists'
  }
  if (isFailClosedMode()) return 'unavailable'
  if (memUsedKeys.has(key)) return 'exists'
  memUsedKeys.add(key)
  return 'ok'
}

async function releaseKey(key: string): Promise<void> {
  if (isRedisConfigured()) {
    await redisCommand(['DEL', key])
  } else {
    memUsedKeys.delete(key)
  }
}

type PromoCheckOk = {
  ok: true
  promo: PromoCodeRecord
  list: PromoCodeRecord[]
  cleanUser: string
  nowDate: Date
  expMs: number
  remainingSeconds: number
  ttlSeconds: number
  userClaimKey: string
  devClaimKey: string | null
}

async function checkPromoEligibility(input: {
  code: string
  username: string
  deviceHash?: string
  now?: Date
}): Promise<PromoCheckOk | { ok: false; status: number; error: string }> {
  const cleanCode = normalizePromoCode(input.code)
  const cleanUser = input.username.trim().toLowerCase()
  if (!cleanCode) {
    return { ok: false, status: 400, error: 'Please enter a promo code.' }
  }
  if (!cleanUser) {
    return { ok: false, status: 401, error: 'Please sign in first to redeem a promo code.' }
  }

  const list = await readPromos()
  const promo = list.find((p) => p.code === cleanCode)
  if (!promo) {
    return { ok: false, status: 404, error: 'Invalid promo code.' }
  }
  if (!promo.active) {
    return { ok: false, status: 410, error: 'This promo code is currently disabled.' }
  }

  const nowDate = input.now ?? new Date()
  const nowMs = nowDate.getTime()
  const expMs = Date.parse(promo.expiresAt)
  const remainingSeconds = Number.isFinite(expMs) ? Math.floor((expMs - nowMs) / 1000) : 0
  if (!Number.isFinite(expMs) || remainingSeconds <= 0) {
    return { ok: false, status: 410, error: 'This promo code has expired.' }
  }

  if (promo.maxRedemptions && promo.redemptions >= promo.maxRedemptions) {
    return { ok: false, status: 410, error: 'This promo code has reached its redemption limit.' }
  }

  const ttlSeconds = Math.max(3600, Math.ceil((expMs - nowMs) / 1000) + 86400)
  const userHash = hmacIdentifier('usr', cleanUser)
  const userClaimKey = `${PROMO_USED_USER_PREFIX}${promo.code}:${userHash}`
  const devClaimKey = input.deviceHash ? `${PROMO_USED_DEV_PREFIX}${promo.code}:${input.deviceHash}` : null

  return {
    ok: true,
    promo,
    list,
    cleanUser,
    nowDate,
    expMs,
    remainingSeconds,
    ttlSeconds,
    userClaimKey,
    devClaimKey,
  }
}

/**
 * Validates that a promo code is eligible before the user uploads their payment receipt.
 * Never claims the promo or grants credits — credits remain pending until admin verifies payment.
 */
export async function validatePromoCodeForPayment(input: {
  code: string
  username: string
  deviceHash?: string
  now?: Date
}): Promise<{ ok: true; promo: PromoCodeRecord } | { ok: false; status: number; error: string }> {
  const elig = await checkPromoEligibility(input)
  if (!elig.ok) return elig

  const userState = await hasClaimKey(elig.userClaimKey)
  if (userState === 'unavailable') {
    return { ok: false, status: 503, error: 'Promo service is temporarily unavailable.' }
  }
  if (userState === 'exists') {
    return { ok: false, status: 409, error: 'You have already redeemed this promo code.' }
  }

  if (elig.devClaimKey) {
    const devState = await hasClaimKey(elig.devClaimKey)
    if (devState === 'unavailable') {
      return { ok: false, status: 503, error: 'Promo service is temporarily unavailable.' }
    }
    if (devState === 'exists') {
      return { ok: false, status: 409, error: 'This promo code has already been redeemed on this device.' }
    }
  }

  return { ok: true, promo: elig.promo }
}

/**
 * Claims the promo code and grants timed promo credits ONLY upon verified payment approval.
 */
export async function redeemPortfolioPromoCode(input: {
  code: string
  username: string
  deviceHash?: string
  now?: Date
}): Promise<
  | {
      ok: true
      promo: PromoCodeRecord
      creditsAdded: number
      cvCreditsAdded: number
      totalCredits: number
      totalCvBonus: number
    }
  | { ok: false; status: number; error: string }
> {
  const elig = await checkPromoEligibility(input)
  if (!elig.ok) return elig

  const { promo, list, cleanUser, nowDate, remainingSeconds, ttlSeconds, userClaimKey, devClaimKey } = elig

  const userClaim = await claimKeyOnce(userClaimKey, ttlSeconds)
  if (userClaim === 'unavailable') {
    return { ok: false, status: 503, error: 'Promo service is temporarily unavailable.' }
  }
  if (userClaim === 'exists') {
    return { ok: false, status: 409, error: 'You have already redeemed this promo code.' }
  }

  if (devClaimKey) {
    const devClaim = await claimKeyOnce(devClaimKey, ttlSeconds)
    if (devClaim === 'unavailable') {
      await releaseKey(userClaimKey)
      return { ok: false, status: 503, error: 'Promo service is temporarily unavailable.' }
    }
    if (devClaim === 'exists') {
      await releaseKey(userClaimKey)
      return {
        ok: false,
        status: 409,
        error: 'This promo code has already been redeemed on this device.',
      }
    }
  }

  const cvCreditsToGrant = Math.max(0, Math.floor(promo.cvCredits ?? 0))
  let totalCvBonus = 0
  if (cvCreditsToGrant > 0) {
    const cvGranted = await grantPromoCvCredits(cleanUser, cvCreditsToGrant, remainingSeconds, nowDate)
    if (!cvGranted.ok) {
      await releaseKey(userClaimKey)
      if (devClaimKey) await releaseKey(devClaimKey)
      return { ok: false, status: 503, error: cvGranted.error }
    }
    totalCvBonus = cvGranted.totalBonus
  }

  let totalCredits = await getPortfolioCredits(cleanUser, nowDate)
  if (promo.credits > 0) {
    const granted = await grantPromoPortfolioCredits(cleanUser, promo.credits, remainingSeconds, nowDate)
    if (!granted.ok) {
      await releaseKey(userClaimKey)
      if (devClaimKey) await releaseKey(devClaimKey)
      return { ok: false, status: 503, error: granted.error }
    }
    totalCredits = granted.totalCredits
  }

  const updatedList = list.map((p) =>
    p.code === promo.code ? { ...p, redemptions: p.redemptions + 1 } : p
  )
  await writePromos(updatedList)

  return {
    ok: true,
    promo,
    creditsAdded: promo.credits,
    cvCreditsAdded: cvCreditsToGrant,
    totalCredits,
    totalCvBonus,
  }
}
