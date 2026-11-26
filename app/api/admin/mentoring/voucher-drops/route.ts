import { NextRequest, NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import {
  listVoucherDrops,
  updateVoucherDropState,
  type VoucherDropState,
} from '@/lib/server/mentoring/voucher-drops'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const drops = await listVoucherDrops()
  return NextResponse.json({ ok: true, drops }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error

  const body = (await req.json().catch(() => null)) as {
    id?: unknown
    state?: unknown
    applyUrl?: unknown
    subtitle?: unknown
  } | null

  const id = typeof body?.id === 'string' ? body.id : ''
  const state: VoucherDropState | null =
    body?.state === 'live' || body?.state === 'preview' || body?.state === 'disabled'
      ? body.state
      : null

  if (!id || !state) {
    return NextResponse.json({ error: 'Valid voucher drop id and state are required.' }, { status: 400 })
  }

  const res = await updateVoucherDropState({
    id,
    state,
    applyUrl: typeof body?.applyUrl === 'string' ? body.applyUrl : undefined,
    subtitle: typeof body?.subtitle === 'string' ? body.subtitle : undefined,
  })
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 })
  }
  return NextResponse.json(
    { ok: true, drops: res.drops, updated: res.updated },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
