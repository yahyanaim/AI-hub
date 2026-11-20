import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import type { NextRequest } from 'next/server'

export const ADMIN_COOKIE = 'aihunt_admin'
export const ADMIN_JWT_TTL_SECONDS = 60 * 60 * 12 // 12 hours

export type AdminClaims = {
  sub: 'yahia-naim'
  role: 'admin'
  name: 'Yahia Naim'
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
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_JWT_TTL_SECONDS}s`)
    .sign(secret)
}

/**
 * Verifies signature + claims of an incoming admin JWT. Returns the claims
 * only if the token is genuinely signed by us and not expired.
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
