import 'server-only'
import { gunzipSync, gzipSync } from 'node:zlib'
import {
  cloudinaryDestroyRaw,
  cloudinaryDownloadUrl,
  cloudinaryUploadRaw,
  isCloudinaryConfigured,
} from '@/lib/server/cloudinary'
import { isFailClosedMode, isRedisConfigured, redisCommand } from '@/lib/server/redis'
import { hmacIdentifier } from '@/lib/server/visitor'

export type SyncedChatMessage = {
  role: 'user' | 'assistant'
  content: string
  /** Server signature of an assistant reply (see lib/server/chat-context.ts). */
  sig?: string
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
  rev: number
  sessions: SyncedChatSession[]
  docs: SyncedChatDoc[]
  activeId: string
  updatedAt: number
}

export type ChatHistoryPatchInput = {
  baseRev?: number
  upsertSessions?: unknown[]
  deleteSessionIds?: unknown[]
  upsertDocs?: unknown[]
  deleteDocIds?: unknown[]
  activeId?: string
}

const CHAT_SYNC_PREFIX = 'aihunt:chat_sync:'
const CHAT_SYNC_TTL_SECONDS = 60 * 60 * 24 * 90 // 90 days
const GZ_PREFIX = 'gz:'
const MAX_SESSIONS = 40
const MAX_DOCS = 30
const MAX_MESSAGES_PER_SESSION = 120
const MAX_PAYLOAD_BYTES = 1_000_000 // 1 MB uncompressed cap per user

const memChatSync = new Map<string, string>()

export function __resetChatSyncForTests(): void {
  memChatSync.clear()
}

function chatSyncKey(username: string): string {
  return `${CHAT_SYNC_PREFIX}${hmacIdentifier('usr', username.trim().toLowerCase())}`
}

function chatDocsPublicId(syncKey: string): string {
  const userHash = syncKey.startsWith(CHAT_SYNC_PREFIX)
    ? syncKey.slice(CHAT_SYNC_PREFIX.length)
    : syncKey
  return `aihunt/chat-docs/${userHash}.json.gz`
}

function sanitizeSessions(rawList: unknown[]): SyncedChatSession[] {
  const out: SyncedChatSession[] = []
  for (const s of rawList.slice(0, MAX_SESSIONS)) {
    if (!s || typeof s !== 'object') continue
    const sr = s as Record<string, unknown>
    if (typeof sr.id !== 'string' || !sr.id.trim() || sr.id === 'greet') continue
    const title = typeof sr.title === 'string' ? sr.title.slice(0, 200) : 'New chat'
    const updatedAt =
      typeof sr.updatedAt === 'number' && Number.isFinite(sr.updatedAt) ? sr.updatedAt : Date.now()
    const msgsRaw = Array.isArray(sr.messages) ? sr.messages : []
    const messages: SyncedChatMessage[] = []
    for (const m of msgsRaw.slice(-MAX_MESSAGES_PER_SESSION)) {
      if (!m || typeof m !== 'object') continue
      const mr = m as Record<string, unknown>
      if ((mr.role === 'user' || mr.role === 'assistant') && typeof mr.content === 'string') {
        const sig =
          mr.role === 'assistant' && typeof mr.sig === 'string' && /^[A-Za-z0-9_-]{43}$/.test(mr.sig)
            ? mr.sig
            : undefined
        messages.push({ role: mr.role, content: mr.content.slice(0, 60_000), ...(sig ? { sig } : {}) })
      }
    }
    out.push({
      id: sr.id.slice(0, 80),
      title,
      updatedAt,
      messages,
    })
  }
  return out
}

