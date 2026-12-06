import 'server-only'
import { randomUUID } from 'node:crypto'
import { escapeEmailHtml, renderEmailBrandHeaderRow, sendTransactionalEmail } from '@/lib/server/email'
import type { NotificationLog } from '@/types/mentoring'

export interface NotificationPayload {
  idempotencyKey: string
  eventType: NotificationLog['eventType']
  recipientEmail: string
  recipientName: string
  variables: Record<string, string>
}

const TEMPLATES: Record<
  NotificationLog['eventType'],
  { subject: string; body: string }
> = {
  application_confirmation: {
    subject: 'Application Received: {{programTitle}} ({{referenceCode}})',
    body: 'Hello {{recipientName}},\n\nWe have received your application for {{programTitle}} (Track: {{trackName}}). Your reference code is {{referenceCode}}.\n\nOur review team will evaluate applications based on program criteria and notify you of the next steps.\n\nBest regards,\nAIHubTools Mentoring & Scholarships',
  },
  shortlisted: {
    subject: 'You Have Been Shortlisted: {{programTitle}}',
    body: 'Hello {{recipientName}},\n\nCongratulations! Your application ({{referenceCode}}) for {{programTitle}} has been shortlisted for the final selection stage.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  accepted: {
    subject: 'Congratulations! You Are Accepted into {{programTitle}}',
    body: 'Hello {{recipientName}},\n\nWe are delighted to inform you that you have been accepted into {{programTitle}} (Track: {{trackName}}). Log in to your AIHubTools Mentoring Dashboard to view your onboarding details and schedule.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  waitlisted: {
    subject: 'Application Update (Waitlisted): {{programTitle}}',
    body: 'Hello {{recipientName}},\n\nYour application ({{referenceCode}}) for {{programTitle}} has been placed on the waitlist. If a seat opens, we will contact you promptly.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  rejected: {
    subject: 'Application Decision: {{programTitle}}',
    body: 'Hello {{recipientName}},\n\nThank you for applying to {{programTitle}}. Due to limited seats, we are unable to offer you a place in this cohort. We encourage you to explore other free courses and future scholarships on AIHubTools.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  mentor_assigned: {
    subject: 'Mentor Assigned for {{programTitle}}',
    body: 'Hello {{recipientName}},\n\nYour mentor {{mentorName}} has been assigned for {{programTitle}}. Check your AIHubTools Mentoring Dashboard for upcoming sessions.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  session_scheduled: {
    subject: 'New Mentoring Session Scheduled: {{sessionTitle}}',
    body: 'Hello {{recipientName}},\n\nA mentoring session "{{sessionTitle}}" has been scheduled for {{scheduledAt}}. Details are available in your AIHubTools Mentoring Dashboard.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  voucher_assigned: {
    subject: 'Certification Voucher Ready: {{certificationName}}',
    body: 'Hello {{recipientName}},\n\nCongratulations on meeting the eligibility criteria! A certification exam voucher for {{certificationName}} has been assigned to your account. Sign in to your AIHubTools Mentoring Dashboard to securely view your voucher code.\n\nBest regards,\nAIHubTools Mentoring Team',
  },
  early_access_invite: {
    subject: 'Your {{partnerName}} Early Access Inscription Link Is Ready!',
    body: 'Hello {{recipientName}},\n\nGreat news! You have been selected in today\'s daily batch (20 invitations per day) for {{programTitle}} (Track: {{trackName}}).\n\nStep 1 — Complete your inscription using the official {{partnerName}} link below:\n{{inviteUrl}}\n\nStep 2 — Once you complete your inscription on {{partnerName}}, your personal invitation/access code will be sent to you directly from {{partnerName}} to unlock your account.\n\n{{customNote}}\nReference code: {{referenceCode}}\n\nBest regards,\nAIHubTools & {{partnerName}} Team',
  },
  announcement: {
    subject: 'Program Announcement: {{announcementTitle}}',
    body: 'Hello {{recipientName}},\n\n{{announcementBody}}\n\nBest regards,\nAIHubTools Mentoring Team',
  },
}

const EVENT_BADGES: Record<
  NotificationLog['eventType'],
  { label: string; headline: string; bg: string; color: string; ctaLabel: string }
