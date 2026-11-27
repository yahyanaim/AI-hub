import { NextResponse, type NextRequest } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { storePrivateMentoringDocument } from '@/lib/server/mentoring/documents'
import {
  getMentoringSettings,
  getPublicProgramById,
  saveMentoringDocument,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 })
  }

  const ip = getClientIp(req)
  const limited = await checkRateLimit('mentoring:upload', ip, 12, 15 * 60)
  if (limited) {
    return NextResponse.json({ error: 'Too many uploads. Please try again later.' }, { status: 429 })
  }

  const formData = await req.formData().catch(() => null)
  if (!formData) {
    return NextResponse.json({ error: 'Expected multipart form-data.' }, { status: 400 })
  }

  const file = formData.get('file')
  const programId = String(formData.get('programId') ?? '').trim()
  const uploaderEmail = String(formData.get('email') ?? '').trim().toLowerCase()

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'File is required.' }, { status: 400 })
  }
  if (!programId) {
    return NextResponse.json({ error: 'programId is required.' }, { status: 400 })
  }
  const bundle = await getPublicProgramById(programId)
  if (!bundle) {
    return NextResponse.json({ error: 'Program not found or not open.' }, { status: 404 })
  }

  const userSession = await getActiveUserSessionFromRequest(req)
  const settings = await getMentoringSettings()
  if (settings.requireLoginToApply && !userSession) {
    return NextResponse.json(
      { error: 'Please sign in before uploading application documents.' },
      { status: 401 }
    )
  }
  const buf = Buffer.from(await file.arrayBuffer())
  const stored = await storePrivateMentoringDocument({
    buffer: buf,
    filename: file.name || 'document.pdf',
    mimeType: file.type || 'application/octet-stream',
    programId,
    uploaderEmail: uploaderEmail || userSession?.username || 'applicant',
    uploaderUserId: userSession?.username,
  })

  if (!stored.ok) {
    return NextResponse.json({ error: stored.error }, { status: 400 })
  }

  await saveMentoringDocument(stored.document)
  return NextResponse.json(
    {
      ok: true,
      documentId: stored.document.id,
      filename: stored.document.originalFilename,
      sizeBytes: stored.document.sizeBytes,
    },
    { status: 201 }
  )
}
