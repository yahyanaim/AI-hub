import { NextRequest, NextResponse } from 'next/server'
import { incrementLifetimeMetric, recordAdminAudit, recordAdminMetric } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import {
  acquireCreditRequestLock,
  listCvCreditRequests,
  releaseCreditRequestLock,
  resolveCvCreditRequest,
} from '@/lib/server/cv-credit-requests'
import { redeemPortfolioPromoCode } from '@/lib/server/promo'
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

  const locked = await acquireCreditRequestLock(id)
  if (!locked) {
    return NextResponse.json(
      { error: 'Request is already being processed.' },
      { status: 409, headers: NO_STORE_HEADERS }
    )
  }

  try {
    const all = await listCvCreditRequests()
    const target = all.find((r) => r.id === id)
    if (!target) {
      return NextResponse.json({ error: 'request not found' }, { status: 404, headers: NO_STORE_HEADERS })
    }
    if (target.status !== 'pending') {
      return NextResponse.json(
        { error: `Request already ${target.status}.`, request: target },
        { status: 409, headers: NO_STORE_HEADERS }
      )
    }

    const nextStatus = action === 'approve' ? 'approved' : 'dismissed'
    const updated = await resolveCvCreditRequest(id, nextStatus)
    if (!updated) {
      return NextResponse.json(
        { error: 'Could not persist request status change.' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }

    if (action === 'approve' && target.username) {
      if (target.promoCode) {
        const redeemed = await redeemPortfolioPromoCode({
          code: target.promoCode,
          username: target.username,
          deviceHash: target.deviceHash ?? undefined,
        })
        if (!redeemed.ok) {
          await resolveCvCreditRequest(id, 'pending')
          return NextResponse.json({ error: redeemed.error }, { status: redeemed.status, headers: NO_STORE_HEADERS })
        }
        void recordAdminMetric('promo_redeemed')
        void incrementLifetimeMetric('promo_redeemed')
        if (redeemed.cvCreditsAdded > 0) {
          void recordAdminMetric('cv_pack_paid_ok')
          void incrementLifetimeMetric('cv_pack_paid_ok')
        }
        if (redeemed.creditsAdded > 0) {
          void recordAdminMetric('portfolio_paid_ok')
          void incrementLifetimeMetric('portfolio_paid_ok')
        }
      } else if (target.kind === 'portfolio') {
        const granted = await grantPortfolioCredits(target.username, 1)
        if (!granted.ok) {
          await resolveCvCreditRequest(id, 'pending')
          return NextResponse.json({ error: granted.error }, { status: 503, headers: NO_STORE_HEADERS })
        }
        void recordAdminMetric('portfolio_paid_ok')
        void incrementLifetimeMetric('portfolio_paid_ok')
      } else if (target.kind === 'bundle') {
        const grantedCv = await grantCvBonusCredits(target.username, 10)
        if (!grantedCv.ok) {
          await resolveCvCreditRequest(id, 'pending')
          return NextResponse.json({ error: grantedCv.error }, { status: 503, headers: NO_STORE_HEADERS })
        }
        const grantedPortfolio = await grantPortfolioCredits(target.username, 1)
        if (!grantedPortfolio.ok) {
          await resolveCvCreditRequest(id, 'pending')
          return NextResponse.json({ error: grantedPortfolio.error }, { status: 503, headers: NO_STORE_HEADERS })
        }
        void recordAdminMetric('cv_pack_paid_ok')
        void incrementLifetimeMetric('cv_pack_paid_ok')
        void recordAdminMetric('portfolio_paid_ok')
        void incrementLifetimeMetric('portfolio_paid_ok')
      } else {
        const granted = await grantCvBonusCredits(target.username, 10)
        if (!granted.ok) {
          await resolveCvCreditRequest(id, 'pending')
          return NextResponse.json({ error: granted.error }, { status: 503, headers: NO_STORE_HEADERS })
        }
        void recordAdminMetric('cv_pack_paid_ok')
        void incrementLifetimeMetric('cv_pack_paid_ok')
      }
    }

    const kindAuditLabel = target.promoCode
      ? `promo(${target.promoCode})`
      : target.kind === 'portfolio'
        ? 'portfolio($3)'
        : target.kind === 'bundle'
          ? 'bundle_10cv_1portfolio($5)'
          : 'cv_pack($5)'
    void recordAdminAudit(
      `receipt_${nextStatus}`,
      target.username || id,
      `${kindAuditLabel} id=${id}`
    )
    return NextResponse.json({ ok: true, request: updated }, { headers: NO_STORE_HEADERS })
  } finally {
    await releaseCreditRequestLock(id)
  }
}