> = {
  application_confirmation: {
    label: 'Application Received',
    headline: 'Your application is logged',
    bg: '#e0f2fe',
    color: '#0369a1',
    ctaLabel: 'Track Application Timeline',
  },
  shortlisted: {
    label: 'Shortlisted',
    headline: 'You advanced to final review',
    bg: '#ffedd5',
    color: '#c2410c',
    ctaLabel: 'View Status in Portal',
  },
  accepted: {
    label: 'Accepted Scholar',
    headline: 'Welcome to the cohort!',
    bg: '#dcfce7',
    color: '#15803d',
    ctaLabel: 'Open Mentoring Dashboard',
  },
  waitlisted: {
    label: 'Waitlisted',
    headline: 'Application status update',
    bg: '#fef3c7',
    color: '#b45309',
    ctaLabel: 'View Portal Status',
  },
  rejected: {
    label: 'Decision Update',
    headline: 'Application decision',
    bg: '#f1f5f9',
    color: '#475569',
    ctaLabel: 'Explore Free Courses',
  },
  mentor_assigned: {
    label: 'Mentor Assigned',
    headline: 'Meet your assigned mentor',
    bg: '#e0e7ff',
    color: '#4338ca',
    ctaLabel: 'View Mentor Profile',
  },
  session_scheduled: {
    label: 'Session Scheduled',
    headline: 'Upcoming mentoring session',
    bg: '#e0f2fe',
    color: '#0369a1',
    ctaLabel: 'View Session Details',
  },
  voucher_assigned: {
    label: 'Voucher Unlocked',
    headline: 'Your 100% Exam Voucher is ready!',
    bg: '#ffedd5',
    color: '#ea580c',
    ctaLabel: 'Reveal Voucher Code',
  },
  early_access_invite: {
    label: 'Early Access Batch',
    headline: 'Your inscription link is ready!',
    bg: '#f3e8ff',
    color: '#7e22ce',
    ctaLabel: 'Complete Inscription & Get Code',
  },
  announcement: {
    label: 'Program Update',
    headline: 'Cohort announcement',
    bg: '#f1f5f9',
    color: '#334155',
    ctaLabel: 'Open Mentoring Portal',
  },
}

function renderMentoringHtmlEmail(
  eventType: NotificationLog['eventType'],
  recipientName: string,
  bodyText: string,
  variables: Record<string, string>
): string {
  const meta = EVENT_BADGES[eventType]
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.aihubtools.ma').replace(/\/$/, '')
  const safeInviteUrl =
    variables.inviteUrl && /^https?:\/\//i.test(variables.inviteUrl.trim())
      ? variables.inviteUrl.trim()
      : ''
  const ctaUrl =
    eventType === 'early_access_invite' && safeInviteUrl
      ? safeInviteUrl
      : eventType === 'rejected'
        ? `${baseUrl}/courses`
        : `${baseUrl}/my-mentoring`

  const detailRows: Array<[string, string]> = []
  if (variables.programTitle) detailRows.push(['Program', variables.programTitle])
  if (variables.trackName) detailRows.push(['Track', variables.trackName])
  if (variables.referenceCode) detailRows.push(['Reference', variables.referenceCode])
  if (variables.mentorName) detailRows.push(['Mentor', variables.mentorName])
  if (variables.sessionTitle) detailRows.push(['Session', variables.sessionTitle])
  if (variables.scheduledAt) detailRows.push(['Scheduled', variables.scheduledAt])
  if (variables.certificationName) detailRows.push(['Certification', variables.certificationName])
  if (variables.batchCadence) detailRows.push(['Batch Cadence', variables.batchCadence])

  const detailTableHtml =
    detailRows.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;">
          ${detailRows
            .map(
              ([k, v]) => `<tr>
                <td width="110" style="padding:5px 8px 5px 0;font-size:12px;font-weight:600;color:#64748b;vertical-align:top;">${escapeEmailHtml(k)}</td>
                <td style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a;">${escapeEmailHtml(v)}</td>
              </tr>`
            )
            .join('')}
        </table>`
      : ''

  const voucherBannerHtml =
    eventType === 'voucher_assigned'
      ? `<div style="margin:18px 0;padding:18px 20px;border-radius:14px;background-color:#0f172a;border:1px solid #1e293b;color:#ffffff;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#FF6B00;">
            100% Exam Voucher · AES-256 Protected
          </div>
          <div style="margin-top:6px;font-size:17px;font-weight:700;color:#ffffff;">
            ${escapeEmailHtml(variables.certificationName || 'Official Certification Exam')}
          </div>
          <div style="margin-top:4px;font-size:12.5px;color:#cbd5e1;">
            Assigned to ${escapeEmailHtml(recipientName)} · Sign in to your AIHubTools portal to securely unlock your code.
          </div>
        </div>`
      : eventType === 'early_access_invite' && safeInviteUrl
        ? `<div style="margin:18px 0;padding:18px 20px;border-radius:14px;background-color:#1e1038;border:1px solid #4c1d95;color:#ffffff;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#c084fc;">
              Early Access Daily Batch · 20 Invitations / Day
            </div>
            <div style="margin-top:6px;font-size:17px;font-weight:700;color:#ffffff;">
              ${escapeEmailHtml(variables.partnerName || 'EnglishCamp')} — Complete Your Inscription
            </div>
            <div style="margin-top:6px;font-size:12.5px;line-height:1.5;color:#e2e8f0;">
              Use the button below to finish your inscription on ${escapeEmailHtml(variables.partnerName || 'EnglishCamp')}. Once registered, ${escapeEmailHtml(variables.partnerName || 'EnglishCamp')} will send your personal access code directly to your email.
            </div>
            <div style="margin-top:10px;padding:8px 10px;border-radius:8px;background-color:rgba(255,255,255,0.08);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;word-break:break-all;color:#f8fafc;">
              ${escapeEmailHtml(safeInviteUrl)}
            </div>
          </div>`
        : ''

  const paragraphsHtml = bodyText
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.65;color:#334155;">${escapeEmailHtml(p).replace(/\n/g, '<br />')}</p>`
    )
    .join('')

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          ${renderEmailBrandHeaderRow(
            'Mentoring & Vouchers',
            `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${meta.bg};color:${meta.color};font-size:11px;font-weight:700;">${escapeEmailHtml(meta.label)}</span>`
          )}
          <tr>
            <td style="padding:26px 24px;">
              <h1 style="margin:0 0 14px 0;font-size:20px;font-weight:700;color:#0f172a;">${escapeEmailHtml(meta.headline)}</h1>
              ${voucherBannerHtml}
              ${detailTableHtml}
              ${paragraphsHtml}
              <div style="margin-top:22px;">
                <a href="${escapeEmailHtml(ctaUrl)}" style="display:inline-block;padding:11px 22px;border-radius:999px;background-color:#FF6B00;color:#ffffff;font-size:13.5px;font-weight:700;text-decoration:none;">
                  ${escapeEmailHtml(meta.ctaLabel)} &rarr;
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 24px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;">
              AIHubTools Certification Scholarships · <a href="${escapeEmailHtml(baseUrl)}" style="color:#FF6B00;text-decoration:none;font-weight:600;">aihubtools.ma</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function renderNotificationTemplate(
  eventType: NotificationLog['eventType'],
  recipientName: string,
  variables: Record<string, string>
): { subject: string; body: string } {
  const tpl = TEMPLATES[eventType]
  const allVars: Record<string, string> = { recipientName, ...variables }
  const replace = (input: string) =>
    input.replace(/\{\{(\w+)\}\}/g, (_, key: string) => allVars[key] ?? '')
  return {
    subject: replace(tpl.subject),
    body: replace(tpl.body),
  }
}

