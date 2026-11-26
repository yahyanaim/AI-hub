import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit, recordAdminMetric } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { getBudgetConfig } from '@/lib/server/budget-config'
import { deleteUserByAdmin, listSafeUsersPage, updateUserByAdmin } from '@/lib/server/user-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const sp = req.nextUrl.searchParams
  const q = sp.get('q') ?? ''
  const page = Number.parseInt(sp.get('page') ?? '1', 10) || 1
  const limit = Number.parseInt(sp.get('limit') ?? '20', 10) || 20
  const rawStatus = sp.get('status')
  const status =
    rawStatus === 'zero' || rawStatus === 'partial' || rawStatus === 'maxed' ? rawStatus : 'all'
  const rawEmailStatus = sp.get('emailStatus')
  const emailStatus =
    rawEmailStatus === 'verified' || rawEmailStatus === 'unverified' || rawEmailStatus === 'missing'
      ? rawEmailStatus
      : 'all'
  const rawSort = sp.get('sort')
  const sort = rawSort === 'name' || rawSort === 'quota' ? rawSort : 'createdAt'
  const dir = sp.get('dir') === 'asc' ? 'asc' : 'desc'
  const cfg = getBudgetConfig()

  const result = await listSafeUsersPage({
    query: q,
    page,
    limit,
    cvMonthlyLimit: cfg.cvMonthlyLimit,
    status,
    emailStatus,
    sort,
    dir,
  })

  return NextResponse.json(result, { status: 200, headers: NO_STORE })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  let body: { username?: unknown; displayName?: unknown; email?: unknown; disabled?: unknown } | null = null
  try {
    body = (await req.json()) as { username?: unknown; displayName?: unknown; email?: unknown; disabled?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE })
  }

  const username = typeof body?.username === 'string' ? body.username : ''
  const displayName = typeof body?.displayName === 'string' ? body.displayName : undefined
  const email = typeof body?.email === 'string' ? body.email : undefined
  const disabled = typeof body?.disabled === 'boolean' ? body.disabled : undefined
  const result = await updateUserByAdmin({ username, displayName, email, disabled })
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE })
  }

  void recordAdminAudit(
    'user_update',
    result.username,
    `disabled=${result.disabled} displayName=${result.displayName}`
  )
  return NextResponse.json(result, { status: 200, headers: NO_STORE })
}

export async function DELETE(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  let body: { username?: unknown } | null = null
  try {
    body = (await req.json()) as { username?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE })
  }

  const username = typeof body?.username === 'string' ? body.username : ''
  const result = await deleteUserByAdmin(username)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE })
  }

  void recordAdminAudit('user_delete', result.username, 'account + portfolios purged')
  return NextResponse.json(result, { status: 200, headers: NO_STORE })
}
