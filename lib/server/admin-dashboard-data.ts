import 'server-only'
import type { AdminDashboardPayload } from '@/components/admin/types'
import { SEED_COURSES } from '@/lib/seed/courses'
import { SEED_DEV_TOOLS } from '@/lib/seed/dev-tools'
import { SEED_OFFERS } from '@/lib/seed/offers'
import { SEED_REPOS } from '@/lib/seed/repos'
import { SEED_TOOLS } from '@/lib/seed/tools'
import {
  ACTIVE_HLL_PREFIX,
  buildEmptyDailyRow,
  getInMemorySyncMaxBytes,
  getLifetimeMetrics,
  getMemMetricsSnapshot,
  getMemTrackingStartedAt,
  getMemVisitorCounts,
  getTopPages,
  getToolUsageSummary,
  listAdminAuditLogs,
  LIVE_VISITORS_KEY,
  LIVE_WINDOW_MS,
  METRIC_FIELDS,
  METRICS_DAY_PREFIX,
  METRICS_STARTED_KEY,
  SYNC_MAX_BYTES_KEY,
  TOTAL_VISITORS_HLL_KEY,
  type AdminMetricField,
  type DailyMetricRow,
} from '@/lib/server/admin-metrics'
import { getBudgetConfig, isAiEmergencyDisabled } from '@/lib/server/budget-config'
import { CHAT_LOCK_KEY } from '@/lib/server/chat-lock'
import { getCloudinaryUsage } from '@/lib/server/cloudinary'
import { listCvCreditRequests } from '@/lib/server/cv-credit-requests'
import { getEmailServiceSnapshot } from '@/lib/server/email'
import { getAdminRoadmapsSnapshot } from '@/lib/server/roadmap-store'
import { isPromoBannerEnabled, listPromoCodes } from '@/lib/server/promo'
import { nextUtcMonthResetIso, utcDayKey, utcMonthKey } from '@/lib/server/quota'
import { isFailClosedMode, isRedisConfigured, redisPipeline, SIGNUP_COUNT_KEY } from '@/lib/server/redis'
import { listSafeUsersPage, type SafeUserSummary, type UserPortfolioSummaryStats } from '@/lib/server/user-auth'

export type DateRangePreset = 'today' | '7d' | '30d' | '90d' | 'custom'

export type PeriodTotals = {
  signups: number
  chatOk: number
  chatErr: number
  chatTotal: number
  goalOk: number
  goalErr: number
  goalTotal: number
  cvOk: number
  cvBlocked429: number
  cvRefunded: number
  portfolioOk: number
  portfolioErr: number
  rl429: number
  bot403: number
  err503: number
  conc429: number
  authFail: number
  adminUnauth: number
  pageviews: number
  aiTotal: number
  aiSuccessRate: number | null
  apiErrorRate: number | null
}

function buildDayList(endDate: Date, count: number): string[] {
  const out: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(endDate.getTime() - i * 86_400_000)
    out.push(utcDayKey(d))
  }
  return out
}

export function resolveDateRange(opts?: {
  range?: string | null
  from?: string | null
  to?: string | null
}): { preset: DateRangePreset; days: string[]; prevDays: string[] } {
  const now = new Date()
  const rawRange = opts?.range ?? '30d'
  const preset: DateRangePreset =
    rawRange === 'today' || rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'custom'
      ? rawRange
      : '30d'

  if (preset === 'custom' && opts?.from && opts?.to) {
    const fromMs = Date.parse(`${opts.from}T00:00:00Z`)
    const toMs = Date.parse(`${opts.to}T00:00:00Z`)
    if (Number.isFinite(fromMs) && Number.isFinite(toMs) && toMs >= fromMs) {
      const span = Math.min(90, Math.max(1, Math.floor((toMs - fromMs) / 86_400_000) + 1))
      const end = new Date(toMs)
      const days = buildDayList(end, span)
      const prevEnd = new Date(fromMs - 86_400_000)
      const prevDays = buildDayList(prevEnd, span)
      return { preset, days, prevDays }
    }
  }

  const count = preset === 'today' ? 1 : preset === '7d' ? 7 : preset === '90d' ? 90 : 30
  const days = buildDayList(now, count)
  const prevEnd = new Date(now.getTime() - count * 86_400_000)
  const prevDays = buildDayList(prevEnd, count)
  return { preset, days, prevDays }
}

