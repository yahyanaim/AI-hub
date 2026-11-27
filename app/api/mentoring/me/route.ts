import { NextResponse, type NextRequest } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit } from '@/lib/server/rate-limit'
import { getStoredUserEmail, getUserEmailStatus } from '@/lib/server/user-auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import {
  getMentorByUserId,
  listAnnouncements,
  listApplications,
  listBeneficiaries,
  listMaskedVouchers,
  listMentors,
  listPartners,
  listPrograms,
  listSessions,
  listTracks,
  revealVoucherCodeAuthorized,
} from '@/lib/server/mentoring/store'
import { listVoucherDrops } from '@/lib/server/mentoring/voucher-drops'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const [emailStatus, mentorRecord] = await Promise.all([
    getUserEmailStatus(session.username).catch(() => ({ email: null as string | null, emailVerified: false })),
    getMentorByUserId(session.username).catch(() => null),
  ])
  const accountEmail = emailStatus.email || (await getStoredUserEmail(session.username))
  const verifiedEmail = emailStatus.emailVerified && accountEmail ? accountEmail.trim().toLowerCase() : null
  if (!accountEmail) {
    return NextResponse.json(
      {
        username: session.username,
        email: null,
        emailRequired: true,
        isMentor: Boolean(mentorRecord),
        applications: [],
        beneficiaries: [],
        sessions: [],
        announcements: [],
        openPrograms: [],
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const [allApps, allBens, partners, programs, tracks, voucherDrops] = await Promise.all([
    listApplications(),
    listBeneficiaries(),
    listPartners(),
    listPrograms(),
    listTracks(),
    listVoucherDrops(),
  ])

  const unameLower = session.username.trim().toLowerCase()
  const applications = allApps.filter(
    (a) =>
      a.userId?.toLowerCase() === unameLower ||
      (verifiedEmail && a.applicantEmail?.toLowerCase() === verifiedEmail)
  )
  const beneficiaries = allBens.filter(
    (b) =>
      b.userId?.toLowerCase() === unameLower ||
      (verifiedEmail && b.email?.toLowerCase() === verifiedEmail)
  )

  const [mentors, allVouchers, allSessions, announcements] =
    beneficiaries.length > 0
      ? await Promise.all([
          listMentors(),
          listMaskedVouchers(),
          listSessions(),
          listAnnouncements(),
        ])
      : [[], [], [], []]

  const partnerMap = new Map(partners.map((p) => [p.id, { id: p.id, name: p.name, slug: p.slug, logoUrl: p.logoUrl }]))
  const programMap = new Map(programs.map((p) => [p.id, { id: p.id, title: p.title, slug: p.slug, durationLabel: p.durationLabel, status: p.status }]))
  const trackMap = new Map(tracks.map((t) => [t.id, { id: t.id, name: t.name, learningResources: t.learningResources, officialExternalLinks: t.officialExternalLinks, requiredAssignments: t.requiredAssignments }]))
  const mentorMap = new Map(mentors.map((m) => [m.id, { id: m.id, fullName: m.fullName, headline: m.headline, email: m.email }]))

  const beneficiaryProgramIds = new Set(beneficiaries.map((b) => b.programId))
  const beneficiaryIds = new Set(beneficiaries.map((b) => b.id))

  // Group sessions (attendeeBeneficiaryIds empty) are visible to all beneficiaries in the program;
  // targeted 1-on-1 sessions are strictly visible ONLY to named attendees.
  const mySessions = allSessions
    .filter((s) =>
      s.attendeeBeneficiaryIds.length > 0
        ? s.attendeeBeneficiaryIds.some((id) => beneficiaryIds.has(id))
        : beneficiaryProgramIds.has(s.programId)
    )
    .map(({ attendeeBeneficiaryIds: _a, notes: _notes, ...safeSession }) => safeSession)

  const myAnnouncements = announcements.filter(
    (a) =>
      a.audience === 'all_beneficiaries' ||
      (a.programId && beneficiaryProgramIds.has(a.programId))
  )

  const myVouchers = allVouchers.filter((v) => v.beneficiaryId && beneficiaryIds.has(v.beneficiaryId))

  // Strip internal admin notes & evaluation details before returning to learner
  const safeApplications = applications.map(({ internalNotes: _n, ...rest }) => ({
    ...rest,
    partner: partnerMap.get(rest.partnerId) ?? null,
    program: programMap.get(rest.programId) ?? null,
    track: trackMap.get(rest.trackId) ?? null,
  }))

  const safeBeneficiaries = beneficiaries.map((b) => ({
    ...b,
    partner: partnerMap.get(b.partnerId) ?? null,
    program: programMap.get(b.programId) ?? null,
    track: trackMap.get(b.trackId) ?? null,
    mentor: b.assignedMentorId ? mentorMap.get(b.assignedMentorId) ?? null : null,
    voucher: myVouchers.find((v) => v.beneficiaryId === b.id) ?? null,
  }))

  // Strictly published & approved public programs only (never leaks draft/unpublished partners)
  const publicPartnerIds = new Set(
    partners
      .filter((p) => p.isPublic && (p.status === 'approved' || p.status === 'active'))
      .map((p) => p.id)
  )
  const openPrograms = programs
    .filter(
      (pr) =>
        pr.isPublic &&
        publicPartnerIds.has(pr.partnerId) &&
        (pr.status === 'open' || pr.status === 'upcoming')
    )
    .map((pr) => ({
      id: pr.id,
      slug: pr.slug,
      title: pr.title,
      description: pr.description,
      status: pr.status,
      durationLabel: pr.durationLabel,
      totalSeats: pr.confirmedSeats ? pr.totalSeats : 0,
      applicationDeadline: pr.applicationDeadline,
      voucherCoverageLabel: pr.voucherConfirmed ? pr.voucherCoverageLabel : undefined,
      partner: partnerMap.get(pr.partnerId) ?? null,
      trackCount: tracks.filter((t) => t.programId === pr.id).length,
    }))

  return NextResponse.json(
    {
      username: session.username,
      email: accountEmail ?? null,
      isMentor: Boolean(mentorRecord),
      applications: safeApplications,
      beneficiaries: safeBeneficiaries,
      sessions: mySessions,
      announcements: myAnnouncements,
      openPrograms,
      voucherDrops,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
  }
  const session = await getActiveUserSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const accountEmail = await getStoredUserEmail(session.username)
  if (!accountEmail) {
    return NextResponse.json(
      { error: 'Please add an email address in your profile first.' },
      { status: 403 }
    )
  }

  const limited = await checkRateLimit('mentoring:reveal', session.username, 15, 15 * 60)
  if (limited) {
    return NextResponse.json(
      { error: 'Too many voucher reveal requests. Please wait a few minutes.' },
      { status: 429 }
    )
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string
    voucherId?: string
  }

  if (body.action === 'reveal_voucher' && body.voucherId) {
    const res = await revealVoucherCodeAuthorized({
      voucherId: body.voucherId,
      actorId: session.username,
      actorRole: 'learner',
    })
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status })
    }
    return NextResponse.json({ ok: true, code: res.code, voucher: res.voucher })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}
