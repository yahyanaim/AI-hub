import 'server-only'
import { randomBytes } from 'node:crypto'
import { isFailClosedMode, isRedisConfigured, redisCommand, redisEval, redisPipeline } from '@/lib/server/redis'
import { getBudgetConfig, isAiEmergencyDisabled } from '@/lib/server/budget-config'
import { hmacIdentifier, type VisitorIdentity } from '@/lib/server/visitor'

export type QuotaWindowSpec = {
  key: string
  limit: number
  ttlSeconds: number
}

export type QuotaCheckResult =
  | { ok: true; remaining?: number }
  | { ok: false; unavailable: true; error: string }
  | { ok: false; unavailable: false; retryAfterSeconds: number; failedKey: string }

export type LeaseAcquireResult =
  | { ok: true; token: string; release: () => Promise<void>; renew: (ttlSeconds?: number) => Promise<boolean> }
  | { ok: false; unavailable: true; error: string }
  | { ok: false; unavailable: false; retryAfterSeconds: number }

export type CvReserveResult =
  | { ok: true; reservationId: string; remaining: number }
  | { ok: false; unavailable: true; error: string }
  | { ok: false; unavailable: false; retryAfterSeconds: number; failedKey: string }

export type CvQuotaStatus = {
  limit: number
  used: number
  remaining: number
  resetAt: string
}

// ---- UTC Calendar Helpers ---------------------------------------------------

export function utcMonthKey(now = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function utcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export function utcHourKey(now = new Date()): string {
  return now.toISOString().slice(0, 13)
}

export function utcMinuteKey(now = new Date()): string {
  return now.toISOString().slice(0, 16)
}

export function nextUtcMonthDate(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0))
}

export function nextUtcMonthResetIso(now = new Date()): string {
  return nextUtcMonthDate(now).toISOString()
}

export function secondsUntilNextUtcMonth(now = new Date()): number {
  const diff = Math.ceil((nextUtcMonthDate(now).getTime() - now.getTime()) / 1000)
  return Math.max(60, diff)
}

export function secondsUntilNextUtcDay(now = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0))
  return Math.max(60, Math.ceil((next.getTime() - now.getTime()) / 1000))
}

// ---- In-memory fallback (ONLY for local dev/test when fail-closed is off) ---

type MemEntry = { count: number; expiresAt: number }
const memStore = new Map<string, MemEntry>()
// key -> Map<token, expiresAtMs>
const memLeases = new Map<string, Map<string, number>>()
// reservationId -> { ownerHash: string, keys: [string, string], staleAtMs: number, expiresAtMs: number }
const memReservations = new Map<
  string,
  { ownerHash: string; keys: string[]; staleAtMs: number; expiresAtMs: number }
>()
const MAX_MEM_KEYS = 10_000

function memGet(key: string, nowMs: number): number {
  const entry = memStore.get(key)
  if (!entry) return 0
  if (entry.expiresAt <= nowMs) {
    memStore.delete(key)
    return 0
  }
  return entry.count
}

function memCheckAndIncr(specs: QuotaWindowSpec[], nowMs = Date.now()): QuotaCheckResult {
  for (const s of specs) {
    const cur = memGet(s.key, nowMs)
    if (cur >= s.limit) {
      const entry = memStore.get(s.key)
      const ttl = entry ? Math.max(1, Math.ceil((entry.expiresAt - nowMs) / 1000)) : s.ttlSeconds
      return { ok: false, unavailable: false, retryAfterSeconds: ttl, failedKey: s.key }
    }
  }
  let minRemaining = Infinity
  for (const s of specs) {
    const existing = memStore.get(s.key)
    if (!existing || existing.expiresAt <= nowMs) {
      memStore.set(s.key, { count: 1, expiresAt: nowMs + s.ttlSeconds * 1000 })
      minRemaining = Math.min(minRemaining, Math.max(0, s.limit - 1))
    } else {
      existing.count += 1
      minRemaining = Math.min(minRemaining, Math.max(0, s.limit - existing.count))
    }
  }
  if (memStore.size > MAX_MEM_KEYS) {
    for (const [k, v] of memStore) {
      if (v.expiresAt <= nowMs) memStore.delete(k)
    }
  }
  return { ok: true, remaining: Number.isFinite(minRemaining) ? minRemaining : 0 }
}

function memDecrClamp(keys: string[], nowMs = Date.now()): void {
  for (const key of keys) {
    const entry = memStore.get(key)
    if (!entry || entry.expiresAt <= nowMs) {
      memStore.delete(key)
      continue
    }
    entry.count = Math.max(0, entry.count - 1)
  }
}

export function __resetLocalQuotaStoreForTests(): void {
  memStore.clear()
  memLeases.clear()
  memReservations.clear()
}

// ---- Atomic Lua Scripts -----------------------------------------------------

// KEYS = [k1, k2, ...], ARGV = [limit1, ttl1, limit2, ttl2, ...]
// Returns [1, minRemaining] if all keys are below limit and incremented,
// or [0, failedIndex1Based, retryAfterSeconds] without mutating any key.
// Optimized for Upstash billing:
// - n == 1: single INCR (+ conditional EXPIRE) avoids a separate GET (-1 cmd/call)
// - n >= 2: single MGET replaces N separate GETs (-(N-1) cmds/call)
export const LUA_MULTI_CHECK_AND_INCR = `
local n = #KEYS
if n == 1 then
  local limit = tonumber(ARGV[1])
  local ttl = tonumber(ARGV[2])
  local nextVal = redis.call('INCR', KEYS[1])
  if nextVal == 1 then
    redis.call('EXPIRE', KEYS[1], ttl)
  end
  if nextVal > limit then
    redis.call('DECR', KEYS[1])
    local remTtl = redis.call('TTL', KEYS[1])
    if remTtl < 1 then remTtl = ttl end
    return {0, 1, remTtl}
  end
  local rem = limit - nextVal
  if rem < 0 then rem = 0 end
  return {1, rem}
end
local vals = redis.call('MGET', unpack(KEYS))
for i = 1, n do
  local limit = tonumber(ARGV[(i - 1) * 2 + 1])
  local cur = tonumber(vals[i] or '0')
  if cur >= limit then
    local ttl = redis.call('TTL', KEYS[i])
    if ttl < 1 then ttl = tonumber(ARGV[(i - 1) * 2 + 2]) end
    return {0, i, ttl}
  end
end
local minRem = 999999999
for i = 1, n do
  local limit = tonumber(ARGV[(i - 1) * 2 + 1])
  local ttl = tonumber(ARGV[(i - 1) * 2 + 2])
  local nextVal = redis.call('INCR', KEYS[i])
  if nextVal == 1 then
    redis.call('EXPIRE', KEYS[i], ttl)
  end
  local rem = limit - nextVal
  if rem < 0 then rem = 0 end
  if rem < minRem then minRem = rem end
end
return {1, minRem}
`

