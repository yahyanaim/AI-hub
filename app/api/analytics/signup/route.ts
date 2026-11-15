import { NextRequest, NextResponse } from 'next/server'
import { redisEval, isRedisConfigured } from '@/lib/server/redis'
import { getClientIp } from '@/lib/server/visitor'

const ATOMIC_SIGNUP_COUNT_LUA = `
local ok = redis.call('SET', KEYS[1], '1', 'EX', ARGV[1], 'NX')
if not ok then
  return -1
end
return redis.call('INCR', KEYS[2])
`

/**
 * Signup counter endpoint. Called fire-and-forget by the client when a new
 * account is created. Rate-limited per IP so reload scripts can't inflate the
 * number, and only the bare count is stored — no personal data.
 */
export async function POST(req: NextRequest) {
  if (!isRedisConfigured()) {
    // Silent no-op during local dev / before Upstash is wired up on Vercel.
    return NextResponse.json({ ok: false, reason: 'redis-not-configured' }, { status: 200 })
  }

  const ip = getClientIp(req)
  const rlKey = `aihunt:rl:signup:${ip}`

  const count = await redisEval<number>(
    ATOMIC_SIGNUP_COUNT_LUA,
    [rlKey, 'aihunt:signups:count'],
    [60 * 60]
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
