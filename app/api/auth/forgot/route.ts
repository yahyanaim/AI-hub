import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { createAccountRecoveryCode } from '@/lib/server/user-auth'
import {
  renderAccountRecoveryTemplate,
  sendTransactionalEmail,
} from '@/lib/server/email'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('auth_forgot', ip, 6, 3600)) {
    return NextResponse.json(
      { error: 'Too many recovery requests. Please wait an hour and try again.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => null)) as { identifier?: unknown } | null
  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().slice(0, 120) : ''
  if (identifier.length < 2) {
    return NextResponse.json(
      { error: 'Enter your email address or username.' },
      { status: 400, headers: NO_STORE }
    )
  }

  // Always return a uniform response to prevent account enumeration
  let providerStatus: string | undefined
  const created = await createAccountRecoveryCode(identifier)
  if (created) {
    const tpl = renderAccountRecoveryTemplate({
      username: created.username,
      displayName: created.displayName,
      code: created.code,
    })
    const dispatch = await sendTransactionalEmail({
      to: created.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      category: 'password_reset',
      username: created.username,
      criticalAuth: true,
    })
    providerStatus = dispatch.status
  }

  return NextResponse.json(
    {
      ok: true,
      message:
        'If an account matches that email or username, we sent a 6-digit recovery code and username reminder to your inbox.',
      ...(providerStatus === 'queued_no_provider' ? { providerUnconfigured: true } : {}),
    },
    { headers: NO_STORE }
  )
}
