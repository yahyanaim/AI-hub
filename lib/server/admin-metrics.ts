import 'server-only'
import { isRedisConfigured, redisPipeline } from '@/lib/server/redis'

export type AdminMetricField =
  | 'signups'
  | 'chat_ok'
  | 'chat_err'
  | 'goal_ok'
  | 'goal_err'
  | 'cv_ok'
  | 'cv_blocked_429'
  | 'cv_refunded'
  | 'rl_429'
  | 'bot_403'
  | 'err_503'
  | 'conc_429'
  | 'auth_fail'
  | 'admin_unauth'
  | 'pageviews'
  | 'sync_get'
  | 'sync_304'
  | 'sync_write'
  | 'sync_err'
  | 'sync_bytes'
  | 'sync_stored_bytes'
  | 'portfolio_ok'
  | 'portfolio_err'

export const METRIC_FIELDS: readonly AdminMetricField[] = [
  'signups',
  'chat_ok',
  'chat_err',
  'goal_ok',
  'goal_err',
  'cv_ok',
  'cv_blocked_429',
  'cv_refunded',
  'rl_429',
  'bot_403',
  'err_503',
  'conc_429',
  'auth_fail',
  'admin_unauth',
  'pageviews',
  'sync_get',
  'sync_304',
  'sync_write',
  'sync_err',
  'sync_bytes',
  'sync_stored_bytes',
  'portfolio_ok',
  'portfolio_err',
]

export const SYNC_MAX_BYTES_KEY = 'aihunt:metrics:sync_max_bytes'

export const METRICS_STARTED_KEY = 'aihunt:metrics:started_at'
export const METRICS_DAY_PREFIX = 'aihunt:metrics:d:'
export const ACTIVE_HLL_PREFIX = 'aihunt:metrics:active:d:'
export const PAGES_DAY_PREFIX = 'aihunt:metrics:pages:d:'
export const LIVE_VISITORS_KEY = 'aihunt:metrics:live_visitors'
export const TOTAL_VISITORS_HLL_KEY = 'aihunt:metrics:visitors:total'
export const LIVE_WINDOW_MS = 5 * 60 * 1000
export const USERS_INDEX_KEY = 'aihunt:users:index'

const METRICS_TTL_SECONDS = 60 * 60 * 24 * 120 // 120 days
const PAGES_TTL_SECONDS = 60 * 60 * 24 * 30 // 30 days

export type DailyMetricRow = Record<AdminMetricField, number> & {
  date: string
  aiChatTotal: number
  goalMatchTotal: number
  cvUploadsTotal: number
  dau: number
}

const memMetricsByDay = new Map<string, Partial<Record<AdminMetricField, number>>>()
const memActiveByDay = new Map<string, Set<string>>()
const memPagesByDay = new Map<string, Map<string, number>>()
const memLiveVisitors = new Map<string, number>()
const memTotalVisitors = new Set<string>()
let memTrackingStartedAt: string | null = null
let memSyncMaxBytes = 0

export function utcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export function buildEmptyDailyRow(date: string): DailyMetricRow {
  return {
    date,
    signups: 0,
    chat_ok: 0,
    chat_err: 0,
    goal_ok: 0,
    goal_err: 0,
    cv_ok: 0,
    cv_blocked_429: 0,
    cv_refunded: 0,
    rl_429: 0,
    bot_403: 0,
    err_503: 0,
    conc_429: 0,
    auth_fail: 0,
    admin_unauth: 0,
    pageviews: 0,
    sync_get: 0,
    sync_304: 0,
    sync_write: 0,
    sync_err: 0,
    sync_bytes: 0,
    sync_stored_bytes: 0,
    portfolio_ok: 0,
    portfolio_err: 0,
    aiChatTotal: 0,
    goalMatchTotal: 0,
    cvUploadsTotal: 0,
    dau: 0,
  }
}

export async function recordAdminMetric(
  field: AdminMetricField,
  amount = 1,
  date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) return
  const day = utcDayKey(date)

  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    const entry = memMetricsByDay.get(day) ?? {}
    entry[field] = (entry[field] ?? 0) + amount
    memMetricsByDay.set(day, entry)
    return
  }

  const key = `${METRICS_DAY_PREFIX}${day}`
  await redisPipeline([
    ['SET', METRICS_STARTED_KEY, day, 'NX'],
    ['HINCRBY', key, field, String(amount)],
    ['EXPIRE', key, String(METRICS_TTL_SECONDS)],
  ]).catch(() => null)
}