function sanitizeDocs(rawList: unknown[]): SyncedChatDoc[] {
  const out: SyncedChatDoc[] = []
  for (const d of rawList.slice(0, MAX_DOCS)) {
    if (!d || typeof d !== 'object') continue
    const dr = d as Record<string, unknown>
    if (typeof dr.id !== 'string' || !dr.id.trim() || typeof dr.body !== 'string') continue
    out.push({
      id: dr.id.slice(0, 80),
      title: typeof dr.title === 'string' ? dr.title.slice(0, 200) : 'Document',
      body: dr.body.slice(0, 120_000),
      createdAt:
        typeof dr.createdAt === 'number' && Number.isFinite(dr.createdAt) ? dr.createdAt : Date.now(),
    })
  }
  return out
}

function encodeStoredHistory(history: SyncedChatHistory): {
  encoded: string
  rawBytes: number
  storedBytes: number
} {
  const json = JSON.stringify(history)
  const rawBytes = Buffer.byteLength(json, 'utf8')
  const gz = gzipSync(Buffer.from(json, 'utf8'))
  const gzEncoded = `${GZ_PREFIX}${gz.toString('base64')}`
  const encoded = gzEncoded.length < json.length ? gzEncoded : json
  return {
    encoded,
    rawBytes,
    storedBytes: Buffer.byteLength(encoded, 'utf8'),
  }
}

type StoredChatHistory = SyncedChatHistory & { docsUrl?: string }

function decodeStoredHistory(raw: string): StoredChatHistory | null {
  try {
    const jsonStr = raw.startsWith(GZ_PREFIX)
      ? gunzipSync(Buffer.from(raw.slice(GZ_PREFIX.length), 'base64')).toString('utf8')
      : raw
    const parsed = JSON.parse(jsonStr) as Partial<StoredChatHistory>
    if (!parsed || !Array.isArray(parsed.sessions) || !Array.isArray(parsed.docs)) {
      return null
    }
    return {
      rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? parsed.rev : 0,
      sessions: parsed.sessions,
      docs: parsed.docs,
      docsUrl: typeof parsed.docsUrl === 'string' ? parsed.docsUrl : undefined,
      activeId: typeof parsed.activeId === 'string' ? parsed.activeId : 'greet',
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    }
  } catch {
    return null
  }
}

export function sanitizeChatHistoryPayload(raw: unknown): SyncedChatHistory | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  const sessions = sanitizeSessions(Array.isArray(obj.sessions) ? obj.sessions : [])
  const docs = sanitizeDocs(Array.isArray(obj.docs) ? obj.docs : [])
  const activeId = typeof obj.activeId === 'string' ? obj.activeId.slice(0, 80) : 'greet'
  const rev = typeof obj.rev === 'number' && Number.isFinite(obj.rev) && obj.rev >= 0 ? Math.floor(obj.rev) : 0
  const updatedAt = Date.now()

  const result: SyncedChatHistory = { rev, sessions, docs, activeId, updatedAt }
  if (Buffer.byteLength(JSON.stringify(result), 'utf8') > MAX_PAYLOAD_BYTES) {
    return null
  }
  return result
}

function mergeSessions(
  base: SyncedChatSession[],
  incoming: SyncedChatSession[],
  deleteIds: Set<string>
): SyncedChatSession[] {
  const map = new Map<string, SyncedChatSession>()
  for (const s of base) {
    if (!deleteIds.has(s.id)) map.set(s.id, s)
  }
  for (const s of incoming) {
    if (deleteIds.has(s.id)) continue
    const prev = map.get(s.id)
    if (!prev || s.updatedAt >= prev.updatedAt) {
      map.set(s.id, s)
    }
  }
  return Array.from(map.values())
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, MAX_SESSIONS)
}

function mergeDocs(
  base: SyncedChatDoc[],
  incoming: SyncedChatDoc[],
  deleteIds: Set<string>
): SyncedChatDoc[] {
  const map = new Map<string, SyncedChatDoc>()
  for (const d of base) {
    if (!deleteIds.has(d.id)) map.set(d.id, d)
  }
  for (const d of incoming) {
    if (deleteIds.has(d.id)) continue
    map.set(d.id, d)
  }
  return Array.from(map.values())
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, MAX_DOCS)
}

