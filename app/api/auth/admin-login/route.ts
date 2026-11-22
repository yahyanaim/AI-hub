import { createHash, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  ADMIN_COOKIE,
  ADMIN_JWT_TTL_SECONDS,
  isAdminEnvConfigured,
  isCrossSiteRequest,
  signAdminJwt,
} from '@/lib/server/auth'
import { recordAdminMetric } from '@/lib/server/admin-metrics'
import { getClientIp } from '@/lib/server/rate-limit'
import {
  checkAdminLoginFirewall,
  clearAdminLoginFailures,
  recordAdminLoginFailure,
  sleepAdminTarpit,
} from '@/lib/server/admin-firewall'

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

/**
 * Admin login protected by a multi-layer brute-force firewall:
 * 1. Cross-site request rejection (CSRF / Sec-Fetch-Site / Origin)
 * 2. Per-IP exponential lockout (5 -> 15m, 8 -> 2h, 12+ -> 24h)
 * 3. Global distributed brute-force circuit breaker (15 fails / 10m -> 15m freeze)
 * 4. Bot honeypot field -> immediate 24h IP ban
 * 5. Randomized 600–1100ms tarpit delay + constant-time SHA-256 credential compare
 * 6. Fail-closed in production when Redis firewall state is unreachable
 */
export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json(
      { error: 'forbidden-cross-site' },
      { status: 403, headers: NO_STORE_HEADERS }
    )
  }

  if (!isAdminEnvConfigured()) {
    return NextResponse.json(
      { error: 'server-not-configured' },
      { status: 503, headers: NO_STORE_HEADERS }
    )
  }

  const ip = getClientIp(req)
  const firewall = await checkAdminLoginFirewall(ip)
  if (!firewall.allowed) {
    if (firewall.unavailable) {
      return NextResponse.json(
        { error: 'firewall-unavailable' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }
    return NextResponse.json(
      {
        error: 'too-many-attempts',
        reason: firewall.reason,
        retryAfterSeconds: firewall.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(firewall.retryAfterSeconds),
        },
      }
    )
  }

  let bodyEmail = ''
  let bodyPassword = ''
  let honeypot = ''
  try {
    const body = (await req.json()) as {
      email?: string
      password?: string
      company?: string
    }
    bodyEmail = typeof body.email === 'string' ? body.email.slice(0, 254) : ''
    bodyPassword = typeof body.password === 'string' ? body.password.slice(0, 256) : ''
    honeypot = typeof body.company === 'string' ? body.company.trim() : ''
  } catch {
    return NextResponse.json(
      { error: 'bad-request' },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  // Bot trap: hidden field filled by automated scanners -> immediate 24h IP ban
  if (honeypot.length > 0) {
    await recordAdminLoginFailure(ip, { immediateBanSeconds: 24 * 60 * 60 })
    void recordAdminMetric('auth_fail')
    await sleepAdminTarpit()
    return NextResponse.json(
      { error: 'forbidden' },
      { status: 403, headers: NO_STORE_HEADERS }
    )
  }

  const email = process.env.ADMIN_EMAIL!.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD!.trim()

  // Constant-time comparison via SHA-256 digests so lengths/timings don't leak.
  const emailOk = safeEqual(bodyEmail.trim().toLowerCase(), email)
  const passwordOk = safeEqual(bodyPassword, password)

  if (!emailOk || !passwordOk) {
    const failureState = await recordAdminLoginFailure(ip)
    void recordAdminMetric('auth_fail')
    await sleepAdminTarpit()

    if (failureState.locked) {
      return NextResponse.json(
        {
          error: 'too-many-attempts',
          retryAfterSeconds: failureState.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            'Retry-After': String(failureState.retryAfterSeconds),
          },
        }
      )
    }

    return NextResponse.json(
      { error: 'invalid-credentials' },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  const token = await signAdminJwt()
  if (!token) {
    return NextResponse.json(
      { error: 'server-not-configured' },
      { status: 503, headers: NO_STORE_HEADERS }
    )
  }

  await clearAdminLoginFailures(ip)

  const res = NextResponse.json(
    { ok: true },
    { headers: NO_STORE_HEADERS }
  )
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ADMIN_JWT_TTL_SECONDS,
  })
  return res
}
