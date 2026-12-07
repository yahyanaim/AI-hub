import 'server-only'
import { randomUUID } from 'node:crypto'
import { isRedisConfigured, redisCommand, redisEval } from '@/lib/server/redis'
import { utcDayKey, utcMonthKey } from '@/lib/server/quota'

export type EmailProviderName = 'resend' | 'none'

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
  /** Account username used to enforce the strict 5-email per-user budget. */
  username?: string
  replyTo?: string
  fromOverride?: string
  attachments?: EmailAttachment[]
  /** Set true to allow critical auth emails inside the last 5-email daily buffer */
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
  monthlyUsed: number
  monthlyLimit: number
  error?: string
}

export interface EmailServiceSnapshot {
  provider: EmailProviderName
  configured: boolean
  fromAddress: string
  dailyUsed: number
  dailyLimit: number
  monthlyUsed: number
  monthlyLimit: number
  freeTierNote: string
  recentLogs: EmailLogEntry[]
}

const EMAIL_DAILY_KEY_PREFIX = 'aihunt:email:daily:'
const EMAIL_MONTHLY_KEY_PREFIX = 'aihunt:email:monthly:'
const EMAIL_USER_BUDGET_PREFIX = 'aihunt:email:user:v1:'
const EMAIL_LOGS_KEY = 'aihunt:email:logs:v1'
const MAX_LOGS = 40

/**
 * Per-user email budget (5 emails max per user per month):
 * - 1 primary slot for password_reset
 * - 1 primary slot for verification
 * - 1 primary slot for calendar_reminder
 * - 2 shared retry ("2nd tentative") slots across those 3 categories (max 2 per category, 5 total).
 */
export const USER_EMAIL_MAX_TOTAL = 5
export const USER_EMAIL_RETRY_RESERVE = 2

type UserBudgetCategory = 'verification' | 'password_reset' | 'calendar_reminder'

export interface UserEmailBudgetState {
  total: number
  verification: number
  password_reset: number
  calendar_reminder: number
}

const memDailyCounts = new Map<string, number>()
const memMonthlyCounts = new Map<string, number>()
const memUserBudgets = new Map<string, UserEmailBudgetState>()
const memEmailLogs: EmailLogEntry[] = []

function isUserBudgetCategory(cat: EmailCategory): cat is UserBudgetCategory {
  return cat === 'verification' || cat === 'password_reset' || cat === 'calendar_reminder'
}

export async function getUserEmailBudget(username: string, month = utcMonthKey()): Promise<UserEmailBudgetState> {
  const uname = username.trim().toLowerCase()
  const key = `${EMAIL_USER_BUDGET_PREFIX}${month}:${uname}`
  const empty: UserEmailBudgetState = { total: 0, verification: 0, password_reset: 0, calendar_reminder: 0 }
  if (!uname) return empty
  if (!isRedisConfigured()) {
    return memUserBudgets.get(key) ?? empty
  }
  const raw = await redisCommand<string>(['get', key])
  if (!raw || typeof raw !== 'string') return empty
  try {
    const p = JSON.parse(raw) as Partial<UserEmailBudgetState>
    const verification = Math.max(0, Number(p.verification) || 0)
    const password_reset = Math.max(0, Number(p.password_reset) || 0)
    const calendar_reminder = Math.max(0, Number(p.calendar_reminder) || 0)
    const total = Math.max(verification + password_reset + calendar_reminder, Number(p.total) || 0)
    return { total, verification, password_reset, calendar_reminder }
  } catch {
    return empty
  }
}

