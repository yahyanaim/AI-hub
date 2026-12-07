import { NextRequest, NextResponse } from 'next/server'
import { getUserProfile } from '@/lib/server/user-profile'
import { getUserEmailStatus } from '@/lib/server/user-auth'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ username: string }> }
) {
  const { username } = await context.params
  const [profile, emailStatus] = await Promise.all([
    getUserProfile(username),
    getUserEmailStatus(username).catch(() => ({ emailVerified: false })),
  ])
  return NextResponse.json(
    { ok: true, profile, emailVerified: Boolean(emailStatus.emailVerified) },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
