import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  clearUserCookie,
  getActiveUserSessionFromRequest,
} from '@/lib/server/user-session'
import { authenticateUser, deleteUserByAdmin } from '@/lib/server/user-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function DELETE(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('user_delete_account', `${ip}:${session.username}`, 5, 3600)) {
    return NextResponse.json(
      { error: 'Too many account deletion attempts. Please try again later.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => null)) as {
    password?: unknown
    confirm?: unknown
  } | null

  const confirm = typeof body?.confirm === 'string' ? body.confirm.trim().toUpperCase() : ''
  if (confirm !== 'DELETE') {
    return NextResponse.json(
      { error: 'Please type DELETE to confirm permanent account deletion.' },
      { status: 400, headers: NO_STORE }
    )
  }

  const password = typeof body?.password === 'string' ? body.password : ''
  if (!password) {
    return NextResponse.json(
      { error: 'Please enter your current password to delete your account.' },
      { status: 400, headers: NO_STORE }
    )
  }

  const authCheck = await authenticateUser(session.username, password)
  if (!authCheck.ok) {
    return NextResponse.json(
      { error: 'Incorrect password. Please check your password and try again.' },
      { status: 401, headers: NO_STORE }
    )
  }

  const deleted = await deleteUserByAdmin(session.username)
  if (!deleted.ok) {
    return NextResponse.json(
      { error: deleted.error || 'Could not delete your account.' },
      { status: 500, headers: NO_STORE }
    )
  }

  const res = NextResponse.json(
    { ok: true, deleted: deleted.username },
    { status: 200, headers: NO_STORE }
  )
  clearUserCookie(res)
  return res
}
