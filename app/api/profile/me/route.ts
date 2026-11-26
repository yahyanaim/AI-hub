import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { getUserProfile, updateUserProfile } from '@/lib/server/user-profile'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }
  const profile = await getUserProfile(session.username)
  return NextResponse.json({ ok: true, profile }, { headers: NO_STORE })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Please sign in first.' }, { status: 401, headers: NO_STORE })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('profile_update', `${ip}:${session.username}`, 30, 3600)) {
    return NextResponse.json({ error: 'Too many profile updates. Please wait.' }, { status: 429, headers: NO_STORE })
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400, headers: NO_STORE })
  }

  const res = await updateUserProfile(session.username, {
    ...('bio' in body ? { bio: typeof body.bio === 'string' ? body.bio : '' } : {}),
    ...('headline' in body ? { headline: typeof body.headline === 'string' ? body.headline : '' } : {}),
    ...('workplace' in body ? { workplace: typeof body.workplace === 'string' ? body.workplace : '' } : {}),
    ...('education' in body ? { education: typeof body.education === 'string' ? body.education : '' } : {}),
    ...('location' in body ? { location: typeof body.location === 'string' ? body.location : '' } : {}),
    ...('website' in body ? { website: typeof body.website === 'string' ? body.website : '' } : {}),
    ...('github' in body ? { github: typeof body.github === 'string' ? body.github : '' } : {}),
    ...('linkedin' in body ? { linkedin: typeof body.linkedin === 'string' ? body.linkedin : '' } : {}),
    ...('twitter' in body ? { twitter: typeof body.twitter === 'string' ? body.twitter : '' } : {}),
    ...('portfolio' in body ? { portfolio: typeof body.portfolio === 'string' ? body.portfolio : '' } : {}),
  })

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true, profile: res.profile }, { headers: NO_STORE })
}
