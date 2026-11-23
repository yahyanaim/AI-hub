import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { redisEval, isRedisConfigured } from '@/lib/server/redis'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { hmacIdentifier } from '@/lib/server/visitor'

const ATOMIC_SIGNUP_COUNT_LUA = `
local ok = redis.call('SET', KEYS[1], '1', 'EX', ARGV[1], 'NX')
if not ok then
  return -1
end
return redis.call('INCR', KEYS[2])
`

/**
 * Signup counter endpoint. Requires same-origin CSRF check and an active signed-in
 * user session, keyed per user so scripts/third parties cannot inflate the counter.
 */
export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ ok: false, error: 'forbidden-cross-site' }, { status: 403 })
  }
  if (!isRedisConfigured()) {
    // Silent no-op during local dev / before Upstash is wired up on Vercel.
    return NextResponse.json({ ok: false, reason: 'redis-not-configured' }, { status: 200 })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const userHash = hmacIdentifier('usr', user.username)
  const rlKey = `aihunt:rl:signup:u:${userHash}`

  const count = await redisEval<number>(
    ATOMIC_SIGNUP_COUNT_LUA,
    [rlKey, 'aihunt:signups:count'],
    [60 * 60 * 24 * 365]
  )

  if (count === -1) {
    return NextResponse.json({ ok: true, counted: false })
  }
  if (typeof count !== 'number') {
    return NextResponse.json({ ok: false }, { status: 502 })
  }

  // The incremented value doubles as this member's sequential signup number
  // (verified badge for members 1-1000).
  return NextResponse.json({ ok: true, counted: true, count })
}

// Keep the count unreadable via GET without an admin JWT.
export async function GET() {
  return NextResponse.json({ error: 'not-allowed' }, { status: 405 })
}
