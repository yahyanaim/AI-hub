import { NextRequest, NextResponse } from 'next/server'
import { recordLiveVisit, recordPageview } from '@/lib/server/admin-metrics'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const fetchSite = req.headers.get('sec-fetch-site')
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
      return new NextResponse(null, { status: 204 })
    }

    const ip = getClientIp(req)
    if (await checkRateLimit('pageview', ip, 120, 60)) {
      return new NextResponse(null, { status: 204 })
    }

    const body = (await req.json().catch(() => null)) as { path?: unknown; vid?: unknown } | null
    const path = typeof body?.path === 'string' ? body.path : ''
    const vid = typeof body?.vid === 'string' ? body.vid : ''
    if (vid) {
      await recordLiveVisit(vid, path)
    } else if (path) {
      await recordPageview(path)
    }
  } catch {
    // Non-blocking analytics — never break user navigation
  }
  return new NextResponse(null, { status: 204 })
}
