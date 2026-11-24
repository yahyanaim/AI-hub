import { NextResponse, type NextRequest } from 'next/server'
import { requireAdminApi } from '@/lib/server/mentoring/http'
import { listBeneficiaries, updateBeneficiary } from '@/lib/server/mentoring/store'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req)
  if (auth.error) return auth.error
  const sp = req.nextUrl.searchParams
  const beneficiaries = await listBeneficiaries({
    partnerId: sp.get('partnerId') || undefined,
    programId: sp.get('programId') || undefined,
    trackId: sp.get('trackId') || undefined,
    mentorId: sp.get('mentorId') || undefined,
  })
  return NextResponse.json({ beneficiaries })
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdminApi(req, true)
  if (auth.error) return auth.error
  const body = (await req.json().catch(() => null)) as { id?: string } | null
  if (!body?.id) return NextResponse.json({ error: 'Beneficiary id is required.' }, { status: 400 })
  const res = await updateBeneficiary(body.id, body, auth.admin.sub, 'admin')
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({ ok: true, beneficiary: res.beneficiary })
}
