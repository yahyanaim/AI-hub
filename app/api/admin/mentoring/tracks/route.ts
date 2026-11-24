import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import {
  createTrack,
  listTracks,
  softDeleteTrack,
  updateTrack,
} from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const programId = req.nextUrl.searchParams.get('programId') || undefined
  const partnerId = req.nextUrl.searchParams.get('partnerId') || undefined
  const tracks = await listTracks({ programId, partnerId })
  return NextResponse.json({ tracks })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  const res = await createTrack(body, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, track: res.track }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as { id?: string } | null
  if (!body?.id) return NextResponse.json({ error: 'Track id is required.' }, { status: 400 })
  const res = await updateTrack(body.id, body, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, track: res.track })
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const id = req.nextUrl.searchParams.get('id')?.trim() ?? ''
  if (!id) return NextResponse.json({ error: 'Track id is required.' }, { status: 400 })
  const ok = await softDeleteTrack(id, auth.admin.sub)
  if (!ok) return NextResponse.json({ error: 'Track not found.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
