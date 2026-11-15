import 'server-only'
import { isFailClosedMode, isRedisConfigured, redisCommand } from '@/lib/server/redis'
import { hmacIdentifier } from '@/lib/server/visitor'

export type SyncedChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

export type SyncedChatSession = {
  id: string
  title: string
  updatedAt: number
  messages: SyncedChatMessage[]
}

export type SyncedChatDoc = {
  id: string
  title: string
  body: string
  createdAt: number
}

export type SyncedChatHistory = {
  sessions: SyncedChatSession[]
  docs: SyncedChatDoc[]
  activeId: string
  updatedAt: number
}

const CHAT_SYNC_PREFIX = 'aihunt:chat_sync:'
const CHAT_SYNC_TTL_SECONDS = 60 * 60 * 24 * 90 // 90 days
const MAX_SESSIONS = 40
const MAX_DOCS = 30
const MAX_MESSAGES_PER_SESSION = 120
const MAX_PAYLOAD_BYTES = 1_500_000 // 1.5 MB cap per user

const memChatSync = new Map<string, SyncedChatHistory>()

export function __resetChatSyncForTests(): void {
  memChatSync.clear()
}

function chatSyncKey(username: string): string {
  return `${CHAT_SYNC_PREFIX}${hmacIdentifier('usr', username.trim().toLowerCase())}`
}

export function sanitizeChatHistoryPayload(raw: unknown): SyncedChatHistory | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  const sessionsRaw = Array.isArray(obj.sessions) ? obj.sessions : []
  const docsRaw = Array.isArray(obj.docs) ? obj.docs : []

  const sessions: SyncedChatSession[] = []
  for (const s of sessionsRaw.slice(0, MAX_SESSIONS)) {
    if (!s || typeof s !== 'object') continue
    const sr = s as Record<string, unknown>
    if (typeof sr.id !== 'string' || !sr.id.trim() || sr.id === 'greet') continue
    const title = typeof sr.title === 'string' ? sr.title.slice(0, 200) : 'New chat'
    const updatedAt = typeof sr.updatedAt === 'number' && Number.isFinite(sr.updatedAt) ? sr.updatedAt : Date.now()
    const msgsRaw = Array.isArray(sr.messages) ? sr.messages : []
    const messages: SyncedChatMessage[] = []
    for (const m of msgsRaw.slice(-MAX_MESSAGES_PER_SESSION)) {
      if (!m || typeof m !== 'object') continue
      const mr = m as Record<string, unknown>
      if ((mr.role === 'user' || mr.role === 'assistant') && typeof mr.content === 'string') {
        messages.push({ role: mr.role, content: mr.content.slice(0, 60_000) })
      }
    }
    sessions.push({
      id: sr.id.slice(0, 80),
      title,
      updatedAt,
      messages,
    })
  }

  const docs: SyncedChatDoc[] = []
  for (const d of docsRaw.slice(0, MAX_DOCS)) {
    if (!d || typeof d !== 'object') continue
    const dr = d as Record<string, unknown>
    if (typeof dr.id !== 'string' || !dr.id.trim() || typeof dr.body !== 'string') continue
    docs.push({
      id: dr.id.slice(0, 80),
      title: typeof dr.title === 'string' ? dr.title.slice(0, 200) : 'Document',
      body: dr.body.slice(0, 120_000),
      createdAt: typeof dr.createdAt === 'number' && Number.isFinite(dr.createdAt) ? dr.createdAt : Date.now(),
    })
  }

  const activeId = typeof obj.activeId === 'string' ? obj.activeId.slice(0, 80) : 'greet'
  const updatedAt = Date.now()

  const result: SyncedChatHistory = { sessions, docs, activeId, updatedAt }
  if (Buffer.byteLength(JSON.stringify(result), 'utf8') > MAX_PAYLOAD_BYTES) {
    return null
  }
  return result
}

export async function getUserChatHistory(username: string): Promise<SyncedChatHistory | null> {
  const key = chatSyncKey(username)
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', key])
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as SyncedChatHistory
        if (parsed && Array.isArray(parsed.sessions) && Array.isArray(parsed.docs)) {
          return parsed
        }
      } catch {
        return null
      }
    }
    return null
  }
  if (isFailClosedMode()) return null
  return memChatSync.get(key) ?? null
}

export async function saveUserChatHistory(
  username: string,
  history: SyncedChatHistory
): Promise<{ ok: true; updatedAt: number } | { ok: false; error: string }> {
  const key = chatSyncKey(username)
  const serialized = JSON.stringify(history)
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: 'Chat history exceeds maximum sync size.' }
  }

  if (isRedisConfigured()) {
    const res = await redisCommand<string>([
      'SET',
      key,
      serialized,
      'EX',
      String(CHAT_SYNC_TTL_SECONDS),
    ])
    if (res !== null) {
      return { ok: true, updatedAt: history.updatedAt }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Chat sync service is temporarily unavailable.' }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Chat sync service is not configured.' }
  }

  memChatSync.set(key, history)
  return { ok: true, updatedAt: history.updatedAt }
}
