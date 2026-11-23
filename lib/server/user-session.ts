import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextResponse } from 'next/server'
import { isFailClosedMode, isRedisConfigured, redisCommandResult } from '@/lib/server/redis'

export const USER_COOKIE = 'aihunt_user'
export const USER_SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days
const USER_REVOKED_PREFIX = 'aihunt:user:revoked:'
const USER_REVOKED_TTL_SECONDS = USER_SESSION_MAX_AGE + 60 * 60 * 24 // 31 days
const MIN_SECRET_LENGTH = 32

const memRevokedUsers = new Set<string>()

const DEV_FALLBACK_SECRET = randomBytes(32).toString('hex')

export class UserSessionSecretError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserSessionSecretError'
  }
}

function getSessionSecret(): string {
  const candidate =
    process.env.AUTH_SECRET?.trim() ||
    process.env.VISITOR_HMAC_SECRET?.trim() ||
    ''
  if (candidate.length >= MIN_SECRET_LENGTH) {
    return candidate
  }
  if (isFailClosedMode()) {
    throw new UserSessionSecretError(
      `AUTH_SECRET or VISITOR_HMAC_SECRET must be at least ${MIN_SECRET_LENGTH} characters in fail-closed/production mode.`
    )
  }
  return DEV_FALLBACK_SECRET
}

function signPayload(payloadB64: string): string {
  return createHmac('sha256', getSessionSecret())
    .update(`usr:${payloadB64}`)
    .digest('hex')
    .slice(0, 32)
}

export function signUserSessionToken(username: string, displayName?: string): string {
  const exp = Math.floor(Date.now() / 1000) + USER_SESSION_MAX_AGE
  const cleanDisplay =
    typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 60) : undefined
  const payload = cleanDisplay ? { u: username, d: cleanDisplay, exp } : { u: username, exp }
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = signPayload(payloadB64)
  return `${payloadB64}.${sig}`
}

export function verifyUserSessionToken(
  token: string
): { username: string; displayName?: string; exp: number } | null {
  const dot = token.indexOf('.')
  if (dot <= 0) return null
  const payloadB64 = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  if (!/^[A-Za-z0-9_-]+$/.test(payloadB64) || !/^[a-f0-9]{32}$/.test(sig)) {
    return null
  }
  const expected = signPayload(payloadB64)
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      u?: unknown
      d?: unknown
      exp?: unknown
    }
    if (
      typeof parsed.u !== 'string' ||
      !/^[a-z0-9_]{2,32}$/.test(parsed.u) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null
    }
    const displayName =
      typeof parsed.d === 'string' && parsed.d.trim() ? parsed.d.trim().slice(0, 60) : undefined
    return { username: parsed.u, ...(displayName ? { displayName } : {}), exp: parsed.exp }
  } catch {
    return null
  }
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  const parts = cookieHeader.split(';')
  for (const part of parts) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim())
    }
  }
  return null
}

export function getUserSessionFromRequest(
  request: Request
): { username: string; displayName?: string } | null {
  const raw = parseCookieHeader(request.headers.get('cookie'), USER_COOKIE)
  if (!raw) return null
  const verified = verifyUserSessionToken(raw)
  return verified
    ? { username: verified.username, ...(verified.displayName ? { displayName: verified.displayName } : {}) }
    : null
}

export function userRevokedKey(username: string): string {
  return `${USER_REVOKED_PREFIX}${username.trim().toLowerCase()}`
}

export async function revokeUserSessions(username: string): Promise<void> {
  const clean = username.trim().toLowerCase()
  if (!clean) return
  memRevokedUsers.add(clean)
  if (isRedisConfigured()) {
    await redisCommandResult([
      'SET',
      userRevokedKey(clean),
      '1',
      'EX',
      String(USER_REVOKED_TTL_SECONDS),
    ]).catch(() => null)
  }
}

export async function unrevokeUserSessions(username: string): Promise<void> {
  const clean = username.trim().toLowerCase()
  if (!clean) return
  memRevokedUsers.delete(clean)
  if (isRedisConfigured()) {
    await redisCommandResult(['DEL', userRevokedKey(clean)]).catch(() => null)
  }
}

export function isUserSessionRevokedLocal(username: string): boolean {
  const clean = username.trim().toLowerCase()
  if (!clean) return true
  return memRevokedUsers.has(clean)
}

export async function isUserSessionRevoked(username: string): Promise<boolean> {
  const clean = username.trim().toLowerCase()
  if (!clean) return true
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string | null>(['GET', userRevokedKey(clean)])
    if (res.ok) {
      if (res.result) {
        memRevokedUsers.add(clean)
        return true
      }
      memRevokedUsers.delete(clean)
      return false
    }
    // Fail closed in production so suspended/deleted users cannot slip through a Redis outage.
    if (isFailClosedMode()) return true
    return memRevokedUsers.has(clean)
  }
  return memRevokedUsers.has(clean)
}

export async function getActiveUserSessionFromRequest(
  request: Request
): Promise<{ username: string; displayName?: string } | null> {
  const session = getUserSessionFromRequest(request)
  if (!session) return null
  if (await isUserSessionRevoked(session.username)) {
    return null
  }
  return session
}

export function attachUserCookie(
  res: NextResponse | Response,
  username: string,
  displayName?: string
): void {
  const token = signUserSessionToken(username, displayName)
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production'
  const parts = [
    `${USER_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${USER_SESSION_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) parts.push('Secure')
  res.headers.append('Set-Cookie', parts.join('; '))
}

export function clearUserCookie(res: NextResponse | Response): void {
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production'
  const parts = [
    `${USER_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (secure) parts.push('Secure')
  res.headers.append('Set-Cookie', parts.join('; '))
}
