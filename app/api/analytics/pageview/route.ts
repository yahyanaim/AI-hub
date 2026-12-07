import { NextRequest, NextResponse } from 'next/server'
import { recordLiveVisit, recordPageview } from '@/lib/server/admin-metrics'
import { getClientIp } from '@/lib/server/visitor'

export const dynamic = 'force-dynamic'

const BOT_UA_RE =
  /\b(bot|crawl|spider|slurp|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|headlesschrome|lighthouse|pingdom|uptimerobot|facebookexternalhit|whatsapp|bytespider|gptbot|claudebot|semrush|ahrefs|mj12bot|dotbot|yandex|bingpreview)\b/i

const SAFE_PATH_RE = /^\/[A-Za-z0-9/_\-.]{0,180}$/
const SAFE_VID_RE = /^[A-Za-z0-9_-]{8,64}$/

// Zero-Redis in-memory rate limiter for non-critical analytics beacons
// (saves 1 Upstash Lua EVAL command on every single pageview).
const memPageviewRl = new Map<string, { count: number; resetAt: number }>()
function isPageviewRateLimited(ip: string): boolean {
  const now = Date.now()
  if (memPageviewRl.size > 2000) {
    for (const [k, v] of memPageviewRl) {
      if (v.resetAt <= now) memPageviewRl.delete(k)
    }
    if (memPageviewRl.size > 2000) memPageviewRl.clear()
  }
  const entry = memPageviewRl.get(ip)
  if (!entry || entry.resetAt <= now) {
    memPageviewRl.set(ip, { count: 1, resetAt: now + 60_000 })
    return false
  }
  entry.count += 1
  return entry.count > 45
}

function matchesHostHeader(urlStr: string | null | undefined, expectedHost: string): boolean {
  if (!urlStr) return false
  try {
    return new URL(urlStr).host.toLowerCase() === expectedHost.toLowerCase()
  } catch {
    return false
  }
}

export async function POST(req: NextRequest) {
  try {
    // Reject requests larger than 2 KB before JSON parsing
    const contentLen = Number.parseInt(req.headers.get('content-length') || '0', 10)
    if (Number.isFinite(contentLen) && contentLen > 2048) {
      return new NextResponse(null, { status: 204 })
    }

    // Require explicit same-origin browser provenance before touching Redis (0 commands)
    const host = (req.headers.get('x-forwarded-host') || req.headers.get('host'))?.trim()
    if (!host) {
      return new NextResponse(null, { status: 204 })
    }

    const fetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase()
    const origin = req.headers.get('origin')?.trim()
    const referer = req.headers.get('referer')?.trim()

    if (fetchSite && fetchSite !== 'same-origin') {
      return new NextResponse(null, { status: 204 })
    }

    const hasValidOrigin = origin ? matchesHostHeader(origin, host) : false
    const hasValidReferer = referer ? matchesHostHeader(referer, host) : false
    if (origin && !hasValidOrigin) {
      return new NextResponse(null, { status: 204 })
    }
    if (!hasValidOrigin && !hasValidReferer) {
      return new NextResponse(null, { status: 204 })
    }

    const ua = req.headers.get('user-agent')?.trim() ?? ''
    if (!ua || BOT_UA_RE.test(ua)) {
      return new NextResponse(null, { status: 204 })
    }

    const ip = getClientIp(req)
    if (isPageviewRateLimited(ip)) {
      return new NextResponse(null, { status: 204 })
    }

    const body = (await req.json().catch(() => null)) as {
      path?: unknown
      vid?: unknown
      isNewVisitor?: unknown
      isNewDay?: unknown
      touchLive?: unknown
      isHeartbeat?: unknown
    } | null
    const rawPath = typeof body?.path === 'string' ? body.path.trim() : ''
    const rawVid = typeof body?.vid === 'string' ? body.vid.trim() : ''
    const path = SAFE_PATH_RE.test(rawPath) ? rawPath : ''
    const vid = SAFE_VID_RE.test(rawVid) ? rawVid : ''

    if (!path && !vid) {
      return new NextResponse(null, { status: 204 })
    }

    if (vid) {
      const isHeartbeat = body?.isHeartbeat === true
      await recordLiveVisit(vid, path || '/', new Date(), {
        touchLive: isHeartbeat ? true : body?.touchLive !== false,
        trackTotal: isHeartbeat ? false : body?.isNewVisitor !== false,
        trackDailyActive: isHeartbeat ? false : body?.isNewDay !== false,
        trackPageview: !isHeartbeat && Boolean(path),
      })
    } else if (path) {
      await recordPageview(path)
    }
  } catch {
    // Non-blocking analytics — never break user navigation
  }
  return new NextResponse(null, { status: 204 })
}
