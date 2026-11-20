import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { validatePromoCodeForPayment } from '@/lib/server/promo'
import { getPortfolioCredits } from '@/lib/server/quota'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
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

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json(
      { error: 'Please sign in first to apply a promo code.' },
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
  const result = await validatePromoCodeForPayment({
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

  const currentCredits = await getPortfolioCredits(user.username)
  const cvCredits = Math.max(0, Math.floor(result.promo.cvCredits ?? 0))

  // Promo is ONLY validated here; credits are never granted until payment receipt is submitted and approved by Admin.
  const res = NextResponse.json(
    {
      ok: true,
      valid: true,
      requiresPayment: true,
      status: 'payment_required',
      code: result.promo.displayCode,
      promoPortfolioCredits: result.promo.credits,
      promoCvCredits: cvCredits,
      creditsAdded: 0,
      cvCreditsAdded: 0,
      credits: currentCredits,
      expiresAt: result.promo.expiresAt,
    },
    { headers: NO_STORE_HEADERS }
  )
  if (identityObj) attachVisitorCookie(res, identityObj)
  return res
}
