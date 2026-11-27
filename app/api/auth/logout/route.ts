import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import {
  clearUserCookie,
  getUserSessionFromRequest,
  revokeUserSessionsBeforeNow,
} from '@/lib/server/user-session'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json(
      { error: 'forbidden-cross-site' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const session = getUserSessionFromRequest(req)
  if (session?.username) {
    await revokeUserSessionsBeforeNow(session.username).catch(() => {})
  }
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  clearUserCookie(res)
  return res
}