export async function recordAdminMetricsBatch(
  updates: Partial<Record<AdminMetricField, number>>,
  maxSyncBytes?: number,
  date = new Date()
): Promise<void> {
  const entries = Object.entries(updates).filter(
    ([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 0
  ) as Array<[AdminMetricField, number]>
  if (entries.length === 0 && !maxSyncBytes) return

  const day = utcDayKey(date)
  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    const row = memMetricsByDay.get(day) ?? {}
    for (const [k, v] of entries) {
      row[k] = (row[k] ?? 0) + Math.floor(v)
    }
    memMetricsByDay.set(day, row)
    if (typeof maxSyncBytes === 'number' && maxSyncBytes > memSyncMaxBytes) {
      memSyncMaxBytes = Math.floor(maxSyncBytes)
    }
    return
  }

  const key = `${METRICS_DAY_PREFIX}${day}`
  const cmds: string[][] = [['SET', METRICS_STARTED_KEY, day, 'NX']]
  for (const [k, v] of entries) {
    cmds.push(['HINCRBY', key, k, String(Math.floor(v))])
  }
  cmds.push(['EXPIRE', key, String(METRICS_TTL_SECONDS)])
  if (typeof maxSyncBytes === 'number' && maxSyncBytes > 0) {
    if (maxSyncBytes > memSyncMaxBytes) {
      memSyncMaxBytes = Math.floor(maxSyncBytes)
      cmds.push(['SET', SYNC_MAX_BYTES_KEY, String(memSyncMaxBytes)])
    }
  }
  await redisPipeline(cmds).catch(() => null)
}

export function getInMemorySyncMaxBytes(): number {
  return memSyncMaxBytes
}

export async function recordActiveVisitor(
  opaqueActorId: string,
  date = new Date()
): Promise<void> {
  if (!opaqueActorId) return
  const day = utcDayKey(date)

  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    const set = memActiveByDay.get(day) ?? new Set<string>()
    set.add(opaqueActorId)
    memActiveByDay.set(day, set)
    return
  }

  const key = `${ACTIVE_HLL_PREFIX}${day}`
  await redisPipeline([
    ['PFADD', key, opaqueActorId],
    ['EXPIRE', key, String(METRICS_TTL_SECONDS)],
  ]).catch(() => null)
}

export async function indexUserAccount(
  username: string,
  createdAtMs: number
): Promise<void> {
  if (!username || !isRedisConfigured()) return
  await redisPipeline([
    ['ZADD', USERS_INDEX_KEY, String(createdAtMs), username],
  ]).catch(() => null)
}

export function getMemTrackingStartedAt(): string | null {
  return memTrackingStartedAt
}

export function getMemMetricsSnapshot(days: string[]): {
  rows: DailyMetricRow[]
  wau: number
  mau: number
} {
  const rows = days.map((day) => {
    const row = buildEmptyDailyRow(day)
    const entry = memMetricsByDay.get(day)
    if (entry) {
      for (const f of METRIC_FIELDS) {
        row[f] = entry[f] ?? 0
      }
    }
    row.dau = memActiveByDay.get(day)?.size ?? 0
    return row
  })

  const wauSet = new Set<string>()
  const mauSet = new Set<string>()
  const last7 = new Set(days.slice(-7))
  const last30 = new Set(days.slice(-30))
  for (const day of days) {
    const set = memActiveByDay.get(day)
    if (!set) continue
    if (last7.has(day)) set.forEach((v) => wauSet.add(v))
    if (last30.has(day)) set.forEach((v) => mauSet.add(v))
  }

  return { rows, wau: wauSet.size, mau: mauSet.size }
}