// ZSET-based unique-token concurrency leases:
// KEYS = [k1, k2, ...], ARGV = [nowMs, token, limit1, ttlMs1, limit2, ttlMs2, ...]
export const LUA_LEASE_ACQUIRE = `
local nowMs = tonumber(ARGV[1])
local token = ARGV[2]
local n = #KEYS
for i = 1, n do
  redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', nowMs)
  local limit = tonumber(ARGV[2 + (i - 1) * 2 + 1])
  local count = redis.call('ZCARD', KEYS[i])
  if count >= limit then
    local earliest = redis.call('ZRANGE', KEYS[i], 0, 0, 'WITHSCORES')
    local retry = 1
    if earliest[2] then
      retry = math.max(1, math.ceil((tonumber(earliest[2]) - nowMs) / 1000))
    end
    return {0, i, retry}
  end
end
for i = 1, n do
  local ttlMs = tonumber(ARGV[2 + (i - 1) * 2 + 2])
  redis.call('ZADD', KEYS[i], nowMs + ttlMs, token)
  redis.call('PEXPIRE', KEYS[i], ttlMs + 5000)
end
return {1}
`

// KEYS = [k1, k2, ...], ARGV = [nowMs, token, ttlMs1, ttlMs2, ...]
export const LUA_LEASE_RENEW = `
local nowMs = tonumber(ARGV[1])
local token = ARGV[2]
local n = #KEYS
local renewed = 0
for i = 1, n do
  redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', nowMs)
  if redis.call('ZSCORE', KEYS[i], token) then
    local ttlMs = tonumber(ARGV[2 + i])
    redis.call('ZADD', KEYS[i], nowMs + ttlMs, token)
    redis.call('PEXPIRE', KEYS[i], ttlMs + 5000)
    renewed = renewed + 1
  end
end
return renewed
`

// KEYS = [k1, k2, ...], ARGV = [token]
export const LUA_LEASE_RELEASE = `
local token = ARGV[1]
for i = 1, #KEYS do
  redis.call('ZREM', KEYS[i], token)
end
return 1
`

// KEYS = [pendingKey], ARGV = [nowMs, resPrefix, limit]
export const LUA_CV_RECOVER_EXPIRED = `
local nowMs = tonumber(ARGV[1])
local resPrefix = ARGV[2]
local limit = tonumber(ARGV[3] or '10')
local staleIds = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', nowMs, 'LIMIT', 0, limit)
local recovered = 0
for _, resId in ipairs(staleIds) do
  if redis.call('ZREM', KEYS[1], resId) == 1 then
    local resKey = resPrefix .. resId
    local meta = redis.call('GET', resKey)
    redis.call('DEL', resKey)
    if meta then
      local _, ipKey, devKey, globalKey = string.match(meta, '^([^|]+)|([^|]+)|([^|]+)|?(.*)$')
      if ipKey and ipKey ~= '' then
        local c1 = tonumber(redis.call('GET', ipKey) or '0')
        if c1 > 0 then redis.call('DECR', ipKey) end
      end
      if devKey and devKey ~= '' then
        local c2 = tonumber(redis.call('GET', devKey) or '0')
        if c2 > 0 then redis.call('DECR', devKey) end
      end
      if globalKey and globalKey ~= '' then
        local c3 = tonumber(redis.call('GET', globalKey) or '0')
        if c3 > 0 then redis.call('DECR', globalKey) end
      end
      recovered = recovered + 1
    end
  end
end
return recovered
`

// KEYS = [ipKey, devKey, globalKey, bonusKey, reservationKey, pendingKey, promoBonusKey?]
// ARGV = [ipLimit, ipTtl, devLimit, devTtl, globalLimit, globalTtl, resTtl, resValue, nowMs, staleAtMs, reservationId, resPrefix]
export const LUA_CV_RESERVE = `
local ipLimit = tonumber(ARGV[1])
local ipTtl = tonumber(ARGV[2])
local devLimit = tonumber(ARGV[3])
local devTtl = tonumber(ARGV[4])
local globalLimit = tonumber(ARGV[5])
local globalTtl = tonumber(ARGV[6])
local resTtl = tonumber(ARGV[7])
local resValue = ARGV[8]
local nowMs = tonumber(ARGV[9])
local staleAtMs = tonumber(ARGV[10])
local reservationId = ARGV[11]
local resPrefix = ARGV[12]

-- Bounded lazy recovery of expired/abandoned reservations before checking limits
local staleIds = redis.call('ZRANGEBYSCORE', KEYS[6], '-inf', nowMs, 'LIMIT', 0, 10)
for _, resId in ipairs(staleIds) do
  if redis.call('ZREM', KEYS[6], resId) == 1 then
    local oldKey = resPrefix .. resId
    local meta = redis.call('GET', oldKey)
    redis.call('DEL', oldKey)
    if meta then
      local _, oldIpKey, oldDevKey, oldGlobalKey = string.match(meta, '^([^|]+)|([^|]+)|([^|]+)|?(.*)$')
      if oldIpKey and oldIpKey ~= '' then
        local c1 = tonumber(redis.call('GET', oldIpKey) or '0')
        if c1 > 0 then redis.call('DECR', oldIpKey) end
      end
      if oldDevKey and oldDevKey ~= '' then
        local c2 = tonumber(redis.call('GET', oldDevKey) or '0')
        if c2 > 0 then redis.call('DECR', oldDevKey) end
      end
      if oldGlobalKey and oldGlobalKey ~= '' then
        local c3 = tonumber(redis.call('GET', oldGlobalKey) or '0')
        if c3 > 0 then redis.call('DECR', oldGlobalKey) end
      end
    end
  end
end

local vals
if KEYS[7] and KEYS[7] ~= '' then
  vals = redis.call('MGET', KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[7])
else
  vals = redis.call('MGET', KEYS[1], KEYS[2], KEYS[3], KEYS[4])
end
local ipCur = tonumber(vals[1] or '0')
local devCur = tonumber(vals[2] or '0')
local globalCur = tonumber(vals[3] or '0')
local permBonus = math.max(0, tonumber(vals[4] or '0'))
local promoBonus = 0
if KEYS[7] and KEYS[7] ~= '' then
  promoBonus = math.max(0, tonumber(vals[5] or '0'))
end
local bonus = permBonus + promoBonus
local effectiveDevLimit = devLimit + bonus
local effectiveIpLimit = math.max(ipLimit, effectiveDevLimit)

if ipCur >= effectiveIpLimit then
  local ttl = redis.call('TTL', KEYS[1])
  if ttl < 1 then ttl = ipTtl end
  return {0, 1, ttl}
end

if devCur >= effectiveDevLimit then
  local ttl = redis.call('TTL', KEYS[2])
  if ttl < 1 then ttl = devTtl end
  return {0, 2, ttl}
end

if globalCur >= globalLimit then
  local ttl = redis.call('TTL', KEYS[3])
  if ttl < 1 then ttl = globalTtl end
  return {0, 3, ttl}
end

local nextIp = redis.call('INCR', KEYS[1])
if nextIp == 1 then redis.call('EXPIRE', KEYS[1], ipTtl) end

local nextDev = redis.call('INCR', KEYS[2])
if nextDev == 1 then redis.call('EXPIRE', KEYS[2], devTtl) end

local nextGlobal = redis.call('INCR', KEYS[3])
if nextGlobal == 1 then redis.call('EXPIRE', KEYS[3], globalTtl) end

redis.call('SET', KEYS[5], resValue, 'EX', resTtl)
redis.call('ZADD', KEYS[6], staleAtMs, reservationId)

local remIp = math.max(0, effectiveIpLimit - nextIp)
local remDev = math.max(0, effectiveDevLimit - nextDev)
local remGlobal = math.max(0, globalLimit - nextGlobal)
return {1, math.min(remIp, remDev, remGlobal)}
`

