import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { optimizeVoucherAllocation } from '@/lib/server/mentoring/optimizer'
import {
  assignVoucherToBeneficiary,
  createVoucher,
  getProgramById,
  listBeneficiaries,
  listMaskedVouchers,
  listTracks,
  revealVoucherCodeAuthorized,
  updateVoucherStatus,
} from '@/lib/server/mentoring/store'
import type { VoucherStatus } from '@/types/mentoring'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const sp = req.nextUrl.searchParams
  const vouchers = await listMaskedVouchers({
    partnerId: sp.get('partnerId') || undefined,
    programId: sp.get('programId') || undefined,
    status: (sp.get('status') as VoucherStatus) || undefined,
  })
  return NextResponse.json({ vouchers })
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as {
    action?: 'create' | 'assign' | 'assign_optimal' | 'reveal'
    programId?: string
    trackId?: string
    certificationName?: string
    code?: string
    expiresAt?: string
    notes?: string
    voucherId?: string
    beneficiaryId?: string
    overrideEligibility?: boolean
  } | null

  if (!body) return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })

  if (body.action === 'assign_optimal') {
    if (!body.programId) {
      return NextResponse.json({ error: 'programId is required.' }, { status: 400 })
    }
    const program = await getProgramById(body.programId)
    if (!program) {
      return NextResponse.json({ error: 'Program not found.' }, { status: 404 })
    }
    const [tracks, beneficiaries, vouchers] = await Promise.all([
      listTracks({ programId: program.id }),
      listBeneficiaries({ programId: program.id }),
      listMaskedVouchers({ programId: program.id }),
    ])
    const plan = optimizeVoucherAllocation({ program, tracks, beneficiaries, vouchers })
    let assignedCount = 0
    const errors: string[] = []
    for (const item of plan.assignments.slice(0, 50)) {
      const res = await assignVoucherToBeneficiary({
        voucherId: item.voucherId,
        beneficiaryId: item.beneficiaryId,
        actorId: auth.admin.sub,
        overrideEligibility: false,
      })
      if (res.ok) assignedCount += 1
      else errors.push(`${item.beneficiaryName}: ${res.error}`)
    }
    return NextResponse.json({
      ok: true,
      assignedCount,
      expectedCertifiedGraduates: plan.summary.expectedCertifiedGraduates,
      errors,
    })
  }

  if (body.action === 'assign') {
    if (!body.voucherId || !body.beneficiaryId) {
      return NextResponse.json(
        { error: 'voucherId and beneficiaryId are required.' },
        { status: 400 }
      )
    }
    const res = await assignVoucherToBeneficiary({
      voucherId: body.voucherId,
      beneficiaryId: body.beneficiaryId,
      actorId: auth.admin.sub,
      overrideEligibility: Boolean(body.overrideEligibility),
    })
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    return NextResponse.json({ ok: true, voucher: res.voucher })
  }

  if (body.action === 'reveal') {
    if (!body.voucherId) {
      return NextResponse.json({ error: 'voucherId is required.' }, { status: 400 })
    }
    const res = await revealVoucherCodeAuthorized({
      voucherId: body.voucherId,
      actorId: auth.admin.sub,
      actorRole: 'admin',
    })
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status })
    return NextResponse.json({ ok: true, code: res.code, voucher: res.voucher })
  }

  if (!body.programId || !body.code || !body.certificationName) {
    return NextResponse.json(
      { error: 'programId, certificationName, and code are required.' },
      { status: 400 }
    )
  }
  const res = await createVoucher(
    {
      programId: body.programId,
      trackId: body.trackId,
      certificationName: body.certificationName,
      code: body.code,
      expiresAt: body.expiresAt,
      notes: body.notes,
    },
    auth.admin.sub
  )
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, voucher: res.voucher }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as {
    voucherId?: string
    status?: VoucherStatus
  } | null
  if (!body?.voucherId || !body.status) {
    return NextResponse.json({ error: 'voucherId and status are required.' }, { status: 400 })
  }
  const res = await updateVoucherStatus(body.voucherId, body.status, auth.admin.sub)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, voucher: res.voucher })
}
