import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import {
  createEmailVerificationCode,
  getUserEmailStatus,
  verifyEmailCode,
} from '@/lib/server/user-auth'
import {
  renderEmailVerificationTemplate,
  sendTransactionalEmail,
} from '@/lib/server/email'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }
  const status = await getUserEmailStatus(session.username)
  return NextResponse.json({ ok: true, ...status }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  const body = (await req.json().catch(() => null)) as { action?: unknown; code?: unknown } | null
  const action = body?.action === 'confirm' ? 'confirm' : 'send'

  if (action === 'send') {
    if (await checkRateLimit('email_verify_send', `${ip}:${session.username}`, 5, 3600)) {
      return NextResponse.json(
        { error: 'Too many verification emails requested. Please wait before trying again.' },
        { status: 429, headers: NO_STORE }
      )
    }

    const created = await createEmailVerificationCode(session.username)
    if (!created.ok) {
      return NextResponse.json({ error: created.error }, { status: created.status, headers: NO_STORE })
    }

    const tpl = renderEmailVerificationTemplate({
      username: created.username,
      displayName: created.displayName,
      code: created.code,
    })
    const dispatch = await sendTransactionalEmail({
      to: created.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
      category: 'verification',
      username: created.username,
      criticalAuth: true,
    })

    if (dispatch.status === 'quota_exceeded') {
      return NextResponse.json(
        { error: dispatch.error || 'Email quota reached for this account.' },
        { status: 429, headers: NO_STORE }
      )
    }

    return NextResponse.json(
      {
        ok: true,
        sent: dispatch.sent,
        status: dispatch.status,
        provider: dispatch.provider,
        email: created.email,
      },
      { headers: NO_STORE }
    )
  }

  if (await checkRateLimit('email_verify_confirm', `${ip}:${session.username}`, 15, 900)) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please try again later.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const code = typeof body?.code === 'string' ? body.code : ''
  const result = await verifyEmailCode(session.username, code)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, emailVerified: true, email: result.email }, { headers: NO_STORE })
}
