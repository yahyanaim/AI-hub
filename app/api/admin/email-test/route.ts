import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  escapeEmailHtml,
  getEmailServiceSnapshot,
  sendTransactionalEmail,
} from '@/lib/server/email'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('admin_email_test', ip, 10, 3600)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE })
  }

  const body = (await req.json().catch(() => null)) as { to?: unknown } | null
  const to = typeof body?.to === 'string' ? body.to.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) {
    return NextResponse.json({ error: 'Enter a valid recipient email address.' }, { status: 400, headers: NO_STORE })
  }

  const result = await sendTransactionalEmail({
    to,
    subject: 'AIHubTools Admin · Email Delivery Test',
    text: `Hello,\n\nThis is a live test email from AIHubTools Admin Dashboard verifying transactional email delivery.\n\nSent at: ${new Date().toISOString()}`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;color:#0f172a;"><div style="font-size:13px;font-weight:700;color:#FF6B00;margin-bottom:8px;">AIHubTools · Email Health Check</div><h2 style="margin:0 0 8px 0;font-size:18px;">Email Delivery Verified</h2><p style="margin:0;font-size:14px;color:#475569;line-height:1.6;">Your transactional email provider is connected and ready for verification codes, account recovery, Google Calendar reminders, and mentoring notifications.</p><p style="margin:12px 0 0 0;font-size:12px;color:#94a3b8;">Sent to ${escapeEmailHtml(to)} at ${escapeEmailHtml(new Date().toISOString())}</p></div>`,
    category: 'admin_test',
  })

  const snapshot = await getEmailServiceSnapshot()
  return NextResponse.json({ ok: result.sent, result, emailService: snapshot }, { headers: NO_STORE })
}
