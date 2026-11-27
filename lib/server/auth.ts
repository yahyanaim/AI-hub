import 'server-only'
import { randomUUID } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import type { NextRequest } from 'next/server'
import { isFailClosedMode, isRedisConfigured, redisCommandResult } from '@/lib/server/redis'

export const ADMIN_COOKIE = 'aihunt_admin'
export const ADMIN_JWT_TTL_SECONDS = 60 * 60 * 12 // 12 hours
const ADMIN_REVOKED_JTI_PREFIX = 'aihunt:admin:revoked:'
const memRevokedAdminJtis = new Set<string>()

export type AdminClaims = {
  sub: 'yahia-naim'
  role: 'admin'
  name: 'Yahia Naim'
  jti?: string
}

function getSecret(): Uint8Array | null {
  const secret = process.env.AUTH_SECRET?.trim()
  if (!secret || secret.length < 32) return null
  return new TextEncoder().encode(secret)
}

/**
 * Signs the admin session JWT server-side. The secret never leaves the
 * server, the cookie is HttpOnly, and nothing in the browser can forge a
 * valid signature — identity is only ever derived from verification.
 */
export async function signAdminJwt(): Promise<string | null> {
  const secret = getSecret()
  if (!secret) return null
  return new SignJWT({ role: 'admin', name: 'Yahia Naim' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject('yahia-naim')
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_JWT_TTL_SECONDS}s`)
    .sign(secret)
}

export async function revokeAdminJwt(token: string | undefined | null): Promise<void> {
  const secret = getSecret()
  if (!secret || !token) return
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    const jti = typeof payload.jti === 'string' ? payload.jti : ''
    if (!jti) return
    memRevokedAdminJtis.add(jti)
    if (isRedisConfigured()) {
      const now = Math.floor(Date.now() / 1000)
      const ttl =
        typeof payload.exp === 'number' && payload.exp > now
          ? Math.min(ADMIN_JWT_TTL_SECONDS, Math.max(60, payload.exp - now + 60))
          : ADMIN_JWT_TTL_SECONDS
      await redisCommandResult([
        'SET',
        `${ADMIN_REVOKED_JTI_PREFIX}${jti}`,
        '1',
        'EX',
        String(ttl),
      ]).catch(() => null)
    }
  } catch {
    // Already invalid/expired
  }
}

async function isAdminJtiRevoked(jti: string | undefined): Promise<boolean> {
  if (!jti) return false
  if (memRevokedAdminJtis.has(jti)) return true
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string | null>([
      'GET',
      `${ADMIN_REVOKED_JTI_PREFIX}${jti}`,
    ])
    if (!res.ok) {
      return isFailClosedMode()
    }
    if (res.result) {
      memRevokedAdminJtis.add(jti)
      return true
    }
  }
  return false
}

/**
 * Verifies signature + claims + revocation of an incoming admin JWT. Returns the claims
 * only if the token is genuinely signed by us, not expired, and not revoked.
 */
export async function verifyAdminJwt(
  token: string | undefined | null
): Promise<AdminClaims | null> {
  const secret = getSecret()
  if (!secret || !token) return null
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
    })
    if (
      payload.sub !== 'yahia-naim' ||
      payload.role !== 'admin' ||
      payload.name !== 'Yahia Naim'
    ) {
      return null
    }
    const jti = typeof payload.jti === 'string' ? payload.jti : undefined
    if (await isAdminJtiRevoked(jti)) {
      return null
    }
    return payload as AdminClaims
  } catch {
    return null
  }
}

export async function getAdminFromRequest(
  req: NextRequest
): Promise<AdminClaims | null> {
  return verifyAdminJwt(req.cookies.get(ADMIN_COOKIE)?.value)
}

export function isCrossSiteRequest(req: NextRequest | Request): boolean {
  const fetchSite = req.headers.get('sec-fetch-site')?.toLowerCase() ?? ''
  if (fetchSite === 'cross-site') return true

  let urlHost = ''
  try {
    urlHost = 'nextUrl' in req ? req.nextUrl.host : new URL(req.url).host
  } catch {
    urlHost = ''
  }
  const expectedHost = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    urlHost
  )
    .trim()
    .toLowerCase()
  const origin = req.headers.get('origin')?.trim()
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase()
      if (expectedHost && originHost !== expectedHost) {
        return true
      }
      return false
    } catch {
      return true
    }
  }

  const referer = req.headers.get('referer')?.trim()
  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase()
      if (expectedHost && refererHost !== expectedHost) {
        return true
      }
      return false
    } catch {
      return true
    }
  }

  // If browser explicitly declared same-origin / same-site, allow.
  if (fetchSite === 'same-origin' || fetchSite === 'same-site') {
    return false
  }

  // In production, fail closed on state-changing requests missing Origin,
  // Referer, and a same-origin Sec-Fetch-Site header.
  const method = req.method.toUpperCase()
  if (
    process.env.NODE_ENV === 'production' &&
    method !== 'GET' &&
    method !== 'HEAD' &&
    method !== 'OPTIONS'
  ) {
    return true
  }

  return false
}

export function isAdminEnvConfigured(): boolean {
  return Boolean(
    process.env.AUTH_SECRET?.trim() &&
      process.env.ADMIN_EMAIL?.trim() &&
      process.env.ADMIN_PASSWORD?.trim()
  )
}
