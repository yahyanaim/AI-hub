import { NextResponse } from 'next/server'
import { getStoredUserDisplayName, getUserEmailStatus } from '@/lib/server/user-auth'
import { getUserProfile } from '@/lib/server/user-profile'
import { isFailClosedMode, isRedisConfigured, redisCommandResult } from '@/lib/server/redis'
import {
  clearUserCookie,
  getUserSessionFromRequest,
  isRevocationRawBlocked,
  isUserSessionRevoked,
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

    const uname = session.username.trim().toLowerCase()

    // Fast path: 1 single Redis MGET covers revocation, user record (emailVerified + legacy displayName), and avatarUrl
    if (isRedisConfigured()) {
      const mget = await redisCommandResult<Array<string | null>>([
        'MGET',
        `aihunt:user:revoked:${uname}`,
        `aihunt:user:${uname}`,
        `aihunt:user:profile:v1:${uname}`,
      ])
      if (!mget.ok) {
        if (isFailClosedMode()) {
          return NextResponse.json(
            { user: null, error: 'Session verification temporarily unavailable.' },
            { status: 503, headers: { 'Cache-Control': 'no-store' } }
          )
        }
      } else {
        const vals = Array.isArray(mget.result) ? mget.result : []
        if (isRevocationRawBlocked(vals[0], session.iat)) {
          const res = NextResponse.json(
            { user: null },
            { headers: { 'Cache-Control': 'no-store' } }
          )
          clearUserCookie(res)
          return res
        }

        let displayName = session.displayName
        let emailVerified = false
        if (typeof vals[1] === 'string' && vals[1]) {
          try {
            const parsed = JSON.parse(vals[1]) as { displayName?: string; emailVerified?: boolean }
            if (!displayName && typeof parsed.displayName === 'string' && parsed.displayName) {
              displayName = parsed.displayName
            }
            emailVerified = Boolean(parsed.emailVerified)
          } catch {
            // ignore malformed JSON
          }
        }

        let avatarUrl: string | undefined
        if (typeof vals[2] === 'string' && vals[2]) {
          try {
            const parsed = JSON.parse(vals[2]) as { avatarUrl?: string }
            if (typeof parsed.avatarUrl === 'string' && parsed.avatarUrl) {
              avatarUrl = parsed.avatarUrl
            }
          } catch {
            // ignore malformed JSON
          }
        }

        return NextResponse.json(
          {
            user: {
              username: session.username,
              displayName: displayName ?? session.username,
              avatarUrl,
              emailVerified,
            },
          },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    if (await isUserSessionRevoked(session.username, session.iat)) {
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
