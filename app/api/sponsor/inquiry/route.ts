import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit } from '@/lib/server/admin-metrics'
import { isCrossSiteRequest } from '@/lib/server/auth'
import {
  escapeEmailHtml,
  renderEmailBrandHeaderRow,
  sendTransactionalEmail,
} from '@/lib/server/email'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { createSponsorInquiry } from '@/lib/server/sponsors'
import { SPONSOR_PACKAGE_META } from '@/lib/sponsors'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }
const FOUNDER_INQUIRY_EMAIL = 'yahyanaim2001@gmail.com'

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json(
      { error: 'Cross-site request blocked.' },
      { status: 403, headers: NO_STORE_HEADERS }
    )
  }

  let body: {
    name?: unknown
    email?: unknown
    productUrl?: unknown
    packageId?: unknown
    notes?: unknown
    companyFax?: unknown
  } | null = null

  const ctype = req.headers.get('content-type')?.toLowerCase() ?? ''
  if (ctype.includes('application/x-www-form-urlencoded') || ctype.includes('multipart/form-data')) {
    const fd = await req.formData().catch(() => null)
    if (fd) {
      body = {
        name: fd.get('name'),
        email: fd.get('email'),
        productUrl: fd.get('productUrl'),
        packageId: fd.get('packageId'),
        notes: fd.get('notes'),
        companyFax: fd.get('companyFax'),
      }
    }
  } else {
    body = (await req.json().catch(() => null)) as typeof body
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { error: 'Invalid inquiry payload.' },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  // Honeypot trap for automated spam bots: pretend success silently
  if (typeof body.companyFax === 'string' && body.companyFax.trim().length > 0) {
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('sponsor_inquiry', ip, 5, 3600)) {
    return NextResponse.json(
      { error: 'Too many sponsorship inquiries from this IP. Please try again later.' },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  const created = await createSponsorInquiry({
    name: body.name,
    email: body.email,
    productUrl: body.productUrl,
    packageId: body.packageId,
    notes: body.notes,
  })
  if (!created.ok) {
    return NextResponse.json(
      { error: created.error },
      { status: created.status, headers: NO_STORE_HEADERS }
    )
  }

  const { inquiry } = created
  const pkgMeta = SPONSOR_PACKAGE_META[inquiry.packageId]
  const packageLabel = `${pkgMeta.label} (${pkgMeta.price})`

  const safeName = escapeEmailHtml(inquiry.name)
  const safeEmail = escapeEmailHtml(inquiry.email)
  const safeUrl = escapeEmailHtml(inquiry.productUrl)
  const safePkg = escapeEmailHtml(packageLabel)
  const safeNotes = inquiry.notes ? escapeEmailHtml(inquiry.notes) : '<em>None provided</em>'

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          ${renderEmailBrandHeaderRow('Partner Inquiry')}
          <tr>
            <td style="padding:24px;">
              <h1 style="margin:0 0 12px 0;font-size:19px;font-weight:700;color:#0f172a;">New Sponsorship Inquiry</h1>
              <p style="margin:0 0 16px 0;font-size:14px;color:#475569;line-height:1.55;">
                A potential sponsor submitted an inquiry from <strong>aihubtools.ma/sponsor</strong>.
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;">
                <tr><td style="padding:10px 12px;font-size:12px;color:#64748b;border-bottom:1px solid #e2e8f0;width:130px;">Name / Company</td><td style="padding:10px 12px;font-size:13px;font-weight:600;color:#0f172a;border-bottom:1px solid #e2e8f0;">${safeName}</td></tr>
                <tr><td style="padding:10px 12px;font-size:12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Work Email</td><td style="padding:10px 12px;font-size:13px;font-weight:600;color:#0f172a;border-bottom:1px solid #e2e8f0;">${safeEmail}</td></tr>
                <tr><td style="padding:10px 12px;font-size:12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Product URL</td><td style="padding:10px 12px;font-size:13px;border-bottom:1px solid #e2e8f0;"><a href="${safeUrl}" style="color:#ea580c;">${safeUrl}</a></td></tr>
                <tr><td style="padding:10px 12px;font-size:12px;color:#64748b;border-bottom:1px solid #e2e8f0;">Package</td><td style="padding:10px 12px;font-size:13px;font-weight:600;color:#0f172a;border-bottom:1px solid #e2e8f0;">${safePkg}</td></tr>
                <tr><td style="padding:10px 12px;font-size:12px;color:#64748b;vertical-align:top;">Notes</td><td style="padding:10px 12px;font-size:13px;color:#334155;line-height:1.5;">${safeNotes}</td></tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = `New AIHubTools Partner Inquiry\n\nName / Company: ${inquiry.name}\nWork Email: ${inquiry.email}\nProduct URL: ${inquiry.productUrl}\nPackage: ${packageLabel}\nNotes: ${inquiry.notes || 'None'}\nID: ${inquiry.id}`

  void sendTransactionalEmail({
    to: FOUNDER_INQUIRY_EMAIL,
    replyTo: inquiry.email,
    subject: `[AIHubTools Partner Inquiry] ${inquiry.name} — ${packageLabel}`,
    html,
    text,
    category: 'sponsor',
  }).catch(() => null)

  void recordAdminAudit(
    'sponsor_inquiry',
    inquiry.email,
    `pkg=${inquiry.packageId} url=${inquiry.productUrl}`
  )

  return NextResponse.json({ ok: true, id: inquiry.id }, { headers: NO_STORE_HEADERS })
}