async function readRawStoredHistory(username: string): Promise<{ key: string; stored: StoredChatHistory | null }> {
  const key = chatSyncKey(username)
  let stored: StoredChatHistory | null = null
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', key])
    if (typeof raw === 'string' && raw.trim()) {
      stored = decodeStoredHistory(raw)
    }
  } else if (isFailClosedMode()) {
    return { key, stored: null }
  } else {
    const memRaw = memChatSync.get(key)
    stored = memRaw ? decodeStoredHistory(memRaw) : null
  }
  return { key, stored }
}

async function hydrateDocsFromStored(stored: StoredChatHistory): Promise<SyncedChatDoc[]> {
  let docs = stored.docs
  if (stored.docsUrl && docs.length === 0) {
    const cloudBuf = await cloudinaryDownloadUrl(stored.docsUrl)
    if (cloudBuf) {
      try {
        const parsedDocs = JSON.parse(gunzipSync(cloudBuf).toString('utf8'))
        if (Array.isArray(parsedDocs)) {
          docs = sanitizeDocs(parsedDocs)
        }
      } catch {
        // Keep empty docs if Cloudinary payload is unreadable
      }
    }
  }
  return docs
}

export async function getUserChatHistoryIfModified(
  username: string,
  ifNoneMatchRev?: number
): Promise<
  | { notModified: true; rev: number }
  | { notModified: false; history: SyncedChatHistory | null }
> {
  const { stored } = await readRawStoredHistory(username)
  const rev = stored?.rev ?? 0
  // Check ETag revision BEFORE downloading Cloudinary docs archive
  if (typeof ifNoneMatchRev === 'number' && Number.isFinite(ifNoneMatchRev) && ifNoneMatchRev === rev) {
    return { notModified: true, rev }
  }
  if (!stored) {
    return { notModified: false, history: null }
  }
  const docs = await hydrateDocsFromStored(stored)
  return {
    notModified: false,
    history: {
      rev: stored.rev,
      // Defense in depth: every write is sanitized already, but re-check what
      // comes back from Redis so a bad or legacy record can't reach the client.
      sessions: sanitizeSessions(stored.sessions),
      docs,
      activeId: stored.activeId,
      updatedAt: stored.updatedAt,
    },
  }
}

export async function getUserChatHistory(username: string): Promise<SyncedChatHistory | null> {
  const res = await getUserChatHistoryIfModified(username)
  return res.notModified ? null : res.history
}

async function persistEncodedHistory(
  key: string,
  history: SyncedChatHistory,
  opts: { preserveDocsUrl?: string } = {}
): Promise<
  | { ok: true; rev: number; updatedAt: number; rawBytes: number; storedBytes: number }
  | { ok: false; error: string; status: number }
> {
  const totalRawBytes = Buffer.byteLength(JSON.stringify(history), 'utf8')
  if (totalRawBytes > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: 'Chat history exceeds maximum sync size.', status: 413 }
  }

  let historyForRedis: StoredChatHistory = history
  if (opts.preserveDocsUrl) {
    // Docs were untouched by this PATCH — keep the existing Cloudinary archive pointer
    // without downloading or re-uploading unchanged docs.
    historyForRedis = { ...history, docs: [], docsUrl: opts.preserveDocsUrl }
  } else if (isRedisConfigured() && isCloudinaryConfigured()) {
    const publicId = chatDocsPublicId(key)
    if (history.docs.length > 0) {
      const gzDocs = gzipSync(Buffer.from(JSON.stringify(history.docs), 'utf8'))
      const docsUrl = await cloudinaryUploadRaw(publicId, gzDocs, 'application/gzip')
      if (docsUrl) {
        historyForRedis = { ...history, docs: [], docsUrl }
      }
    } else {
      void cloudinaryDestroyRaw(publicId)
    }
  }

  const { encoded, storedBytes } = encodeStoredHistory(historyForRedis)
  const rawBytes = totalRawBytes

  if (isRedisConfigured()) {
    const res = await redisCommand<string>([
      'SET',
      key,
      encoded,
      'EX',
      String(CHAT_SYNC_TTL_SECONDS),
    ])
    if (res !== null) {
      return { ok: true, rev: history.rev, updatedAt: history.updatedAt, rawBytes, storedBytes }
    }
    if (isFailClosedMode()) {
      return { ok: false, error: 'Chat sync service is temporarily unavailable.', status: 503 }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Chat sync service is not configured.', status: 503 }
  }

  memChatSync.set(key, encoded)
  return { ok: true, rev: history.rev, updatedAt: history.updatedAt, rawBytes, storedBytes }
}

