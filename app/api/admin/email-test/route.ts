import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  escapeEmailHtml,
  getEmailServiceSnapshot,
  renderEmailBrandHeaderRow,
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
    html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /></head><body style="margin:0;padding:24px 12px;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">${renderEmailBrandHeaderRow('Email Health Check')}<tr><td style="padding:24px;"><h2 style="margin:0 0 8px 0;font-size:18px;color:#0f172a;">Email Delivery Verified</h2><p style="margin:0;font-size:14px;color:#475569;line-height:1.6;">Your transactional email provider is connected and ready for verification codes, account recovery, Google Calendar reminders, and mentoring notifications.</p><p style="margin:14px 0 0 0;font-size:12px;color:#94a3b8;">Sent to ${escapeEmailHtml(to)} at ${escapeEmailHtml(new Date().toISOString())}</p></td></tr></table></td></tr></table></body></html>`,
    category: 'admin_test',
  })

  const snapshot = await getEmailServiceSnapshot()
  return NextResponse.json({ ok: result.sent, result, emailService: snapshot }, { headers: NO_STORE })
}
