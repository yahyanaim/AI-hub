import { NextRequest, NextResponse } from 'next/server'
import { recordAdminMetric, recordAdminMetricsBatch } from '@/lib/server/admin-metrics'
import { isCrossSiteRequest } from '@/lib/server/auth'
import {
  applyChatHistoryPatch,
  getUserChatHistoryIfModified,
  sanitizeChatHistoryPayload,
  saveUserChatHistory,
  type ChatHistoryPatchInput,
} from '@/lib/server/chat-sync'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

function parseIfNoneMatchRev(header: string | null): number | undefined {
  if (!header) return undefined
  const clean = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '')
  if (!/^\d+$/.test(clean)) return undefined
  const n = Number.parseInt(clean, 10)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

export async function GET(req: NextRequest) {
  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const ifNoneMatchRev = parseIfNoneMatchRev(req.headers.get('if-none-match'))
  const result = await getUserChatHistoryIfModified(user.username, ifNoneMatchRev)

  if (result.notModified) {
    const etag = `"${result.rev}"`
    void recordAdminMetricsBatch({ sync_get: 1, sync_304: 1 })
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, ...NO_STORE_HEADERS },
    })
  }

  const history = result.history
  const rev = history?.rev ?? 0
  const etag = `"${rev}"`
  void recordAdminMetric('sync_get', 1)
  return NextResponse.json(
    {
      ok: true,
      rev,
      sessions: history?.sessions ?? [],
      docs: history?.docs ?? [],
      activeId: history?.activeId ?? 'greet',
      updatedAt: history?.updatedAt ?? 0,
    },
    { headers: { ETag: etag, ...NO_STORE_HEADERS } }
  )
}

export async function PATCH(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('chatsync', ip, 45, 60)) {
    void recordAdminMetric('rl_429', 1)
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE_HEADERS })
  }

  let body: ChatHistoryPatchInput
  try {
    body = (await req.json()) as ChatHistoryPatchInput
  } catch {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  if (!body || typeof body !== 'object') {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: 'invalid-patch' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const res = await applyChatHistoryPatch(user.username, body)
  if (!res.ok) {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE_HEADERS })
  }

  if (!res.unchanged) {
    void recordAdminMetricsBatch(
      {
        sync_write: 1,
        sync_bytes: res.rawBytes,
        sync_stored_bytes: res.storedBytes,
      },
      res.rawBytes
    )
  }

  return NextResponse.json(
    {
      ok: true,
      rev: res.rev,
      updatedAt: res.updatedAt,
      merged: res.merged,
      ...(res.merged ? { history: res.history } : {}),
    },
    { headers: { ETag: `"${res.rev}"`, ...NO_STORE_HEADERS } }
  )
}

export async function PUT(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('chatsync', ip, 45, 60)) {
    void recordAdminMetric('rl_429', 1)
    return NextResponse.json({ error: 'rate-limited' }, { status: 429, headers: NO_STORE_HEADERS })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const sanitized = sanitizeChatHistoryPayload(body)
  if (!sanitized) {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: 'invalid-or-oversized-history' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const baseRev =
    body && typeof body === 'object' && typeof (body as { baseRev?: unknown }).baseRev === 'number'
      ? (body as { baseRev: number }).baseRev
      : undefined

  const res = await saveUserChatHistory(user.username, sanitized, baseRev)
  if (!res.ok) {
    void recordAdminMetric('sync_err', 1)
    return NextResponse.json({ error: res.error }, { status: res.status, headers: NO_STORE_HEADERS })
  }

  if (!res.unchanged) {
    void recordAdminMetricsBatch(
      {
        sync_write: 1,
        sync_bytes: res.rawBytes,
        sync_stored_bytes: res.storedBytes,
      },
      res.rawBytes
    )
  }

  return NextResponse.json(
    {
      ok: true,
      rev: res.rev,
      updatedAt: res.updatedAt,
      merged: res.merged,
      ...(res.merged ? { history: res.history } : {}),
    },
    { headers: { ETag: `"${res.rev}"`, ...NO_STORE_HEADERS } }
  )
}
