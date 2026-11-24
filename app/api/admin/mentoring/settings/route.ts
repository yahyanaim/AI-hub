import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { getMentoringSettings, updateMentoringSettings } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const settings = await getMentoringSettings()
  return NextResponse.json({ settings })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  const settings = await updateMentoringSettings(body, auth.admin.sub)
  return NextResponse.json({ ok: true, settings })
}