function parseHgetall(raw: unknown): Partial<Record<AdminMetricField, number>> {
  const out: Partial<Record<AdminMetricField, number>> = {}
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length - 1; i += 2) {
      const k = String(raw[i]) as AdminMetricField
      const v = Number.parseInt(String(raw[i + 1] ?? '0'), 10)
      if (METRIC_FIELDS.includes(k) && Number.isFinite(v)) {
        out[k] = v
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const f of METRIC_FIELDS) {
      const v = Number.parseInt(String((raw as Record<string, unknown>)[f] ?? '0'), 10)
      if (Number.isFinite(v)) out[f] = v
    }
  }
  return out
}

function summarizeRows(rows: DailyMetricRow[]): PeriodTotals {
  let signups = 0
  let chatOk = 0
  let chatErr = 0
  let goalOk = 0
  let goalErr = 0
  let cvOk = 0
  let cvBlocked429 = 0
  let cvRefunded = 0
  let portfolioOk = 0
  let portfolioErr = 0
  let rl429 = 0
  let bot403 = 0
  let err503 = 0
  let conc429 = 0
  let authFail = 0
  let adminUnauth = 0
  let pageviews = 0

  for (const r of rows) {
    signups += r.signups
    chatOk += r.chat_ok
    chatErr += r.chat_err
    goalOk += r.goal_ok
    goalErr += r.goal_err
    cvOk += r.cv_ok
    cvBlocked429 += r.cv_blocked_429
    cvRefunded += r.cv_refunded
    portfolioOk += r.portfolio_ok ?? 0
    portfolioErr += r.portfolio_err ?? 0
    rl429 += r.rl_429
    bot403 += r.bot_403
    err503 += r.err_503
    conc429 += r.conc_429
    authFail += r.auth_fail
    adminUnauth += r.admin_unauth
    pageviews += r.pageviews
  }

  const chatTotal = chatOk + chatErr
  const goalTotal = goalOk + goalErr
  const aiSuccess = chatOk + goalOk + cvOk
  const aiRejectedOrFailed = chatErr + goalErr + rl429 + bot403 + err503 + conc429
  const aiTotal = aiSuccess + aiRejectedOrFailed
  const aiSuccessRate = aiTotal > 0 ? Math.round((aiSuccess / aiTotal) * 1000) / 10 : null
  const apiErrorRate = aiTotal > 0 ? Math.round(((chatErr + goalErr + err503) / aiTotal) * 1000) / 10 : null

  return {
    signups,
    chatOk,
    chatErr,
    chatTotal,
    goalOk,
    goalErr,
    goalTotal,
    cvOk,
    cvBlocked429,
    cvRefunded,
    portfolioOk,
    portfolioErr,
    rl429,
    bot403,
    err503,
    conc429,
    authFail,
    adminUnauth,
    pageviews,
    aiTotal,
    aiSuccessRate,
    apiErrorRate,
  }
}

