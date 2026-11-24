import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import {
  createProgram,
  getFormVersionById,
  listFormTemplates,
  listPrograms,
  softDeleteProgram,
  updateProgram,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const partnerId = req.nextUrl.searchParams.get('partnerId') || undefined
  const [programs, templates] = await Promise.all([
    listPrograms({ partnerId }),
    listFormTemplates(),
  ])
  const formVersionEntries = await Promise.all(
    programs
      .filter((p) => Boolean(p.activeFormVersionId))
      .map(async (p) => [p.id, await getFormVersionById(p.activeFormVersionId!)] as const)
  )
  const formVersions: Record<string, unknown> = Object.fromEntries(formVersionEntries)
  return NextResponse.json({ programs, formVersions, templates })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  const res = await createProgram(body, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json(
    { ok: true, program: res.program, formVersion: res.formVersion },
    { status: 201 }
  )
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as { id?: string } | null
  if (!body?.id) return NextResponse.json({ error: 'Program id is required.' }, { status: 400 })
  const res = await updateProgram(body.id, body, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, program: res.program })
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const id = req.nextUrl.searchParams.get('id')?.trim() ?? ''
  if (!id) return NextResponse.json({ error: 'Program id is required.' }, { status: 400 })
  const ok = await softDeleteProgram(id, auth.admin.sub)
  if (!ok) return NextResponse.json({ error: 'Program not found.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