/**
 * Fail-soft notification dispatcher.
 * - Uses Resend API if RESEND_API_KEY is configured.
 * - Never throws or invalidates an application submission when email delivery fails or is unconfigured.
 * - Always returns a NotificationLog record to persist for audit & idempotency.
 */
export async function dispatchMentoringNotification(
  payload: NotificationPayload,
  opts?: {
    hasSentBefore?: (idempotencyKey: string) => Promise<boolean>
    persistLog?: (log: NotificationLog) => Promise<void>
    replyTo?: string
  }
): Promise<NotificationLog> {
  if (opts?.hasSentBefore && (await opts.hasSentBefore(payload.idempotencyKey))) {
    return {
      id: `notif_dup_${randomUUID().slice(0, 8)}`,
      idempotencyKey: payload.idempotencyKey,
      eventType: payload.eventType,
      recipientEmail: payload.recipientEmail,
      subject: '[idempotent-skip]',
      status: 'sent',
      provider: 'idempotent-cache',
      createdAt: new Date().toISOString(),
    }
  }

  const { subject, body } = renderNotificationTemplate(
    payload.eventType,
    payload.recipientName,
    payload.variables
  )

  const htmlBody = renderMentoringHtmlEmail(
    payload.eventType,
    payload.recipientName,
    body,
    payload.variables
  )

  const dispatch = await sendTransactionalEmail({
    to: payload.recipientEmail,
    subject,
    text: body,
    html: htmlBody,
    category: 'mentoring',
    replyTo: opts?.replyTo || 'mentoring@aihubtools.ma',
    fromOverride: process.env.MENTORING_EMAIL_FROM?.trim() || undefined,
  })

  const status: NotificationLog['status'] =
    dispatch.status === 'sent'
      ? 'sent'
      : dispatch.status === 'queued_no_provider'
        ? 'queued_no_provider'
        : 'failed'
  const provider = dispatch.provider !== 'none' ? dispatch.provider : undefined
  const error = dispatch.error

  const log: NotificationLog = {
    id: `notif_${randomUUID().slice(0, 12)}`,
    idempotencyKey: payload.idempotencyKey,
    eventType: payload.eventType,
    recipientEmail: payload.recipientEmail,
    subject,
    status,
    ...(provider ? { provider } : {}),
    ...(error ? { error } : {}),
    createdAt: new Date().toISOString(),
  }

  if (opts?.persistLog) {
    await opts.persistLog(log).catch(() => null)
  }

  return log
}
