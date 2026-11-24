import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import {
  getApplicationById,
  getProgramById,
  getTrackById,
  listApplications,
  listEvaluationsByApplication,
  listPrograms,
  listTracks,
  scoreApplication,
  updateApplicationStatus,
} from '@/lib/server/mentoring/store'
import { evaluateApplicationSmart, type SmartEvaluationResult } from '@/lib/server/mentoring/evaluator'
import { sanitizeCsvCell } from '@/lib/server/mentoring/validation'
import type { ApplicationStatus } from '@/types/mentoring'

export const dynamic = 'force-dynamic'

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

  const [programs, tracks] = await Promise.all([listPrograms(), listTracks()])
  const progMap = new Map(programs.map((p) => [p.id, p]))
  const trackMap = new Map(tracks.map((t) => [t.id, t]))

  const evaluationsByApp: Record<string, unknown[]> = {}
  const smartByApp: Record<string, SmartEvaluationResult> = {}
  for (const app of applications.slice(0, 100)) {
    evaluationsByApp[app.id] = await listEvaluationsByApplication(app.id)
    const prog = progMap.get(app.programId)
    if (prog) {
      smartByApp[app.id] = evaluateApplicationSmart(app, prog, trackMap.get(app.trackId) ?? null)
    }
  }

  return NextResponse.json({ applications, evaluationsByApp, smartByApp })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error

  const body = (await req.json().catch(() => null)) as {
    action?: 'evaluate' | 'bulk_status' | 'smart_evaluate' | 'apply_smart_unscored'
    applicationId?: string
    applicationIds?: string[]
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
      if (!prog) continue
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