function checkUserEmailBudget(
  budget: UserEmailBudgetState,
  category: UserBudgetCategory
): { allowed: true } | { allowed: false; error: string } {
  if (budget.total >= USER_EMAIL_MAX_TOTAL) {
    return {
      allowed: false,
      error: `Email limit reached (${budget.total}/${USER_EMAIL_MAX_TOTAL} emails max per user).`,
    }
  }
  const catCount = budget[category]
  if (catCount >= 2) {
    const label =
      category === 'verification'
        ? 'email verification'
        : category === 'password_reset'
          ? 'password reset'
          : 'calendar reminder'
    return {
      allowed: false,
      error: `Maximum 2 attempts reached for ${label} emails (1 primary + 1 retry).`,
    }
  }
  // Primary slot (catCount === 0) is always reserved for each of the 3 categories.
  // Second attempt (catCount === 1) draws from the 2 shared retry reserve slots.
  if (catCount === 1) {
    const retriesUsed =
      Math.max(0, budget.verification - 1) +
      Math.max(0, budget.password_reset - 1) +
      Math.max(0, budget.calendar_reminder - 1)
    if (retriesUsed >= USER_EMAIL_RETRY_RESERVE) {
      return {
        allowed: false,
        error: `Both retry reserve emails (${USER_EMAIL_RETRY_RESERVE}/${USER_EMAIL_RETRY_RESERVE}) have been used. Only unused primary email types remain.`,
      }
    }
  }
  return { allowed: true }
}

async function recordUserEmailBudgetUse(
  username: string,
  category: UserBudgetCategory,
  month = utcMonthKey()
): Promise<void> {
  const uname = username.trim().toLowerCase()
  if (!uname) return
  const key = `${EMAIL_USER_BUDGET_PREFIX}${month}:${uname}`
  const cur = await getUserEmailBudget(uname, month)
  const next: UserEmailBudgetState = {
    ...cur,
    [category]: cur[category] + 1,
    total: cur.total + 1,
  }
  if (!isRedisConfigured()) {
    memUserBudgets.set(key, next)
    return
  }
  await redisCommand(['set', key, JSON.stringify(next), 'EX', String(60 * 60 * 24 * 35)]).catch(() => null)
}

export function getConfiguredEmailProvider(): EmailProviderName {
  return process.env.RESEND_API_KEY?.trim() ? 'resend' : 'none'
}

export function getDefaultFromAddress(): { email: string; name: string; formatted: string } {
  const raw =
    process.env.RESEND_FROM_EMAIL?.trim() ||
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
  return 100 // Resend permanent free tier: 100 emails/day
}

export function getEmailMonthlyLimit(): number {
  const envVal = Number.parseInt(process.env.EMAIL_MONTHLY_LIMIT || '', 10)
  if (Number.isFinite(envVal) && envVal >= 100 && envVal <= 100_000) return envVal
  return 3000 // Resend permanent free tier: 3,000 emails/month
}

