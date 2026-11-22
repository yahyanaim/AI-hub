import 'server-only'
import { createHash, randomInt } from 'node:crypto'
import {
  isFailClosedMode,
  isRedisConfigured,
  redisCommandResult,
  redisPipeline,
} from '@/lib/server/redis'

const IP_FAIL_WINDOW_SECONDS = 24 * 60 * 60 // 24 hours
const GLOBAL_FAIL_WINDOW_SECONDS = 10 * 60 // 10 minutes
const GLOBAL_MAX_FAILURES = 15
const GLOBAL_LOCK_SECONDS = 15 * 60 // 15 minutes

const TIER1_THRESHOLD = 5
const TIER1_LOCK_SECONDS = 15 * 60 // 15 minutes
const TIER2_THRESHOLD = 8
const TIER2_LOCK_SECONDS = 2 * 60 * 60 // 2 hours
const TIER3_THRESHOLD = 12
const TIER3_LOCK_SECONDS = 24 * 60 * 60 // 24 hours

export type AdminFirewallCheck =
  | { allowed: true }
  | {
      allowed: false
      unavailable?: boolean
      reason: 'ip-lockout' | 'global-lockout' | 'firewall-unavailable'
      retryAfterSeconds: number
    }

interface MemoryEntry {
  count: number
  expiresAt: number
}

const memCounters = new Map<string, MemoryEntry>()
const memLocks = new Map<string, number>()

