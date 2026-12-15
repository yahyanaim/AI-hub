import 'server-only'
import { isRedisConfigured, redisCommandResult, redisPipeline } from '@/lib/server/redis'
import { KITS } from '@/lib/kits/catalog'

const VALID_KIT_SLUGS = new Set(KITS.map((k) => k.slug))
const ALLOWED_EXACT_PATHS = new Set([
  '/',
  '/tools',
  '/dev-tools',
  '/edittools',
  '/kits',
  '/courses',
  '/offers',
  '/chat',
  '/find-by-goal',
  '/search',
  '/submit',
  '/support',
  '/about',
  '/privacy',
  '/terms',
  '/my-mentoring',
  '/guides',
])
const ALLOWED_PREFIX_RE =
  /^\/(tools|dev-tools|edittools|kits|courses|offers|mentoring|profile|guides|categories)(\/[A-Za-z0-9_-]{1,80}){1,2}$/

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
  | 'portfolio_paid_ok'
  | 'cv_pack_paid_ok'
  | 'promo_redeemed'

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
  'portfolio_paid_ok',
  'cv_pack_paid_ok',
  'promo_redeemed',
]

export const LIFETIME_METRICS_KEY = 'aihunt:metrics:lifetime'
export const ADMIN_AUDIT_KEY = 'aihunt:admin:audit'

export const SYNC_MAX_BYTES_KEY = 'aihunt:metrics:sync_max_bytes'

export const METRICS_STARTED_KEY = 'aihunt:metrics:started_at'
export const METRICS_DAY_PREFIX = 'aihunt:metrics:d:'
export const ACTIVE_HLL_PREFIX = 'aihunt:metrics:active:d:'
export const PAGES_DAY_PREFIX = 'aihunt:metrics:pages:d:'
export const USAGE_DAY_PREFIX = 'aihunt:usage:d:'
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
const memLifetimeMetrics = new Map<string, number>()
let memAdminAudit: AdminAuditEntry[] = []
const memActiveByDay = new Map<string, Set<string>>()
const memPagesByDay = new Map<string, Map<string, number>>()
const memUsageByDay = new Map<string, Map<string, number>>()
const memLiveVisitors = new Map<string, number>()
const memTotalVisitors = new Set<string>()
let memTrackingStartedAt: string | null = null
let memSyncMaxBytes = 0
let memStartedDaySent = false
const memExpiredKeys = new Set<string>()
let memLiveExpireAtMs = 0

