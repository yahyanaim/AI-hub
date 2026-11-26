import { NextResponse } from 'next/server'
import { getStoredUserDisplayName, getUserEmailStatus } from '@/lib/server/user-auth'
import { getUserProfile } from '@/lib/server/user-profile'
import {
  clearUserCookie,
  getUserSessionFromRequest,
  isUserSessionRevokedLocal,
  UserSessionSecretError,
} from '@/lib/server/user-session'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const session = getUserSessionFromRequest(req)
    if (!session) {
      return NextResponse.json(
        { user: null },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (isUserSessionRevokedLocal(session.username, session.iat)) {
      const res = NextResponse.json(
        { user: null },
        { headers: { 'Cache-Control': 'no-store' } }
      )
      clearUserCookie(res)
      return res
    }
    const [displayName, profile, emailStatus] = await Promise.all([
      session.displayName ? Promise.resolve(session.displayName) : getStoredUserDisplayName(session.username),
      getUserProfile(session.username).catch(() => null),
      getUserEmailStatus(session.username).catch(() => ({ emailVerified: false })),
    ])
    return NextResponse.json(
      {
        user: {
          username: session.username,
          displayName: displayName ?? session.username,
          avatarUrl: profile?.avatarUrl,
          emailVerified: Boolean(emailStatus.emailVerified),
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    if (err instanceof UserSessionSecretError) {
      return NextResponse.json(
        { user: null },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    throw err
  }
}
