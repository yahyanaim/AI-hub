import 'server-only'
import { randomUUID } from 'node:crypto'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'
import { utcDayKey } from '@/lib/server/quota'

export type EmailProviderName = 'sendgrid' | 'resend' | 'brevo' | 'none'

export type EmailCategory =
  | 'verification'
  | 'password_reset'
  | 'calendar_reminder'
  | 'mentoring'
  | 'admin_test'

export interface EmailAttachment {
  filename: string
  /** UTF-8 string or Base64 string (set isBase64: true if already base64) */
  content: string
  contentType: string
  isBase64?: boolean
}

export interface SendEmailInput {
  to: string
  subject: string
  html: string
  text: string
  category: EmailCategory
  replyTo?: string
  fromOverride?: string
  attachments?: EmailAttachment[]
  /** Set true to bypass the daily free-tier cap check (only for critical auth recovery) */
  criticalAuth?: boolean
}

export interface EmailLogEntry {
  id: string
  category: EmailCategory
  to: string
  subject: string
  provider: EmailProviderName
  status: 'sent' | 'queued_no_provider' | 'quota_exceeded' | 'failed'
  error?: string
  createdAt: string
}

export interface SendEmailResult {
  sent: boolean
  status: EmailLogEntry['status']
  provider: EmailProviderName
  dailyUsed: number
  dailyLimit: number
  error?: string
}

export interface EmailServiceSnapshot {
  provider: EmailProviderName
  configured: boolean
  fromAddress: string
  dailyUsed: number
  dailyLimit: number
  freeTierNote: string
  recentLogs: EmailLogEntry[]
}

const EMAIL_DAILY_KEY_PREFIX = 'aihunt:email:daily:'
const EMAIL_LOGS_KEY = 'aihunt:email:logs:v1'
const MAX_LOGS = 40

const memDailyCounts = new Map<string, number>()
const memEmailLogs: EmailLogEntry[] = []

export function getConfiguredEmailProvider(): EmailProviderName {
  if (process.env.SENDGRID_API_KEY?.trim()) return 'sendgrid'
  if (process.env.RESEND_API_KEY?.trim()) return 'resend'
  if (process.env.BREVO_API_KEY?.trim()) return 'brevo'
  return 'none'
}

