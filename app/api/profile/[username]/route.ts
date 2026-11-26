import { NextRequest, NextResponse } from 'next/server'
import { getUserProfile } from '@/lib/server/user-profile'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: { username: string } }
) {
  const profile = await getUserProfile(context.params.username)
  return NextResponse.json(
    { ok: true, profile },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
