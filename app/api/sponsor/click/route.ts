import { NextRequest, NextResponse } from 'next/server'
import {
  getActiveSponsorSlotById,
  incrementSponsorClick,
  isSafeHttpUrl,
} from '@/lib/server/sponsors'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? ''
  const slot = await getActiveSponsorSlotById(id)
  if (!slot || !isSafeHttpUrl(slot.targetUrl)) {
    return NextResponse.json(
      { error: 'Sponsor slot not found or inactive.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  await incrementSponsorClick(slot.id)

  const dest = new URL(slot.targetUrl)
  if (!dest.searchParams.has('utm_source')) {
    dest.searchParams.set('utm_source', 'aihubtools')
  }
  if (!dest.searchParams.has('utm_medium')) {
    dest.searchParams.set('utm_medium', 'partner')
  }
  if (!dest.searchParams.has('utm_campaign')) {
    dest.searchParams.set('utm_campaign', slot.placement)
  }

  return NextResponse.redirect(dest.toString(), {
    status: 302,
    headers: { 'Cache-Control': 'no-store' },
  })
}