async function getDailyEmailCount(day: string): Promise<number> {
  if (!isRedisConfigured()) return memDailyCounts.get(day) ?? 0
  const raw = await redisCommand<string>(['get', `${EMAIL_DAILY_KEY_PREFIX}${day}`])
  const parsed = Number.parseInt(String(raw ?? '0'), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

async function getMonthlyEmailCount(month: string): Promise<number> {
  if (!isRedisConfigured()) return memMonthlyCounts.get(month) ?? 0
  const raw = await redisCommand<string>(['get', `${EMAIL_MONTHLY_KEY_PREFIX}${month}`])
  const parsed = Number.parseInt(String(raw ?? '0'), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

const RESERVE_EMAIL_QUOTA_LUA = `
local dayKey = KEYS[1]
local monthKey = KEYS[2]
local dayCap = tonumber(ARGV[1])
local monthCap = tonumber(ARGV[2])
local dayTtl = tonumber(ARGV[3])
local monthTtl = tonumber(ARGV[4])
local curDay = tonumber(redis.call('GET', dayKey) or '0')
local curMonth = tonumber(redis.call('GET', monthKey) or '0')
if curMonth >= monthCap then
  return {0, curDay, curMonth, 'monthly'}
end
if curDay >= dayCap then
  return {0, curDay, curMonth, 'daily'}
end
local nextDay = redis.call('INCR', dayKey)
if nextDay == 1 then redis.call('EXPIRE', dayKey, dayTtl) end
local nextMonth = redis.call('INCR', monthKey)
if nextMonth == 1 then redis.call('EXPIRE', monthKey, monthTtl) end
return {1, nextDay, nextMonth, 'ok'}
`

const REFUND_EMAIL_QUOTA_LUA = `
local dayKey = KEYS[1]
local monthKey = KEYS[2]
local curDay = tonumber(redis.call('GET', dayKey) or '0')
local curMonth = tonumber(redis.call('GET', monthKey) or '0')
if curDay > 0 then curDay = redis.call('DECR', dayKey) end
if curMonth > 0 then curMonth = redis.call('DECR', monthKey) end
return {curDay, curMonth}
`

type QuotaReserveResult =
  | { allowed: true; daily: number; monthly: number }
  | { allowed: false; daily: number; monthly: number; reason: 'daily' | 'monthly' | 'storage_error' }

/**
 * Atomically checks and reserves one daily + monthly email slot BEFORE calling Resend,
 * preventing concurrent requests from racing past the free-tier quota.
 */
async function reserveEmailQuotaSlot(
  day: string,
  month: string,
  dailyCap: number,
  monthlyCap: number
): Promise<QuotaReserveResult> {
  if (!isRedisConfigured()) {
    const curDaily = memDailyCounts.get(day) ?? 0
    const curMonthly = memMonthlyCounts.get(month) ?? 0
    if (curMonthly >= monthlyCap) {
      return { allowed: false, daily: curDaily, monthly: curMonthly, reason: 'monthly' }
    }
    if (curDaily >= dailyCap) {
      return { allowed: false, daily: curDaily, monthly: curMonthly, reason: 'daily' }
    }
    const nextDaily = curDaily + 1
    const nextMonthly = curMonthly + 1
    memDailyCounts.set(day, nextDaily)
    memMonthlyCounts.set(month, nextMonthly)
    return { allowed: true, daily: nextDaily, monthly: nextMonthly }
  }

  const dayKey = `${EMAIL_DAILY_KEY_PREFIX}${day}`
  const monthKey = `${EMAIL_MONTHLY_KEY_PREFIX}${month}`
  const res = await redisEval<[number, number, number, string]>(
    RESERVE_EMAIL_QUOTA_LUA,
    [dayKey, monthKey],
    [dailyCap, monthlyCap, 60 * 60 * 48, 60 * 60 * 24 * 35]
  )
  if (!Array.isArray(res) || res.length < 4) {
    // Fail closed when Redis is configured but unreachable so quota cannot be bypassed
    return { allowed: false, daily: dailyCap, monthly: monthlyCap, reason: 'storage_error' }
  }
  const ok = Number(res[0]) === 1
  const daily = Number(res[1]) || 0
  const monthly = Number(res[2]) || 0
  if (ok) return { allowed: true, daily, monthly }
  return {
    allowed: false,
    daily,
    monthly,
    reason: res[3] === 'monthly' ? 'monthly' : 'daily',
  }
}

async function refundEmailQuotaSlot(day: string, month: string): Promise<{ daily: number; monthly: number }> {
  if (!isRedisConfigured()) {
    const nextDaily = Math.max(0, (memDailyCounts.get(day) ?? 0) - 1)
    const nextMonthly = Math.max(0, (memMonthlyCounts.get(month) ?? 0) - 1)
    memDailyCounts.set(day, nextDaily)
    memMonthlyCounts.set(month, nextMonthly)
    return { daily: nextDaily, monthly: nextMonthly }
  }
  const dayKey = `${EMAIL_DAILY_KEY_PREFIX}${day}`
  const monthKey = `${EMAIL_MONTHLY_KEY_PREFIX}${month}`
  const res = await redisEval<[number, number]>(REFUND_EMAIL_QUOTA_LUA, [dayKey, monthKey], [])
  if (!Array.isArray(res)) return { daily: 0, monthly: 0 }
  return { daily: Math.max(0, Number(res[0]) || 0), monthly: Math.max(0, Number(res[1]) || 0) }
}

/** Test helper: resets in-memory email quota counters cleanly between unit tests. */
export function __resetEmailMemoryStateForTests(): void {
  memDailyCounts.clear()
  memMonthlyCounts.clear()
  memUserBudgets.clear()
  memEmailLogs.length = 0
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
  const month = utcMonthKey()
  const [dailyUsed, monthlyUsed, recentLogs] = await Promise.all([
    getDailyEmailCount(day),
    getMonthlyEmailCount(month),
    getRecentEmailLogs(25),
  ])
  const dailyLimit = getEmailDailyLimit()
  const monthlyLimit = getEmailMonthlyLimit()
  const from = getDefaultFromAddress()

  const freeTierNote =
    provider === 'resend'
      ? 'Resend Permanent Free Tier active (100 emails/day · 3,000/month guardrail enforced, zero watermarks).'
      : 'Add RESEND_API_KEY and RESEND_FROM_EMAIL (e.g. AIHubTools <noreply@aihubtools.ma>) in Vercel Environment Variables to activate live sending.'

  return {
    provider,
    configured: provider === 'resend',
    fromAddress: from.formatted,
    dailyUsed,
    dailyLimit,
    monthlyUsed,
    monthlyLimit,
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
 * Unified Resend transactional email dispatcher:
 * - Uses Resend REST API (`POST https://api.resend.com/emails`) with zero extra dependencies.
 * - Enforces Resend permanent free-tier guardrails (100/day & 3,000/month) while reserving
 *   a 5-email daily buffer for critical verification & password reset emails.
 * - Logs every attempt to Redis for live Admin Dashboard synchronization.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const to = input.to.trim().toLowerCase()
  const provider = getConfiguredEmailProvider()
  const day = utcDayKey()
  const month = utcMonthKey()
  const dailyLimit = getEmailDailyLimit()
  const monthlyLimit = getEmailMonthlyLimit()
  const [currentDaily, currentMonthly] = await Promise.all([
    getDailyEmailCount(day),
    getMonthlyEmailCount(month),
  ])
  const from = input.fromOverride?.trim() || getDefaultFromAddress().formatted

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
    return {
      sent: false,
      status: 'queued_no_provider',
      provider: 'none',
      dailyUsed: currentDaily,
      dailyLimit,
      monthlyUsed: currentMonthly,
      monthlyLimit,
    }
  }

  // Per-user 5-email max budget (1 verification, 1 password reset, 1 calendar reminder + 2 retry reserves)
  const budgetUsername = input.username?.trim().toLowerCase()
  if (budgetUsername && isUserBudgetCategory(input.category)) {
    const userBudget = await getUserEmailBudget(budgetUsername, month)
    const budgetCheck = checkUserEmailBudget(userBudget, input.category)
    if (!budgetCheck.allowed) {
      await recordEmailLog({
        id: `em_${randomUUID().slice(0, 10)}`,
        category: input.category,
        to,
        subject: input.subject.slice(0, 120),
        provider,
        status: 'quota_exceeded',
        error: budgetCheck.error,
        createdAt: new Date().toISOString(),
      })
      return {
        sent: false,
        status: 'quota_exceeded',
        provider,
        dailyUsed: currentDaily,
        dailyLimit,
        monthlyUsed: currentMonthly,
        monthlyLimit,
        error: budgetCheck.error,
      }
    }
  }

  const effectiveDailyCap = input.criticalAuth ? dailyLimit : Math.max(1, dailyLimit - 5)
  const effectiveMonthlyCap = input.criticalAuth ? monthlyLimit : Math.max(10, monthlyLimit - 20)
  const reservation = await reserveEmailQuotaSlot(day, month, effectiveDailyCap, effectiveMonthlyCap)
  if (!reservation.allowed) {
    const errMsg =
      reservation.reason === 'storage_error'
        ? 'Email quota check failed due to temporary storage unavailability.'
        : reservation.reason === 'monthly'
          ? `Monthly free-tier email cap reached (${reservation.monthly}/${monthlyLimit}).`
          : `Daily free-tier email cap reached (${reservation.daily}/${dailyLimit}).`
    await recordEmailLog({
      id: `em_${randomUUID().slice(0, 10)}`,
      category: input.category,
      to,
      subject: input.subject.slice(0, 120),
      provider: 'resend',
      status: 'quota_exceeded',
      error: errMsg,
      createdAt: new Date().toISOString(),
    })
    return {
      sent: false,
      status: 'quota_exceeded',
      provider: 'resend',
      dailyUsed: reservation.daily,
      dailyLimit,
      monthlyUsed: reservation.monthly,
      monthlyLimit,
      error: errMsg,
    }
  }

  let ok = false
  let error: string | undefined

  try {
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
        from,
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
    if (!ok) {
      const errBody = await res.text().catch(() => '')
      error = `Resend HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`
    }
  } catch (err) {
    ok = false
    error = err instanceof Error ? err.message : 'Network error'
  }

  const nextCounts = ok
    ? { daily: reservation.daily, monthly: reservation.monthly }
    : await refundEmailQuotaSlot(day, month)
  if (ok && budgetUsername && isUserBudgetCategory(input.category)) {
    await recordUserEmailBudgetUse(budgetUsername, input.category, month)
  }
  const status: EmailLogEntry['status'] = ok ? 'sent' : 'failed'

  await recordEmailLog({
    id: `em_${randomUUID().slice(0, 10)}`,
    category: input.category,
    to,
    subject: input.subject.slice(0, 120),
    provider: 'resend',
    status,
    ...(error ? { error } : {}),
    createdAt: new Date().toISOString(),
  })

  return {
    sent: ok,
    status,
    provider: 'resend',
    dailyUsed: nextCounts.daily,
    dailyLimit,
    monthlyUsed: nextCounts.monthly,
    monthlyLimit,
    ...(error ? { error } : {}),
  }
}

export function getEmailBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.aihubtools.ma').replace(/\/$/, '')
}

export function getEmailLogoUrl(): string {
  return `${getEmailBaseUrl()}/icons/favicon-192.png`
}

export function renderEmailBrandHeaderRow(subtitle: string, rightHtml = ''): string {
  const logoUrl = escapeEmailHtml(getEmailLogoUrl())
  return `<tr>
            <td style="background-color:#0f172a;padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="44" valign="middle" style="padding-right:12px;">
                    <img src="${logoUrl}" alt="AIHubTools" width="34" height="34" style="display:block;width:34px;height:34px;border-radius:9px;object-fit:cover;" />
                  </td>
                  <td valign="middle" style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">
                    AIHubTools <span style="color:#94a3b8;font-weight:500;">&middot;</span> <span style="color:#FF6B00;">${escapeEmailHtml(subtitle)}</span>
                  </td>
                  ${rightHtml ? `<td align="right" valign="middle">${rightHtml}</td>` : ''}
                </tr>
              </table>
            </td>
          </tr>`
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
          ${renderEmailBrandHeaderRow('Email Verification')}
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
          ${renderEmailBrandHeaderRow('Account Recovery')}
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

/**
 * Branded AIHubTools One-Time Passcode (OTP) template for sensitive actions & login verification.
 */
export function renderSecurityOtpTemplate(opts: {
  recipientName?: string
  code: string
  actionLabel?: string
  expiresMinutes?: number
}): { subject: string; html: string; text: string } {
  const safeName = escapeEmailHtml(opts.recipientName || 'there')
  const safeCode = escapeEmailHtml(opts.code)
  const action = opts.actionLabel || 'confirm your request'
  const safeAction = escapeEmailHtml(action)
  const expires = opts.expiresMinutes ?? 10
  const subject = `${opts.code} — Your AIHubTools one-time security code`

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          ${renderEmailBrandHeaderRow(
            'Security Code',
            '<span style="font-size:11px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.06em;">One-Time OTP</span>'
          )}
          <tr>
            <td style="padding:26px 24px;">
              <h1 style="margin:0 0 8px 0;font-size:20px;font-weight:700;color:#0f172a;">Your one-time verification code</h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi <strong>${safeName}</strong>, use the code below to ${safeAction}:
              </p>
              <div style="margin:18px 0;padding:18px;border-radius:12px;background-color:#0f172a;text-align:center;">
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0.28em;color:#FF6B00;">
                  ${safeCode}
                </div>
              </div>
              <p style="margin:0;font-size:12.5px;color:#64748b;line-height:1.5;">
                Valid for <strong>${expires} minutes</strong>. Never share this code with anyone — AIHubTools staff will never ask for it.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const text = `Hi ${opts.recipientName || 'there'},\n\nYour AIHubTools one-time code to ${action} is: ${opts.code}\n\nValid for ${expires} minutes. Never share this code.\n\n— AIHubTools (aihubtools.ma)`
  return { subject, html, text }
}
