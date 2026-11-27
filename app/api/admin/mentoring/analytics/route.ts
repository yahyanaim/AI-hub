import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { getMentoringAnalytics } from '@/lib/server/mentoring/analytics'
import { listMentoringAuditLogs, listNotificationLogs } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const sp = req.nextUrl.searchParams
  const [analytics, auditLogs, notifications] = await Promise.all([
    getMentoringAnalytics({
      partnerId: sp.get('partnerId') || undefined,
      programId: sp.get('programId') || undefined,
      trackId: sp.get('trackId') || undefined,
      country: sp.get('country') || undefined,
      fromDate: sp.get('from') || undefined,
      toDate: sp.get('to') || undefined,
    }),
    listMentoringAuditLogs(40),
    listNotificationLogs(40),
  ])
  return NextResponse.json(
    { analytics, auditLogs, notifications },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}
