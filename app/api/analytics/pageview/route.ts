import { NextRequest, NextResponse } from 'next/server'
import { recordLiveVisit, recordPageview } from '@/lib/server/admin-metrics'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'

export const dynamic = 'force-dynamic'

const BOT_UA_RE =
  /\b(bot|crawl|spider|slurp|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|headlesschrome|lighthouse|pingdom|uptimerobot|facebookexternalhit|whatsapp|bytespider|gptbot|claudebot|semrush|ahrefs|mj12bot|dotbot|yandex|bingpreview)\b/i

export async function POST(req: NextRequest) {
  try {
    const fetchSite = req.headers.get('sec-fetch-site')
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
      return new NextResponse(null, { status: 204 })
    }

    // Reject cross-origin and automated bot beacons before touching Redis (0 commands)
    const origin = req.headers.get('origin')?.trim()
    const host = (req.headers.get('x-forwarded-host') || req.headers.get('host'))?.trim()
    if (origin && host) {
      try {
        if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) {
          return new NextResponse(null, { status: 204 })
        }
      } catch {
        return new NextResponse(null, { status: 204 })
      }
    }

    const ua = req.headers.get('user-agent')?.trim() ?? ''
    if (ua && BOT_UA_RE.test(ua)) {
      return new NextResponse(null, { status: 204 })
    }

    const ip = getClientIp(req)
    if (await checkRateLimit('pageview', ip, 120, 60)) {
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
    const path = typeof body?.path === 'string' ? body.path : ''
    const vid = typeof body?.vid === 'string' ? body.vid : ''
    if (vid) {
      const isHeartbeat = body?.isHeartbeat === true
      await recordLiveVisit(vid, path, new Date(), {
        touchLive: isHeartbeat ? true : body?.touchLive !== false,
        trackTotal: isHeartbeat ? false : body?.isNewVisitor !== false,
        trackDailyActive: isHeartbeat ? false : body?.isNewDay !== false,
        trackPageview: !isHeartbeat,
      })
    } else if (path) {
      await recordPageview(path)
    }
  } catch {
    // Non-blocking analytics — never break user navigation
  }
  return new NextResponse(null, { status: 204 })
}