function hashIp(ip: string): string {
  return createHash('sha256')
    .update(`afw:${ip.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 24)
}

function ipFailKey(ip: string): string {
  return `aihunt:afw:ip:fail:${hashIp(ip)}`
}

function ipLockKey(ip: string): string {
  return `aihunt:afw:ip:lock:${hashIp(ip)}`
}

const GLOBAL_FAIL_KEY = 'aihunt:afw:global:fail'
const GLOBAL_LOCK_KEY = 'aihunt:afw:global:lock'

function getLockDurationForFailures(failures: number): number {
  if (failures >= TIER3_THRESHOLD) return TIER3_LOCK_SECONDS
  if (failures >= TIER2_THRESHOLD) return TIER2_LOCK_SECONDS
  if (failures >= TIER1_THRESHOLD) return TIER1_LOCK_SECONDS
  return 0
}

function memIncr(key: string, ttlSeconds: number): number {
  const now = Date.now()
  const existing = memCounters.get(key)
  if (!existing || existing.expiresAt <= now) {
    memCounters.set(key, { count: 1, expiresAt: now + ttlSeconds * 1000 })
    return 1
  }
  existing.count += 1
  return existing.count
}

function memLockTtl(key: string): number {
  const exp = memLocks.get(key)
  if (!exp) return 0
  const remaining = Math.ceil((exp - Date.now()) / 1000)
  if (remaining <= 0) {
    memLocks.delete(key)
    return 0
  }
  return remaining
}

function memSetLock(key: string, ttlSeconds: number): void {
  memLocks.set(key, Date.now() + ttlSeconds * 1000)
}

/**
 * Checks whether an incoming admin login attempt from `ip` is currently
 * blocked by either a per-IP exponential lockout or the global distributed
 * brute-force circuit breaker. Fails closed in production if Redis is down.
 */
export async function checkAdminLoginFirewall(
  ip: string
): Promise<AdminFirewallCheck> {
  if (!isRedisConfigured()) {
    if (isFailClosedMode()) {
      return {
        allowed: false,
        unavailable: true,
        reason: 'firewall-unavailable',
        retryAfterSeconds: 60,
      }
    }
    const ipTtl = memLockTtl(ipLockKey(ip))
    if (ipTtl > 0) {
      return { allowed: false, reason: 'ip-lockout', retryAfterSeconds: ipTtl }
    }
    const globalTtl = memLockTtl(GLOBAL_LOCK_KEY)
    if (globalTtl > 0) {
      return {
        allowed: false,
        reason: 'global-lockout',
        retryAfterSeconds: globalTtl,
      }
    }
    return { allowed: true }
  }

  const [ipRes, globalRes] = await Promise.all([
    redisCommandResult<number>(['TTL', ipLockKey(ip)]),
    redisCommandResult<number>(['TTL', GLOBAL_LOCK_KEY]),
  ])

  if (!ipRes.ok || !globalRes.ok) {
    if (isFailClosedMode()) {
      return {
        allowed: false,
        unavailable: true,
        reason: 'firewall-unavailable',
        retryAfterSeconds: 60,
      }
    }
    return { allowed: true }
  }

  const ipTtl = typeof ipRes.result === 'number' ? ipRes.result : -2
  if (ipTtl > 0) {
    return { allowed: false, reason: 'ip-lockout', retryAfterSeconds: ipTtl }
  }

  const globalTtl = typeof globalRes.result === 'number' ? globalRes.result : -2
  if (globalTtl > 0) {
    return {
      allowed: false,
      reason: 'global-lockout',
      retryAfterSeconds: globalTtl,
    }
  }

  return { allowed: true }
}

/**
 * Records a failed admin login attempt (or honeypot trip) and applies
 * progressive per-IP lockout + global circuit breaker if thresholds are hit.
 */
export async function recordAdminLoginFailure(
  ip: string,
  options?: { immediateBanSeconds?: number }
): Promise<{ locked: boolean; retryAfterSeconds: number; failures: number }> {
  const immediateBan = options?.immediateBanSeconds ?? 0

  if (!isRedisConfigured()) {
    const ipFailures = memIncr(ipFailKey(ip), IP_FAIL_WINDOW_SECONDS)
    const globalFailures = memIncr(GLOBAL_FAIL_KEY, GLOBAL_FAIL_WINDOW_SECONDS)
    const ipLock = Math.max(immediateBan, getLockDurationForFailures(ipFailures))
    if (ipLock > 0) {
      memSetLock(ipLockKey(ip), ipLock)
    }
    if (globalFailures >= GLOBAL_MAX_FAILURES) {
      memSetLock(GLOBAL_LOCK_KEY, GLOBAL_LOCK_SECONDS)
    }
    const retryAfter = Math.max(
      ipLock,
      globalFailures >= GLOBAL_MAX_FAILURES ? GLOBAL_LOCK_SECONDS : 0
    )
    return {
      locked: retryAfter > 0,
      retryAfterSeconds: retryAfter,
      failures: ipFailures,
    }
  }

  const pipe = await redisPipeline([
    ['INCR', ipFailKey(ip)],
    ['EXPIRE', ipFailKey(ip), String(IP_FAIL_WINDOW_SECONDS), 'NX'],
    ['INCR', GLOBAL_FAIL_KEY],
    ['EXPIRE', GLOBAL_FAIL_KEY, String(GLOBAL_FAIL_WINDOW_SECONDS), 'NX'],
  ])

  const ipFailures = Number(pipe[0]?.result ?? 1)
  const globalFailures = Number(pipe[2]?.result ?? 1)

  const ipLock = Math.max(immediateBan, getLockDurationForFailures(ipFailures))
  const lockCmds: string[][] = []
  if (ipLock > 0) {
    lockCmds.push(['SET', ipLockKey(ip), '1', 'EX', String(ipLock)])
  }
  if (globalFailures >= GLOBAL_MAX_FAILURES) {
    lockCmds.push([
      'SET',
      GLOBAL_LOCK_KEY,
      '1',
      'EX',
      String(GLOBAL_LOCK_SECONDS),
    ])
  }
  if (lockCmds.length > 0) {
    await redisPipeline(lockCmds)
  }

  const retryAfter = Math.max(
    ipLock,
    globalFailures >= GLOBAL_MAX_FAILURES ? GLOBAL_LOCK_SECONDS : 0
  )
  return {
    locked: retryAfter > 0,
    retryAfterSeconds: retryAfter,
    failures: ipFailures,
  }
}

/**
 * Resets per-IP failure counters after a valid admin sign-in.
 */
export async function clearAdminLoginFailures(ip: string): Promise<void> {
  if (!isRedisConfigured()) {
    memCounters.delete(ipFailKey(ip))
    memLocks.delete(ipLockKey(ip))
    return
  }
  await redisPipeline([['DEL', ipFailKey(ip), ipLockKey(ip)]])
}

/**
 * Randomized 600–1100ms tarpit delay on failed admin login attempts to slow
 * down automated brute-force scripts and mask credential timing signals.
 */
export async function sleepAdminTarpit(): Promise<void> {
  const ms = randomInt(600, 1101)
  await new Promise((resolve) => setTimeout(resolve, ms))
}