export function getDefaultFromAddress(): { email: string; name: string; formatted: string } {
  const raw =
    process.env.SENDGRID_FROM_EMAIL?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    process.env.ROADMAP_EMAIL_FROM?.trim() ||
    process.env.MENTORING_EMAIL_FROM?.trim() ||
    'AIHubTools <noreply@aihubtools.ma>'

  const angleMatch = raw.match(/^(.*?)<([^>]+)>$/)
  if (angleMatch) {
    const name = angleMatch[1]!.trim().replace(/^["']|["']$/g, '') || 'AIHubTools'
    const email = angleMatch[2]!.trim()
    return { email, name, formatted: `${name} <${email}>` }
  }
  return { email: raw, name: 'AIHubTools', formatted: `AIHubTools <${raw}>` }
}

export function getEmailDailyLimit(): number {
  const envVal = Number.parseInt(process.env.EMAIL_DAILY_LIMIT || '', 10)
  if (Number.isFinite(envVal) && envVal >= 10 && envVal <= 10_000) return envVal
  const provider = getConfiguredEmailProvider()
  if (provider === 'brevo') return 300
  return 100 // SendGrid 100/day free trial & Resend 100/day free tier
}

async function getDailyEmailCount(day: string): Promise<number> {
  if (!isRedisConfigured()) return memDailyCounts.get(day) ?? 0
  const raw = await redisCommand<string>(['get', `${EMAIL_DAILY_KEY_PREFIX}${day}`])
  const parsed = Number.parseInt(String(raw ?? '0'), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

async function incrementDailyEmailCount(day: string): Promise<number> {
  if (!isRedisConfigured()) {
    const next = (memDailyCounts.get(day) ?? 0) + 1
    memDailyCounts.set(day, next)
    return next
  }
  const key = `${EMAIL_DAILY_KEY_PREFIX}${day}`
  const count = await redisCommand<number>(['incr', key])
  await redisCommand(['expire', key, String(60 * 60 * 48)]).catch(() => null)
  return typeof count === 'number' ? count : 1
}

async function recordEmailLog(entry: EmailLogEntry): Promise<void> {
  if (!isRedisConfigured()) {
    memEmailLogs.unshift(entry)
    if (memEmailLogs.length > MAX_LOGS) memEmailLogs.length = MAX_LOGS
    return
  }
  const serialized = JSON.stringify(entry)
  await redisCommand(['lpush', EMAIL_LOGS_KEY, serialized]).catch(() => null)
  await redisCommand(['ltrim', EMAIL_LOGS_KEY, '0', String(MAX_LOGS - 1)]).catch(() => null)
}

export async function getRecentEmailLogs(limit = 25): Promise<EmailLogEntry[]> {
  if (!isRedisConfigured()) {
    return memEmailLogs.slice(0, limit)
  }
  const rawList = await redisCommand<string[]>(['lrange', EMAIL_LOGS_KEY, '0', String(Math.max(1, limit) - 1)])
  if (!Array.isArray(rawList)) return []
  const out: EmailLogEntry[] = []
  for (const item of rawList) {
    try {
      const parsed = JSON.parse(item) as EmailLogEntry
      if (parsed && typeof parsed.id === 'string') out.push(parsed)
    } catch {
      // skip malformed log
    }
  }
  return out
}

export async function getEmailServiceSnapshot(): Promise<EmailServiceSnapshot> {
  const provider = getConfiguredEmailProvider()
  const day = utcDayKey()
  const [dailyUsed, recentLogs] = await Promise.all([
    getDailyEmailCount(day),
    getRecentEmailLogs(25),
  ])
  const dailyLimit = getEmailDailyLimit()
  const from = getDefaultFromAddress()

  const freeTierNote =
    provider === 'sendgrid'
      ? 'Twilio SendGrid active (100 emails/day free trial guardrail enforced).'
      : provider === 'resend'
        ? 'Resend active (100 emails/day · 3,000/mo permanent free tier guardrail enforced).'
        : provider === 'brevo'
          ? 'Brevo active (300 emails/day permanent free tier guardrail enforced).'
          : 'No email API key set. Add SENDGRID_API_KEY (or RESEND_API_KEY / BREVO_API_KEY) + SENDGRID_FROM_EMAIL in Vercel env.'

  return {
    provider,
    configured: provider !== 'none',
    fromAddress: from.formatted,
    dailyUsed,
    dailyLimit,
    freeTierNote,
    recentLogs,
  }
}

export function escapeEmailHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Unified transactional email dispatcher:
 * - Priority 1: Twilio SendGrid v3 REST API (`SENDGRID_API_KEY`)
 * - Priority 2: Resend API (`RESEND_API_KEY`)
 * - Priority 3: Brevo API (`BREVO_API_KEY`)
 * - Enforces daily free-tier cap (100/day default) and logs every attempt for Admin Dashboard sync.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = input.to.trim().toLowerCase()
  const provider = getConfiguredEmailProvider()
  const day = utcDayKey()
  const dailyLimit = getEmailDailyLimit()
  const currentUsed = await getDailyEmailCount(day)
  const from = input.fromOverride
    ? (() => {
        const m = input.fromOverride.match(/^(.*?)<([^>]+)>$/)
        return m
          ? { name: m[1]!.trim() || 'AIHubTools', email: m[2]!.trim(), formatted: input.fromOverride }
          : { name: 'AIHubTools', email: input.fromOverride, formatted: input.fromOverride }
      })()
    : getDefaultFromAddress()

  if (provider === 'none') {
    await recordEmailLog({
      id: `em_${randomUUID().slice(0, 10)}`,
      category: input.category,
      to,
      subject: input.subject.slice(0, 120),
      provider: 'none',
      status: 'queued_no_provider',
      createdAt: new Date().toISOString(),
    })
    return { sent: false, status: 'queued_no_provider', provider: 'none', dailyUsed: currentUsed, dailyLimit }
  }

  // Enforce daily free-tier safety guardrail (leave 5-email headroom for critical auth)
  const effectiveCap = input.criticalAuth ? dailyLimit : Math.max(1, dailyLimit - 5)
  if (currentUsed >= effectiveCap) {
    const errMsg = `Daily free-tier email cap reached (${currentUsed}/${dailyLimit}).`
    await recordEmailLog({
      id: `em_${randomUUID().slice(0, 10)}`,
      category: input.category,
      to,
      subject: input.subject.slice(0, 120),
      provider,
      status: 'quota_exceeded',
      error: errMsg,
      createdAt: new Date().toISOString(),
    })
    return { sent: false, status: 'quota_exceeded', provider, dailyUsed: currentUsed, dailyLimit, error: errMsg }
  }

  let ok = false
  let error: string | undefined

  try {
    if (provider === 'sendgrid') {
      const apiKey = process.env.SENDGRID_API_KEY!.trim()
      const sgAttachments = (input.attachments ?? []).map((att) => ({
        content: att.isBase64 ? att.content : Buffer.from(att.content, 'utf8').toString('base64'),
        filename: att.filename,
        type: att.contentType,
        disposition: 'attachment',
      }))
      const payload: Record<string, unknown> = {
        personalizations: [{ to: [{ email: to }] }],
        from: { email: from.email, name: from.name },
        ...(input.replyTo ? { reply_to: { email: input.replyTo } } : {}),
        subject: input.subject,
        content: [
          { type: 'text/plain', value: input.text },
          { type: 'text/html', value: input.html },
        ],
        ...(sgAttachments.length > 0 ? { attachments: sgAttachments } : {}),
      }
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(7000),
      })
      ok = res.ok // SendGrid returns 202 Accepted
      if (!ok) error = `SendGrid HTTP ${res.status}`
    } else if (provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY!.trim()
      const rsAttachments = (input.attachments ?? []).map((att) => ({
        filename: att.filename,
        content: att.isBase64 ? att.content : Buffer.from(att.content, 'utf8').toString('base64'),
        content_type: att.contentType,
      }))
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: from.formatted,
          to: [to],
          ...(input.replyTo ? { reply_to: input.replyTo } : {}),
          subject: input.subject,
          html: input.html,
          text: input.text,
          ...(rsAttachments.length > 0 ? { attachments: rsAttachments } : {}),
        }),
        signal: AbortSignal.timeout(7000),
      })
      ok = res.ok
      if (!ok) error = `Resend HTTP ${res.status}`
    } else if (provider === 'brevo') {
      const apiKey = process.env.BREVO_API_KEY!.trim()
      const brAttachments = (input.attachments ?? []).map((att) => ({
        name: att.filename,
        content: att.isBase64 ? att.content : Buffer.from(att.content, 'utf8').toString('base64'),
      }))
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: from.name, email: from.email },
          to: [{ email: to }],
          ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
          subject: input.subject,
          htmlContent: input.html,
          textContent: input.text,
          ...(brAttachments.length > 0 ? { attachment: brAttachments } : {}),
        }),
        signal: AbortSignal.timeout(7000),
      })
      ok = res.ok
      if (!ok) error = `Brevo HTTP ${res.status}`
    }
  } catch (err) {
    ok = false
    error = err instanceof Error ? err.message : 'Network error'
  }

  const dailyUsed = ok ? await incrementDailyEmailCount(day) : currentUsed
  const status: EmailLogEntry['status'] = ok ? 'sent' : 'failed'

  await recordEmailLog({
    id: `em_${randomUUID().slice(0, 10)}`,
    category: input.category,
    to,
    subject: input.subject.slice(0, 120),
    provider,
    status,
    ...(error ? { error } : {}),
    createdAt: new Date().toISOString(),
  })

  return { sent: ok, status, provider, dailyUsed, dailyLimit, ...(error ? { error } : {}) }
}

