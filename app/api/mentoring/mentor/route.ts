import { NextResponse, type NextRequest } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { isSafeHttpUrl } from '@/lib/server/mentoring/validation'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import {
  createSession,
  getBeneficiaryById,
  getMentorByUserId,
  listBeneficiaries,
  listPrograms,
  listSessions,
  listTracks,
  updateBeneficiary,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

/**
 * Strictly scoped Mentor API:
 * - Only active mentors linked to the authenticated AIHubTools user can access.
 * - Exposes ONLY programs, tracks, sessions, and beneficiaries assigned to this mentor.
 * - NEVER exposes private admin evaluations, other mentors' cohorts, or unapproved partners.
 */
export async function GET(req: NextRequest) {
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }
  const mentor = await getMentorByUserId(session.username)
  if (!mentor) {
    return NextResponse.json({ error: 'Mentor access required.' }, { status: 403 })
  }

  const [allPrograms, allTracks, allBeneficiaries, mySessions] = await Promise.all([
    listPrograms(),
    listTracks(),
    listBeneficiaries(),
    listSessions({ mentorId: mentor.id }),
  ])

  const assignedProgramSet = new Set(mentor.assignedProgramIds)
  const assignedTrackSet = new Set(mentor.assignedTrackIds)

  const programs = allPrograms.filter((p) => assignedProgramSet.has(p.id))
  const tracks = allTracks.filter(
    (t) => assignedTrackSet.has(t.id) || assignedProgramSet.has(t.programId)
  )
  const beneficiaries = allBeneficiaries.filter(
    (b) =>
      b.assignedMentorId === mentor.id ||
      assignedTrackSet.has(b.trackId) ||
      assignedProgramSet.has(b.programId)
  )

  return NextResponse.json(
    {
      mentor,
      programs: programs.map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        durationLabel: p.durationLabel,
      })),
      tracks,
      beneficiaries,
      sessions: mySessions,
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  const mentor = await getMentorByUserId(session.username)
  if (!mentor) return NextResponse.json({ error: 'Mentor access required.' }, { status: 403 })
  const ip = getClientIp(req)
  if (await checkRateLimit('mentoring:mentor_session', `${ip}:${session.username}`, 30, 600)) {
    return NextResponse.json({ error: 'Too many requests. Please try again shortly.' }, { status: 429 })
  }

  const body = (await req.json().catch(() => ({}))) as {
    programId?: string
    trackId?: string
    title?: string
    description?: string
    scheduledAt?: string
    durationMinutes?: number
    meetingUrl?: string
    attendeeBeneficiaryIds?: string[]
  }

  if (!body.programId || !body.title || !body.scheduledAt) {
    return NextResponse.json({ error: 'programId, title, and scheduledAt are required.' }, { status: 400 })
  }
  if (body.meetingUrl && !isSafeHttpUrl(body.meetingUrl.trim())) {
    return NextResponse.json(
      { error: 'meetingUrl must be a valid https:// or http:// URL.' },
      { status: 400 }
    )
  }
  if (!mentor.assignedProgramIds.includes(body.programId)) {
    return NextResponse.json({ error: 'Forbidden: you are not assigned to this program.' }, { status: 403 })
  }

  const created = await createSession(
    {
      programId: body.programId,
      trackId: body.trackId,
      mentorId: mentor.id,
      title: body.title,
      description: body.description,
      scheduledAt: body.scheduledAt,
      durationMinutes: Number(body.durationMinutes) || 60,
      meetingUrl: body.meetingUrl,
      attendeeBeneficiaryIds: Array.isArray(body.attendeeBeneficiaryIds)
        ? body.attendeeBeneficiaryIds
        : [],
      status: 'scheduled',
    },
    session.username,
    'mentor'
  )

  return NextResponse.json({ ok: true, session: created }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  const mentor = await getMentorByUserId(session.username)
  if (!mentor) return NextResponse.json({ error: 'Mentor access required.' }, { status: 403 })

  const body = (await req.json().catch(() => ({}))) as {
    beneficiaryId?: string
    progressPct?: number
    attendancePct?: number
    assessmentScore?: number
    mentorApprovedForVoucher?: boolean
  }

  if (!body.beneficiaryId) {
    return NextResponse.json({ error: 'beneficiaryId is required.' }, { status: 400 })
  }
  const target = await getBeneficiaryById(body.beneficiaryId)
  if (!target) return NextResponse.json({ error: 'Beneficiary not found.' }, { status: 404 })

  const isAssigned =
    target.assignedMentorId === mentor.id ||
    mentor.assignedTrackIds.includes(target.trackId) ||
    mentor.assignedProgramIds.includes(target.programId)
  if (!isAssigned) {
    return NextResponse.json({ error: 'Forbidden: beneficiary is outside your assigned scope.' }, { status: 403 })
  }

  const res = await updateBeneficiary(
    target.id,
    {
      progressPct: body.progressPct,
      attendancePct: body.attendancePct,
      assessmentScore: body.assessmentScore,
      mentorApprovedForVoucher: body.mentorApprovedForVoucher,
    },
    session.username,
    'mentor'
  )
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, beneficiary: res.beneficiary })
}
