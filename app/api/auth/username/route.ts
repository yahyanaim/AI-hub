import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { attachUserCookie, getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { renameUserAccount } from '@/lib/server/user-auth'
import { migrateUserProfileUsername } from '@/lib/server/user-profile'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('user_rename', `${ip}:${session.username}`, 3, 86_400)) {
    return NextResponse.json(
      { error: 'Username can only be changed up to 3 times per day. Please try again tomorrow.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => null)) as { username?: unknown } | null
  const rawNew = typeof body?.username === 'string' ? body.username : ''
  const result = await renameUserAccount(session.username, rawNew)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE })
  }

  if (!result.unchanged) {
    await migrateUserProfileUsername(session.username, result.username).catch(() => null)
  }

  const res = NextResponse.json(
    {
      ok: true,
      username: result.username,
      displayName: result.displayName,
      unchanged: Boolean(result.unchanged),
    },
    { status: 200, headers: NO_STORE }
  )
  attachUserCookie(res, result.username, result.displayName)
  return res
}