function isSameHistoryContent(a: SyncedChatHistory, b: SyncedChatHistory): boolean {
  return (
    a.activeId === b.activeId &&
    JSON.stringify(a.sessions) === JSON.stringify(b.sessions) &&
    JSON.stringify(a.docs) === JSON.stringify(b.docs)
  )
}

export async function saveUserChatHistory(
  username: string,
  history: SyncedChatHistory,
  baseRev?: number
): Promise<
  | {
      ok: true
      rev: number
      updatedAt: number
      merged: boolean
      unchanged?: boolean
      history: SyncedChatHistory
      rawBytes: number
      storedBytes: number
    }
  | { ok: false; error: string; status: number }
> {
  const key = chatSyncKey(username)
  const existing = await getUserChatHistory(username)
  const currentRev = existing?.rev ?? 0

  let nextHistory: SyncedChatHistory
  let merged = false

  if (existing && typeof baseRev === 'number' && baseRev !== currentRev) {
    merged = true
    nextHistory = {
      rev: currentRev + 1,
      sessions: mergeSessions(existing.sessions, history.sessions, new Set()),
      docs: mergeDocs(existing.docs, history.docs, new Set()),
      activeId: history.activeId || existing.activeId,
      updatedAt: Date.now(),
    }
  } else {
    nextHistory = {
      ...history,
      rev: currentRev + 1,
      updatedAt: Date.now(),
    }
  }

  if (existing && !merged && isSameHistoryContent(existing, nextHistory)) {
    return {
      ok: true,
      rev: existing.rev,
      updatedAt: existing.updatedAt,
      merged: false,
      unchanged: true,
      history: existing,
      rawBytes: 0,
      storedBytes: 0,
    }
  }

  const saved = await persistEncodedHistory(key, nextHistory)
  if (!saved.ok) return saved
  return {
    ok: true,
    rev: saved.rev,
    updatedAt: saved.updatedAt,
    merged,
    history: nextHistory,
    rawBytes: saved.rawBytes,
    storedBytes: saved.storedBytes,
  }
}

export async function applyChatHistoryPatch(
  username: string,
  patch: ChatHistoryPatchInput
): Promise<
  | {
      ok: true
      rev: number
      updatedAt: number
      merged: boolean
      unchanged?: boolean
      history: SyncedChatHistory
      rawBytes: number
      storedBytes: number
    }
  | { ok: false; error: string; status: number }
