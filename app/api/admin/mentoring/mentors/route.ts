import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { isSafeHttpUrl } from '@/lib/server/mentoring/validation'
import {
  createMentor,
  createSession,
  listMentors,
  listSessions,
  updateMentor,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const [mentors, sessions] = await Promise.all([listMentors(), listSessions()])
  return NextResponse.json({ mentors, sessions })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })

  if (body.kind === 'session') {
    const programId = String(body.programId ?? '')
    const mentorId = String(body.mentorId ?? '')
    const title = String(body.title ?? '')
    const scheduledAt = String(body.scheduledAt ?? '')
    if (!programId || !mentorId || !title || !scheduledAt) {
      return NextResponse.json(
        { error: 'programId, mentorId, title, and scheduledAt are required.' },
        { status: 400 }
      )
    }
    const rawMeetingUrl = body.meetingUrl ? String(body.meetingUrl).trim() : ''
    if (rawMeetingUrl && !isSafeHttpUrl(rawMeetingUrl)) {
      return NextResponse.json(
        { error: 'meetingUrl must be a valid https:// or http:// URL.' },
        { status: 400 }
      )
    }
    const session = await createSession(
      {
        programId,
        trackId: body.trackId ? String(body.trackId) : undefined,
        mentorId,
        title,
        description: body.description ? String(body.description) : undefined,
        scheduledAt,
        durationMinutes: Number(body.durationMinutes) || 60,
        meetingUrl: rawMeetingUrl || undefined,
        attendeeBeneficiaryIds: Array.isArray(body.attendeeBeneficiaryIds)
          ? (body.attendeeBeneficiaryIds as string[])
          : [],
        status: 'scheduled',
      },
      auth.admin.sub,
      'admin'
    )
    return NextResponse.json({ ok: true, session }, { status: 201 })
  }

  const res = await createMentor(body as Parameters<typeof createMentor>[0], auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, mentor: res.mentor }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as { id?: string } | null
  if (!body?.id) return NextResponse.json({ error: 'Mentor id is required.' }, { status: 400 })
  const res = await updateMentor(body.id, body, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, mentor: res.mentor })
}
