import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { resetPasswordWithRecoveryCode } from '@/lib/server/user-auth'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('auth_reset', ip, 12, 3600)) {
    return NextResponse.json(
      { error: 'Too many password reset attempts. Please try again later.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => null)) as {
    identifier?: unknown
    code?: unknown
    newPassword?: unknown
  } | null

  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().slice(0, 120) : ''
  const code = typeof body?.code === 'string' ? body.code : ''
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : ''

  if (!identifier || !code || !newPassword) {
    return NextResponse.json(
      { error: 'Enter your email/username, 6-digit code, and new strong password.' },
      { status: 400, headers: NO_STORE }
    )
  }

  const result = await resetPasswordWithRecoveryCode(identifier, code, newPassword)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE })
  }

  return NextResponse.json(
    {
      ok: true,
      username: result.username,
      message: 'Your password has been updated. You can now sign in.',
    },
    { headers: NO_STORE }
  )
}
