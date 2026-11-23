import { NextResponse } from 'next/server'
import { getActiveBannerPromo } from '@/lib/server/promo'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { enabled, promo } = await getActiveBannerPromo()
    if (!enabled || !promo) {
      return NextResponse.json(
        { enabled: false, promo: null },
        { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } }
      )
    }

    const remainingMs = Math.max(0, Date.parse(promo.expiresAt) - Date.now())
    const remainingHours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)))
    const remainingDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000))

    return NextResponse.json(
      {
        enabled: true,
        promo: {
          code: promo.code,
          displayCode: promo.displayCode,
          credits: promo.credits,
          cvCredits: promo.cvCredits ?? 0,
          priceLabel: promo.priceLabel ?? '$5',
          badgeText: promo.badgeText ?? '-30% OFF',
          bannerMessage:
            promo.bannerMessage ||
            `Get ${promo.cvCredits ?? 5} ATS CVs & ${promo.credits} Portfolio for only ${promo.priceLabel ?? '$5'}`,
          expiresAt: promo.expiresAt,
          remainingDays,
          remainingHours,
        },
      },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } }
    )
  } catch {
    return NextResponse.json(
      { enabled: false, promo: null },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
