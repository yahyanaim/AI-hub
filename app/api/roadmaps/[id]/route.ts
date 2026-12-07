import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import {
  deleteUserRoadmap,
  getUserRoadmapById,
  patchUserRoadmapSession,
} from '@/lib/server/roadmap-store'
import { SESSION_STATUSES, type SessionStatus } from '@/lib/roadmap/schema'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const roadmap = await getUserRoadmapById(user.username, id)
  if (!roadmap) {
    return NextResponse.json({ error: 'not-found' }, { status: 404, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, roadmap }, { headers: NO_STORE })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('roadmaps_patch', `${ip}:${user.username}`, 60, 60)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE })
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE })
  }

  const statusVal =
    typeof body.status === 'string' && (SESSION_STATUSES as readonly string[]).includes(body.status)
      ? (body.status as SessionStatus)
      : undefined

  const res = await patchUserRoadmapSession(user.username, id, {
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
    status: statusVal,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
    fullRoadmap: body.roadmap,
  })

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, roadmap: res.roadmap }, { headers: NO_STORE })
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('roadmaps_delete', `${ip}:${user.username}`, 30, 60)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE })
  }

  const res = await deleteUserRoadmap(user.username, id)
  if (!res.ok) {
    return NextResponse.json({ error: 'delete-failed' }, { status: 503, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, deleted: res.deleted }, { headers: NO_STORE })
}