// KEYS = [reservationKey, pendingKey], ARGV = [reservationId, ownerHash]
export const LUA_CV_COMMIT = `
local reservationId = ARGV[1]
local ownerHash = ARGV[2]
local meta = redis.call('GET', KEYS[1])
if not meta then
  redis.call('ZREM', KEYS[2], reservationId)
  return 0
end
local storedOwner = string.match(meta, '^([^|]+)|')
if ownerHash ~= '' and storedOwner ~= ownerHash then
  return -1
end
local deleted = redis.call('DEL', KEYS[1])
redis.call('ZREM', KEYS[2], reservationId)
return deleted
`

// KEYS = [reservationKey, pendingKey], ARGV = [reservationId, ownerHash]
// Atomically verifies ownership, deletes reservationKey + pending index entry, and clamp-decrements ipKey/devKey.
export const LUA_CV_REFUND = `
local reservationId = ARGV[1]
local ownerHash = ARGV[2]
local meta = redis.call('GET', KEYS[1])
if not meta then
  redis.call('ZREM', KEYS[2], reservationId)
  return 0
end
local storedOwner, ipKey, devKey, globalKey = string.match(meta, '^([^|]+)|([^|]+)|([^|]+)|?(.*)$')
if ownerHash ~= '' and storedOwner ~= ownerHash then
  return -1
end
local deleted = redis.call('DEL', KEYS[1])
redis.call('ZREM', KEYS[2], reservationId)
if deleted == 1 then
  if ipKey and ipKey ~= '' then
    local c1 = tonumber(redis.call('GET', ipKey) or '0')
    if c1 > 0 then redis.call('DECR', ipKey) end
  end
  if devKey and devKey ~= '' then
    local c2 = tonumber(redis.call('GET', devKey) or '0')
    if c2 > 0 then redis.call('DECR', devKey) end
  end
  if globalKey and globalKey ~= '' then
    local c3 = tonumber(redis.call('GET', globalKey) or '0')
    if c3 > 0 then redis.call('DECR', globalKey) end
  end
end
return deleted
`

export async function atomicCheckAndIncr(specs: QuotaWindowSpec[]): Promise<QuotaCheckResult> {
  if (specs.length === 0) return { ok: true }

  if (isRedisConfigured()) {
    const keys = specs.map((s) => s.key)
    const args: number[] = []
    for (const s of specs) {
      args.push(s.limit, s.ttlSeconds)
    }
    const res = await redisEval<[number, number, number?]>(LUA_MULTI_CHECK_AND_INCR, keys, args)
    if (Array.isArray(res) && (res[0] === 1 || res[0] === 0)) {
      if (res[0] === 1) {
        return { ok: true, remaining: Number(res[1] ?? 0) }
      }
      const idx = Math.max(0, Number(res[1] ?? 1) - 1)
      const ttl = Math.max(1, Number(res[2] ?? specs[idx]?.ttlSeconds ?? 60))
      return {
        ok: false,
        unavailable: false,
        retryAfterSeconds: ttl,
        failedKey: specs[idx]?.key ?? 'unknown',
      }
    }
    if (isFailClosedMode()) {
      return {
        ok: false,
        unavailable: true,
        error: 'Quota protection service is temporarily unavailable. Please try again shortly.',
      }
    }
  } else if (isFailClosedMode()) {
    return {
      ok: false,
      unavailable: true,
      error: 'Quota protection service is not configured. Please try again later.',
    }
  }

  return memCheckAndIncr(specs)
}

function memLeaseAcquire(specs: QuotaWindowSpec[], token: string, nowMs: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
  for (const s of specs) {
    let bucket = memLeases.get(s.key)
    if (bucket) {
      for (const [tok, exp] of bucket) {
        if (exp <= nowMs) bucket.delete(tok)
      }
      if (bucket.size >= s.limit) {
        let earliest = Infinity
        for (const exp of bucket.values()) {
          if (exp < earliest) earliest = exp
        }
        const retry = Number.isFinite(earliest) ? Math.max(1, Math.ceil((earliest - nowMs) / 1000)) : s.ttlSeconds
        return { ok: false, retryAfterSeconds: retry }
      }
    }
  }
  for (const s of specs) {
    let bucket = memLeases.get(s.key)
    if (!bucket) {
      bucket = new Map()
      memLeases.set(s.key, bucket)
    }
    bucket.set(token, nowMs + s.ttlSeconds * 1000)
  }
  return { ok: true }
}