/**
 * Branded AIHubTools Email Verification template (6-digit OTP code, 15-min validity).
 */
export function renderEmailVerificationTemplate(opts: {
  username: string
  displayName?: string
  code: string
}): { subject: string; html: string; text: string } {
  const safeName = escapeEmailHtml(opts.displayName || opts.username)
  const safeUser = escapeEmailHtml(opts.username)
  const safeCode = escapeEmailHtml(opts.code)
  const subject = `${opts.code} is your AIHubTools verification code`

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:20px 24px;">
              <div style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background-color:#FF6B00;margin-right:8px;"></span>
                AIHubTools · Email Verification
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px;">
              <h1 style="margin:0 0 8px 0;font-size:20px;font-weight:700;color:#0f172a;">Verify your email address</h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi <strong>${safeName}</strong> (@${safeUser}), enter this 6-digit code in AIHubTools to verify your email and unlock calendar reminders &amp; voucher alerts:
              </p>
              <div style="margin:18px 0;padding:16px;border-radius:12px;background-color:#fff7ed;border:1px solid #fdba74;text-align:center;">
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:800;letter-spacing:0.24em;color:#ea580c;">
                  ${safeCode}
                </div>
              </div>
              <p style="margin:0;font-size:12.5px;color:#64748b;line-height:1.5;">
                This code expires in <strong>15 minutes</strong>. If you didn&rsquo;t create an AIHubTools account, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = `Hi ${opts.displayName || opts.username} (@${opts.username}),\n\nYour AIHubTools verification code is: ${opts.code}\n\nThis code expires in 15 minutes.\n\n— AIHubTools (aihubtools.ma)`
  return { subject, html, text }
}

