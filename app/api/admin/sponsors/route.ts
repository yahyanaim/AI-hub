import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import {
  deleteSponsorItem,
  listAdminSponsorData,
  toggleSponsorSlotActive,
  updateSponsorInquiryStatus,
  upsertSponsorSlot,
  type SponsorInquiryStatus,
} from '@/lib/server/sponsors'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }
  const data = await listAdminSponsorData()
  return NextResponse.json({ ok: true, ...data }, { headers: NO_STORE_HEADERS })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const saved = await upsertSponsorSlot(body)
  if (!saved.ok) {
    return NextResponse.json(
      { error: saved.error },
      { status: saved.status, headers: NO_STORE_HEADERS }
    )
  }

  void recordAdminAudit(
    'sponsor_slot_upsert',
    saved.slot.brandName,
    `placement=${saved.slot.placement} active=${saved.slot.active}`
  )

  return NextResponse.json({ ok: true, slot: saved.slot }, { headers: NO_STORE_HEADERS })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const body = (await req.json().catch(() => null)) as {
    kind?: unknown
    id?: unknown
    active?: unknown
    status?: unknown
  } | null
  const kind = body?.kind === 'inquiry' ? 'inquiry' : body?.kind === 'slot' ? 'slot' : null
  const id = typeof body?.id === 'string' ? body.id.trim() : ''

  if (!kind || !id) {
    return NextResponse.json(
      { error: 'kind and id are required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  if (kind === 'slot') {
    if (typeof body?.active !== 'boolean') {
      return NextResponse.json(
        { error: 'active boolean is required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }
    const updated = await toggleSponsorSlotActive(id, body.active)
    if (!updated) {
      return NextResponse.json({ error: 'Slot not found.' }, { status: 404, headers: NO_STORE_HEADERS })
    }
    void recordAdminAudit('sponsor_slot_toggle', updated.brandName, `active=${updated.active}`)
    return NextResponse.json({ ok: true, slot: updated }, { headers: NO_STORE_HEADERS })
  }

  const status = typeof body?.status === 'string' ? (body.status.trim() as SponsorInquiryStatus) : null
  if (!status || !['new', 'replied', 'active', 'archived'].includes(status)) {
    return NextResponse.json({ error: 'Valid status is required.' }, { status: 400, headers: NO_STORE_HEADERS })
  }
  const updated = await updateSponsorInquiryStatus(id, status)
  if (!updated) {
    return NextResponse.json({ error: 'Inquiry not found.' }, { status: 404, headers: NO_STORE_HEADERS })
  }
  void recordAdminAudit('sponsor_inquiry_status', updated.email, `status=${updated.status}`)
  return NextResponse.json({ ok: true, inquiry: updated }, { headers: NO_STORE_HEADERS })
}

export async function DELETE(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const body = (await req.json().catch(() => null)) as { kind?: unknown; id?: unknown } | null
  const kind = body?.kind === 'inquiry' ? 'inquiry' : body?.kind === 'slot' ? 'slot' : null
  const id = typeof body?.id === 'string' ? body.id.trim() : ''

  if (!kind || !id) {
    return NextResponse.json(
      { error: 'kind and id are required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  const ok = await deleteSponsorItem(kind, id)
  if (!ok) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404, headers: NO_STORE_HEADERS })
  }
  void recordAdminAudit('sponsor_delete', id, `kind=${kind}`)
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS })
}