function topCategories(items: Array<{ category: string }>): Array<{ category: string; count: number }> {
  const map = new Map<string, number>()
  for (const item of items) {
    const cat = item.category || 'Other'
    map.set(cat, (map.get(cat) ?? 0) + 1)
  }
  return Array.from(map.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
}

// Static seed catalog summary computed once per module instance instead of every dashboard request
const STATIC_CATALOG_SUMMARY = {
  counts: {
    tools: SEED_TOOLS.length,
    devTools: SEED_DEV_TOOLS.length,
    repos: SEED_REPOS.length,
    courses: SEED_COURSES.length,
    offers: SEED_OFFERS.length,
    total:
      SEED_TOOLS.length +
      SEED_DEV_TOOLS.length +
      SEED_REPOS.length +
      SEED_COURSES.length +
      SEED_OFFERS.length,
  },
  toolCategories: topCategories(SEED_TOOLS),
  devToolCategories: topCategories(SEED_DEV_TOOLS),
}

const DASHBOARD_CACHE_TTL_MS = 120_000 // 2 minutes server cache to protect Upstash quota
const memDashboardCache = new Map<string, { payload: AdminDashboardPayload; expiresAtMs: number }>()

export function invalidateAdminDashboardCache(): void {
  memDashboardCache.clear()
}

export async function buildAdminDashboardPayload(opts?: {
  range?: string | null
  from?: string | null
  to?: string | null
  forceRefresh?: boolean
}): Promise<AdminDashboardPayload> {
  const redisConfigured = isRedisConfigured()
  const cacheKey = `${opts?.range ?? '30d'}|${opts?.from ?? ''}|${opts?.to ?? ''}`
  if (redisConfigured && !opts?.forceRefresh) {
    const hit = memDashboardCache.get(cacheKey)
    if (hit && hit.expiresAtMs > Date.now()) {
      return hit.payload
    }
  }

  const { preset, days, prevDays } = resolveDateRange(opts)
  const now = new Date()
  const today = utcDayKey(now)
  const month = utcMonthKey(now)
  const cfg = getBudgetConfig()

  let redisHealthy = false
  let redisLatencyMs: number | null = null
  let totalSignups = 0
  let trackingStartedAt: string | null = null
  let chatLocked = false
  let pushSubscribers = 0
  let lastBroadcastAt: string | null = null
  let recoveryUsed = false
  let pendingCvReservations = 0
  let syncMaxBytes = getInMemorySyncMaxBytes()
  let globalDailyUsed = 0
  let globalMonthlyUsed = 0
  let chatDailyUsed = 0
  let chatMonthlyUsed = 0
  let goalDailyUsed = 0
  let goalMonthlyUsed = 0
  let liveNow = 0
  let totalVisitors = 0
  let dau = 0
  let wau = 0
  let mau = 0
  let series: DailyMetricRow[] = []
  let prevRows: DailyMetricRow[] = []

  // Kick off all independent I/O stages concurrently with the main Redis pipeline
  const usersPagePromise = listSafeUsersPage({
    page: 1,
    limit: 10,
    cvMonthlyLimit: cfg.cvMonthlyLimit,
  })
  const auxDataPromise = Promise.all([
    getTopPages(days, 10),
    getToolUsageSummary(days, 10),
    getCloudinaryUsage(),
    listCvCreditRequests().catch(() => []),
    listPromoCodes().catch(() => []),
    isPromoBannerEnabled().catch(() => true),
    getLifetimeMetrics().catch(() => ({} as Record<string, number>)),
    listAdminAuditLogs(25).catch(() => []),
    getEmailServiceSnapshot().catch(() => undefined),
    getAdminRoadmapsSnapshot().catch(() => undefined),
  ])

  const vercelToken = process.env.VERCEL_API_TOKEN?.trim() || ''
  const vercelTokenPresent = Boolean(vercelToken)
  const vercelProjectId = process.env.VERCEL_PROJECT_ID?.trim() || 'prj_9qTZMmBcU2JDjMM0udwVHQ7UaLJo'
  const vercelTeamId = process.env.VERCEL_TEAM_ID?.trim() || 'team_OwAXtSrjrocoxww4Z1plwxVj'
  const vercelPromise = vercelTokenPresent
    ? Promise.all([
        fetch(
          `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(vercelProjectId)}&teamId=${encodeURIComponent(vercelTeamId)}&limit=8`,
          { headers: { Authorization: `Bearer ${vercelToken}` }, cache: 'no-store', signal: AbortSignal.timeout(4000) }
        ).catch(() => null),
        fetch(
          `https://api.vercel.com/v1/billing/charges?teamId=${encodeURIComponent(vercelTeamId)}`,
          { headers: { Authorization: `Bearer ${vercelToken}` }, cache: 'no-store', signal: AbortSignal.timeout(4000) }
        ).catch(() => null),
      ])
    : Promise.resolve<[Response | null, Response | null]>([null, null])

  if (!redisConfigured) {
    trackingStartedAt = getMemTrackingStartedAt()
    const snap = getMemMetricsSnapshot(days)
    const prevSnap = getMemMetricsSnapshot(prevDays)
    const vCounts = getMemVisitorCounts(now)
    liveNow = vCounts.liveNow
    totalVisitors = vCounts.totalVisitors
    series = snap.rows.map((r) => ({
      ...r,
      aiChatTotal: r.chat_ok + r.chat_err,
      goalMatchTotal: r.goal_ok + r.goal_err,
      cvUploadsTotal: r.cv_ok,
    }))
    prevRows = prevSnap.rows
    dau = series[series.length - 1]?.dau ?? 0
    wau = snap.wau
    mau = snap.mau
  } else {
    const last7Keys = buildDayList(now, 7).map((d) => `${ACTIVE_HLL_PREFIX}${d}`)
    const last30Keys = buildDayList(now, 30).map((d) => `${ACTIVE_HLL_PREFIX}${d}`)
    const liveCutoffMs = String(now.getTime() - LIVE_WINDOW_MS)
    // Combine all 12 scalar GETs into 1 single MGET command (-11 billable commands)
    // and derive Redis health directly from pipeline response (-1 PING command).
    const scalarKeys = [
      SIGNUP_COUNT_KEY, // 0
      METRICS_STARTED_KEY, // 1
      CHAT_LOCK_KEY, // 2
      'aihunt:push:last-broadcast', // 3
      'aihunt:user:yahianaim:recovery_used', // 4
      `aihunt:ai:global:d:${today}`, // 5
      `aihunt:ai:global:m:${month}`, // 6
      `aihunt:ai:ep:chat:d:${today}`, // 7
      `aihunt:ai:ep:chat:m:${month}`, // 8
      `aihunt:ai:ep:goal:d:${today}`, // 9
      `aihunt:ai:ep:goal:m:${month}`, // 10
      SYNC_MAX_BYTES_KEY, // 11
    ]
    const cmds: string[][] = [
      ['MGET', ...scalarKeys], // 0
      ['SCARD', 'aihunt:push:subs'], // 1
      ['ZCARD', 'aihunt:cv:pending'], // 2
      ['PFCOUNT', `${ACTIVE_HLL_PREFIX}${today}`], // 3
      ['PFCOUNT', ...last7Keys], // 4
      ['PFCOUNT', ...last30Keys], // 5
      ['ZREMRANGEBYSCORE', LIVE_VISITORS_KEY, '-inf', liveCutoffMs], // 6
      ['ZCARD', LIVE_VISITORS_KEY], // 7
      ['PFCOUNT', TOTAL_VISITORS_HLL_KEY], // 8
    ]
    const hgetStart = cmds.length
    for (const d of prevDays) cmds.push(['HGETALL', `${METRICS_DAY_PREFIX}${d}`])
    for (const d of days) cmds.push(['HGETALL', `${METRICS_DAY_PREFIX}${d}`])
    const dauStart = cmds.length
    for (const d of days) cmds.push(['PFCOUNT', `${ACTIVE_HLL_PREFIX}${d}`])

    const t0 = Date.now()
    const pipe = await redisPipeline(cmds)
    redisLatencyMs = Date.now() - t0

    if (pipe.length > 0 && !pipe[0]?.error && Array.isArray(pipe[0]?.result)) {
      const scalars = pipe[0].result as Array<string | number | null | undefined>
      const sNum = (idx: number) => Math.max(0, Number.parseInt(String(scalars[idx] ?? '0'), 10) || 0)
      const num = (idx: number) => Math.max(0, Number.parseInt(String(pipe[idx]?.result ?? '0'), 10) || 0)
      redisHealthy = true
      totalSignups = sNum(0)
      trackingStartedAt = typeof scalars[1] === 'string' ? scalars[1] : null
      chatLocked = scalars[2] === '1'
      lastBroadcastAt = typeof scalars[3] === 'string' ? scalars[3] : null
      recoveryUsed = Boolean(scalars[4])
      globalDailyUsed = sNum(5)
      globalMonthlyUsed = sNum(6)
      chatDailyUsed = sNum(7)
      chatMonthlyUsed = sNum(8)
      goalDailyUsed = sNum(9)
      goalMonthlyUsed = sNum(10)
      syncMaxBytes = Math.max(syncMaxBytes, sNum(11))
      pushSubscribers = num(1)
      pendingCvReservations = num(2)
      dau = num(3)
      wau = num(4)
      mau = num(5)
      liveNow = num(7)
      totalVisitors = num(8)

      prevRows = prevDays.map((d, i) => {
        const row = buildEmptyDailyRow(d)
        const parsed = parseHgetall(pipe[hgetStart + i]?.result)
        for (const f of METRIC_FIELDS) row[f] = parsed[f] ?? 0
        return row
      })

      series = days.map((d, i) => {
        const row = buildEmptyDailyRow(d)
        const parsed = parseHgetall(pipe[hgetStart + prevDays.length + i]?.result)
        for (const f of METRIC_FIELDS) row[f] = parsed[f] ?? 0
        row.dau = num(dauStart + i)
        row.aiChatTotal = row.chat_ok + row.chat_err
        row.goalMatchTotal = row.goal_ok + row.goal_err
        row.cvUploadsTotal = row.cv_ok
        return row
      })
    } else {
      series = days.map((d) => buildEmptyDailyRow(d))
      prevRows = prevDays.map((d) => buildEmptyDailyRow(d))
    }
  }

  const [
    usersPage,
    [depRes, chargesRes],
    [
      topPages,
      toolUsage,
      cloudinaryUsage,
      allCreditRequests,
      promoCodes,
      promoBannerEnabled,
      lifetimeMetrics,
      auditLogs,
      emailService,
      roadmapsStats,
    ],
  ] = await Promise.all([usersPagePromise, vercelPromise, auxDataPromise])

  // Backfill daily portfolio generations from actual saved Cloudinary/Redis records
  // so historical creations before metric instrumentation appear accurately on charts.
  for (const row of series) {
    const savedOnDay = usersPage.portfolioStats.dailyCounts[row.date] ?? 0
    if (savedOnDay > (row.portfolio_ok ?? 0)) {
      row.portfolio_ok = savedOnDay
    }
  }
  for (const row of prevRows) {
    const savedOnDay = usersPage.portfolioStats.dailyCounts[row.date] ?? 0
    if (savedOnDay > (row.portfolio_ok ?? 0)) {
      row.portfolio_ok = savedOnDay
    }
  }

  const totals = summarizeRows(series)
  const hasPreviousData = Boolean(
    trackingStartedAt && prevDays.length > 0 && prevDays[prevDays.length - 1]! >= trackingStartedAt
  )
  const previousTotals = hasPreviousData ? summarizeRows(prevRows) : null

  const content = {
    counts: STATIC_CATALOG_SUMMARY.counts,
    toolCategories: STATIC_CATALOG_SUMMARY.toolCategories,
    devToolCategories: STATIC_CATALOG_SUMMARY.devToolCategories,
    pushSubscribers,
    lastBroadcastAt,
  }

  type VercelDeploymentRow = {
    uid: string
    url: string | null
    state: string
    target: string | null
    createdAt: number
    buildDurationSec: number | null
    commitSha: string | null
    commitMessage: string | null
  }

  let recentDeployments: VercelDeploymentRow[] = []
  let currentMonthChargesUsd: number | null = null
  let billingApiConnected = vercelTokenPresent
  let billingNote = vercelTokenPresent
    ? 'Connected to Vercel REST API.'
    : 'Not connected. Add a read-only VERCEL_API_TOKEN env var to pull live Vercel deployments and Spend Management.'

  if (vercelTokenPresent) {
    if (depRes?.ok) {
      const depJson = (await depRes.json().catch(() => null)) as {
        deployments?: Array<{
          uid?: string
          url?: string
          state?: string
          readyState?: string
          target?: string | null
          created?: number
          buildingAt?: number
          ready?: number
          meta?: Record<string, string>
        }>
      } | null
      recentDeployments = (depJson?.deployments ?? []).map((d) => {
        const startMs = typeof d.buildingAt === 'number' ? d.buildingAt : d.created ?? 0
        const endMs = typeof d.ready === 'number' ? d.ready : 0
        const dur = startMs > 0 && endMs > startMs ? Math.round((endMs - startMs) / 1000) : null
        return {
          uid: String(d.uid ?? ''),
          url: d.url ? `https://${d.url}` : null,
          state: String(d.readyState || d.state || 'UNKNOWN'),
          target: d.target ?? null,
          createdAt: Number(d.created ?? 0),
          buildDurationSec: dur,
          commitSha: d.meta?.githubCommitSha ? d.meta.githubCommitSha.slice(0, 7) : null,
          commitMessage: d.meta?.githubCommitMessage ? d.meta.githubCommitMessage.slice(0, 80) : null,
        }
      })
    } else if (depRes) {
      billingApiConnected = false
      billingNote = `Vercel API returned HTTP ${depRes.status}. Verify VERCEL_API_TOKEN permissions.`
    }

    if (chargesRes?.ok) {
      const chargesJson = (await chargesRes.json().catch(() => null)) as {
        charges?: Array<{ total?: number; amount?: number }>
        total?: number
      } | null
      if (typeof chargesJson?.total === 'number') {
        currentMonthChargesUsd = Math.round(chargesJson.total * 100) / 100
      } else if (Array.isArray(chargesJson?.charges)) {
        const sum = chargesJson.charges.reduce((s, c) => s + Number(c.total ?? c.amount ?? 0), 0)
        currentMonthChargesUsd = Math.round(sum * 100) / 100
      }
    }
  }

  const portfolioRequests = allCreditRequests.filter((r) => r.kind === 'portfolio' || r.kind === 'bundle')
  const cvPackRequests = allCreditRequests.filter((r) => r.kind !== 'portfolio')
  const requestsPending = portfolioRequests.filter((r) => r.status === 'pending').length
  const listPortfolioApproved = portfolioRequests.filter((r) => r.status === 'approved').length
  const requestsApproved = Math.max(listPortfolioApproved, lifetimeMetrics.portfolio_paid_ok ?? 0)
  const requestsRejected = portfolioRequests.filter((r) => r.status === 'dismissed').length
  const cvPackApproved = Math.max(
    cvPackRequests.filter((r) => r.status === 'approved').length,
    lifetimeMetrics.cv_pack_paid_ok ?? 0
  )
  const promoRedemptionsTotal = Math.max(
    promoCodes.reduce((sum, p) => sum + (p.redemptions || 0), 0),
    lifetimeMetrics.promo_redeemed ?? 0
  )

  const syncGets = series.reduce((acc, r) => acc + r.sync_get, 0)
  const sync304 = series.reduce((acc, r) => acc + r.sync_304, 0)
  const syncWrites = series.reduce((acc, r) => acc + r.sync_write, 0)
  const syncErrors = series.reduce((acc, r) => acc + r.sync_err, 0)
  const syncRawBytes = series.reduce((acc, r) => acc + r.sync_bytes, 0)
  const syncStoredBytes = series.reduce((acc, r) => acc + r.sync_stored_bytes, 0)
  const avgPayloadBytes = syncWrites > 0 ? Math.round(syncRawBytes / syncWrites) : 0
  const compressionSavedPct =
    syncRawBytes > 0 ? Math.max(0, Math.round(((syncRawBytes - syncStoredBytes) / syncRawBytes) * 100)) : 0

  const payload: AdminDashboardPayload = {
    generatedAt: now.toISOString(),
    range: {
      preset,
      from: days[0] ?? today,
      to: days[days.length - 1] ?? today,
      daysCount: days.length,
      trackingStartedAt,
    },
    overview: {
      totalRegisteredUsers: totalSignups,
      indexedAccountsCount: usersPage.total,
      totalVisitors,
      activeUsers: { liveNow, dau, wau, mau },
      totals,
      previousTotals,
    },
    series,
    aiUsage: {
      limits: cfg,
      globalDailyUsed,
      globalMonthlyUsed,
      chatDailyUsed,
      chatMonthlyUsed,
      goalDailyUsed,
      goalMonthlyUsed,
      emergencyDisabled: isAiEmergencyDisabled(),
      chatLocked,
    },
    cvQuotas: {
      monthlyLimitPerUser: cfg.cvMonthlyLimit,
      ipMonthlyLimit: cfg.cvIpMonthlyLimit,
      nextResetAt: nextUtcMonthResetIso(now),
      pendingReservations: pendingCvReservations,
      quotaDistribution: usersPage.quotaDistribution,
      accountsAtLimit: usersPage.quotaDistribution.maxed,
    },
    portfolioStats: {
      generatedInRange: totals.portfolioOk,
      errorsInRange: totals.portfolioErr,
      totalSaved: usersPage.portfolioStats.totalPortfolios,
      usersWithPortfolios: usersPage.portfolioStats.usersWithPortfolios,
      portfoliosWithPhoto: usersPage.portfolioStats.portfoliosWithPhoto,
      totalHtmlBytes: usersPage.portfolioStats.totalHtmlBytes,
      totalCreditsRemaining: usersPage.portfolioStats.totalCreditsRemaining,
      usersWithCredits: usersPage.portfolioStats.usersWithCredits,
      requestsPending,
      requestsApproved,
      requestsRejected,
      estimatedRevenueUsd: requestsApproved * 5,
      cvPackApproved,
      promoRedemptionsTotal,
      promoBannerEnabled,
      promoCodes: promoCodes.map((p) => ({
        code: p.code,
        displayCode: p.displayCode,
        credits: p.credits,
        cvCredits: p.cvCredits ?? 0,
        priceLabel: p.priceLabel ?? '$5',
        badgeText: p.badgeText ?? '-30% OFF',
        bannerMessage: p.bannerMessage ?? '',
        showOnBanner: Boolean(p.showOnBanner),
        active: p.active,
        expiresAt: p.expiresAt,
        redemptions: p.redemptions,
        maxRedemptions: p.maxRedemptions ?? null,
      })),
    },
    usersPreview: usersPage,
    content,
    topPages,
    toolUsage,
    infrastructure: {
      vercel: {
        plan: 'Vercel Pro ($20/month)',
        meteredBudgetUsd: 1,
        environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
        region: process.env.VERCEL_REGION || 'local',
        commitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || null,
        buildTime: process.env.NEXT_PUBLIC_BUILD_TIME || null,
        billingApiConnected,
        billingNote,
        currentMonthChargesUsd,
        recentDeployments,
      },
      redis: {
        configured: redisConfigured,
        healthy: redisHealthy,
        latencyMs: redisLatencyMs,
        failClosed: isFailClosedMode(),
      },
      cloudinary: cloudinaryUsage,
      aiProvider: {
        configured: Boolean(process.env.NVIDIA_API_KEY?.trim()),
        provider: 'NVIDIA NIM',
        billingApiConnected: false,
        billingNote: 'Not connected. NVIDIA NIM does not expose a live spend API; usage is tracked via request counters.',
      },
    },
    controls: {
      chatLocked,
      recoveryUsed,
      pushSubscribers,
      lastBroadcastAt,
    },
    chatSync: {
      gets: syncGets,
      notModified304: sync304,
      writes: syncWrites,
      errors: syncErrors,
      rateLimited429: totals.rl429,
      avgPayloadBytes,
      maxPayloadBytes: syncMaxBytes,
      totalStoredBytes: syncStoredBytes,
      compressionSavedPct,
    },
    emailService,
    roadmapsStats,
    auditLogs,
  }

  if (redisConfigured) {
    if (memDashboardCache.size > 10) memDashboardCache.clear()
    memDashboardCache.set(cacheKey, { payload, expiresAtMs: Date.now() + DASHBOARD_CACHE_TTL_MS })
  }

  return payload
}
