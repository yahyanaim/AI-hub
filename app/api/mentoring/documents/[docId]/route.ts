import { NextResponse, type NextRequest } from 'next/server'
import { getAdminFromRequest } from '@/lib/server/auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { verifyDocumentDownloadToken } from '@/lib/server/mentoring/crypto'
import { readPrivateMentoringDocumentBuffer } from '@/lib/server/mentoring/documents'
import { getMentoringDocumentById } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ docId: string }> }
) {
  const { docId } = await params
  const doc = await getMentoringDocumentById(docId)
  if (!doc) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  const token = req.nextUrl.searchParams.get('token')?.trim() ?? ''
  const hasSignedToken = token ? verifyDocumentDownloadToken(doc.id, token) : false
  const admin = hasSignedToken ? null : await getAdminFromRequest(req)
  const user = hasSignedToken || admin ? null : await getActiveUserSessionFromRequest(req)

  const isOwner =
    Boolean(user?.username) &&
    Boolean(doc.uploaderUserId) &&
    user!.username.toLowerCase() === doc.uploaderUserId!.toLowerCase()

  if (!hasSignedToken && !admin && !isOwner) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 })
  }

  const buf = await readPrivateMentoringDocumentBuffer(doc)
  if (!buf) {
    return NextResponse.json({ error: 'Unable to retrieve document content.' }, { status: 500 })
  }

  const safeFilename = (doc.originalFilename || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120)

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
