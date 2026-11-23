import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import {
  createOrUpdatePromoCode,
  deletePromoCode,
  extendPromoCode,
  isPromoBannerEnabled,
  listPromoCodes,
  setFeaturedBannerPromo,
  setPromoBannerEnabled,
  togglePromoCodeActive,
} from '@/lib/server/promo'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }
  const [promos, bannerEnabled] = await Promise.all([listPromoCodes(), isPromoBannerEnabled()])
  return NextResponse.json({ ok: true, promos, bannerEnabled }, { headers: NO_STORE_HEADERS })
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  let body: {
    code?: unknown
    credits?: unknown
    cvCredits?: unknown
    validDays?: unknown
    priceLabel?: unknown
    badgeText?: unknown
    bannerMessage?: unknown
    showOnBanner?: unknown
    maxRedemptions?: unknown
  } | null = null
  try {
    body = (await req.json()) as {
      code?: unknown
      credits?: unknown
      cvCredits?: unknown
      validDays?: unknown
      priceLabel?: unknown
      badgeText?: unknown
      bannerMessage?: unknown
      showOnBanner?: unknown
      maxRedemptions?: unknown
    }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const code = typeof body?.code === 'string' ? body.code : ''
  const credits = typeof body?.credits === 'number' ? body.credits : 1
  const cvCredits = typeof body?.cvCredits === 'number' ? body.cvCredits : 5
  const validDays = typeof body?.validDays === 'number' ? body.validDays : 7
  const priceLabel = typeof body?.priceLabel === 'string' ? body.priceLabel : ''
  const badgeText = typeof body?.badgeText === 'string' ? body.badgeText : ''
  const bannerMessage = typeof body?.bannerMessage === 'string' ? body.bannerMessage : ''
  const showOnBanner = typeof body?.showOnBanner === 'boolean' ? body.showOnBanner : true
  const maxRedemptions =
    typeof body?.maxRedemptions === 'number' && body.maxRedemptions > 0 ? body.maxRedemptions : null

  const res = await createOrUpdatePromoCode({
    code,
    credits,
    cvCredits,
    validDays,
    priceLabel,
    badgeText,
    bannerMessage,
    showOnBanner,
    maxRedemptions,
    active: true,
  })
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400, headers: NO_STORE_HEADERS })
  }
  void recordAdminAudit(
    'promo_upsert',
    res.promo.displayCode,
    `credits=${res.promo.credits} cv=${res.promo.cvCredits ?? 0} days=${validDays} price=${res.promo.priceLabel ?? ''} banner=${showOnBanner}`
  )
  const promos = await listPromoCodes()
  return NextResponse.json({ ok: true, promo: res.promo, promos }, { headers: NO_STORE_HEADERS })
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  let body: {
    code?: unknown
    active?: unknown
    bannerEnabled?: unknown
    showOnBanner?: unknown
    extendDays?: unknown
  } | null = null
  try {
    body = (await req.json()) as {
      code?: unknown
      active?: unknown
      bannerEnabled?: unknown
      showOnBanner?: unknown
      extendDays?: unknown
    }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  // Global home-page promo banner toggle
  if (typeof body?.bannerEnabled === 'boolean' && typeof body?.code !== 'string') {
    const ok = await setPromoBannerEnabled(body.bannerEnabled)
    if (!ok) {
      return NextResponse.json({ error: 'Could not update banner visibility.' }, { status: 500, headers: NO_STORE_HEADERS })
    }
    void recordAdminAudit('promo_banner_toggle', 'home_banner', `enabled=${body.bannerEnabled}`)
    return NextResponse.json({ ok: true, bannerEnabled: body.bannerEnabled }, { headers: NO_STORE_HEADERS })
  }

  const code = typeof body?.code === 'string' ? body.code : ''
  if (!code) {
    return NextResponse.json({ error: 'code is required' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  if (body?.showOnBanner === true) {
    const res = await setFeaturedBannerPromo(code)
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 404, headers: NO_STORE_HEADERS })
    }
    void recordAdminAudit('promo_feature_banner', code)
    return NextResponse.json({ ok: true, promos: res.promos }, { headers: NO_STORE_HEADERS })
  }

  if (typeof body?.extendDays === 'number' && body.extendDays > 0) {
    const res = await extendPromoCode(code, body.extendDays)
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 404, headers: NO_STORE_HEADERS })
    }
    void recordAdminAudit('promo_extend', res.promo.displayCode, `addDays=${body.extendDays}`)
    return NextResponse.json({ ok: true, promo: res.promo }, { headers: NO_STORE_HEADERS })
  }

  const active = typeof body?.active === 'boolean' ? body.active : true
  const res = await togglePromoCodeActive(code, active)
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 404, headers: NO_STORE_HEADERS })
  }
  void recordAdminAudit('promo_toggle', res.promo.displayCode, `active=${res.promo.active}`)
  return NextResponse.json({ ok: true, promo: res.promo }, { headers: NO_STORE_HEADERS })
}

export async function DELETE(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }
  const code = req.nextUrl.searchParams.get('code')?.trim() || ''
  if (!code) {
    return NextResponse.json({ error: 'code is required' }, { status: 400, headers: NO_STORE_HEADERS })
  }
  const ok = await deletePromoCode(code)
  if (ok) void recordAdminAudit('promo_delete', code)
  return NextResponse.json({ ok }, { status: ok ? 200 : 404, headers: NO_STORE_HEADERS })
}
