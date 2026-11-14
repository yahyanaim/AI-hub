import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { createCvCreditRequest } from '@/lib/server/cv-credit-requests'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getUserSessionFromRequest } from '@/lib/server/user-session'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('cvcreditreq', ip, 5, 3600)) {
    return NextResponse.json(
      { error: 'Too many credit requests. Please wait before trying again.' },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  const user = getUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json(
      { error: 'Please sign in first so we can add +10 CV credits to your account.' },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  const res = await createCvCreditRequest({
    username: user.username,
    displayName: user.username,
  })
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 503, headers: NO_STORE_HEADERS })
  }

  return NextResponse.json({ ok: true, id: res.item.id }, { headers: NO_STORE_HEADERS })
}
