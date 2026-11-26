import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { computeMentoringAnalytics } from '@/lib/server/mentoring/analytics'
import { evaluateApplicationSmart, type SmartEvaluationResult } from '@/lib/server/mentoring/evaluator'
import { listVoucherDrops } from '@/lib/server/mentoring/voucher-drops'
import {
  getFormVersionById,
  getMentoringSettings,
  listAnnouncements,
  listApplications,
  listBeneficiaries,
  listFormTemplates,
  listMaskedVouchers,
  listMentoringAuditLogs,
  listMentors,
  listPartners,
  listPrograms,
  listSessions,
  listTracks,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

/**
 * Low-cost single-request bootstrap for Admin -> Mentoring.
 * Replaces 10+ separate serverless invocations with 1 batched call and computes
 * analytics in-memory from the fetched slices (avoiding duplicate Redis reads).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error

  const [
    partners,
    programs,
    templates,
    tracks,
    applications,
    beneficiaries,
    mentors,
    sessions,
    vouchers,
    announcements,
    auditLogs,
    settings,
    voucherDrops,
  ] = await Promise.all([
    listPartners(),
    listPrograms(),
    listFormTemplates(),
    listTracks(),
    listApplications(),
    listBeneficiaries(),
    listMentors(),
    listSessions(),
    listMaskedVouchers(),
    listAnnouncements(),
    listMentoringAuditLogs(40),
    getMentoringSettings(),
    listVoucherDrops(),
  ])

  const formVersionEntries = await Promise.all(
    programs
      .filter((p) => Boolean(p.activeFormVersionId))
      .map(async (p) => [p.id, await getFormVersionById(p.activeFormVersionId!)] as const)
  )
  const formVersions: Record<string, unknown> = Object.fromEntries(formVersionEntries)

  const analytics = computeMentoringAnalytics({
    partners,
    programs,
    tracks,
    applications,
    beneficiaries,
    mentors,
    sessions,
    vouchers,
  })

  const progMap = new Map(programs.map((p) => [p.id, p]))
  const trackMap = new Map(tracks.map((t) => [t.id, t]))
  const smartByApp: Record<string, SmartEvaluationResult> = {}
  for (const app of applications.slice(0, 100)) {
    const prog = progMap.get(app.programId)
    if (prog) {
      smartByApp[app.id] = evaluateApplicationSmart(app, prog, trackMap.get(app.trackId) ?? null)
    }
  }

  return NextResponse.json(
    {
      partners,
      programs,
      formVersions,
      templates,
      tracks,
      applications,
      smartByApp,
      beneficiaries,
      mentors,
      sessions,
      vouchers,
      announcements,
      analytics,
      auditLogs,
      settings,
      voucherDrops,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
