import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  escapeEmailHtml,
  renderEmailBrandHeaderRow,
  sendTransactionalEmail,
} from '@/lib/server/email'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const SPONSOR_RECIPIENT = 'yahyanaim2001@gmail.com'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const PACKAGE_LABELS: Record<string, string> = {
  featured_pin: 'Featured Tool / Category Pin ($129 / month)',
  homepage_spotlight: 'Homepage Partner Spotlight ($99 / week)',
  launch_bundle: 'Launch Bundle — Featured Pin + Newsletter ($199 / month)',
  custom_partner: 'Custom Annual / Bootcamp / Educational Partnership',
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen)
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('sponsor_inquiry', ip, 5, 3600)) {
    return NextResponse.json(
      { error: 'Too many sponsorship inquiries. Please wait a little while or email us directly.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400, headers: NO_STORE })
  }

  // Silent honeypot for automated spam bots
  if (typeof body.companyPhone === 'string' && body.companyPhone.trim().length > 0) {
    return NextResponse.json({ ok: true, sent: true }, { status: 200, headers: NO_STORE })
  }

  const name = cleanText(body.name, 80)
  const email = cleanText(body.email, 120).toLowerCase()
  const productUrl = cleanText(body.productUrl, 240)
  const packageKey = cleanText(body.packageId, 40)
  const notes = cleanText(body.notes, 1200)

  if (name.length < 2) {
    return NextResponse.json({ error: 'Please enter your name or brand name.' }, { status: 400, headers: NO_STORE })
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid work email address.' }, { status: 400, headers: NO_STORE })
  }
  if (productUrl.length < 4 || !/^https?:\/\//i.test(productUrl)) {
    return NextResponse.json(
      { error: 'Please provide your product or website URL starting with https://' },
      { status: 400, headers: NO_STORE }
    )
  }

  const packageLabel = PACKAGE_LABELS[packageKey] || PACKAGE_LABELS.launch_bundle!
  const subject = `[AIHubTools Sponsor] ${name} — ${packageLabel.split('(')[0]?.trim()}`

  const text = [
    'New AIHubTools Sponsorship Inquiry',
    '===================================',
    `Name / Brand: ${name}`,
    `Work Email: ${email}`,
    `Product URL: ${productUrl}`,
    `Package: ${packageLabel}`,
    notes ? `\nNotes / Preferred Dates / Discount Code:\n${notes}` : '',
    '\nReply directly to this email to reach the sponsor.',
  ]
    .filter(Boolean)
    .join('\n')

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0b1221;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:18px;border:1px solid #e2e8f0;overflow:hidden;">
    ${renderEmailBrandHeaderRow('Sponsorship Desk', '<span style="background:#fff3e8;color:#c2410c;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;">New Inquiry</span>')}
    <tr>
      <td style="padding:24px;">
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0b1221;">New Sponsorship Inquiry</h1>
        <p style="margin:0 0 18px;font-size:13px;color:#475569;">Hit <strong>Reply</strong> directly to respond to <strong>${escapeEmailHtml(name)}</strong>.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <tr><td style="padding:12px 16px;font-size:13px;border-bottom:1px solid #e2e8f0;"><strong>Name / Brand:</strong> ${escapeEmailHtml(name)}</td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;border-bottom:1px solid #e2e8f0;"><strong>Work Email:</strong> <a href="mailto:${escapeEmailHtml(email)}" style="color:#ff6b00;text-decoration:none;">${escapeEmailHtml(email)}</a></td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;border-bottom:1px solid #e2e8f0;"><strong>Product URL:</strong> <a href="${escapeEmailHtml(productUrl)}" style="color:#ff6b00;text-decoration:none;">${escapeEmailHtml(productUrl)}</a></td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;"><strong>Package:</strong> ${escapeEmailHtml(packageLabel)}</td></tr>
        </table>
        ${
          notes
            ? `<div style="margin-top:16px;padding:14px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;font-size:13px;line-height:1.5;color:#0b1221;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#c2410c;margin-bottom:6px;">Notes / Dates / Exclusive Code</div>
                ${escapeEmailHtml(notes).replace(/\n/g, '<br/>')}
              </div>`
            : ''
        }
      </td>
    </tr>
  </table>
</body>
</html>`

  const emailRes = await sendTransactionalEmail({
    to: SPONSOR_RECIPIENT,
    replyTo: email,
    subject,
    html,
    text,
    category: 'sponsor_inquiry',
  })

  return NextResponse.json(
    {
      ok: true,
      sent: emailRes.sent,
      status: emailRes.status,
    },
    { status: 200, headers: NO_STORE }
  )
}
