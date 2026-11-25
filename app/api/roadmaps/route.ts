import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { listUserRoadmaps, upsertUserRoadmap } from '@/lib/server/roadmap-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const roadmaps = await listUserRoadmaps(user.username)
  return NextResponse.json({ ok: true, roadmaps }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('roadmaps_write', `${ip}:${user.username}`, 30, 60)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE })
  }

  const body = await req.json().catch(() => null)
  const rawRoadmap = body && typeof body === 'object' && 'roadmap' in body ? (body as { roadmap: unknown }).roadmap : body

  const res = await upsertUserRoadmap(user.username, rawRoadmap)
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, roadmap: res.roadmap }, { status: 201, headers: NO_STORE })
}