export function normalizePagePath(rawPath: string): string | null {
  const clean = rawPath.split(/[?#]/)[0]?.trim() ?? ''
  if (!clean.startsWith('/')) return null
  if (
    clean.startsWith('/admin') ||
    clean.startsWith('/api') ||
    clean.startsWith('/_next') ||
    /\.(png|jpe?g|webp|svg|ico|css|js|map|xml|txt|json)$/i.test(clean)
  ) {
    return null
  }
  return clean.length > 120 ? clean.slice(0, 120) : clean
}

export async function recordPageview(rawPath: string, date = new Date()): Promise<void> {
  const path = normalizePagePath(rawPath)
  if (!path) return
  const day = utcDayKey(date)

  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    const entry = memMetricsByDay.get(day) ?? {}
    entry.pageviews = (entry.pageviews ?? 0) + 1
    memMetricsByDay.set(day, entry)

    const pages = memPagesByDay.get(day) ?? new Map<string, number>()
    pages.set(path, (pages.get(path) ?? 0) + 1)
    memPagesByDay.set(day, pages)
    return
  }

  const metricKey = `${METRICS_DAY_PREFIX}${day}`
  const pagesKey = `${PAGES_DAY_PREFIX}${day}`
  await redisPipeline([
    ['SET', METRICS_STARTED_KEY, day, 'NX'],
    ['HINCRBY', metricKey, 'pageviews', '1'],
    ['EXPIRE', metricKey, String(METRICS_TTL_SECONDS)],
    ['ZINCRBY', pagesKey, '1', path],
    ['EXPIRE', pagesKey, String(PAGES_TTL_SECONDS)],
  ]).catch(() => null)
}

export async function getTopPages(
  days: string[],
  limit = 10
): Promise<Array<{ path: string; views: number }>> {
  const windowDays = days.slice(-14)
  if (windowDays.length === 0) return []

  const totals = new Map<string, number>()

  if (!isRedisConfigured()) {
    for (const day of windowDays) {
      const pages = memPagesByDay.get(day)
      if (!pages) continue
      for (const [p, count] of pages.entries()) {
        totals.set(p, (totals.get(p) ?? 0) + count)
      }
    }
  } else {
    const cmds = windowDays.map((d) => [
      'ZRANGE',
      `${PAGES_DAY_PREFIX}${d}`,
      '0',
      '14',
      'REV',
      'WITHSCORES',
    ])
    const res = await redisPipeline(cmds).catch(() => [])
    for (const item of res) {
      const arr = Array.isArray(item?.result) ? (item.result as unknown[]) : []
      for (let i = 0; i + 1 < arr.length; i += 2) {
        const p = String(arr[i] ?? '')
        const score = Number(arr[i + 1] ?? 0)
        if (p && Number.isFinite(score) && score > 0) {
          totals.set(p, (totals.get(p) ?? 0) + score)
        }
      }
    }
  }

  return Array.from(totals.entries())
    .map(([path, views]) => ({ path, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, limit)
}

export async function recordLiveVisit(
  visitorToken: string,
  rawPath: string,
  date = new Date()
): Promise<void> {
  const cleanToken = visitorToken.trim().slice(0, 64)
  if (!cleanToken) return
  const path = normalizePagePath(rawPath)
  const day = utcDayKey(date)
  const nowMs = date.getTime()
  const cutoffMs = nowMs - LIVE_WINDOW_MS

  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    memLiveVisitors.set(cleanToken, nowMs)
    for (const [k, ts] of memLiveVisitors.entries()) {
      if (ts < cutoffMs) memLiveVisitors.delete(k)
    }
    memTotalVisitors.add(cleanToken)
    const activeSet = memActiveByDay.get(day) ?? new Set<string>()
    activeSet.add(cleanToken)
    memActiveByDay.set(day, activeSet)
    if (path) {
      const entry = memMetricsByDay.get(day) ?? {}
      entry.pageviews = (entry.pageviews ?? 0) + 1
      memMetricsByDay.set(day, entry)
      const pages = memPagesByDay.get(day) ?? new Map<string, number>()
      pages.set(path, (pages.get(path) ?? 0) + 1)
      memPagesByDay.set(day, pages)
    }
    return
  }

  const metricKey = `${METRICS_DAY_PREFIX}${day}`
  const activeKey = `${ACTIVE_HLL_PREFIX}${day}`
  const cmds: string[][] = [
    ['SET', METRICS_STARTED_KEY, day, 'NX'],
    ['ZADD', LIVE_VISITORS_KEY, String(nowMs), cleanToken],
    ['ZREMRANGEBYSCORE', LIVE_VISITORS_KEY, '-inf', String(cutoffMs)],
    ['EXPIRE', LIVE_VISITORS_KEY, '600'],
    ['PFADD', TOTAL_VISITORS_HLL_KEY, cleanToken],
    ['PFADD', activeKey, cleanToken],
    ['EXPIRE', activeKey, String(METRICS_TTL_SECONDS)],
  ]
  if (path) {
    const pagesKey = `${PAGES_DAY_PREFIX}${day}`
    cmds.push(
      ['HINCRBY', metricKey, 'pageviews', '1'],
      ['EXPIRE', metricKey, String(METRICS_TTL_SECONDS)],
      ['ZINCRBY', pagesKey, '1', path],
      ['EXPIRE', pagesKey, String(PAGES_TTL_SECONDS)]
    )
  }
  await redisPipeline(cmds).catch(() => null)
}

export function getMemVisitorCounts(now = new Date()): { liveNow: number; totalVisitors: number } {
  const cutoffMs = now.getTime() - LIVE_WINDOW_MS
  for (const [k, ts] of memLiveVisitors.entries()) {
    if (ts < cutoffMs) memLiveVisitors.delete(k)
  }
  return {
    liveNow: memLiveVisitors.size,
    totalVisitors: memTotalVisitors.size,
  }
}

export function __resetAdminMetricsForTests(): void {
  memMetricsByDay.clear()
  memActiveByDay.clear()
  memPagesByDay.clear()
  memLiveVisitors.clear()
  memTotalVisitors.clear()
  memTrackingStartedAt = null
}