function memLeaseRenew(specs: QuotaWindowSpec[], token: string, nowMs: number, overrideTtlSeconds?: number): boolean {
  let renewed = 0
  for (const s of specs) {
    const bucket = memLeases.get(s.key)
    if (!bucket) continue
    for (const [tok, exp] of bucket) {
      if (exp <= nowMs) bucket.delete(tok)
    }
    if (bucket.has(token)) {
      const ttlMs = (overrideTtlSeconds ?? s.ttlSeconds) * 1000
      bucket.set(token, nowMs + ttlMs)
      renewed += 1
    }
  }
  return renewed === specs.length
}

function memLeaseRelease(keys: string[], token: string): void {
  for (const key of keys) {
    memLeases.get(key)?.delete(token)
  }
}

export async function acquireConcurrencyLease(specs: QuotaWindowSpec[]): Promise<LeaseAcquireResult> {
  if (specs.length === 0) {
    return { ok: true, token: 'noop', release: async () => {}, renew: async () => true }
  }

  const token = randomBytes(12).toString('hex')
  const keys = specs.map((s) => s.key)

  if (isRedisConfigured()) {
    const nowMs = Date.now()
    const args: Array<string | number> = [nowMs, token]
    for (const s of specs) {
      args.push(s.limit, Math.max(1, s.ttlSeconds) * 1000)
    }
    const res = await redisEval<[number, number?, number?]>(LUA_LEASE_ACQUIRE, keys, args)
    if (Array.isArray(res) && res[0] === 1) {
      let released = false
      return {
        ok: true,
        token,
        release: async () => {
          if (released) return
          released = true
          // ZREM of a unique random token per key is independent & idempotent;
          // pipelining saves 1 billable EVAL command compared to LUA_LEASE_RELEASE.
          await redisPipeline(keys.map((k) => ['ZREM', k, token]))
        },
        renew: async (overrideTtlSeconds?: number) => {
          if (released) return false
          const renewArgs: Array<string | number> = [Date.now(), token]
          for (const s of specs) {
            renewArgs.push(Math.max(1, overrideTtlSeconds ?? s.ttlSeconds) * 1000)
          }
          const renewed = await redisEval<number>(LUA_LEASE_RENEW, keys, renewArgs)
          return Number(renewed) === keys.length
        },
      }
    }
    if (Array.isArray(res) && res[0] === 0) {
      const idx = Math.max(0, Number(res[1] ?? 1) - 1)
      const ttl = Math.max(1, Number(res[2] ?? specs[idx]?.ttlSeconds ?? 15))
      return { ok: false, unavailable: false, retryAfterSeconds: ttl }
    }
    if (isFailClosedMode()) {
      return {
        ok: false,
        unavailable: true,
        error: 'Concurrency protection service is temporarily unavailable. Please try again shortly.',
      }
    }
  } else if (isFailClosedMode()) {
    return {
      ok: false,
      unavailable: true,
      error: 'Concurrency protection service is not configured. Please try again later.',
    }
  }

  const memRes = memLeaseAcquire(specs, token, Date.now())
  if (!memRes.ok) {
    return { ok: false, unavailable: false, retryAfterSeconds: memRes.retryAfterSeconds }
  }
  let released = false
  return {
    ok: true,
    token,
    release: async () => {
      if (released) return
      released = true
      memLeaseRelease(keys, token)
    },
    renew: async (overrideTtlSeconds?: number) => {
      if (released) return false
      return memLeaseRenew(specs, token, Date.now(), overrideTtlSeconds)
    },
  }
}

// ---- CV Monthly Quota (3 / device / UTC Month, 12 / IP / UTC Month) --------

const CV_RESERVATION_STALE_MS = 300_000
const CV_PENDING_ZSET = 'aihunt:cv:pending'
const CV_RES_PREFIX = 'aihunt:cv:res:'

export function cvQuotaKeys(identity: VisitorIdentity, now = new Date()): [string, string] {
  const month = utcMonthKey(now)
  return [
    `aihunt:cv:m:${month}:ip:${identity.ipHash}`,
    `aihunt:cv:m:${month}:dev:${identity.deviceHash}`,
  ]
}

export function cvGlobalQuotaKey(now = new Date()): string {
  return `aihunt:cv:m:${utcMonthKey(now)}:global`
}

export function cvBonusQuotaKey(deviceHash: string, now = new Date()): string {
  return `aihunt:cv:m:${utcMonthKey(now)}:bonus:${deviceHash}`
}

export function cvPromoBonusQuotaKey(deviceHash: string, now = new Date()): string {
  return `aihunt:cv:m:${utcMonthKey(now)}:promo_bonus:${deviceHash}`
}

export async function grantPromoCvCredits(
  username: string,
  credits: number,
  ttlSeconds: number,
  now = new Date()
): Promise<{ ok: true; totalBonus: number } | { ok: false; error: string }> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return { ok: false, error: 'Username is required.' }
  const ttl = Math.floor(ttlSeconds)
  if (ttl <= 0) return { ok: false, error: 'This promo code has expired.' }
  const amount = Math.max(1, Math.min(100, Math.floor(credits)))
  const deviceHash = hmacIdentifier('usr', cleanUser)
  const key = cvPromoBonusQuotaKey(deviceHash, now)
  const boundedTtl = Math.min(ttl, secondsUntilNextUtcMonth(now) + 3600)

  if (isRedisConfigured()) {
    const res = await redisCommand<number>(['INCRBY', key, String(amount)])
    if (typeof res === 'number') {
      await redisCommand(['EXPIRE', key, String(boundedTtl)])
      return { ok: true, totalBonus: res }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Quota service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Quota service is not configured.' }
  }

  const nowMs = now.getTime()
  const nextVal = memGet(key, nowMs) + amount
  memStore.set(key, { count: nextVal, expiresAt: nowMs + boundedTtl * 1000 })
  return { ok: true, totalBonus: nextVal }
}

export async function grantCvBonusCredits(
  username: string,
  credits = 10,
  now = new Date()
): Promise<{ ok: true; totalBonus: number } | { ok: false; error: string }> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return { ok: false, error: 'Username is required.' }
  const amount = Math.max(1, Math.min(100, Math.floor(credits)))
  const deviceHash = hmacIdentifier('usr', cleanUser)
  const key = cvBonusQuotaKey(deviceHash, now)
  const ttl = secondsUntilNextUtcMonth(now) + 3600

  if (isRedisConfigured()) {
    const res = await redisCommand<number>(['INCRBY', key, String(amount)])
    if (typeof res === 'number') {
      await redisCommand(['EXPIRE', key, String(ttl)])
      return { ok: true, totalBonus: res }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Quota service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Quota service is not configured.' }
  }

  const nowMs = now.getTime()
  const nextVal = memGet(key, nowMs) + amount
  memStore.set(key, { count: nextVal, expiresAt: nowMs + ttl * 1000 })
  return { ok: true, totalBonus: nextVal }
}