function pushOnceStartedAndExpire(cmds: string[][], day: string, key: string, ttlSeconds: number) {
  if (!memStartedDaySent) {
    memStartedDaySent = true
    cmds.push(['SET', METRICS_STARTED_KEY, day, 'NX'])
  }
  if (!memExpiredKeys.has(key)) {
    if (memExpiredKeys.size > 200) memExpiredKeys.clear()
    memExpiredKeys.add(key)
    cmds.push(['EXPIRE', key, String(ttlSeconds)])
  }
}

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
    portfolio_paid_ok: 0,
    cv_pack_paid_ok: 0,
    promo_redeemed: 0,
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
  const cmds: string[][] = [['HINCRBY', key, field, String(amount)]]
  pushOnceStartedAndExpire(cmds, day, key, METRICS_TTL_SECONDS)
  await redisPipeline(cmds).catch(() => null)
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
  const cmds: string[][] = []
  for (const [k, v] of entries) {
    cmds.push(['HINCRBY', key, k, String(Math.floor(v))])
  }
  pushOnceStartedAndExpire(cmds, day, key, METRICS_TTL_SECONDS)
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
  const cmds: string[][] = [['PFADD', key, opaqueActorId]]
  if (!memExpiredKeys.has(key)) {
    if (memExpiredKeys.size > 200) memExpiredKeys.clear()
    memExpiredKeys.add(key)
    cmds.push(['EXPIRE', key, String(METRICS_TTL_SECONDS)])
  }
  await redisPipeline(cmds).catch(() => null)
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
  const clean = (rawPath.split(/[?#]/)[0]?.trim() ?? '').replace(/\/+$/, '') || '/'
  if (!clean.startsWith('/')) return null
  if (clean.length > 120) return null
  if (
    clean.startsWith('/admin') ||
    clean.startsWith('/api') ||
    clean.startsWith('/_next') ||
    /\.(png|jpe?g|webp|svg|ico|css|js|map|xml|txt|json)$/i.test(clean)
  ) {
    return null
  }
  if (ALLOWED_EXACT_PATHS.has(clean)) return clean
  if (ALLOWED_PREFIX_RE.test(clean)) return clean
  return null
}

export function extractCatalogUsage(path: string): { kind: 'kits' | 'tools'; slug: string } | null {
  const parts = path.split('/').filter(Boolean)
  if (parts[0] === 'kits' && parts.length === 3) {
    const slug = parts[2]!
    return VALID_KIT_SLUGS.has(slug) ? { kind: 'kits', slug } : null
  }
  if (parts[0] === 'tools' && parts.length === 3) return { kind: 'tools', slug: `ai:${parts[2]}` }
  if (parts[0] === 'dev-tools' && parts.length === 3) return { kind: 'tools', slug: `dev:${parts[2]}` }
  if (parts[0] === 'edittools' && parts.length === 2) return { kind: 'tools', slug: `edit:${parts[1]}` }
  if (parts[0] === 'courses' && parts.length === 3) return { kind: 'tools', slug: `course:${parts[2]}` }
  if (parts[0] === 'offers' && parts.length === 3) return { kind: 'tools', slug: `offer:${parts[2]}` }
  return null
}

function recordMemUsage(day: string, kind: 'kits' | 'tools', slug: string) {
  const bucketKey = `${day}:${kind}`
  const map = memUsageByDay.get(bucketKey) ?? new Map<string, number>()
  map.set(slug, (map.get(slug) ?? 0) + 1)
  memUsageByDay.set(bucketKey, map)
}

function pushRedisUsageCmds(cmds: string[][], day: string, path: string) {
  const usage = extractCatalogUsage(path)
  if (!usage) return
  const usageKey = `${USAGE_DAY_PREFIX}${day}:${usage.kind}`
  cmds.push(['HINCRBY', usageKey, usage.slug, '1'])
  if (!memExpiredKeys.has(usageKey)) {
    if (memExpiredKeys.size > 200) memExpiredKeys.clear()
    memExpiredKeys.add(usageKey)
    cmds.push(['EXPIRE', usageKey, String(PAGES_TTL_SECONDS)])
  }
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

    const usage = extractCatalogUsage(path)
    if (usage) recordMemUsage(day, usage.kind, usage.slug)
    return
  }

  const metricKey = `${METRICS_DAY_PREFIX}${day}`
  const pagesKey = `${PAGES_DAY_PREFIX}${day}`
  const cmds: string[][] = [
    ['HINCRBY', metricKey, 'pageviews', '1'],
    ['ZINCRBY', pagesKey, '1', path],
  ]
  pushOnceStartedAndExpire(cmds, day, metricKey, METRICS_TTL_SECONDS)
  if (!memExpiredKeys.has(pagesKey)) {
    memExpiredKeys.add(pagesKey)
    cmds.push(['EXPIRE', pagesKey, String(PAGES_TTL_SECONDS)])
  }
  pushRedisUsageCmds(cmds, day, path)
  await redisPipeline(cmds).catch(() => null)
}

export type ToolUsageSummary = {
  topKits: Array<{ slug: string; uses: number }>
  topTools: Array<{ slug: string; uses: number }>
  distinctKitsUsed: number
  distinctToolsUsed: number
  totalKitUses: number
  totalToolViews: number
}

function parseHgetallPairs(raw: unknown): Array<[string, number]> {
  const out: Array<[string, number]> = []
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const k = String(raw[i] ?? '')
      const v = Number(raw[i + 1] ?? 0)
      if (k && Number.isFinite(v) && v > 0) out.push([k, v])
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
      const v = Number(val ?? 0)
      if (k && Number.isFinite(v) && v > 0) out.push([k, v])
    }
  }
  return out
}

