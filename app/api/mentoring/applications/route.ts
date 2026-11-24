import { NextResponse, type NextRequest } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { submitApplication } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
  }

  const ip = getClientIp(req)
  const limited = await checkRateLimit('mentoring:apply', ip, 10, 15 * 60)
  if (limited) {
    return NextResponse.json(
      { error: 'Too many application attempts. Please wait a few minutes and try again.' },
      { status: 429 }
    )
  }

  let body: {
    programId?: string
    trackId?: string
    answers?: Record<string, unknown>
    documentIds?: string[]
  }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  if (!body.programId || !body.trackId || !body.answers || typeof body.answers !== 'object') {
    return NextResponse.json(
      { error: 'programId, trackId, and answers are required.' },
      { status: 400 }
    )
  }

  const userSession = await getActiveUserSessionFromRequest(req)
  const result = await submitApplication({
    programId: body.programId,
    trackId: body.trackId,
    answers: body.answers,
    documentIds: Array.isArray(body.documentIds) ? body.documentIds : [],
    userId: userSession?.username,
  })

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) },
      { status: result.status }
    )
  }

  return NextResponse.json(
    {
      ok: true,
      application: {
        id: result.application.id,
        referenceCode: result.application.referenceCode,
        status: result.application.status,
        submittedAt: result.application.submittedAt,
      },
      notificationStatus: result.notification.status,
    },
    { status: 201 }
  )
}
