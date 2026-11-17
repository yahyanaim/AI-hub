import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import {
  listCvCreditRequests,
  resolveCvCreditRequest,
} from '@/lib/server/cv-credit-requests'
import { grantCvBonusCredits, grantPortfolioCredits } from '@/lib/server/quota'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const requests = await listCvCreditRequests()
  return NextResponse.json({ requests }, { headers: NO_STORE_HEADERS })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  let body: { id?: unknown; action?: unknown } | null = null
  try {
    body = (await req.json()) as { id?: unknown; action?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const id = typeof body?.id === 'string' ? body.id.trim() : ''
  const action = body?.action === 'approve' || body?.action === 'dismiss' ? body.action : null
  if (!id || !action) {
    return NextResponse.json({ error: 'id and action (approve|dismiss) are required' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const all = await listCvCreditRequests()
  const target = all.find((r) => r.id === id)
  if (!target) {
    return NextResponse.json({ error: 'request not found' }, { status: 404, headers: NO_STORE_HEADERS })
  }

  if (action === 'approve' && target.username && target.status === 'pending') {
    if (target.kind === 'portfolio') {
      const granted = await grantPortfolioCredits(target.username, 1)
      if (!granted.ok) {
        return NextResponse.json({ error: granted.error }, { status: 503, headers: NO_STORE_HEADERS })
      }
    } else {
      const granted = await grantCvBonusCredits(target.username, 10)
      if (!granted.ok) {
        return NextResponse.json({ error: granted.error }, { status: 503, headers: NO_STORE_HEADERS })
      }
    }
  }

  const updated = await resolveCvCreditRequest(id, action === 'approve' ? 'approved' : 'dismissed')
  return NextResponse.json({ ok: true, request: updated }, { headers: NO_STORE_HEADERS })
}
