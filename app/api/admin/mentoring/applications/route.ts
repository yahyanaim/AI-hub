import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import {
  getApplicationById,
  getProgramById,
  getTrackById,
  listAllEvaluations,
  listApplications,
  listBeneficiaries,
  listPrograms,
  listTracks,
  scoreApplication,
  sendApplicationInviteLink,
  updateApplicationStatus,
} from '@/lib/server/mentoring/store'
import { DEFAULT_ENGLISHCAMP_INVITE_URL, ENGLISHCAMP_PROGRAM_ID } from '@/lib/server/mentoring/seed'
import { evaluateApplicationSmart, type SmartEvaluationResult } from '@/lib/server/mentoring/evaluator'
import { optimizeApplicantSelection } from '@/lib/server/mentoring/optimizer'
import { sanitizeCsvCell } from '@/lib/server/mentoring/validation'
import type { ApplicationStatus, Program } from '@/types/mentoring'

export const dynamic = 'force-dynamic'

function isEarlyAccessBatchProgram(prog: Pick<Program, 'id' | 'slug' | 'title'> | null | undefined): boolean {
  if (!prog) return false
  return (
    prog.id === ENGLISHCAMP_PROGRAM_ID ||
    prog.slug === 'early-access' ||
    prog.title.toLowerCase().includes('englishcamp')
  )
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error

  const sp = req.nextUrl.searchParams
  const applications = await listApplications({
    partnerId: sp.get('partnerId') || undefined,
    programId: sp.get('programId') || undefined,
    trackId: sp.get('trackId') || undefined,
    status: (sp.get('status') as ApplicationStatus) || undefined,
    country: sp.get('country') || undefined,
    search: sp.get('search') || undefined,
  })

  if (sp.get('format') === 'csv') {
    const header = [
      'Reference',
      'Applicant Name',
      'Email',
      'Country',
      'Program ID',
      'Track ID',
      'Status',
      'Invite Link Sent At',
      'Weighted Score',
      'Submitted At',
    ]
    const lines = [
      header.map(sanitizeCsvCell).join(','),
      ...applications.map((a) =>
        [
          a.referenceCode,
          a.applicantName,
          a.applicantEmail,
          a.applicantCountry,
          a.programId,
          a.trackId,
          a.status,
          a.inviteLinkSentAt ?? '',
          a.averageWeightedScore ?? '',
          a.submittedAt,
        ]
          .map(sanitizeCsvCell)
          .join(',')
      ),
    ]
    return new NextResponse(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="mentoring-applications.csv"',
        'Cache-Control': 'private, no-store',
      },
    })
  }

  const [programs, tracks, allEvaluations] = await Promise.all([
    listPrograms(),
    listTracks(),
    listAllEvaluations(),
  ])
  const progMap = new Map(programs.map((p) => [p.id, p]))
  const trackMap = new Map(tracks.map((t) => [t.id, t]))
  const evalsByAppId = new Map<string, unknown[]>()
  for (const ev of allEvaluations) {
    const arr = evalsByAppId.get(ev.applicationId)
    if (arr) arr.push(ev)
    else evalsByAppId.set(ev.applicationId, [ev])
  }

  const evaluationsByApp: Record<string, unknown[]> = {}
  const smartByApp: Record<string, SmartEvaluationResult> = {}
  for (const app of applications.slice(0, 100)) {
    evaluationsByApp[app.id] = evalsByAppId.get(app.id) ?? []
    const prog = progMap.get(app.programId)
    if (prog && !isEarlyAccessBatchProgram(prog)) {
      smartByApp[app.id] = evaluateApplicationSmart(app, prog, trackMap.get(app.trackId) ?? null)
    }
  }

  return NextResponse.json({ applications, evaluationsByApp, smartByApp })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error

  const body = (await req.json().catch(() => null)) as {
    action?:
      | 'evaluate'
      | 'bulk_status'
      | 'smart_evaluate'
      | 'apply_smart_unscored'
      | 'select_optimal'
      | 'send_invite_link'
    programId?: string
    targetStatus?: 'shortlisted' | 'accepted'
    applicationId?: string
    applicationIds?: string[]
    inviteUrl?: string
    batchLimit?: number
    markAccepted?: boolean
    scores?: Record<string, number>
    notes?: string
    newStatus?: ApplicationStatus
  } | null

  if (!body) return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })

  if (body.action === 'smart_evaluate') {
    if (!body.applicationId) {
      return NextResponse.json({ error: 'applicationId is required.' }, { status: 400 })
    }
    const app = await getApplicationById(body.applicationId)
    if (!app) return NextResponse.json({ error: 'Application not found.' }, { status: 404 })
    const prog = await getProgramById(app.programId)
    if (!prog) return NextResponse.json({ error: 'Program not found.' }, { status: 404 })
    if (isEarlyAccessBatchProgram(prog)) {
      return NextResponse.json(
        { error: 'TOPSIS / Smart evaluation is not applicable to EnglishCamp Early Access.' },
        { status: 400 }
      )
    }
    const track = await getTrackById(app.trackId)
    const smart = evaluateApplicationSmart(app, prog, track)
    return NextResponse.json({ ok: true, smart })
  }

  if (body.action === 'apply_smart_unscored') {
    const apps = await listApplications()
    const [programs, tracks] = await Promise.all([listPrograms(), listTracks()])
    const progMap = new Map(programs.map((p) => [p.id, p]))
    const trackMap = new Map(tracks.map((t) => [t.id, t]))
    let scoredCount = 0
    for (const app of apps) {
      if (app.evaluationCount > 0) continue
      const prog = progMap.get(app.programId)
      if (!prog || isEarlyAccessBatchProgram(prog)) continue
      const smart = evaluateApplicationSmart(app, prog, trackMap.get(app.trackId) ?? null)
      const r = await scoreApplication({
        applicationId: app.id,
        reviewerId: auth.admin.sub,
        reviewerName: `${auth.admin.name} (Smart Pre-Score)`,
        scores: smart.suggestedScores,
        notes: `${smart.tierLabel} · Confidence ${smart.confidencePct}% · ${smart.strengths.join('; ')}`,
      })
      if (r.ok) scoredCount++
    }
    return NextResponse.json({ ok: true, scoredCount })
  }

  if (body.action === 'evaluate') {
    if (!body.applicationId || !body.scores) {
      return NextResponse.json({ error: 'applicationId and scores are required.' }, { status: 400 })
    }
    const res = await scoreApplication({
      applicationId: body.applicationId,
      reviewerId: auth.admin.sub,
      reviewerName: auth.admin.name,
      scores: body.scores,
      notes: body.notes,
    })
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
    return NextResponse.json({ ok: true, evaluation: res.evaluation, application: res.application })
  }

  if (body.action === 'bulk_status') {
    if (!Array.isArray(body.applicationIds) || !body.newStatus) {
      return NextResponse.json(
        { error: 'applicationIds and newStatus are required.' },
        { status: 400 }
      )
    }
    const results: Array<{ id: string; ok: boolean; error?: string }> = []
    for (const id of body.applicationIds.slice(0, 50)) {
      const r = await updateApplicationStatus({
        applicationId: id,
        newStatus: body.newStatus,
        actorId: auth.admin.sub,
        note: body.notes,
      })
      results.push(r.ok ? { id, ok: true } : { id, ok: false, error: r.error })
    }
    return NextResponse.json({ ok: true, results })
  }

  if (body.action === 'select_optimal') {
    if (!body.programId) {
      return NextResponse.json({ error: 'programId is required.' }, { status: 400 })
    }
    const targetStatus: 'shortlisted' | 'accepted' =
      body.targetStatus === 'accepted' ? 'accepted' : 'shortlisted'

    const [program, tracks, applications, beneficiaries] = await Promise.all([
      getProgramById(body.programId),
      listTracks({ programId: body.programId }),
      listApplications({ programId: body.programId }),
      listBeneficiaries({ programId: body.programId }),
    ])
    if (!program) {
      return NextResponse.json({ error: 'Program not found.' }, { status: 404 })
    }
    if (isEarlyAccessBatchProgram(program)) {
      return NextResponse.json(
        {
          error:
            'TOPSIS selection is not applicable to EnglishCamp Early Access. Use the daily 20/day batch invite button instead.',
        },
        { status: 400 }
      )
    }

    const plan = optimizeApplicantSelection({
      program,
      tracks,
      applications,
      beneficiaries,
    })

    if (plan.selectedApplicationIds.length === 0) {
      return NextResponse.json(
        { error: 'No eligible pending applicants or open seats available for this program.' },
        { status: 409 }
      )
    }

    const appliedIds: string[] = []
    const errors: Array<{ applicationId: string; error: string }> = []
    for (const appId of plan.selectedApplicationIds.slice(0, 50)) {
      const cand = plan.rankedApplicants.find((c) => c.applicationId === appId)
      const r = await updateApplicationStatus({
        applicationId: appId,
        newStatus: targetStatus,
        actorId: auth.admin.sub,
        note: cand
          ? `OR Formulaire Optimizer (${cand.allocationPhase}) · TOPSIS ${cand.topsisScore} · Success Prob ${cand.completionProbPct}%`
          : 'OR Formulaire Optimizer selection',
      })
      if (r.ok) {
        appliedIds.push(appId)
      } else {
        errors.push({ applicationId: appId, error: r.error })
      }
    }

    return NextResponse.json({
      ok: true,
      targetStatus,
      selectedCount: appliedIds.length,
      expectedCompletions: plan.summary.expectedCompletions,
      tracksCovered: plan.summary.tracksCovered,
      errors,
    })
  }

  if (body.action === 'send_invite_link') {
    const inviteUrl = (body.inviteUrl || DEFAULT_ENGLISHCAMP_INVITE_URL).trim()
    const markAccepted = body.markAccepted !== false

    // Mode A: single application
    if (body.applicationId) {
      const res = await sendApplicationInviteLink({
        applicationId: body.applicationId,
        inviteUrl,
        actorId: auth.admin.sub,
        customNote: body.notes,
        markAccepted,
      })
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
      return NextResponse.json({
        ok: true,
        sentCount: 1,
        failedCount: 0,
        inviteUrl,
        application: res.application,
        notificationStatus: res.notification.status,
      })
    }

    // Mode B: explicit list of applicationIds OR FIFO daily batch (default 20) for a program
    let targetIds: string[] = []
    if (Array.isArray(body.applicationIds) && body.applicationIds.length > 0) {
      targetIds = body.applicationIds.slice(0, 20)
    } else if (body.programId) {
      const cap = Math.max(1, Math.min(20, Number(body.batchLimit) || 20))
      const allProgApps = await listApplications({ programId: body.programId })
      // Oldest uninvited early-adopter first (FIFO queue)
      const queue = allProgApps
        .filter(
          (a) =>
            !a.inviteLinkSentAt &&
            a.status !== 'rejected' &&
            a.status !== 'withdrawn'
        )
        .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
      targetIds = queue.slice(0, cap).map((a) => a.id)
    } else {
      return NextResponse.json(
        { error: 'applicationId, applicationIds, or programId is required.' },
        { status: 400 }
      )
    }

    if (targetIds.length === 0) {
      return NextResponse.json(
        { error: 'No uninvited applicants waiting in this batch queue.' },
        { status: 409 }
      )
    }

    const results: Array<{ id: string; ok: boolean; emailStatus?: string; error?: string }> = []
    for (const id of targetIds) {
      const r = await sendApplicationInviteLink({
        applicationId: id,
        inviteUrl,
        actorId: auth.admin.sub,
        customNote: body.notes,
        markAccepted,
      })
      if (r.ok) {
        results.push({ id, ok: true, emailStatus: r.notification.status })
      } else {
        results.push({ id, ok: false, error: r.error })
      }
    }

    const sentCount = results.filter((r) => r.ok).length
    const failedCount = results.length - sentCount
    return NextResponse.json({
      ok: sentCount > 0,
      sentCount,
      failedCount,
      inviteUrl,
      results,
      ...(sentCount === 0 ? { error: results[0]?.error || 'Failed to send invite links.' } : {}),
    })
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error

  const body = (await req.json().catch(() => null)) as {
    applicationId?: string
    newStatus?: ApplicationStatus
    note?: string
    internalNotes?: string
  } | null

  if (!body?.applicationId || !body.newStatus) {
    return NextResponse.json(
      { error: 'applicationId and newStatus are required.' },
      { status: 400 }
    )
  }

  const res = await updateApplicationStatus({
    applicationId: body.applicationId,
    newStatus: body.newStatus,
    actorId: auth.admin.sub,
    note: body.note,
    internalNotes: body.internalNotes,
  })
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
  return NextResponse.json({
    ok: true,
    application: res.application,
    ...(res.beneficiary ? { beneficiary: res.beneficiary } : {}),
  })
}
