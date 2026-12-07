import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { getStoredUserEmail } from '@/lib/server/user-auth'
import { getUserRoadmapById } from '@/lib/server/roadmap-store'
import { sendRoadmapCalendarEmail } from '@/lib/server/roadmap-email'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(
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
  if (await checkRateLimit('roadmaps_remind', `${ip}:${user.username}`, 10, 3600)) {
    return NextResponse.json(
      { error: 'Too many reminder emails requested. Please try again later.' },
      { status: 429, headers: NO_STORE }
    )
  }

  const roadmap = await getUserRoadmapById(user.username, id)
  if (!roadmap) {
    return NextResponse.json({ error: 'not-found' }, { status: 404, headers: NO_STORE })
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const reminderMinutes =
    body && typeof body.reminderMinutes === 'number' && Number.isFinite(body.reminderMinutes)
      ? Math.max(5, Math.min(120, Math.round(body.reminderMinutes)))
      : 15

  const accountEmail = await getStoredUserEmail(user.username).catch(() => null)
  const emailNotification = await sendRoadmapCalendarEmail(roadmap, {
    username: user.username,
    displayName: user.displayName,
    recipientEmail: accountEmail,
    reminderMinutes,
    forceResend: true,
  })

  return NextResponse.json(
    { ok: true, emailNotification },
    { status: 200, headers: NO_STORE }
  )
}
