import { NextResponse } from 'next/server'
import { listActivePublicSponsorSlots } from '@/lib/server/sponsors'

export const dynamic = 'force-dynamic'

export async function GET() {
  const slots = await listActivePublicSponsorSlots()
  return NextResponse.json(
    { slots },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}