export const CV_CREDIT_PURCHASE_MONTHLY_LIMIT = 3

export function cvCreditPurchaseKey(username: string, now = new Date()): string {
  const cleanUser = username.trim().toLowerCase()
  return `aihunt:cv:m:${utcMonthKey(now)}:credit_buy:${hmacIdentifier('usr', cleanUser)}`
}

export async function getCvCreditPurchaseStatus(
  username: string,
  now = new Date()
): Promise<{ limit: number; used: number; remaining: number; resetAt: string }> {
  const key = cvCreditPurchaseKey(username, now)
  let used = 0
  if (isRedisConfigured()) {
    const raw = await redisCommand<string | number>(['GET', key])
    used = Math.max(0, Number(raw ?? 0) || 0)
  } else {
    used = memGet(key, now.getTime())
  }
  return {
    limit: CV_CREDIT_PURCHASE_MONTHLY_LIMIT,
    used,
    remaining: Math.max(0, CV_CREDIT_PURCHASE_MONTHLY_LIMIT - used),
    resetAt: nextUtcMonthResetIso(now),
  }
}

export async function reserveCvCreditPurchaseSlot(
  username: string,
  now = new Date()
): Promise<QuotaCheckResult> {
  const key = cvCreditPurchaseKey(username, now)
  const ttlSeconds = secondsUntilNextUtcMonth(now) + 3600
  return atomicCheckAndIncr([
    {
      key,
      limit: CV_CREDIT_PURCHASE_MONTHLY_LIMIT,
      ttlSeconds,
    },
  ])
}

// ---- Portfolio Credits ($3 per portfolio generation) ------------------------

const PORTFOLIO_CREDIT_TTL_SECONDS = 60 * 60 * 24 * 365 // 1 year
export const PORTFOLIO_PURCHASE_MONTHLY_LIMIT = 10

// KEYS = [permKey, promoKey], ARGV = [permTtlSeconds]
// Consumes expiring promo portfolio credits first without extending their TTL.
const LUA_CONSUME_PORTFOLIO_CREDIT = `
local promoCur = tonumber(redis.call('GET', KEYS[2]) or '0')
if promoCur >= 1 then
  local remPromo = redis.call('DECR', KEYS[2])
  local pttl = redis.call('PTTL', KEYS[2])
  if remPromo <= 0 then
    redis.call('DEL', KEYS[2])
    remPromo = 0
  end
  local permCur = math.max(0, tonumber(redis.call('GET', KEYS[1]) or '0'))
  return {1, permCur + remPromo, 1, pttl}
end
local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
if cur < 1 then
  return {0, 0, 0, 0}
end
local rem = redis.call('DECR', KEYS[1])
if rem < 0 then
  redis.call('SET', KEYS[1], '0')
  return {0, 0, 0, 0}
end
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
return {1, rem, 0, 0}
`

export function portfolioCreditKey(username: string): string {
  const cleanUser = username.trim().toLowerCase()
  return `aihunt:portfolio:credits:${hmacIdentifier('usr', cleanUser)}`
}

export function promoPortfolioCreditKey(username: string): string {
  const cleanUser = username.trim().toLowerCase()
  return `aihunt:portfolio:promo_credits:${hmacIdentifier('usr', cleanUser)}`
}

export function portfolioPurchaseKey(username: string, now = new Date()): string {
  const cleanUser = username.trim().toLowerCase()
  return `aihunt:portfolio:m:${utcMonthKey(now)}:credit_buy:${hmacIdentifier('usr', cleanUser)}`
}

export async function getPortfolioCredits(username: string, now = new Date()): Promise<number> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return 0
  const permKey = portfolioCreditKey(cleanUser)
  const promoKey = promoPortfolioCreditKey(cleanUser)
  if (isRedisConfigured()) {
    const res = await redisCommand<Array<string | number | null>>(['MGET', permKey, promoKey])
    if (Array.isArray(res)) {
      const perm = Math.max(0, Number(res[0] ?? 0) || 0)
      const promo = Math.max(0, Number(res[1] ?? 0) || 0)
      return perm + promo
    }
    return 0
  }
  const nowMs = now.getTime()
  return memGet(permKey, nowMs) + memGet(promoKey, nowMs)
}

export async function grantPromoPortfolioCredits(
  username: string,
  credits: number,
  ttlSeconds: number,
  now = new Date()
): Promise<{ ok: true; totalCredits: number } | { ok: false; error: string }> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return { ok: false, error: 'Username is required.' }
  const ttl = Math.floor(ttlSeconds)
  if (ttl <= 0) return { ok: false, error: 'This promo code has expired.' }
  const amount = Math.max(1, Math.min(100, Math.floor(credits)))
  const promoKey = promoPortfolioCreditKey(cleanUser)

  if (isRedisConfigured()) {
    const res = await redisCommand<number>(['INCRBY', promoKey, String(amount)])
    if (typeof res === 'number') {
      await redisCommand(['EXPIRE', promoKey, String(ttl)])
      const totalCredits = await getPortfolioCredits(cleanUser, now)
      return { ok: true, totalCredits }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Portfolio credit service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Portfolio credit service is not configured.' }
  }

  const nowMs = now.getTime()
  const nextVal = memGet(promoKey, nowMs) + amount
  memStore.set(promoKey, { count: nextVal, expiresAt: nowMs + ttl * 1000 })
  return { ok: true, totalCredits: memGet(portfolioCreditKey(cleanUser), nowMs) + nextVal }
}

export async function grantPortfolioCredits(
  username: string,
  credits = 1
): Promise<{ ok: true; totalCredits: number } | { ok: false; error: string }> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return { ok: false, error: 'Username is required.' }
  const amount = Math.max(1, Math.min(100, Math.floor(credits)))
  const key = portfolioCreditKey(cleanUser)

  if (isRedisConfigured()) {
    const res = await redisCommand<number>(['INCRBY', key, String(amount)])
    if (typeof res === 'number') {
      await redisCommand(['EXPIRE', key, String(PORTFOLIO_CREDIT_TTL_SECONDS)])
      const totalCredits = await getPortfolioCredits(cleanUser)
      return { ok: true, totalCredits }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Portfolio credit service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Portfolio credit service is not configured.' }
  }

  const nowMs = Date.now()
  const nextVal = memGet(key, nowMs) + amount
  memStore.set(key, { count: nextVal, expiresAt: nowMs + PORTFOLIO_CREDIT_TTL_SECONDS * 1000 })
  return { ok: true, totalCredits: nextVal + memGet(promoPortfolioCreditKey(cleanUser), nowMs) }
}