export async function getToolUsageSummary(days: string[], limit = 10): Promise<ToolUsageSummary> {
  const windowDays = days.slice(-14)
  const kitTotals = new Map<string, number>()
  const toolTotals = new Map<string, number>()

  if (!isRedisConfigured()) {
    for (const day of windowDays) {
      const kits = memUsageByDay.get(`${day}:kits`)
      if (kits) kits.forEach((v, k) => kitTotals.set(k, (kitTotals.get(k) ?? 0) + v))
      const tools = memUsageByDay.get(`${day}:tools`)
      if (tools) tools.forEach((v, k) => toolTotals.set(k, (toolTotals.get(k) ?? 0) + v))
    }
  } else if (windowDays.length > 0) {
    const cmds: string[][] = [
      ...windowDays.map((d) => ['HGETALL', `${USAGE_DAY_PREFIX}${d}:kits`]),
      ...windowDays.map((d) => ['HGETALL', `${USAGE_DAY_PREFIX}${d}:tools`]),
    ]
    const res = await redisPipeline(cmds).catch(() => [])
    const n = windowDays.length
    for (let i = 0; i < n; i++) {
      for (const [slug, count] of parseHgetallPairs(res[i]?.result)) {
        kitTotals.set(slug, (kitTotals.get(slug) ?? 0) + count)
      }
      for (const [slug, count] of parseHgetallPairs(res[n + i]?.result)) {
        toolTotals.set(slug, (toolTotals.get(slug) ?? 0) + count)
      }
    }
  }

  let totalKitUses = 0
  kitTotals.forEach((v) => { totalKitUses += v })
  let totalToolViews = 0
  toolTotals.forEach((v) => { totalToolViews += v })

  return {
    topKits: Array.from(kitTotals.entries())
      .map(([slug, uses]) => ({ slug, uses }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, limit),
    topTools: Array.from(toolTotals.entries())
      .map(([slug, uses]) => ({ slug, uses }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, limit),
    distinctKitsUsed: kitTotals.size,
    distinctToolsUsed: toolTotals.size,
    totalKitUses,
    totalToolViews,
  }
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

export type LiveVisitOptions = {
  touchLive?: boolean
  trackTotal?: boolean
  trackDailyActive?: boolean
  trackPageview?: boolean
}

export async function recordAdminMetricWithActiveVisitor(
  field: AdminMetricField,
  opaqueActorId: string,
  amount = 1,
  date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    if (opaqueActorId) await recordActiveVisitor(opaqueActorId, date)
    return
  }
  const day = utcDayKey(date)
  if (!isRedisConfigured()) {
    await recordAdminMetric(field, amount, date)
    if (opaqueActorId) await recordActiveVisitor(opaqueActorId, date)
    return
  }

  const metricKey = `${METRICS_DAY_PREFIX}${day}`
  const cmds: string[][] = [['HINCRBY', metricKey, field, String(Math.floor(amount))]]
  pushOnceStartedAndExpire(cmds, day, metricKey, METRICS_TTL_SECONDS)
  if (opaqueActorId) {
    const activeKey = `${ACTIVE_HLL_PREFIX}${day}`
    cmds.push(['PFADD', activeKey, opaqueActorId])
    if (!memExpiredKeys.has(activeKey)) {
      if (memExpiredKeys.size > 200) memExpiredKeys.clear()
      memExpiredKeys.add(activeKey)
      cmds.push(['EXPIRE', activeKey, String(METRICS_TTL_SECONDS)])
    }
  }
  await redisPipeline(cmds).catch(() => null)
}

export async function recordLiveVisit(
  visitorToken: string,
  rawPath: string,
  date = new Date(),
  options: LiveVisitOptions = {}
): Promise<void> {
  const cleanToken = visitorToken.trim().slice(0, 64)
  if (!cleanToken) return
  const touchLive = options.touchLive !== false
  const trackTotal = options.trackTotal !== false
  const trackDailyActive = options.trackDailyActive !== false
  const trackPageview = options.trackPageview !== false
  const path = trackPageview ? normalizePagePath(rawPath) : null
  const day = utcDayKey(date)
  const nowMs = date.getTime()
  const cutoffMs = nowMs - LIVE_WINDOW_MS

  if (!isRedisConfigured()) {
    if (!memTrackingStartedAt) memTrackingStartedAt = day
    if (touchLive) {
      memLiveVisitors.set(cleanToken, nowMs)
      for (const [k, ts] of memLiveVisitors.entries()) {
        if (ts < cutoffMs) memLiveVisitors.delete(k)
      }
    }
    if (trackTotal) memTotalVisitors.add(cleanToken)
    if (trackDailyActive) {
      const activeSet = memActiveByDay.get(day) ?? new Set<string>()
      activeSet.add(cleanToken)
      memActiveByDay.set(day, activeSet)
    }
    if (path) {
      const entry = memMetricsByDay.get(day) ?? {}
      entry.pageviews = (entry.pageviews ?? 0) + 1
      memMetricsByDay.set(day, entry)
      const pages = memPagesByDay.get(day) ?? new Map<string, number>()
      pages.set(path, (pages.get(path) ?? 0) + 1)
      memPagesByDay.set(day, pages)
      const usage = extractCatalogUsage(path)
      if (usage) recordMemUsage(day, usage.kind, usage.slug)
    }
    return
  }

  const metricKey = `${METRICS_DAY_PREFIX}${day}`
  const activeKey = `${ACTIVE_HLL_PREFIX}${day}`
  const cmds: string[][] = []
  if (touchLive) {
    cmds.push(['ZADD', LIVE_VISITORS_KEY, String(nowMs), cleanToken])
    if (nowMs > memLiveExpireAtMs) {
      memLiveExpireAtMs = nowMs + 120_000
      cmds.push(['EXPIRE', LIVE_VISITORS_KEY, '600'])
    }
  }
  if (trackTotal) {
    cmds.push(['PFADD', TOTAL_VISITORS_HLL_KEY, cleanToken])
  }
  if (trackDailyActive) {
    cmds.push(['PFADD', activeKey, cleanToken])
    if (!memExpiredKeys.has(activeKey)) {
      if (memExpiredKeys.size > 200) memExpiredKeys.clear()
      memExpiredKeys.add(activeKey)
      cmds.push(['EXPIRE', activeKey, String(METRICS_TTL_SECONDS)])
    }
  }
  if (path) {
    const pagesKey = `${PAGES_DAY_PREFIX}${day}`
    cmds.push(
      ['HINCRBY', metricKey, 'pageviews', '1'],
      ['ZINCRBY', pagesKey, '1', path]
    )
    pushOnceStartedAndExpire(cmds, day, metricKey, METRICS_TTL_SECONDS)
    if (!memExpiredKeys.has(pagesKey)) {
      if (memExpiredKeys.size > 200) memExpiredKeys.clear()
      memExpiredKeys.add(pagesKey)
      cmds.push(['EXPIRE', pagesKey, String(PAGES_TTL_SECONDS)])
    }
    pushRedisUsageCmds(cmds, day, path)
  }
  if (cmds.length === 0) return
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

export type AdminAuditEntry = {
  id: string
  at: string
  action: string
  target?: string
  details?: string
}

export async function incrementLifetimeMetric(field: AdminMetricField, amount = 1): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) return
  if (!isRedisConfigured()) {
    memLifetimeMetrics.set(field, (memLifetimeMetrics.get(field) ?? 0) + Math.floor(amount))
    return
  }
  await redisCommandResult(['HINCRBY', LIFETIME_METRICS_KEY, field, String(Math.floor(amount))]).catch(() => null)
}

export async function getLifetimeMetrics(): Promise<Record<string, number>> {
  if (!isRedisConfigured()) {
    const out: Record<string, number> = {}
    for (const [k, v] of memLifetimeMetrics.entries()) out[k] = v
    return out
  }
  const res = await redisCommandResult<unknown>(['HGETALL', LIFETIME_METRICS_KEY])
  const out: Record<string, number> = {}
  const raw = res.ok ? res.result : null
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length - 1; i += 2) {
      const k = String(raw[i])
      const v = Number.parseInt(String(raw[i + 1] ?? '0'), 10)
      if (k && Number.isFinite(v)) out[k] = v
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
      const v = Number.parseInt(String(val ?? '0'), 10)
      if (Number.isFinite(v)) out[k] = v
    }
  }
  return out
}

