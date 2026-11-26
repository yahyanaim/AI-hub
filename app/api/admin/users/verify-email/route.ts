import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit, recordAdminMetric } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { createEmailVerificationCode } from '@/lib/server/user-auth'
import {
  getEmailServiceSnapshot,
  renderEmailVerificationTemplate,
  sendTransactionalEmail,
} from '@/lib/server/email'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  let body: { username?: unknown } | null = null
  try {
    body = (await req.json()) as { username?: unknown }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE })
  }

  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  if (!username) {
    return NextResponse.json({ error: 'Username is required.' }, { status: 400, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('admin_verify_email_ip', ip, 40, 3600)) {
    return NextResponse.json(
      { error: 'Admin verification email rate limit reached. Try again later.' },
      { status: 429, headers: NO_STORE }
    )
  }
  if (await checkRateLimit('admin_verify_email_user', `${ip}:${username}`, 3, 900)) {
    return NextResponse.json(
      { error: `Verification email was already sent to @${username} recently. Wait a few minutes before resending.` },
      { status: 429, headers: NO_STORE }
    )
  }

  const created = await createEmailVerificationCode(username)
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

  void recordAdminAudit(
    'send_verify_email',
    created.username,
    `${created.email} status=${dispatch.status}`
  )

  const emailService = await getEmailServiceSnapshot()
  return NextResponse.json(
    {
      ok: dispatch.sent,
      sent: dispatch.sent,
      status: dispatch.status,
      provider: dispatch.provider,
      email: created.email,
      error: dispatch.error,
      emailService,
    },
    { status: 200, headers: NO_STORE }
  )
}
