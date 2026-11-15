import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { getAdminProfile, saveAdminProfile } from '@/lib/server/admin-profile'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const profile = await getAdminProfile(admin.name)
  return NextResponse.json({ profile }, { headers: NO_STORE_HEADERS })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  let body: { displayName?: unknown; roleTitle?: unknown; phone?: unknown } | null = null
  try {
    body = (await req.json()) as { displayName?: unknown; roleTitle?: unknown; phone?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const displayName = typeof body?.displayName === 'string' ? body.displayName : ''
  const roleTitle = typeof body?.roleTitle === 'string' ? body.roleTitle : ''
  const phone = typeof body?.phone === 'string' ? body.phone : ''

  if (!displayName.trim()) {
    return NextResponse.json({ error: 'Display name is required.' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const saved = await saveAdminProfile({ displayName, roleTitle, phone })
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 503, headers: NO_STORE_HEADERS })
  }

  return NextResponse.json({ ok: true, profile: saved.profile }, { headers: NO_STORE_HEADERS })
}
