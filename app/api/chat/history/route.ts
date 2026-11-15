import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import {
  getUserChatHistory,
  sanitizeChatHistoryPayload,
  saveUserChatHistory,
} from '@/lib/server/chat-sync'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getUserSessionFromRequest } from '@/lib/server/user-session'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const user = getUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const history = await getUserChatHistory(user.username)
  return NextResponse.json(
    {
      ok: true,
      sessions: history?.sessions ?? [],
      docs: history?.docs ?? [],
      activeId: history?.activeId ?? 'greet',
      updatedAt: history?.updatedAt ?? 0,
    },
    { headers: NO_STORE_HEADERS }
  )
}

export async function PUT(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const user = getUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('chatsync', ip, 60, 60)) {
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE_HEADERS })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const sanitized = sanitizeChatHistoryPayload(body)
  if (!sanitized) {
    return NextResponse.json({ error: 'invalid-or-oversized-history' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const res = await saveUserChatHistory(user.username, sanitized)
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 503, headers: NO_STORE_HEADERS })
  }

  return NextResponse.json({ ok: true, updatedAt: res.updatedAt }, { headers: NO_STORE_HEADERS })
}