/**
 * Branded AIHubTools Account Recovery (Forgot Password / Forgot Username) template.
 */
export function renderAccountRecoveryTemplate(opts: {
  username: string
  displayName?: string
  code: string
}): { subject: string; html: string; text: string } {
  const safeName = escapeEmailHtml(opts.displayName || opts.username)
  const safeUser = escapeEmailHtml(opts.username)
  const safeCode = escapeEmailHtml(opts.code)
  const subject = `AIHubTools Account Recovery Code: ${opts.code}`

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:20px 24px;">
              <div style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background-color:#FF6B00;margin-right:8px;"></span>
                AIHubTools · Account Recovery
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px;">
              <h1 style="margin:0 0 8px 0;font-size:20px;font-weight:700;color:#0f172a;">Reset your password</h1>
              <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi <strong>${safeName}</strong>, we received a request to recover your AIHubTools account.
              </p>
              <div style="margin:12px 0;padding:12px 14px;border-radius:10px;background-color:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#334155;">
                Your username: <strong style="color:#0f172a;font-family:monospace;">@${safeUser}</strong>
              </div>
              <div style="margin:16px 0;padding:16px;border-radius:12px;background-color:#fff7ed;border:1px solid #fdba74;text-align:center;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#9a3412;margin-bottom:6px;">One-Time Recovery Code</div>
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:800;letter-spacing:0.24em;color:#ea580c;">
                  ${safeCode}
                </div>
              </div>
              <p style="margin:0;font-size:12.5px;color:#64748b;line-height:1.5;">
                Enter this code in the AIHubTools sign-in dialog to set a new password. Expires in <strong>15 minutes</strong>. If you didn&rsquo;t request this, ignore this email — your password stays unchanged.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = `Hi ${opts.displayName || opts.username},\n\nYour AIHubTools username is: @${opts.username}\nYour password recovery code is: ${opts.code}\n\nThis code expires in 15 minutes. If you didn't request this, ignore this email.\n\n— AIHubTools (aihubtools.ma)`
  return { subject, html, text }
}
