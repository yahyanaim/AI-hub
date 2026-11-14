import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { grantCvBonusCredits } from '@/lib/server/quota'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  let body: { username?: unknown; credits?: unknown } | null = null
  try {
    body = (await req.json()) as { username?: unknown; credits?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  if (!username) {
    return NextResponse.json({ error: 'username is required' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const rawCredits = typeof body?.credits === 'number' ? body.credits : 10
  const credits = Math.max(1, Math.min(100, Math.floor(rawCredits)))

  const res = await grantCvBonusCredits(username, credits)
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 503, headers: NO_STORE_HEADERS })
  }

  return NextResponse.json(
    { ok: true, username, creditsAdded: credits, totalBonus: res.totalBonus },
    { headers: NO_STORE_HEADERS }
  )
}
