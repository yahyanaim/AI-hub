import 'server-only'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'
import {
  ROADMAP_LIMITS,
  computeRoadmapStats,
  sanitizeMultilineText,
  validateAndSanitizeRoadmap,
  type RoadmapCalendar,
  type SessionStatus,
} from '@/lib/roadmap/schema'
import { detectScheduleConflicts } from '@/lib/roadmap/scheduler'

const REDIS_PREFIX = 'aihunt:roadmaps:v1:'
const OWNERS_SET_KEY = 'aihunt:roadmaps:owners:v1'
const TTL_SECONDS = 60 * 60 * 24 * 180 // 180 days

const memStore = new Map<string, RoadmapCalendar[]>()

function normalizeOwner(username: string): string {
  return username.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
}

function redisKey(username: string): string {
  return `${REDIS_PREFIX}${normalizeOwner(username)}`
}

export function __resetRoadmapStoreForTests(): void {
  memStore.clear()
}

export async function listUserRoadmaps(username: string): Promise<RoadmapCalendar[]> {
  const owner = normalizeOwner(username)
  if (!owner) return []

  if (!isRedisConfigured()) {
    return (memStore.get(owner) ?? []).map((r) => ({ ...r }))
  }

  const raw = await redisCommand<string>(['get', redisKey(owner)])
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const valid: RoadmapCalendar[] = []
    for (const item of parsed) {
      const check = validateAndSanitizeRoadmap(item)
      if (check.ok) valid.push(check.roadmap)
    }
    return valid
  } catch {
    return []
  }
}

async function writeUserRoadmaps(username: string, list: RoadmapCalendar[]): Promise<boolean> {
  const owner = normalizeOwner(username)
  if (!owner) return false
  const trimmed = list
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, ROADMAP_LIMITS.maxSavedPerUser)

  if (!isRedisConfigured()) {
    memStore.set(owner, trimmed)
    return true
  }

  const serialized = JSON.stringify(trimmed)
  const res = await redisCommand<string>(['set', redisKey(owner), serialized, 'EX', String(TTL_SECONDS)])
  if (res !== null) {
    if (trimmed.length > 0) {
      await redisCommand(['sadd', OWNERS_SET_KEY, owner]).catch(() => null)
    } else {
      await redisCommand(['srem', OWNERS_SET_KEY, owner]).catch(() => null)
    }
  }
  return res !== null
}

export async function getUserRoadmapById(
  username: string,
  roadmapId: string
): Promise<RoadmapCalendar | null> {
  const list = await listUserRoadmaps(username)
  return list.find((r) => r.id === roadmapId) ?? null
}

export async function upsertUserRoadmap(
  username: string,
  rawRoadmap: unknown
): Promise<{ ok: true; roadmap: RoadmapCalendar } | { ok: false; error: string; status: number }> {
  const validated = validateAndSanitizeRoadmap(rawRoadmap)
  if (!validated.ok) {
    return { ok: false, error: validated.error, status: 400 }
  }

  const conflicts = detectScheduleConflicts(validated.roadmap.sessions)
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: `Schedule contains ${conflicts.length} overlapping session conflict(s).`,
      status: 400,
    }
  }

  const existingList = await listUserRoadmaps(username)
  const idx = existingList.findIndex((r) => r.id === validated.roadmap.id)
  const nowIso = new Date().toISOString()

  const nextRoadmap: RoadmapCalendar = {
    ...validated.roadmap,
    version: idx >= 0 ? Math.max(existingList[idx]!.version + 1, validated.roadmap.version) : validated.roadmap.version,
    createdAt: idx >= 0 ? existingList[idx]!.createdAt : validated.roadmap.createdAt,
    updatedAt: nowIso,
  }

  const nextList =
    idx >= 0
      ? existingList.map((r, i) => (i === idx ? nextRoadmap : r))
      : [nextRoadmap, ...existingList].slice(0, ROADMAP_LIMITS.maxSavedPerUser)

  const saved = await writeUserRoadmaps(username, nextList)
  if (!saved) {
    return { ok: false, error: 'Failed to persist roadmap.', status: 503 }
  }
  return { ok: true, roadmap: nextRoadmap }
}

