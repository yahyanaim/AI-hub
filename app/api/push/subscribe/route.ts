import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { removeSubscription, saveSubscription } from '@/lib/server/push'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { hmacIdentifier } from '@/lib/server/visitor'

const MAX_TOSSES_PER_HOUR = 12

function pushUnsubToken(endpoint: string): string {
  return hmacIdentifier('usr', `push_unsub:${endpoint}`)
}

function verifyPushUnsubToken(endpoint: string, provided: unknown): boolean {
  if (typeof provided !== 'string' || !provided) return false
  const expected = pushUnsubToken(endpoint)
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ ok: false, reason: 'forbidden-cross-site' }, { status: 403 })
  }
  let body: { subscription?: unknown }
  try {
    body = (await req.json()) as { subscription?: unknown }
  } catch {
    return NextResponse.json({ ok: false, reason: 'bad-request' }, { status: 400 })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('pushsub', ip, MAX_TOSSES_PER_HOUR, 60 * 60)) {
    return NextResponse.json({ ok: false, reason: 'rate-limited' }, { status: 429 })
  }

  const result = await saveSubscription(body.subscription)
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, reason: result.reason },
      { status: result.reason === 'redis-not-configured' ? 503 : 400 }
    )
  }
  const endpoint =
    body.subscription && typeof body.subscription === 'object'
      ? (body.subscription as { endpoint?: unknown }).endpoint
      : undefined
  const unsubscribeToken = typeof endpoint === 'string' ? pushUnsubToken(endpoint) : undefined
  return NextResponse.json({ ok: true, ...(unsubscribeToken ? { unsubscribeToken } : {}) })
}

export async function DELETE(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ ok: false, reason: 'forbidden-cross-site' }, { status: 403 })
  }
  try {
    const ip = getClientIp(req)
    if (await checkRateLimit('pushunsub', ip, MAX_TOSSES_PER_HOUR, 60 * 60)) {
      return NextResponse.json({ ok: false, reason: 'rate-limited' }, { status: 429 })
    }
    const body = (await req.json()) as { endpoint?: string; unsubscribeToken?: string }
    if (typeof body.endpoint !== 'string' || !/^https:\/\//.test(body.endpoint)) {
      return NextResponse.json({ ok: false, reason: 'bad-request' }, { status: 400 })
    }
    const isAdmin = Boolean(await getAdminFromRequest(req))
    if (!isAdmin && !verifyPushUnsubToken(body.endpoint, body.unsubscribeToken)) {
      return NextResponse.json({ ok: false, reason: 'unauthorized' }, { status: 401 })
    }
    await removeSubscription(body.endpoint)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false, reason: 'bad-request' }, { status: 400 })
  }
}