export async function consumePortfolioCredit(
  username: string,
  now = new Date()
): Promise<
  | { ok: true; remaining: number; source: 'promo' | 'paid'; promoTtlSeconds?: number }
  | { ok: false; empty?: boolean; error: string }
> {
  const cleanUser = username.trim().toLowerCase()
  if (!cleanUser) return { ok: false, error: 'Username is required.' }
  const permKey = portfolioCreditKey(cleanUser)
  const promoKey = promoPortfolioCreditKey(cleanUser)

  if (isRedisConfigured()) {
    const res = await redisEval<[number, number, number?, number?]>(
      LUA_CONSUME_PORTFOLIO_CREDIT,
      [permKey, promoKey],
      [PORTFOLIO_CREDIT_TTL_SECONDS]
    )
    if (Array.isArray(res)) {
      if (Number(res[0]) === 1) {
        const usedPromo = Number(res[2] ?? 0) === 1
        const pttlMs = Number(res[3] ?? 0)
        return {
          ok: true,
          remaining: Math.max(0, Number(res[1] ?? 0)),
          source: usedPromo ? 'promo' : 'paid',
          promoTtlSeconds: usedPromo && pttlMs > 0 ? Math.ceil(pttlMs / 1000) : undefined,
        }
      }
      return {
        ok: false,
        empty: true,
        error: 'Portfolio generation requires a $3 credit. Pay via CIH QR and upload your receipt to unlock.',
      }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Portfolio credit service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Portfolio credit service is not configured.' }
  }

  const nowMs = now.getTime()
  const promoCur = memGet(promoKey, nowMs)
  if (promoCur >= 1) {
    const entry = memStore.get(promoKey)
    const remTtlSec = entry ? Math.max(1, Math.ceil((entry.expiresAt - nowMs) / 1000)) : 60
    const nextPromo = promoCur - 1
    if (nextPromo <= 0) {
      memStore.delete(promoKey)
    } else if (entry) {
      entry.count = nextPromo
    }
    return {
      ok: true,
      remaining: nextPromo + memGet(permKey, nowMs),
      source: 'promo',
      promoTtlSeconds: remTtlSec,
    }
  }

  const cur = memGet(permKey, nowMs)
  if (cur < 1) {
    return {
      ok: false,
      empty: true,
      error: 'Portfolio generation requires a $3 credit. Pay via CIH QR and upload your receipt to unlock.',
    }
  }
  const rem = cur - 1
  memStore.set(permKey, { count: rem, expiresAt: nowMs + PORTFOLIO_CREDIT_TTL_SECONDS * 1000 })
  return { ok: true, remaining: rem, source: 'paid' }
}

export async function refundPortfolioCredit(
  username: string,
  source: 'promo' | 'paid' = 'paid',
  promoTtlSeconds?: number
): Promise<void> {
  if (source === 'promo') {
    if (promoTtlSeconds && promoTtlSeconds > 0) {
      await grantPromoPortfolioCredits(username, 1, promoTtlSeconds)
    }
    return
  }
  await grantPortfolioCredits(username, 1)
}

export async function getPortfolioPurchaseStatus(
  username: string,
  now = new Date()
): Promise<{ limit: number; used: number; remaining: number; resetAt: string }> {
  const key = portfolioPurchaseKey(username, now)
  let used = 0
  if (isRedisConfigured()) {
    const raw = await redisCommand<string | number>(['GET', key])
    used = Math.max(0, Number(raw ?? 0) || 0)
  } else {
    used = memGet(key, now.getTime())
  }
  return {
    limit: PORTFOLIO_PURCHASE_MONTHLY_LIMIT,
    used,
    remaining: Math.max(0, PORTFOLIO_PURCHASE_MONTHLY_LIMIT - used),
    resetAt: nextUtcMonthResetIso(now),
  }
}

export async function reservePortfolioPurchaseSlot(
  username: string,
  now = new Date()
): Promise<QuotaCheckResult> {
  const key = portfolioPurchaseKey(username, now)
  const ttlSeconds = secondsUntilNextUtcMonth(now) + 3600
  return atomicCheckAndIncr([
    {
      key,
      limit: PORTFOLIO_PURCHASE_MONTHLY_LIMIT,
      ttlSeconds,
    },
  ])
}

function cvReservationKey(reservationId: string): string {
  return `${CV_RES_PREFIX}${reservationId}`
}

function memRecoverExpiredCvReservations(nowMs = Date.now(), limit = 10): number {
  let recovered = 0
  for (const [resId, entry] of memReservations) {
    if (recovered >= limit) break
    if (entry.staleAtMs <= nowMs) {
      memReservations.delete(resId)
      memDecrClamp(entry.keys, nowMs)
      recovered++
    }
  }
  return recovered
}

export async function recoverExpiredCvReservations(
  nowMs = Date.now(),
  limit = 10
): Promise<{ ok: true; recovered: number } | { ok: false; error: string }> {
  if (isRedisConfigured()) {
    const res = await redisEval<number>(LUA_CV_RECOVER_EXPIRED, [CV_PENDING_ZSET], [
      nowMs,
      CV_RES_PREFIX,
      limit,
    ])
    if (res !== null && res !== undefined && !Number.isNaN(Number(res))) {
      return { ok: true, recovered: Number(res) }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'CV reservation recovery service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'CV reservation recovery service is not configured.' }
  }
  return { ok: true, recovered: memRecoverExpiredCvReservations(nowMs, limit) }
}

function computeEffectiveCvStatus(
  ipUsed: number,
  devUsed: number,
  globalUsed: number,
  cvMonthlyLimit: number,
  cvIpMonthlyLimit: number,
  cvGlobalMonthlyLimit: number,
  resetAt: string
): CvQuotaStatus {
  const devRemaining = Math.max(0, cvMonthlyLimit - devUsed)
  const ipRemaining = Math.max(0, cvIpMonthlyLimit - ipUsed)
  const globalRemaining = Math.max(0, cvGlobalMonthlyLimit - globalUsed)
  const remaining = Math.min(devRemaining, ipRemaining, globalRemaining)
  const used = Math.max(0, cvMonthlyLimit - remaining)
  return {
    limit: cvMonthlyLimit,
    used,
    remaining,
    resetAt,
  }
}

export async function getCvMonthlyQuotaStatus(
  identity: VisitorIdentity,
  now = new Date(),
  extraKeys: string[] = []
): Promise<
  | { ok: true; status: CvQuotaStatus; extraValues: Array<string | null> }
  | { ok: false; error: string }
> {
  const { cvMonthlyLimit, cvIpMonthlyLimit, cvGlobalMonthlyLimit } = getBudgetConfig()
  const [ipKey, devKey] = cvQuotaKeys(identity, now)
  const globalKey = cvGlobalQuotaKey(now)
  const bonusKey = cvBonusQuotaKey(identity.deviceHash, now)
  const promoBonusKey = cvPromoBonusQuotaKey(identity.deviceHash, now)
  const keys = [ipKey, devKey, globalKey, bonusKey, promoBonusKey, ...extraKeys]
  const resetAt = nextUtcMonthResetIso(now)

  const buildStatusFromValues = (vals: Array<string | number | null | undefined>) => {
    const ipUsed = Math.max(0, Number(vals[0] ?? 0) || 0)
    const devUsed = Math.max(0, Number(vals[1] ?? 0) || 0)
    const globalUsed = Math.max(0, Number(vals[2] ?? 0) || 0)
    const permBonus = Math.max(0, Number(vals[3] ?? 0) || 0)
    const promoBonus = Math.max(0, Number(vals[4] ?? 0) || 0)
    const bonusCredits = permBonus + promoBonus
    const effectiveDevLimit = cvMonthlyLimit + bonusCredits
    const effectiveIpLimit = Math.max(cvIpMonthlyLimit, effectiveDevLimit)
    const extraValues = extraKeys.map((_, idx) => {
      const raw = vals[5 + idx]
      return typeof raw === 'string' ? raw : raw !== null && raw !== undefined ? String(raw) : null
    })
    return {
      status: computeEffectiveCvStatus(
        ipUsed,
        devUsed,
        globalUsed,
        effectiveDevLimit,
        effectiveIpLimit,
        cvGlobalMonthlyLimit,
        resetAt
      ),
      extraValues,
    }
  }

  if (isRedisConfigured()) {
    // 1 single MGET + ZCARD pending (2 billable commands in 1 HTTP round-trip).
    // Only invoke LUA_CV_RECOVER_EXPIRED when pending reservations actually exist.
    const pipe = await redisPipeline([
      ['MGET', ...keys],
      ['ZCARD', CV_PENDING_ZSET],
    ])
    const mgetEntry = pipe[0]
    const zcardEntry = pipe[1]
    if (
      pipe.length === 2 &&
      !mgetEntry?.error &&
      !zcardEntry?.error &&
      Array.isArray(mgetEntry?.result)
    ) {
      let vals = mgetEntry.result as Array<string | number | null | undefined>
      const pendingCount = Math.max(0, Number(zcardEntry?.result ?? 0) || 0)
      if (pendingCount > 0) {
        const rec = await recoverExpiredCvReservations(now.getTime(), 10)
        if (!rec.ok) return rec
        if (rec.recovered > 0) {
          const refreshed = await redisCommand<Array<string | number | null>>(['MGET', ...keys])
          if (Array.isArray(refreshed)) {
            vals = refreshed
          } else if (isFailClosedMode()) {
            return { ok: false, error: 'CV quota service is temporarily unavailable.' }
          }
        }
      }
      const built = buildStatusFromValues(vals)
      return { ok: true, status: built.status, extraValues: built.extraValues }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'CV quota service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'CV quota service is not configured.' }
  }

  memRecoverExpiredCvReservations(now.getTime(), 10)
  const nowMs = now.getTime()
  const built = buildStatusFromValues([
    memGet(ipKey, nowMs),
    memGet(devKey, nowMs),
    memGet(globalKey, nowMs),
    memGet(bonusKey, nowMs),
    memGet(promoBonusKey, nowMs),
  ])
  return { ok: true, status: built.status, extraValues: extraKeys.map(() => null) }
}

export async function reserveCvMonthlyQuota(
  identity: VisitorIdentity,
  now = new Date(),
  staleMs = CV_RESERVATION_STALE_MS
): Promise<CvReserveResult> {
  const { cvMonthlyLimit, cvIpMonthlyLimit, cvGlobalMonthlyLimit } = getBudgetConfig()
  const ttl = secondsUntilNextUtcMonth(now) + 3600
  const [ipKey, devKey] = cvQuotaKeys(identity, now)
  const globalKey = cvGlobalQuotaKey(now)
  const bonusKey = cvBonusQuotaKey(identity.deviceHash, now)
  const promoBonusKey = cvPromoBonusQuotaKey(identity.deviceHash, now)
  const reservationId = randomBytes(12).toString('hex')
  const resKey = cvReservationKey(reservationId)
  const nowMs = now.getTime()
  const staleAtMs = nowMs + Math.max(1, staleMs)
  const resValue = `${identity.deviceHash}|${ipKey}|${devKey}|${globalKey}`

  if (isRedisConfigured()) {
    const res = await redisEval<[number, number, number?]>(
      LUA_CV_RESERVE,
      [ipKey, devKey, globalKey, bonusKey, resKey, CV_PENDING_ZSET, promoBonusKey],
      [
        cvIpMonthlyLimit,
        ttl,
        cvMonthlyLimit,
        ttl,
        cvGlobalMonthlyLimit,
        ttl,
        ttl,
        resValue,
        nowMs,
        staleAtMs,
        reservationId,
        CV_RES_PREFIX,
      ]
    )
    if (Array.isArray(res) && res[0] === 1) {
      return { ok: true, reservationId, remaining: Number(res[1] ?? 0) }
    }
    if (Array.isArray(res) && res[0] === 0) {
      const idx = Number(res[1] ?? 2)
      const failedKey = idx === 1 ? ipKey : idx === 3 ? globalKey : devKey
      const retryAfterSeconds = Math.max(1, Number(res[2] ?? ttl))
      return { ok: false, unavailable: false, retryAfterSeconds, failedKey }
    }
    if (isFailClosedMode()) {
      return {
        ok: false,
        unavailable: true,
        error: 'CV quota protection service is temporarily unavailable. Please try again shortly.',
      }
    }
  } else if (isFailClosedMode()) {
    return {
      ok: false,
      unavailable: true,
      error: 'CV quota protection service is not configured. Please try again later.',
    }
  }

  memRecoverExpiredCvReservations(nowMs, 10)
  const bonusCredits = memGet(bonusKey, nowMs) + memGet(promoBonusKey, nowMs)
  const effectiveDevLimit = cvMonthlyLimit + bonusCredits
  const effectiveIpLimit = Math.max(cvIpMonthlyLimit, effectiveDevLimit)
  const check = memCheckAndIncr(
    [
      { key: ipKey, limit: effectiveIpLimit, ttlSeconds: ttl },
      { key: devKey, limit: effectiveDevLimit, ttlSeconds: ttl },
      { key: globalKey, limit: cvGlobalMonthlyLimit, ttlSeconds: ttl },
    ],
    nowMs
  )
  if (!check.ok) return check

  memReservations.set(reservationId, {
    ownerHash: identity.deviceHash,
    keys: [ipKey, devKey, globalKey],
    staleAtMs,
    expiresAtMs: nowMs + ttl * 1000,
  })
  return { ok: true, reservationId, remaining: check.remaining ?? 0 }
}

export async function commitCvMonthlyQuota(
  reservationId: string,
  identity?: VisitorIdentity
): Promise<boolean> {
  if (!reservationId) return false
  const ownerHash = identity?.deviceHash ?? ''

  if (isRedisConfigured()) {
    const res = await redisEval<number>(
      LUA_CV_COMMIT,
      [cvReservationKey(reservationId), CV_PENDING_ZSET],
      [reservationId, ownerHash]
    )
    if (res === null || res === undefined) {
      return false
    }
    return Number(res) === 1
  }

  if (isFailClosedMode()) return false

  const entry = memReservations.get(reservationId)
  if (!entry) return false
  if (ownerHash && entry.ownerHash !== ownerHash) return false
  memReservations.delete(reservationId)
  return true
}

export async function refundCvMonthlyQuota(
  identity: VisitorIdentity,
  reservationId: string,
  _now = new Date()
): Promise<boolean> {
  if (!reservationId) return false
  const resKey = cvReservationKey(reservationId)
  const ownerHash = identity.deviceHash

  if (isRedisConfigured()) {
    const res = await redisEval<number>(
      LUA_CV_REFUND,
      [resKey, CV_PENDING_ZSET],
      [reservationId, ownerHash]
    )
    if (res === null || res === undefined) {
      return false
    }
    return Number(res) === 1
  }

  if (isFailClosedMode()) return false

  const entry = memReservations.get(reservationId)
  if (!entry) return false
  if (entry.ownerHash !== ownerHash) return false
  memReservations.delete(reservationId)
  memDecrClamp(entry.keys, _now.getTime())
  return true
}

// ---- Global + Endpoint AI Budget Guard --------------------------------------

export type AiBudgetAcquireResult =
  | { ok: true; release: () => Promise<void>; renew: (ttlSeconds?: number) => Promise<boolean> }
  | { ok: false; status: 429 | 503; error: string; retryAfterSeconds?: number }

export async function acquireAiExecutionBudget(
  endpoint: 'chat' | 'goal' | 'cv',
  identity: VisitorIdentity,
  visitorSpecs: QuotaWindowSpec[],
  visitorMaxConcurrent: number,
  leaseTtlSeconds = 180
): Promise<AiBudgetAcquireResult> {
  if (isAiEmergencyDisabled()) {
    return {
      ok: false,
      status: 503,
      error: 'AI features are temporarily paused for maintenance. The rest of AIhubtools remains available.',
    }
  }

  const cfg = getBudgetConfig()
  const now = new Date()
  const day = utcDayKey(now)
  const month = utcMonthKey(now)
  const dayTtl = secondsUntilNextUtcDay(now) + 300
  const monthTtl = secondsUntilNextUtcMonth(now) + 3600

  // 1. Acquire concurrency leases (visitor IP + visitor device + global)
  const leaseSpecs: QuotaWindowSpec[] = [
    { key: `aihunt:conc:${endpoint}:ip:${identity.ipHash}`, limit: visitorMaxConcurrent, ttlSeconds: leaseTtlSeconds },
    { key: `aihunt:conc:${endpoint}:dev:${identity.deviceHash}`, limit: visitorMaxConcurrent, ttlSeconds: leaseTtlSeconds },
    { key: 'aihunt:conc:ai:global', limit: cfg.globalMaxConcurrent, ttlSeconds: leaseTtlSeconds },
  ]
  const lease = await acquireConcurrencyLease(leaseSpecs)
  if (!lease.ok) {
    if (lease.unavailable) {
      return { ok: false, status: 503, error: lease.error }
    }
    return {
      ok: false,
      status: 429,
      error: 'An AI request is already in progress. Please wait a moment and try again.',
      retryAfterSeconds: Math.min(15, lease.retryAfterSeconds),
    }
  }

  // 2. Check & increment per-visitor + global daily/monthly budgets atomically
  const allQuotaSpecs: QuotaWindowSpec[] = [
    ...visitorSpecs,
    { key: `aihunt:ai:global:d:${day}`, limit: cfg.globalDailyLimit, ttlSeconds: dayTtl },
    { key: `aihunt:ai:global:m:${month}`, limit: cfg.globalMonthlyLimit, ttlSeconds: monthTtl },
    { key: `aihunt:ai:ep:${endpoint}:d:${day}`, limit: cfg.globalDailyLimit, ttlSeconds: dayTtl },
    { key: `aihunt:ai:ep:${endpoint}:m:${month}`, limit: cfg.globalMonthlyLimit, ttlSeconds: monthTtl },
  ]

  const quota = await atomicCheckAndIncr(allQuotaSpecs)
  if (!quota.ok) {
    await lease.release()
    if (quota.unavailable) {
      return { ok: false, status: 503, error: quota.error }
    }
    const isGlobal = quota.failedKey.startsWith('aihunt:ai:global:')
    return {
      ok: false,
      status: isGlobal ? 503 : 429,
      error: isGlobal
        ? 'Daily or monthly AI capacity has been reached. Please try again later.'
        : 'Rate limit or quota exceeded. Please wait before sending another request.',
      retryAfterSeconds: quota.retryAfterSeconds,
    }
  }

  return { ok: true, release: lease.release, renew: lease.renew }
}