export async function recordAdminAudit(
  action: string,
  target?: string,
  details?: string
): Promise<void> {
  const entry: AdminAuditEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    action: action.slice(0, 64),
    ...(target ? { target: target.slice(0, 64) } : {}),
    ...(details ? { details: details.slice(0, 140) } : {}),
  }
  if (!isRedisConfigured()) {
    memAdminAudit = [entry, ...memAdminAudit].slice(0, 200)
    return
  }
  await redisPipeline([
    ['LPUSH', ADMIN_AUDIT_KEY, JSON.stringify(entry)],
    ['LTRIM', ADMIN_AUDIT_KEY, '0', '199'],
  ]).catch(() => null)
}

export async function listAdminAuditLogs(limit = 25): Promise<AdminAuditEntry[]> {
  const cap = Math.max(1, Math.min(100, Math.floor(limit)))
  if (!isRedisConfigured()) {
    return memAdminAudit.slice(0, cap)
  }
  const res = await redisCommandResult<string[]>(['LRANGE', ADMIN_AUDIT_KEY, '0', String(cap - 1)])
  if (!res.ok || !Array.isArray(res.result)) return []
  const out: AdminAuditEntry[] = []
  for (const raw of res.result) {
    try {
      const parsed = JSON.parse(raw) as Partial<AdminAuditEntry>
      if (parsed && typeof parsed.action === 'string' && typeof parsed.at === 'string') {
        out.push({
          id: typeof parsed.id === 'string' ? parsed.id : parsed.at,
          at: parsed.at,
          action: parsed.action,
          ...(typeof parsed.target === 'string' ? { target: parsed.target } : {}),
          ...(typeof parsed.details === 'string' ? { details: parsed.details } : {}),
        })
      }
    } catch {}
  }
  return out
}

export function __resetAdminMetricsForTests(): void {
  memMetricsByDay.clear()
  memLifetimeMetrics.clear()
  memAdminAudit = []
  memActiveByDay.clear()
  memPagesByDay.clear()
  memLiveVisitors.clear()
  memTotalVisitors.clear()
  memTrackingStartedAt = null
  memStartedDaySent = false
  memExpiredKeys.clear()
  memLiveExpireAtMs = 0
}
