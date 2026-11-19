import { NextRequest, NextResponse } from 'next/server'
import { incrementLifetimeMetric, recordAdminMetric } from '@/lib/server/admin-metrics'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { redeemPortfolioPromoCode } from '@/lib/server/promo'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getUserSessionFromRequest } from '@/lib/server/user-session'
import { attachVisitorCookie, resolveVisitorIdentity, VisitorSecretError } from '@/lib/server/visitor'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('portfoliopromo', ip, 10, 3600)) {
    return NextResponse.json(
      { error: 'Too many promo attempts. Please wait before trying again.' },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  const user = getUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json(
      { error: 'Please sign in first to redeem a promo code.' },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  let identityDeviceHash: string | undefined
  let identityObj: ReturnType<typeof resolveVisitorIdentity> | null = null
  try {
    identityObj = resolveVisitorIdentity(req)
    identityDeviceHash = identityObj.deviceHash
  } catch (err) {
    if (err instanceof VisitorSecretError) {
      return NextResponse.json(
        { error: 'Promo service temporarily unavailable due to incomplete security configuration.' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }
    throw err
  }

  let body: { code?: unknown } | null = null
  try {
    body = (await req.json()) as { code?: unknown }
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const code = typeof body?.code === 'string' ? body.code : ''
  const result = await redeemPortfolioPromoCode({
    code,
    username: user.username,
    deviceHash: identityDeviceHash,
  })

  if (!result.ok) {
    const res = NextResponse.json(
      { error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    )
    if (identityObj) attachVisitorCookie(res, identityObj)
    return res
  }

  void recordAdminMetric('promo_redeemed')
  void incrementLifetimeMetric('promo_redeemed')

  const res = NextResponse.json(
    {
      ok: true,
      code: result.promo.displayCode,
      creditsAdded: result.creditsAdded,
      credits: result.totalCredits,
      cvCreditsAdded: result.cvCreditsAdded,
      cvBonusTotal: result.totalCvBonus,
      expiresAt: result.promo.expiresAt,
    },
    { headers: NO_STORE_HEADERS }
  )
  if (identityObj) attachVisitorCookie(res, identityObj)
  return res
}