> {
  const { key, stored } = await readRawStoredHistory(username)
  const currentRev = stored?.rev ?? 0
  const baseRev =
    typeof patch.baseRev === 'number' && Number.isFinite(patch.baseRev) ? patch.baseRev : currentRev
  const merged = Boolean(stored && baseRev !== currentRev)

  const upsertSessions = sanitizeSessions(
    Array.isArray(patch.upsertSessions) ? patch.upsertSessions : []
  )
  const upsertDocs = sanitizeDocs(Array.isArray(patch.upsertDocs) ? patch.upsertDocs : [])
  const deleteSessionIds = new Set(
    (Array.isArray(patch.deleteSessionIds) ? patch.deleteSessionIds : [])
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.slice(0, 80))
  )
  const deleteDocIds = new Set(
    (Array.isArray(patch.deleteDocIds) ? patch.deleteDocIds : [])
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.slice(0, 80))
  )

  const docsTouched = upsertDocs.length > 0 || deleteDocIds.size > 0
  const canPreserveCloudinaryDocs = Boolean(!docsTouched && !merged && stored?.docsUrl && stored.docs.length === 0)
  const existingSessions = stored ? sanitizeSessions(stored.sessions) : []
  const existingDocs = canPreserveCloudinaryDocs
    ? []
    : stored
      ? await hydrateDocsFromStored(stored)
      : []

  const nextSessions = mergeSessions(existingSessions, upsertSessions, deleteSessionIds)
  const nextDocs = canPreserveCloudinaryDocs
    ? []
    : mergeDocs(existingDocs, upsertDocs, deleteDocIds)
  const nextActiveId =
    typeof patch.activeId === 'string' && patch.activeId.trim()
      ? patch.activeId.slice(0, 80)
      : stored?.activeId ?? 'greet'

  // Skip redundant Redis SET + rev bump when the patch causes zero state changes
  if (
    stored &&
    !merged &&
    nextActiveId === stored.activeId &&
    JSON.stringify(existingSessions) === JSON.stringify(nextSessions) &&
    (canPreserveCloudinaryDocs || JSON.stringify(existingDocs) === JSON.stringify(nextDocs))
  ) {
    return {
      ok: true,
      rev: stored.rev,
      updatedAt: stored.updatedAt,
      merged: false,
      unchanged: true,
      history: {
        rev: stored.rev,
        sessions: existingSessions,
        docs: existingDocs,
        activeId: stored.activeId,
        updatedAt: stored.updatedAt,
      },
      rawBytes: 0,
      storedBytes: 0,
    }
  }

  const nextHistory: SyncedChatHistory = {
    rev: currentRev + 1,
    sessions: nextSessions,
    docs: nextDocs,
    activeId: nextActiveId,
    updatedAt: Date.now(),
  }

  const saved = await persistEncodedHistory(key, nextHistory, {
    preserveDocsUrl: canPreserveCloudinaryDocs ? stored?.docsUrl : undefined,
  })
  if (!saved.ok) return saved
  return {
    ok: true,
    rev: saved.rev,
    updatedAt: saved.updatedAt,
    merged,
    history: nextHistory,
    rawBytes: saved.rawBytes,
    storedBytes: saved.storedBytes,
  }
}

export async function deleteUserChatHistory(username: string): Promise<void> {
  const key = chatSyncKey(username)
  memChatSync.delete(key)
  const tasks: Array<Promise<unknown>> = []
  if (isRedisConfigured()) {
    tasks.push(redisCommand(['DEL', key]))
  }
  if (isCloudinaryConfigured()) {
    tasks.push(cloudinaryDestroyRaw(chatDocsPublicId(key)))
  }
  await Promise.allSettled(tasks)
}

export async function migrateUserChatHistory(
  oldUsername: string,
  newUsername: string
): Promise<void> {
  const oldKey = chatSyncKey(oldUsername)
  const newKey = chatSyncKey(newUsername)
  if (oldKey === newKey) return
  if (isRedisConfigured()) {
    const raw = await redisCommand<string | null>(['GET', oldKey]).catch(() => null)
    if (raw) {
      await redisCommand(['SET', newKey, raw, 'EX', String(CHAT_SYNC_TTL_SECONDS)]).catch(() => null)
      await redisCommand(['DEL', oldKey]).catch(() => null)
    }
    return
  }
  const memRaw = memChatSync.get(oldKey)
  if (memRaw) {
    memChatSync.set(newKey, memRaw)
    memChatSync.delete(oldKey)
  }
}
