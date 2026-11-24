import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { createAnnouncement, listAnnouncements } from '@/lib/server/mentoring/store'
import type { Announcement } from '@/types/mentoring'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const announcements = await listAnnouncements()
  return NextResponse.json({ announcements })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as Partial<Announcement> | null
  if (!body?.title || !body.body) {
    return NextResponse.json({ error: 'Title and body are required.' }, { status: 400 })
  }
  const announcement = await createAnnouncement(
    {
      partnerId: body.partnerId || undefined,
      programId: body.programId || undefined,
      trackId: body.trackId || undefined,
      title: body.title,
      body: body.body,
      audience: body.audience || 'all_beneficiaries',
      publishedBy: auth.admin.sub,
    },
    auth.admin.sub
  )
  return NextResponse.json({ ok: true, announcement }, { status: 201 })
}
