import 'server-only'
import { randomUUID } from 'node:crypto'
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
    body: 'Hello {{recipientName}},\n\nWe have received your application for {{programTitle}} (Track: {{trackName}}). Your reference code is {{referenceCode}}.\n\nOur review team will evaluate applications based on program criteria and notify you of the next steps.\n\nBest regards,\nAIHubTools Mentoring & Scholarships (2NCODE SARL)',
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
  announcement: {
    subject: 'Program Announcement: {{announcementTitle}}',
    body: 'Hello {{recipientName}},\n\n{{announcementBody}}\n\nBest regards,\nAIHubTools Mentoring Team',
  },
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

  const resendKey = process.env.RESEND_API_KEY?.trim()
  const fromAddress =
    process.env.MENTORING_EMAIL_FROM?.trim() || 'AIHubTools Mentoring <mentoring@aihubtools.ma>'

  let status: NotificationLog['status'] = 'queued_no_provider'
  let provider: string | undefined
  let error: string | undefined

  if (resendKey) {
    provider = 'resend'
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [payload.recipientEmail],
          reply_to: opts?.replyTo || 'mentoring@aihubtools.ma',
          subject,
          text: body,
        }),
      })
      if (res.ok) {
        status = 'sent'
      } else {
        status = 'failed'
        error = `Resend HTTP ${res.status}`
      }
    } catch (err) {
      status = 'failed'
      error = err instanceof Error ? err.message : 'Network error'
    }
  }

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
