import 'server-only'
import { SignJWT, importPKCS8 } from 'jose'
import { isRedisConfigured, redisPipeline } from '@/lib/server/redis'

const GSC_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GSC_CACHE_TTL_SEC = 120 // 2 minutes max so fresh hourly GSC data stays current

export type GscQueryRow = {
  query: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type GscPageRow = {
  path: string
  url: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type GscDeviceRow = {
  device: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type GscCountryRow = {
  country: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type GscDailyRow = {
  date: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type GscDashboardPayload = {
  configured: boolean
  siteUrl: string
  serviceAccountEmail?: string
  range: {
    startDate: string
    endDate: string
    days: number
  }
  fetchedAt: string
  cached?: boolean
  error?: string
  summary: {
    clicks: number
    impressions: number
    ctr: number
    position: number
  }
  daily: GscDailyRow[]
  topQueries: GscQueryRow[]
  topPages: GscPageRow[]
  devices: GscDeviceRow[]
  countries: GscCountryRow[]
}

type ServiceAccountCreds = {
  clientEmail: string
  privateKey: string
}

type GscApiRow = {
  keys?: string[]
  clicks?: number
  impressions?: number
  ctr?: number
  position?: number
}

type GscApiResponse = {
  rows?: GscApiRow[]
  error?: { code?: number; message?: string }
}

let cachedToken: { token: string; expiresAtMs: number; clientEmail: string } | null = null
const memGscCache = new Map<string, { payload: GscDashboardPayload; expiresAtMs: number }>()

function resolveSiteUrl(): string {
  const explicit = process.env.GSC_SITE_URL?.trim()
  if (explicit) {
    if (!explicit.startsWith('sc-domain:') && /^https?:\/\/[^/]+$/i.test(explicit)) {
      return `${explicit}/`
    }
    return explicit
  }
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (site) return site.endsWith('/') ? site : `${site}/`
  return 'https://www.aihubtools.ma/'
}

function readServiceAccountCreds(): ServiceAccountCreds | null {
  let rawJson = process.env.GSC_SERVICE_ACCOUNT_JSON?.trim()
  if (rawJson) {
    if ((rawJson.startsWith('"') && rawJson.endsWith('"')) || (rawJson.startsWith("'") && rawJson.endsWith("'"))) {
      rawJson = rawJson.slice(1, -1).trim()
    }
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8')
      const parsed = JSON.parse(decoded) as { client_email?: string; private_key?: string }
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
        }
      }
    } catch {
      // Fall through to individual env vars
    }
  }

  const clientEmail = process.env.GSC_CLIENT_EMAIL?.trim()
  const privateKeyRaw = process.env.GSC_PRIVATE_KEY?.trim()
  if (clientEmail && privateKeyRaw) {
    return {
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    }
  }

  return null
}

async function getGoogleAccessToken(creds: ServiceAccountCreds): Promise<string> {
  const nowMs = Date.now()
  if (
    cachedToken &&
    cachedToken.clientEmail === creds.clientEmail &&
    cachedToken.expiresAtMs - 60_000 > nowMs
  ) {
    return cachedToken.token
  }

  const key = await importPKCS8(creds.privateKey, 'RS256')
  const nowSec = Math.floor(nowMs / 1000)

  const assertion = await new SignJWT({ scope: GSC_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(creds.clientEmail)
    .setSubject(creds.clientEmail)
    .setAudience(GOOGLE_TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(key)

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  })

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })

  const json = (await res.json()) as {
    access_token?: string
    expires_in?: number
    error?: string
    error_description?: string
  }

  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `Google OAuth error (${res.status})`)
  }

  cachedToken = {
    token: json.access_token,
    expiresAtMs: nowMs + (json.expires_in ?? 3600) * 1000,
    clientEmail: creds.clientEmail,
  }

  return json.access_token
}

function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function resolveGscDates(opts?: {
  range?: string | null
  from?: string | null
  to?: string | null
}): { startDate: string; endDate: string; days: number } {
  const isoRe = /^\d{4}-\d{2}-\d{2}$/
  if (opts?.range === 'custom' && opts.from && opts.to && isoRe.test(opts.from) && isoRe.test(opts.to)) {
    const startMs = Date.parse(`${opts.from}T00:00:00Z`)
    const endMs = Date.parse(`${opts.to}T00:00:00Z`)
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      const days = Math.min(365, Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1))
      return { startDate: opts.from, endDate: opts.to, days }
    }
  }

  // GSC has a ~2-day data lag, so 'today' maps to last 7d to always show useful data
  const days =
    opts?.range === '7d' || opts?.range === 'today'
      ? 7
      : opts?.range === '90d'
        ? 90
        : 30

  const end = new Date()
  const start = new Date(end.getTime() - (days - 1) * 86_400_000)
  return {
    startDate: formatUtcDate(start),
    endDate: formatUtcDate(end),
    days,
  }
}

