import { NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { attachVisitorCookie, hmacIdentifier, resolveVisitorIdentity } from '@/lib/server/visitor'
import { checkExpensiveAiBotGuard } from '@/lib/server/bot-guard'
import { boundedJson, parseLookup, SocialError } from '@/lib/server/monid/input'
import { enabled } from '@/lib/server/monid/quota'
import { execute } from '@/lib/server/monid/client'

export const runtime = 'nodejs'
export const maxDuration = 45
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers })
export async function POST(request: Request) {
  if (isCrossSiteRequest(request)) return fail('forbidden', 403)
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return fail('input', 415)
  if (!enabled()) return fail('disabled', 503)
  let lookup
  try {
    lookup = parseLookup(await boundedJson(request, 2048))
  } catch {
    return fail('input', 400)
  }
  try {
    const guard = await checkExpensiveAiBotGuard(request, {
      expectedAction: 'social',
      maxContentLengthBytes: 2048,
    })
    if (!guard.ok) return fail('forbidden', guard.status)
    const identity = resolveVisitorIdentity(request)
    const session = identity.accountUsername ? await getActiveUserSessionFromRequest(request) : null
    if (identity.accountUsername && !session) return fail('forbidden', 403)
    const data = await execute(lookup, {
      ip: identity.ipHash,
      device: hmacIdentifier('dev', identity.rawDeviceId),
      user: session ? hmacIdentifier('usr', session.username) : undefined,
    })
    const response = NextResponse.json(data, { headers })
    attachVisitorCookie(response, identity)
    return response
  } catch (error) {
    return error instanceof SocialError ? fail(error.code, error.status) : fail('offline', 503)
  }
}