export async function patchUserRoadmapSession(
  username: string,
  roadmapId: string,
  patch: {
    sessionId?: string
    status?: SessionStatus
    notes?: string
    fullRoadmap?: unknown
  }
): Promise<{ ok: true; roadmap: RoadmapCalendar } | { ok: false; error: string; status: number }> {
  const existingList = await listUserRoadmaps(username)
  const idx = existingList.findIndex((r) => r.id === roadmapId)
  if (idx < 0) {
    return { ok: false, error: 'Roadmap not found.', status: 404 }
  }

  if (patch.fullRoadmap) {
    const validated = validateAndSanitizeRoadmap(patch.fullRoadmap)
    if (!validated.ok) {
      return { ok: false, error: validated.error, status: 400 }
    }
    if (validated.roadmap.id !== roadmapId) {
      return { ok: false, error: 'Roadmap id mismatch.', status: 400 }
    }
    const conflicts = detectScheduleConflicts(validated.roadmap.sessions)
    if (conflicts.length > 0) {
      return { ok: false, error: 'Rescheduled roadmap has overlapping sessions.', status: 400 }
    }
    const updated: RoadmapCalendar = {
      ...validated.roadmap,
      version: existingList[idx]!.version + 1,
      createdAt: existingList[idx]!.createdAt,
      updatedAt: new Date().toISOString(),
    }
    const nextList = existingList.map((r, i) => (i === idx ? updated : r))
    const ok = await writeUserRoadmaps(username, nextList)
    if (!ok) return { ok: false, error: 'Failed to save roadmap.', status: 503 }
    return { ok: true, roadmap: updated }
  }

  if (!patch.sessionId) {
    return { ok: false, error: 'Missing sessionId or fullRoadmap patch.', status: 400 }
  }

  const current = existingList[idx]!
  const targetIdx = current.sessions.findIndex((s) => s.id === patch.sessionId)
  if (targetIdx < 0) {
    return { ok: false, error: 'Session not found.', status: 404 }
  }

  const nowIso = new Date().toISOString()
  const updatedSessions = current.sessions.map((s, i) => {
    if (i !== targetIdx) return s
    const nextStatus = patch.status ?? s.status
    return {
      ...s,
      status: nextStatus,
      notes: typeof patch.notes === 'string' ? sanitizeMultilineText(patch.notes, ROADMAP_LIMITS.maxNotesChars) : s.notes,
      completedAt:
        nextStatus === 'completed'
          ? s.completedAt ?? nowIso
          : patch.status
            ? undefined
            : s.completedAt,
    }
  })

  const updated: RoadmapCalendar = {
    ...current,
    version: current.version + 1,
    updatedAt: nowIso,
    sessions: updatedSessions,
  }

  const nextList = existingList.map((r, i) => (i === idx ? updated : r))
  const ok = await writeUserRoadmaps(username, nextList)
  if (!ok) return { ok: false, error: 'Failed to persist session update.', status: 503 }
  return { ok: true, roadmap: updated }
}

export async function deleteUserRoadmap(
  username: string,
  roadmapId: string
): Promise<{ ok: boolean; deleted: boolean }> {
  const existingList = await listUserRoadmaps(username)
  const nextList = existingList.filter((r) => r.id !== roadmapId)
  if (nextList.length === existingList.length) {
    return { ok: true, deleted: false }
  }
  const ok = await writeUserRoadmaps(username, nextList)
  return { ok, deleted: ok }
}

export interface AdminRoadmapsSnapshot {
  totalCalendars: number
  usersWithCalendars: number
  totalSessions: number
  completedSessions: number
  completionPct: number
  recentCalendars: Array<{
    id: string
    owner: string
    title: string
    careerObjective: string
    weeksCount: number
    studySessions: number
    completedSessions: number
    completionPct: number
    updatedAt: string
  }>
}

export async function getAdminRoadmapsSnapshot(): Promise<AdminRoadmapsSnapshot> {
  let owners: string[] = []
  if (!isRedisConfigured()) {
    owners = Array.from(memStore.keys())
  } else {
    const rawOwners = await redisCommand<string[]>(['smembers', OWNERS_SET_KEY])
    owners = Array.isArray(rawOwners) ? rawOwners.slice(0, 120) : []
  }

  let totalCalendars = 0
  let usersWithCalendars = 0
  let totalSessions = 0
  let completedSessions = 0
  const recent: AdminRoadmapsSnapshot['recentCalendars'] = []

  // Batch all owner roadmap reads into a single Redis MGET instead of N individual GETs (120 -> 1 command)
  const batches: Array<{ owner: string; list: RoadmapCalendar[] }> = []
  if (!isRedisConfigured()) {
    for (const owner of owners) {
      batches.push({ owner, list: (memStore.get(owner) ?? []).map((r) => ({ ...r })) })
    }
  } else if (owners.length > 0) {
    const keys = owners.map((o) => redisKey(o))
    const rawValues = await redisCommand<Array<string | null>>(['MGET', ...keys])
    const vals = Array.isArray(rawValues) ? rawValues : []
    for (let i = 0; i < owners.length; i++) {
      const owner = owners[i]!
      const raw = vals[i]
      if (!raw || typeof raw !== 'string') continue
      try {
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) continue
        const valid: RoadmapCalendar[] = []
        for (const item of parsed) {
          const check = validateAndSanitizeRoadmap(item)
          if (check.ok) valid.push(check.roadmap)
        }
        if (valid.length > 0) batches.push({ owner, list: valid })
      } catch {
        // skip corrupted entry
      }
    }
  }

  for (const { owner, list } of batches) {
    if (list.length === 0) continue
    usersWithCalendars++
    for (const rm of list) {
      totalCalendars++
      const stats = computeRoadmapStats(rm)
      totalSessions += stats.studySessions
      completedSessions += stats.completedSessions
      recent.push({
        id: rm.id,
        owner,
        title: rm.title,
        careerObjective: rm.careerObjective,
        weeksCount: rm.weeks.length,
        studySessions: stats.studySessions,
        completedSessions: stats.completedSessions,
        completionPct: stats.completionPct,
        updatedAt: rm.updatedAt,
      })
    }
  }

  recent.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))

  return {
    totalCalendars,
    usersWithCalendars,
    totalSessions,
    completedSessions,
    completionPct: totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0,
    recentCalendars: recent.slice(0, 12),
  }
}