async function querySearchAnalytics(
  accessToken: string,
  siteUrl: string,
  body: Record<string, unknown>
): Promise<GscApiRow[]> {
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
    siteUrl
  )}/searchAnalytics/query`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })

  const json = (await res.json()) as GscApiResponse
  if (!res.ok || json.error) {
    throw new Error(json.error?.message || `Search Console API error (${res.status})`)
  }
  return json.rows ?? []
}

function toPath(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    return u.pathname + (u.search || '')
  } catch {
    return rawUrl
  }
}

export async function getGscDashboardData(opts?: {
  range?: string | null
  from?: string | null
  to?: string | null
  forceRefresh?: boolean
}): Promise<GscDashboardPayload> {
  const siteUrl = resolveSiteUrl()
  const { startDate, endDate, days } = resolveGscDates(opts)
  const creds = readServiceAccountCreds()

  if (!creds) {
    return {
      configured: false,
      siteUrl,
      range: { startDate, endDate, days },
      fetchedAt: new Date().toISOString(),
      summary: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
      daily: [],
      topQueries: [],
      topPages: [],
      devices: [],
      countries: [],
    }
  }

  const cacheKey = `aihunt:gsc:v2:${siteUrl}:${startDate}:${endDate}`

  if (!opts?.forceRefresh) {
    const memHit = memGscCache.get(cacheKey)
    if (memHit && memHit.expiresAtMs > Date.now()) {
      return { ...memHit.payload, cached: true }
    }

    if (isRedisConfigured()) {
      try {
        const res = await redisPipeline([['GET', cacheKey]])
        const raw = res?.[0]?.result
        if (typeof raw === 'string' && raw.length > 0) {
          const parsed = JSON.parse(raw) as GscDashboardPayload
          const fetchedMs = Date.parse(parsed.fetchedAt || '')
          const expiresAtMs = Number.isFinite(fetchedMs)
            ? fetchedMs + GSC_CACHE_TTL_SEC * 1000
            : Date.now() + 30_000
          if (expiresAtMs > Date.now()) {
            memGscCache.set(cacheKey, {
              payload: parsed,
              expiresAtMs,
            })
            return { ...parsed, cached: true }
          }
        }
      } catch {
        // Ignore cache read failures
      }
    }
  }

  try {
    const accessToken = await getGoogleAccessToken(creds)
    const baseQuery = {
      startDate,
      endDate,
      dataState: 'all',
    }

    const [summaryRows, dailyRows, queryRows, pageRows, deviceRows, countryRows] = await Promise.all([
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
      }),
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
        dimensions: ['date'],
        rowLimit: 400,
      }),
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
        dimensions: ['query'],
        rowLimit: 25,
      }),
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
        dimensions: ['page'],
        rowLimit: 25,
      }),
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
        dimensions: ['device'],
        rowLimit: 10,
      }),
      querySearchAnalytics(accessToken, siteUrl, {
        ...baseQuery,
        dimensions: ['country'],
        rowLimit: 20,
      }),
    ])

    const daily: GscDailyRow[] = dailyRows
      .map((r) => ({
        date: r.keys?.[0] ?? '',
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
        ctr: r.ctr ?? 0,
        position: r.position ?? 0,
      }))
      .filter((r) => r.date)
      .sort((a, b) => a.date.localeCompare(b.date))

    let totalClicks = 0
    let totalImpressions = 0
    let avgCtr = 0
    let avgPosition = 0

    const aggRow = summaryRows[0]
    if (aggRow && (typeof aggRow.clicks === 'number' || typeof aggRow.impressions === 'number')) {
      totalClicks = aggRow.clicks ?? 0
      totalImpressions = aggRow.impressions ?? 0
      avgCtr = typeof aggRow.ctr === 'number' ? aggRow.ctr : totalImpressions > 0 ? totalClicks / totalImpressions : 0
      avgPosition = typeof aggRow.position === 'number' ? aggRow.position : 0
    } else {
      let weightedPosSum = 0
      for (const d of daily) {
        totalClicks += d.clicks
        totalImpressions += d.impressions
        weightedPosSum += d.position * d.impressions
      }
      avgCtr = totalImpressions > 0 ? totalClicks / totalImpressions : 0
      avgPosition = totalImpressions > 0 ? weightedPosSum / totalImpressions : 0
    }

    const payload: GscDashboardPayload = {
      configured: true,
      siteUrl,
      serviceAccountEmail: creds.clientEmail,
      range: { startDate, endDate, days },
      fetchedAt: new Date().toISOString(),
      cached: false,
      summary: {
        clicks: totalClicks,
        impressions: totalImpressions,
        ctr: avgCtr,
        position: avgPosition,
      },
      daily,
      topQueries: queryRows.map((r) => ({
        query: r.keys?.[0] ?? '(unknown)',
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
        ctr: r.ctr ?? 0,
        position: r.position ?? 0,
      })),
      topPages: pageRows.map((r) => {
        const url = r.keys?.[0] ?? ''
        return {
          path: toPath(url),
          url,
          clicks: r.clicks ?? 0,
          impressions: r.impressions ?? 0,
          ctr: r.ctr ?? 0,
          position: r.position ?? 0,
        }
      }),
      devices: deviceRows.map((r) => ({
        device: (r.keys?.[0] ?? 'OTHER').toUpperCase(),
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
        ctr: r.ctr ?? 0,
        position: r.position ?? 0,
      })),
      countries: countryRows.map((r) => ({
        country: (r.keys?.[0] ?? '---').toUpperCase(),
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
        ctr: r.ctr ?? 0,
        position: r.position ?? 0,
      })),
    }

    memGscCache.set(cacheKey, {
      payload,
      expiresAtMs: Date.now() + GSC_CACHE_TTL_SEC * 1000,
    })

    if (isRedisConfigured()) {
      void redisPipeline([
        ['SET', cacheKey, JSON.stringify(payload), 'EX', String(GSC_CACHE_TTL_SEC)],
      ]).catch(() => {})
    }

    return payload
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to query Google Search Console'
    return {
      configured: true,
      siteUrl,
      serviceAccountEmail: creds.clientEmail,
      range: { startDate, endDate, days },
      fetchedAt: new Date().toISOString(),
      error: message,
      summary: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
      daily: [],
      topQueries: [],
      topPages: [],
      devices: [],
      countries: [],
    }
  }
}
