import { NextResponse, type NextRequest } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit } from '@/lib/server/rate-limit'
import { getStoredUserEmail, updateOwnUserEmail } from '@/lib/server/user-auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE })
  }
  const email = await getStoredUserEmail(session.username)
  return NextResponse.json({ email: email ?? null }, { status: 200, headers: NO_STORE })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403, headers: NO_STORE })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE })
  }

  const limited = await checkRateLimit('auth:email', session.username, 10, 15 * 60)
  if (limited) {
    return NextResponse.json(
      { error: 'Too many email updates. Please try again in a few minutes.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => ({}))) as { email?: unknown }
  const rawEmail = typeof body.email === 'string' ? body.email : ''
  const result = await updateOwnUserEmail(session.username, rawEmail)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, email: result.email }, { status: 200, headers: NO_STORE })
}
