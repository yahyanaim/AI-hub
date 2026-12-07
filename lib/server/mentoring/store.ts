import 'server-only'
import { randomUUID } from 'node:crypto'
import {
  isRedisConfigured,
  redisCommand,
  redisCommandResult,
  redisEval,
  redisPipeline,
} from '@/lib/server/redis'
import type {
  Announcement,
  Application,
  ApplicationStatus,
  Beneficiary,
  CandidateEvaluation,
  EvaluationCriterion,
  FormField,
  FormTemplate,
  FormVersion,
  LearningTrack,
  MaskedVoucher,
  Mentor,
  MentoringAuditEntry,
  MentoringDocument,
  MentoringSession,
  MentoringSettings,
  NotificationLog,
  Partner,
  Program,
  PublicPartner,
  PublicProgramBundle,
  VoucherRecord,
  VoucherStatus,
} from '@/types/mentoring'
import {
  decryptSensitiveString,
  encryptSensitiveString,
  extractLast4,
  hashIdentifier,
  maskVoucherCode,
} from '@/lib/server/mentoring/crypto'
import {
  buildEnglishCampSeedData,
  buildSeedMentoringData,
  DEFAULT_APPLICATION_FIELDS,
  DEFAULT_EVALUATION_CRITERIA,
  DEFAULT_SETTINGS,
} from '@/lib/server/mentoring/seed'
import {
  computeWeightedScore,
  isProgramOpenForApplications,
  isSafeHttpUrl,
  isValidEmail,
  sanitizeText,
  slugify,
  validateDynamicAnswers,
  validateEvaluationCriteria,
} from '@/lib/server/mentoring/validation'
import { dispatchMentoringNotification } from '@/lib/server/mentoring/notifications'

const PREFIX = 'aihunt:mentoring:'
const K = {
  seeded: `${PREFIX}seeded:v1`,
  seededEnglishCamp: `${PREFIX}seeded:englishcamp:v1`,
  indexesReady: `${PREFIX}idx:ready:v1`,
  settings: `${PREFIX}settings`,
  partners: `${PREFIX}partners`,
  programs: `${PREFIX}programs`,
  tracks: `${PREFIX}tracks`,
  templates: `${PREFIX}templates`,
  formVersions: `${PREFIX}form_versions`,
  applications: `${PREFIX}applications`,
  evaluations: `${PREFIX}evaluations`,
  beneficiaries: `${PREFIX}beneficiaries`,
  mentors: `${PREFIX}mentors`,
  sessions: `${PREFIX}sessions`,
  vouchers: `${PREFIX}vouchers`,
  announcements: `${PREFIX}announcements`,
  documents: `${PREFIX}documents`,
  notifications: `${PREFIX}notifications`,
  notifIdem: `${PREFIX}notif_idem`,
  audit: `${PREFIX}audit`,
  appDupLock: (programId: string, identityHash: string) =>
    `${PREFIX}lock:app:${programId}:${identityHash}`,
  programSeatCount: (programId: string) => `${PREFIX}seats:prog:${programId}`,
  trackSeatCount: (trackId: string) => `${PREFIX}seats:track:${trackId}`,
  voucherLock: (voucherId: string) => `${PREFIX}lock:voucher:${voucherId}`,
  idxTracksByProgram: (programId: string) => `${PREFIX}idx:tracks:prog:${programId}`,
  idxAppsByProgram: (programId: string) => `${PREFIX}idx:apps:prog:${programId}`,
  idxAppsByEmail: (emailHash: string) => `${PREFIX}idx:apps:email:${emailHash}`,
  idxEvalsByApp: (applicationId: string) => `${PREFIX}idx:evals:app:${applicationId}`,
  idxBensByProgram: (programId: string) => `${PREFIX}idx:bens:prog:${programId}`,
}

/**
 * Thrown whenever a Redis write fails so Mentoring mutations NEVER report false
 * success to users or admins when persistence did not actually occur.
 */
export class MentoringPersistenceError extends Error {
  readonly status = 503
  constructor(message = 'Temporary storage error. Changes could not be saved.') {
    super(message)
    this.name = 'MentoringPersistenceError'
  }
}

// ============================================================
// In-memory store (used when Upstash Redis is not configured,
// e.g., local dev and automated tests)
// ============================================================
interface MemState {
  seeded: boolean
  settings: MentoringSettings
  partners: Map<string, Partner>
  programs: Map<string, Program>
  tracks: Map<string, LearningTrack>
  templates: Map<string, FormTemplate>
  formVersions: Map<string, FormVersion>
  applications: Map<string, Application>
  evaluations: Map<string, CandidateEvaluation>
  beneficiaries: Map<string, Beneficiary>
  mentors: Map<string, Mentor>
  sessions: Map<string, MentoringSession>
  vouchers: Map<string, VoucherRecord>
  announcements: Map<string, Announcement>
  documents: Map<string, MentoringDocument>
  notifications: NotificationLog[]
  notifIdem: Set<string>
  audit: MentoringAuditEntry[]
  appDupLocks: Set<string>
  programSeatCounts: Map<string, number>
  trackSeatCounts: Map<string, number>
  voucherLocks: Set<string>
  indexes: Map<string, Set<string>>
}

function createEmptyMemState(): MemState {
  return {
    seeded: false,
    settings: { ...DEFAULT_SETTINGS },
    partners: new Map(),
    programs: new Map(),
    tracks: new Map(),
    templates: new Map(),
    formVersions: new Map(),
    applications: new Map(),
    evaluations: new Map(),
    beneficiaries: new Map(),
    mentors: new Map(),
    sessions: new Map(),
    vouchers: new Map(),
    announcements: new Map(),
    documents: new Map(),
    notifications: [],
    notifIdem: new Set(),
    audit: [],
    appDupLocks: new Set(),
    programSeatCounts: new Map(),
    trackSeatCounts: new Map(),
    voucherLocks: new Set(),
    indexes: new Map(),
  }
}

const globalForMentoring = globalThis as unknown as {
  __aihuntMentoringMem?: MemState
}

const mem: MemState =
  globalForMentoring.__aihuntMentoringMem ??
  (globalForMentoring.__aihuntMentoringMem = createEmptyMemState())

let forcePersistFailureForTests = false

/** Test helper: resets in-memory mentoring store cleanly between test suites. */
export function __resetMentoringMemoryStoreForTests(): void {
  const fresh = createEmptyMemState()
  Object.assign(mem, fresh)
  redisSeedConfirmed = false
  redisEnglishCampSeedConfirmed = false
  redisIndexesReady = false
  forcePersistFailureForTests = false
}

/** Test helper: simulates a Redis write failure in hSet to verify fail-closed persistence. */
export function __setMentoringPersistFailureForTests(shouldFail: boolean): void {
  forcePersistFailureForTests = shouldFail
}

function shouldUseRedis(): boolean {
  return isRedisConfigured()
}

// ============================================================
// Generic Hash Collection Helpers (Redis HSET/HGET/HGETALL + Mem)
// ============================================================
async function hGetAll<T>(redisKey: string, memMap: Map<string, T>): Promise<T[]> {
  if (!shouldUseRedis()) {
    return Array.from(memMap.values())
  }
  const res = await redisCommand<string[] | Record<string, string> | null>(['HGETALL', redisKey])
  if (!res) return []
  const items: T[] = []
  if (Array.isArray(res)) {
    for (let i = 1; i < res.length; i += 2) {
      const raw = res[i]
      if (!raw) continue
      try {
        items.push(JSON.parse(raw) as T)
      } catch {
        // skip corrupted
      }
    }
  } else if (typeof res === 'object') {
    for (const raw of Object.values(res)) {
      if (!raw) continue
      try {
        items.push(JSON.parse(raw) as T)
      } catch {
        // skip corrupted
      }
    }
  }
  return items
}

async function hGet<T>(redisKey: string, id: string, memMap: Map<string, T>): Promise<T | null> {
  if (!shouldUseRedis()) {
    return memMap.get(id) ?? null
  }
  const raw = await redisCommand<string | null>(['HGET', redisKey, id])
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

async function hGetMany<T>(
  redisKey: string,
  ids: string[],
  memMap: Map<string, T>
): Promise<T[]> {
  if (ids.length === 0) return []
  if (!shouldUseRedis()) {
    const out: T[] = []
    for (const id of ids) {
      const item = memMap.get(id)
      if (item) out.push(item)
    }
    return out
  }
  const raw = await redisCommand<Array<string | null> | null>(['HMGET', redisKey, ...ids])
  if (!Array.isArray(raw)) return []
  const items: T[] = []
  for (const entry of raw) {
    if (!entry) continue
    try {
      items.push(JSON.parse(entry) as T)
    } catch {
      // skip corrupted
    }
  }
  return items
}

async function sAddIndex(indexKey: string, memberId: string): Promise<void> {
  if (!shouldUseRedis()) {
    let set = mem.indexes.get(indexKey)
    if (!set) {
      set = new Set()
      mem.indexes.set(indexKey, set)
    }
    set.add(memberId)
    return
  }
  await redisCommandResult(['SADD', indexKey, memberId]).catch(() => null)
}

async function sMembersIndex(indexKey: string): Promise<string[] | null> {
  if (!shouldUseRedis()) {
    const set = mem.indexes.get(indexKey)
    return set ? Array.from(set) : []
  }
  const res = await redisCommandResult<string[]>(['SMEMBERS', indexKey])
  if (!res.ok) return null
  return Array.isArray(res.result) ? res.result : []
}

let indexesBackfillPromise: Promise<boolean> | null = null
let redisIndexesReady = false

async function ensureMentoringIndexesReady(): Promise<boolean> {
  if (!shouldUseRedis()) return true
  if (redisIndexesReady) return true
  if (indexesBackfillPromise) return indexesBackfillPromise
  indexesBackfillPromise = (async () => {
    const ready = await redisCommandResult<string | null>(['GET', K.indexesReady])
    if (ready.ok && ready.result === '1') {
      redisIndexesReady = true
      return true
    }
    const [tracks, apps, evals, bens] = await Promise.all([
      hGetAll<LearningTrack>(K.tracks, mem.tracks),
      hGetAll<Application>(K.applications, mem.applications),
      hGetAll<CandidateEvaluation>(K.evaluations, mem.evaluations),
      hGetAll<Beneficiary>(K.beneficiaries, mem.beneficiaries),
    ])
    const cmds: string[][] = []
    for (const tr of tracks) {
      cmds.push(['SADD', K.idxTracksByProgram(tr.programId), tr.id])
    }
    for (const a of apps) {
      cmds.push(['SADD', K.idxAppsByProgram(a.programId), a.id])
      if (a.applicantEmail) {
        cmds.push(['SADD', K.idxAppsByEmail(hashIdentifier(a.applicantEmail.toLowerCase())), a.id])
      }
    }
    for (const ev of evals) {
      cmds.push(['SADD', K.idxEvalsByApp(ev.applicationId), ev.id])
    }
    for (const b of bens) {
      cmds.push(['SADD', K.idxBensByProgram(b.programId), b.id])
    }
    cmds.push(['SET', K.indexesReady, '1'])
    const results = await redisPipeline(cmds)
    const ok = results.length === cmds.length && results.every((r) => !r.error)
    if (ok) redisIndexesReady = true
    return ok
  })().finally(() => {
    indexesBackfillPromise = null
  })
  return indexesBackfillPromise
}

async function hSet<T extends { id: string }>(
  redisKey: string,
  item: T,
  memMap: Map<string, T>
): Promise<void> {
  if (forcePersistFailureForTests) {
    throw new MentoringPersistenceError(`Simulated persistence failure for ${redisKey}.`)
  }
  if (!shouldUseRedis()) {
    memMap.set(item.id, item)
    return
  }
  const res = await redisCommandResult<number>(['HSET', redisKey, item.id, JSON.stringify(item)])
  if (!res.ok) {
    throw new MentoringPersistenceError(
      `Failed to persist record to ${redisKey}: ${res.error || 'Redis write error'}`
    )
  }
}

// ============================================================
// One-time Idempotent Seeding (Default Template + Unpublished Cisco Draft)
// ============================================================
let seedPromise: Promise<void> | null = null
let redisSeedConfirmed = false
let englishCampSeedPromise: Promise<void> | null = null
let redisEnglishCampSeedConfirmed = false

async function ensureEnglishCampSeededInRedis(): Promise<void> {
  if (redisEnglishCampSeedConfirmed) return
  if (englishCampSeedPromise) return englishCampSeedPromise
  englishCampSeedPromise = (async () => {
    const already = await redisCommand<string | null>(['GET', K.seededEnglishCamp])
    if (already === '1') {
      redisEnglishCampSeedConfirmed = true
      return
    }
    const lock = await redisCommandResult<string | null>(['SET', K.seededEnglishCamp, '1', 'NX'])
    if (!lock.ok || lock.result !== 'OK') {
      if (lock.ok) redisEnglishCampSeedConfirmed = true
      return
    }
    const ec = buildEnglishCampSeedData()
    const cmds: string[][] = [
      ['HSETNX', K.templates, ec.template.id, JSON.stringify(ec.template)],
      ['HSETNX', K.partners, ec.partner.id, JSON.stringify(ec.partner)],
      ['HSETNX', K.programs, ec.program.id, JSON.stringify(ec.program)],
      ['HSETNX', K.formVersions, ec.formVersion.id, JSON.stringify(ec.formVersion)],
    ]
    for (const tr of ec.tracks) {
      cmds.push(['HSETNX', K.tracks, tr.id, JSON.stringify(tr)])
      cmds.push(['SADD', K.idxTracksByProgram(tr.programId), tr.id])
    }
    const pipeRes = await redisPipeline(cmds)
    if (pipeRes.length === cmds.length && pipeRes.every((r) => !r.error)) {
      redisEnglishCampSeedConfirmed = true
    } else {
      await redisCommand(['DEL', K.seededEnglishCamp]).catch(() => null)
    }
  })().finally(() => {
    englishCampSeedPromise = null
  })
  return englishCampSeedPromise
}

export async function ensureMentoringSeeded(): Promise<void> {
  if (!shouldUseRedis()) {
    if (mem.seeded) return
    mem.seeded = true
    const seed = buildSeedMentoringData()
    for (const t of seed.templates) mem.templates.set(t.id, t)
    for (const p of seed.partners) mem.partners.set(p.id, p)
    for (const pr of seed.programs) mem.programs.set(pr.id, pr)
    for (const tr of seed.tracks) {
      mem.tracks.set(tr.id, tr)
      await sAddIndex(K.idxTracksByProgram(tr.programId), tr.id)
    }
    for (const fv of seed.formVersions) mem.formVersions.set(fv.id, fv)
    return
  }

  if (!redisSeedConfirmed) {
    if (!seedPromise) {
      seedPromise = (async () => {
        const already = await redisCommand<string | null>(['GET', K.seeded])
        if (already === '1') {
          redisSeedConfirmed = true
          return
        }
        const lock = await redisCommandResult<string | null>(['SET', K.seeded, '1', 'NX'])
        if (!lock.ok || lock.result !== 'OK') {
          if (lock.ok) redisSeedConfirmed = true
          return
        }

        const seed = buildSeedMentoringData()
        const cmds: string[][] = [
          ['SET', K.settings, JSON.stringify(DEFAULT_SETTINGS)],
          ['SET', K.seededEnglishCamp, '1'],
        ]
        for (const t of seed.templates) cmds.push(['HSET', K.templates, t.id, JSON.stringify(t)])
        for (const p of seed.partners) cmds.push(['HSET', K.partners, p.id, JSON.stringify(p)])
        for (const pr of seed.programs) cmds.push(['HSET', K.programs, pr.id, JSON.stringify(pr)])
        for (const tr of seed.tracks) {
          cmds.push(['HSET', K.tracks, tr.id, JSON.stringify(tr)])
          cmds.push(['SADD', K.idxTracksByProgram(tr.programId), tr.id])
        }
        for (const fv of seed.formVersions) cmds.push(['HSET', K.formVersions, fv.id, JSON.stringify(fv)])
        const pipeRes = await redisPipeline(cmds)
        if (pipeRes.length === cmds.length && pipeRes.every((r) => !r.error)) {
          redisSeedConfirmed = true
          redisEnglishCampSeedConfirmed = true
        } else {
          await redisCommand(['DEL', K.seeded, K.seededEnglishCamp]).catch(() => null)
        }
      })().finally(() => {
        seedPromise = null
      })
    }
    await seedPromise
  }

  await ensureEnglishCampSeededInRedis()
}

// ============================================================
// Audit Logging
// ============================================================
export async function recordMentoringAudit(entry: Omit<MentoringAuditEntry, 'id' | 'createdAt'>): Promise<void> {
  const full: MentoringAuditEntry = {
    id: `aud_${randomUUID().slice(0, 12)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  }
  if (!shouldUseRedis()) {
    mem.audit.unshift(full)
    if (mem.audit.length > 500) mem.audit.length = 500
    return
  }
  await redisPipeline([
    ['LPUSH', K.audit, JSON.stringify(full)],
    ['LTRIM', K.audit, '0', '499'],
  ]).catch(() => null)
}

export async function listMentoringAuditLogs(limit = 50): Promise<MentoringAuditEntry[]> {
  const capped = Math.max(1, Math.min(200, limit))
  if (!shouldUseRedis()) {
    return mem.audit.slice(0, capped)
  }
  const raw = await redisCommand<string[] | null>(['LRANGE', K.audit, '0', String(capped - 1)])
  if (!Array.isArray(raw)) return []
  return raw
    .map((s) => {
      try {
        return JSON.parse(s) as MentoringAuditEntry
      } catch {
        return null
      }
    })
    .filter((x): x is MentoringAuditEntry => Boolean(x))
}

// ============================================================
// Settings
// ============================================================
export async function getMentoringSettings(): Promise<MentoringSettings> {
  await ensureMentoringSeeded()
  if (!shouldUseRedis()) return { ...mem.settings }
  const raw = await redisCommand<string | null>(['GET', K.settings])
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<MentoringSettings>) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export async function updateMentoringSettings(
  patch: Partial<MentoringSettings>,
  actorId: string
): Promise<MentoringSettings> {
  const current = await getMentoringSettings()
  const next: MentoringSettings = {
    ...current,
    ...(typeof patch.moduleEnabled === 'boolean' ? { moduleEnabled: patch.moduleEnabled } : {}),
    ...(typeof patch.allowPublicApplications === 'boolean'
      ? { allowPublicApplications: patch.allowPublicApplications }
      : {}),
    ...(typeof patch.requireLoginToApply === 'boolean'
      ? { requireLoginToApply: patch.requireLoginToApply }
      : {}),
    ...(typeof patch.preventDuplicateByEmail === 'boolean'
      ? { preventDuplicateByEmail: patch.preventDuplicateByEmail }
      : {}),
    ...(typeof patch.dataRetentionDays === 'number' && patch.dataRetentionDays >= 30 && patch.dataRetentionDays <= 3650
      ? { dataRetentionDays: Math.round(patch.dataRetentionDays) }
      : {}),
    ...(typeof patch.defaultReplyToEmail === 'string' && isValidEmail(patch.defaultReplyToEmail)
      ? { defaultReplyToEmail: patch.defaultReplyToEmail.trim() }
      : {}),
    updatedAt: new Date().toISOString(),
  }
  if (!shouldUseRedis()) {
    mem.settings = next
  } else {
    await redisCommand(['SET', K.settings, JSON.stringify(next)])
  }
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'settings.update',
    entityType: 'settings',
    entityId: 'global',
    summary: `Updated mentoring settings (moduleEnabled=${next.moduleEnabled})`,
  })
  return next
}

// ============================================================
// Partners CRUD + Public Visibility Guard
// ============================================================
export function toPublicPartner(partner: Partner): PublicPartner | null {
  if (partner.deletedAt) return null
  if (!partner.isPublic) return null
  if (partner.status !== 'approved' && partner.status !== 'active') return null
  return {
    id: partner.id,
    name: partner.name,
    slug: partner.slug,
    logoUrl: partner.logoUrl,
    description: partner.description,
    officialWebsite: partner.officialWebsite,
    country: partner.country,
    partnershipType: partner.partnershipType,
    status: partner.status,
    availableCertifications: partner.availableCertifications,
    startDate: partner.startDate,
    endDate: partner.endDate,
  }
}

export async function listPartners(includeDeleted = false): Promise<Partner[]> {
  await ensureMentoringSeeded()
  const all = await hGetAll(K.partners, mem.partners)
  return all
    .filter((p) => includeDeleted || !p.deletedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getPartnerById(id: string): Promise<Partner | null> {
  await ensureMentoringSeeded()
  const p = await hGet(K.partners, id, mem.partners)
  if (!p || p.deletedAt) return null
  return p
}

export async function getPartnerBySlug(slug: string): Promise<Partner | null> {
  const clean = slugify(slug)
  if (!clean) return null
  const all = await listPartners()
  return (
    all.find(
      (p) =>
        p.slug === clean ||
        (Array.isArray(p.companyMatchSlugs) && p.companyMatchSlugs.map(slugify).includes(clean))
    ) ?? null
  )
}

export async function createPartner(
  input: Omit<Partner, 'id' | 'slug' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { slug?: string },
  actorId: string
): Promise<{ ok: true; partner: Partner } | { ok: false; error: string }> {
  await ensureMentoringSeeded()
  const name = sanitizeText(input.name, 120)
  if (!name) return { ok: false, error: 'Partner name is required.' }
  const slug = slugify(input.slug || name)
  if (!slug) return { ok: false, error: 'Valid partner slug is required.' }

  const existing = await listPartners()
  if (existing.some((p) => p.slug === slug)) {
    return { ok: false, error: `A partner with slug "${slug}" already exists.` }
  }

  // Enforce: unapproved/contacted partners cannot be marked publicly visible
  const canBePublic = input.status === 'approved' || input.status === 'active'
  const isPublic = canBePublic ? Boolean(input.isPublic) : false

  const now = new Date().toISOString()
  const partner: Partner = {
    id: `partner_${randomUUID().slice(0, 10)}`,
    name,
    slug,
    logoUrl: sanitizeText(input.logoUrl, 300) || '/logos/default.png',
    description: sanitizeText(input.description, 2000),
    officialWebsite: sanitizeText(input.officialWebsite, 300),
    country: sanitizeText(input.country, 100) || 'Global',
    contactName: sanitizeText(input.contactName, 120) || undefined,
    contactEmail: sanitizeText(input.contactEmail, 160) || undefined,
    contactPhone: sanitizeText(input.contactPhone, 40) || undefined,
    partnershipType: input.partnershipType || 'certification_vouchers',
    status: input.status || 'prospect',
    availableCertifications: Array.isArray(input.availableCertifications)
      ? input.availableCertifications.map((c) => sanitizeText(c, 120)).filter(Boolean)
      : [],
    startDate: input.startDate || undefined,
    endDate: input.endDate || undefined,
    internalNotes: sanitizeText(input.internalNotes, 3000) || undefined,
    isPublic,
    companyMatchSlugs: Array.isArray(input.companyMatchSlugs)
      ? input.companyMatchSlugs.map(slugify).filter(Boolean)
      : [slug],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  await hSet(K.partners, partner, mem.partners)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'partner.create',
    entityType: 'partner',
    entityId: partner.id,
    summary: `Created partner "${partner.name}" (${partner.status}, public=${partner.isPublic})`,
  })
  return { ok: true, partner }
}

export async function updatePartner(
  id: string,
  patch: Partial<Partner>,
  actorId: string
): Promise<{ ok: true; partner: Partner } | { ok: false; error: string }> {
  const existing = await getPartnerById(id)
  if (!existing) return { ok: false, error: 'Partner not found.' }

  const nextStatus = patch.status ?? existing.status
  const canBePublic = nextStatus === 'approved' || nextStatus === 'active'
  const nextIsPublic =
    patch.isPublic !== undefined
      ? canBePublic && Boolean(patch.isPublic)
      : canBePublic && existing.isPublic

  const next: Partner = {
    ...existing,
    ...(patch.name !== undefined ? { name: sanitizeText(patch.name, 120) || existing.name } : {}),
    ...(patch.logoUrl !== undefined ? { logoUrl: sanitizeText(patch.logoUrl, 300) } : {}),
    ...(patch.description !== undefined ? { description: sanitizeText(patch.description, 2000) } : {}),
    ...(patch.officialWebsite !== undefined
      ? { officialWebsite: sanitizeText(patch.officialWebsite, 300) }
      : {}),
    ...(patch.country !== undefined ? { country: sanitizeText(patch.country, 100) } : {}),
    ...(patch.contactName !== undefined ? { contactName: sanitizeText(patch.contactName, 120) } : {}),
    ...(patch.contactEmail !== undefined ? { contactEmail: sanitizeText(patch.contactEmail, 160) } : {}),
    ...(patch.contactPhone !== undefined ? { contactPhone: sanitizeText(patch.contactPhone, 40) } : {}),
    ...(patch.partnershipType !== undefined ? { partnershipType: patch.partnershipType } : {}),
    status: nextStatus,
    isPublic: nextIsPublic,
    ...(patch.availableCertifications !== undefined
      ? {
          availableCertifications: patch.availableCertifications
            .map((c) => sanitizeText(c, 120))
            .filter(Boolean),
        }
      : {}),
    ...(patch.startDate !== undefined ? { startDate: patch.startDate } : {}),
    ...(patch.endDate !== undefined ? { endDate: patch.endDate } : {}),
    ...(patch.internalNotes !== undefined ? { internalNotes: sanitizeText(patch.internalNotes, 3000) } : {}),
    ...(patch.companyMatchSlugs !== undefined
      ? { companyMatchSlugs: patch.companyMatchSlugs.map(slugify).filter(Boolean) }
      : {}),
    updatedAt: new Date().toISOString(),
  }

  await hSet(K.partners, next, mem.partners)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'partner.update',
    entityType: 'partner',
    entityId: next.id,
    summary: `Updated partner "${next.name}" (status=${next.status}, public=${next.isPublic})`,
  })
  return { ok: true, partner: next }
}

export async function softDeletePartner(id: string, actorId: string): Promise<boolean> {
  const existing = await getPartnerById(id)
  if (!existing) return false
  existing.deletedAt = new Date().toISOString()
  existing.isPublic = false
  existing.updatedAt = existing.deletedAt
  await hSet(K.partners, existing, mem.partners)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'partner.archive',
    entityType: 'partner',
    entityId: id,
    summary: `Archived partner "${existing.name}"`,
  })
  return true
}

// ============================================================
// Form Templates & Versioned Program Forms
// ============================================================
export async function listFormTemplates(): Promise<FormTemplate[]> {
  await ensureMentoringSeeded()
  return hGetAll(K.templates, mem.templates)
}

export async function getFormVersionById(id: string): Promise<FormVersion | null> {
  await ensureMentoringSeeded()
  return hGet(K.formVersions, id, mem.formVersions)
}

export async function listFormVersionsByProgram(programId: string): Promise<FormVersion[]> {
  await ensureMentoringSeeded()
  const all = await hGetAll(K.formVersions, mem.formVersions)
  return all
    .filter((fv) => fv.programId === programId)
    .sort((a, b) => b.versionNumber - a.versionNumber)
}

export async function createFormVersion(
  programId: string,
  input: { title: string; description?: string; fields: FormField[] },
  actorId: string
): Promise<FormVersion> {
  const existing = await listFormVersionsByProgram(programId)
  const nextVersion = (existing[0]?.versionNumber ?? 0) + 1
  const fv: FormVersion = {
    id: `fv_${randomUUID().slice(0, 10)}`,
    programId,
    versionNumber: nextVersion,
    title: sanitizeText(input.title, 160) || `Application Form v${nextVersion}`,
    description: sanitizeText(input.description, 600) || undefined,
    fields: input.fields.map((f, idx) => ({ ...f, order: f.order ?? idx + 1 })),
    createdAt: new Date().toISOString(),
    createdBy: actorId,
  }
  await hSet(K.formVersions, fv, mem.formVersions)
  return fv
}

// ============================================================
// Programs CRUD
// ============================================================
export async function listPrograms(opts?: {
  partnerId?: string
  includeDeleted?: boolean
}): Promise<Program[]> {
  await ensureMentoringSeeded()
  const all = await hGetAll(K.programs, mem.programs)
  return all
    .filter((p) => (opts?.includeDeleted ? true : !p.deletedAt))
    .filter((p) => (opts?.partnerId ? p.partnerId === opts.partnerId : true))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getProgramById(id: string): Promise<Program | null> {
  await ensureMentoringSeeded()
  const p = await hGet(K.programs, id, mem.programs)
  if (!p || p.deletedAt) return null
  return p
}

export async function getProgramBySlug(partnerSlug: string, programSlug: string): Promise<Program | null> {
  const partner = await getPartnerBySlug(partnerSlug)
  if (!partner) return null
  const programs = await listPrograms({ partnerId: partner.id })
  return programs.find((p) => p.slug === slugify(programSlug)) ?? null
}

export async function createProgram(
  input: Partial<Program> & {
    partnerId: string
    title: string
    formFields?: FormField[]
  },
  actorId: string
): Promise<{ ok: true; program: Program; formVersion: FormVersion } | { ok: false; error: string }> {
  const partner = await getPartnerById(input.partnerId)
  if (!partner) return { ok: false, error: 'Selected partner does not exist.' }

  const title = sanitizeText(input.title, 180)
  if (!title) return { ok: false, error: 'Program title is required.' }
  const slug = slugify(input.slug || title)
  if (!slug) return { ok: false, error: 'Valid program slug is required.' }

  const criteria: EvaluationCriterion[] =
    input.evaluationCriteria && input.evaluationCriteria.length > 0
      ? input.evaluationCriteria
      : DEFAULT_EVALUATION_CRITERIA

  const critCheck = validateEvaluationCriteria(criteria)
  if (!critCheck.ok) {
    return { ok: false, error: critCheck.error || 'Invalid evaluation criteria.' }
  }

  const now = new Date().toISOString()
  const programId = `prog_${randomUUID().slice(0, 10)}`

  const formVersion = await createFormVersion(
    programId,
    {
      title: `${title} Application`,
      fields:
        input.formFields && input.formFields.length > 0
          ? input.formFields
          : DEFAULT_APPLICATION_FIELDS,
    },
    actorId
  )

  const partnerCanPublish =
    partner.isPublic && (partner.status === 'approved' || partner.status === 'active')
  const requestedStatus = input.status || 'draft'
  const isPublic =
    partnerCanPublish &&
    requestedStatus !== 'draft' &&
    requestedStatus !== 'archived' &&
    Boolean(input.isPublic)

  const program: Program = {
    id: programId,
    partnerId: partner.id,
    slug,
    title,
    description: sanitizeText(input.description, 3000),
    coverImageUrl: sanitizeText(input.coverImageUrl, 300) || undefined,
    programType: input.programType || 'certification_scholarship',
    totalSeats: Math.max(1, Math.round(Number(input.totalSeats) || 50)),
    confirmedSeats: Boolean(input.confirmedSeats),
    voucherCoverageLabel: sanitizeText(input.voucherCoverageLabel, 200) || undefined,
    voucherConfirmed: Boolean(input.voucherConfirmed),
    targetAudience: sanitizeText(input.targetAudience, 500) || 'Students and IT learners',
    eligibleCountries:
      Array.isArray(input.eligibleCountries) && input.eligibleCountries.length > 0
        ? input.eligibleCountries.map((c) => sanitizeText(c, 80)).filter(Boolean)
        : ['Morocco'],
    applicationOpenDate: input.applicationOpenDate || undefined,
    applicationDeadline: input.applicationDeadline || undefined,
    programStartDate: input.programStartDate || undefined,
    programEndDate: input.programEndDate || undefined,
    durationLabel: sanitizeText(input.durationLabel, 80) || '12 Weeks',
    eligibilityRequirements: Array.isArray(input.eligibilityRequirements)
      ? input.eligibilityRequirements.map((s) => sanitizeText(s, 300)).filter(Boolean)
      : [],
    selectionCriteriaSummary: Array.isArray(input.selectionCriteriaSummary)
      ? input.selectionCriteriaSummary.map((s) => sanitizeText(s, 300)).filter(Boolean)
      : criteria.map((c) => `${c.name} (${c.weight}%)`),
    benefits: Array.isArray(input.benefits)
      ? input.benefits.map((s) => sanitizeText(s, 300)).filter(Boolean)
      : [],
    termsAndConditions: sanitizeText(input.termsAndConditions, 4000),
    faq: Array.isArray(input.faq) ? input.faq.slice(0, 20) : [],
    status: requestedStatus,
    isPublic,
    activeFormVersionId: formVersion.id,
    evaluationCriteria: criteria,
    voucherEligibilityRules: input.voucherEligibilityRules || {
      minAttendancePct: 75,
      minCompletionPct: 80,
      minAssessmentScore: 70,
      requireMentorApproval: true,
    },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  await hSet(K.programs, program, mem.programs)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'program.create',
    entityType: 'program',
    entityId: program.id,
    summary: `Created program "${program.title}" under partner "${partner.name}"`,
  })
  return { ok: true, program, formVersion }
}

export async function updateProgram(
  id: string,
  patch: Partial<Program> & { formFields?: FormField[] },
  actorId: string
): Promise<{ ok: true; program: Program } | { ok: false; error: string }> {
  const existing = await getProgramById(id)
  if (!existing) return { ok: false, error: 'Program not found.' }

  if (patch.evaluationCriteria) {
    const check = validateEvaluationCriteria(patch.evaluationCriteria)
    if (!check.ok) return { ok: false, error: check.error || 'Invalid evaluation criteria.' }
  }

  let activeFormVersionId = existing.activeFormVersionId
  if (patch.formFields && patch.formFields.length > 0) {
    const newVersion = await createFormVersion(
      existing.id,
      {
        title: `${patch.title || existing.title} Application`,
        fields: patch.formFields,
      },
      actorId
    )
    activeFormVersionId = newVersion.id
  }

  const partner = await getPartnerById(existing.partnerId)
  const partnerCanPublish =
    Boolean(partner?.isPublic) &&
    (partner?.status === 'approved' || partner?.status === 'active')
  const nextStatus = patch.status ?? existing.status
  const nextIsPublic =
    patch.isPublic !== undefined
      ? partnerCanPublish && nextStatus !== 'draft' && nextStatus !== 'archived' && Boolean(patch.isPublic)
      : partnerCanPublish && nextStatus !== 'draft' && nextStatus !== 'archived' && existing.isPublic

  const next: Program = {
    ...existing,
    ...(patch.title !== undefined ? { title: sanitizeText(patch.title, 180) || existing.title } : {}),
    ...(patch.description !== undefined ? { description: sanitizeText(patch.description, 3000) } : {}),
    ...(patch.coverImageUrl !== undefined ? { coverImageUrl: sanitizeText(patch.coverImageUrl, 300) } : {}),
    ...(patch.programType !== undefined ? { programType: patch.programType } : {}),
    ...(patch.totalSeats !== undefined ? { totalSeats: Math.max(1, Math.round(Number(patch.totalSeats) || existing.totalSeats)) } : {}),
    ...(patch.confirmedSeats !== undefined ? { confirmedSeats: Boolean(patch.confirmedSeats) } : {}),
    ...(patch.voucherCoverageLabel !== undefined ? { voucherCoverageLabel: sanitizeText(patch.voucherCoverageLabel, 200) } : {}),
    ...(patch.voucherConfirmed !== undefined ? { voucherConfirmed: Boolean(patch.voucherConfirmed) } : {}),
    ...(patch.targetAudience !== undefined ? { targetAudience: sanitizeText(patch.targetAudience, 500) } : {}),
    ...(patch.eligibleCountries !== undefined ? { eligibleCountries: patch.eligibleCountries } : {}),
    ...(patch.applicationOpenDate !== undefined ? { applicationOpenDate: patch.applicationOpenDate } : {}),
    ...(patch.applicationDeadline !== undefined ? { applicationDeadline: patch.applicationDeadline } : {}),
    ...(patch.programStartDate !== undefined ? { programStartDate: patch.programStartDate } : {}),
    ...(patch.programEndDate !== undefined ? { programEndDate: patch.programEndDate } : {}),
    ...(patch.durationLabel !== undefined ? { durationLabel: sanitizeText(patch.durationLabel, 80) } : {}),
    ...(patch.eligibilityRequirements !== undefined ? { eligibilityRequirements: patch.eligibilityRequirements } : {}),
    ...(patch.selectionCriteriaSummary !== undefined ? { selectionCriteriaSummary: patch.selectionCriteriaSummary } : {}),
    ...(patch.benefits !== undefined ? { benefits: patch.benefits } : {}),
    ...(patch.termsAndConditions !== undefined ? { termsAndConditions: sanitizeText(patch.termsAndConditions, 4000) } : {}),
    ...(patch.faq !== undefined ? { faq: patch.faq } : {}),
    ...(patch.evaluationCriteria !== undefined ? { evaluationCriteria: patch.evaluationCriteria } : {}),
    ...(patch.voucherEligibilityRules !== undefined ? { voucherEligibilityRules: patch.voucherEligibilityRules } : {}),
    status: nextStatus,
    isPublic: nextIsPublic,
    activeFormVersionId,
    updatedAt: new Date().toISOString(),
  }

  await hSet(K.programs, next, mem.programs)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'program.update',
    entityType: 'program',
    entityId: next.id,
    summary: `Updated program "${next.title}" (status=${next.status}, public=${next.isPublic})`,
  })
  return { ok: true, program: next }
}

export async function softDeleteProgram(id: string, actorId: string): Promise<boolean> {
  const existing = await getProgramById(id)
  if (!existing) return false
  existing.deletedAt = new Date().toISOString()
  existing.isPublic = false
  existing.status = 'archived'
  existing.updatedAt = existing.deletedAt
  await hSet(K.programs, existing, mem.programs)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'program.archive',
    entityType: 'program',
    entityId: id,
    summary: `Archived program "${existing.title}"`,
  })
  return true
}

// ============================================================
// Learning Tracks CRUD
// ============================================================
export async function listTracks(opts?: {
  programId?: string
  partnerId?: string
  includeDeleted?: boolean
}): Promise<LearningTrack[]> {
  await ensureMentoringSeeded()
  let all: LearningTrack[]
  if (opts?.programId && (await ensureMentoringIndexesReady())) {
    const ids = await sMembersIndex(K.idxTracksByProgram(opts.programId))
    all = ids !== null ? await hGetMany(K.tracks, ids, mem.tracks) : await hGetAll(K.tracks, mem.tracks)
  } else {
    all = await hGetAll(K.tracks, mem.tracks)
  }
  return all
    .filter((t) => (opts?.includeDeleted ? true : !t.deletedAt))
    .filter((t) => (opts?.programId ? t.programId === opts.programId : true))
    .filter((t) => (opts?.partnerId ? t.partnerId === opts.partnerId : true))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function getTrackById(id: string): Promise<LearningTrack | null> {
  await ensureMentoringSeeded()
  const t = await hGet(K.tracks, id, mem.tracks)
  if (!t || t.deletedAt) return null
  return t
}

export async function createTrack(
  input: Partial<LearningTrack> & { programId: string; name: string },
  actorId: string
): Promise<{ ok: true; track: LearningTrack } | { ok: false; error: string }> {
  const program = await getProgramById(input.programId)
  if (!program) return { ok: false, error: 'Program not found.' }
  const name = sanitizeText(input.name, 140)
  if (!name) return { ok: false, error: 'Track name is required.' }
  const now = new Date().toISOString()

  const track: LearningTrack = {
    id: `track_${randomUUID().slice(0, 10)}`,
    programId: program.id,
    partnerId: program.partnerId,
    name,
    slug: slugify(input.slug || name),
    description: sanitizeText(input.description, 2000),
    skillLevel: input.skillLevel || 'beginner',
    prerequisites: input.prerequisites || [],
    learningObjectives: input.learningObjectives || [],
    associatedCourses: input.associatedCourses || [],
    associatedCertifications: input.associatedCertifications || [],
    availableSeats: Math.max(1, Math.round(Number(input.availableSeats) || 20)),
    allocatedVouchers: Math.max(0, Math.round(Number(input.allocatedVouchers) || 0)),
    assignedMentorIds: input.assignedMentorIds || [],
    durationLabel: sanitizeText(input.durationLabel, 80) || program.durationLabel,
    requiredAssignments: input.requiredAssignments || [],
    assessmentCriteria: sanitizeText(input.assessmentCriteria, 600) || 'Complete assignments and pass mock exam.',
    minimumPassingScore: Math.max(0, Math.min(100, Number(input.minimumPassingScore) || 70)),
    learningResources: input.learningResources || [],
    officialExternalLinks: input.officialExternalLinks || [],
    status: input.status || 'active',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  try {
    await hSet(K.tracks, track, mem.tracks)
    await sAddIndex(K.idxTracksByProgram(track.programId), track.id)
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save track.',
    }
  }
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'track.create',
    entityType: 'track',
    entityId: track.id,
    summary: `Created track "${track.name}" (${track.availableSeats} seats) in program "${program.title}"`,
  })
  return { ok: true, track }
}

export async function updateTrack(
  id: string,
  patch: Partial<LearningTrack>,
  actorId: string
): Promise<{ ok: true; track: LearningTrack } | { ok: false; error: string }> {
  const existing = await getTrackById(id)
  if (!existing) return { ok: false, error: 'Learning track not found.' }
  const next: LearningTrack = {
    ...existing,
    ...(patch.name !== undefined ? { name: sanitizeText(patch.name, 140) || existing.name } : {}),
    ...(patch.description !== undefined ? { description: sanitizeText(patch.description, 2000) } : {}),
    ...(patch.skillLevel !== undefined ? { skillLevel: patch.skillLevel } : {}),
    ...(patch.prerequisites !== undefined ? { prerequisites: patch.prerequisites } : {}),
    ...(patch.learningObjectives !== undefined ? { learningObjectives: patch.learningObjectives } : {}),
    ...(patch.associatedCourses !== undefined ? { associatedCourses: patch.associatedCourses } : {}),
    ...(patch.associatedCertifications !== undefined ? { associatedCertifications: patch.associatedCertifications } : {}),
    ...(patch.availableSeats !== undefined ? { availableSeats: Math.max(1, Math.round(Number(patch.availableSeats))) } : {}),
    ...(patch.allocatedVouchers !== undefined ? { allocatedVouchers: Math.max(0, Math.round(Number(patch.allocatedVouchers))) } : {}),
    ...(patch.assignedMentorIds !== undefined ? { assignedMentorIds: patch.assignedMentorIds } : {}),
    ...(patch.durationLabel !== undefined ? { durationLabel: sanitizeText(patch.durationLabel, 80) } : {}),
    ...(patch.requiredAssignments !== undefined ? { requiredAssignments: patch.requiredAssignments } : {}),
    ...(patch.assessmentCriteria !== undefined ? { assessmentCriteria: sanitizeText(patch.assessmentCriteria, 600) } : {}),
    ...(patch.minimumPassingScore !== undefined ? { minimumPassingScore: Math.max(0, Math.min(100, Number(patch.minimumPassingScore))) } : {}),
    ...(patch.learningResources !== undefined ? { learningResources: patch.learningResources } : {}),
    ...(patch.officialExternalLinks !== undefined ? { officialExternalLinks: patch.officialExternalLinks } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    updatedAt: new Date().toISOString(),
  }
  await hSet(K.tracks, next, mem.tracks)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'track.update',
    entityType: 'track',
    entityId: next.id,
    summary: `Updated track "${next.name}"`,
  })
  return { ok: true, track: next }
}

export async function softDeleteTrack(id: string, actorId: string): Promise<boolean> {
  const existing = await getTrackById(id)
  if (!existing) return false
  existing.deletedAt = new Date().toISOString()
  existing.status = 'archived'
  existing.updatedAt = existing.deletedAt
  await hSet(K.tracks, existing, mem.tracks)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'track.archive',
    entityType: 'track',
    entityId: id,
    summary: `Archived track "${existing.name}"`,
  })
  return true
}

// ============================================================
// Public Discovery Queries (Strict Visibility Enforcement)
// ============================================================
export async function listPublicProgramsByPartnerSlug(
  partnerSlug: string
): Promise<{ partner: PublicPartner | null; programs: PublicProgramBundle[] }> {
  const settings = await getMentoringSettings()
  if (!settings.moduleEnabled) return { partner: null, programs: [] }

  const partner = await getPartnerBySlug(partnerSlug)
  if (!partner) return { partner: null, programs: [] }
  const publicPartner = toPublicPartner(partner)
  if (!publicPartner) return { partner: null, programs: [] }

  const allPrograms = await listPrograms({ partnerId: partner.id })
  const visiblePrograms = allPrograms.filter(
    (p) => p.isPublic && p.status !== 'draft' && p.status !== 'archived'
  )
  if (visiblePrograms.length === 0) {
    return { partner: publicPartner, programs: [] }
  }

  const allTracks = await listTracks({ partnerId: partner.id })
  const bundles: PublicProgramBundle[] = []

  for (const prog of visiblePrograms) {
    const tracks = allTracks
      .filter((t) => t.programId === prog.id && t.status !== 'draft' && t.status !== 'archived')
      .map(({ deletedAt: _d, allocatedVouchers: _v, ...rest }) => rest)

    const { deletedAt: _pd, ...safeProg } = prog
    // Never advertise unconfirmed voucher coverage or seats
    const sanitizedProgram = {
      ...safeProg,
      voucherCoverageLabel: prog.voucherConfirmed ? prog.voucherCoverageLabel : undefined,
      totalSeats: prog.confirmedSeats ? prog.totalSeats : 0,
    }
    const formVersion = prog.activeFormVersionId
      ? (await getFormVersionById(prog.activeFormVersionId)) ?? undefined
      : undefined

    bundles.push({
      partner: publicPartner,
      program: sanitizedProgram,
      tracks,
      formVersion,
    })
  }

  return { partner: publicPartner, programs: bundles }
}

export async function listAllPublishedPublicPrograms(): Promise<PublicProgramBundle[]> {
  const settings = await getMentoringSettings()
  if (!settings.moduleEnabled) return []

  const partners = await listPartners()
  const bundles: PublicProgramBundle[] = []
  for (const p of partners) {
    const pub = toPublicPartner(p)
    if (!pub) continue
    const res = await listPublicProgramsByPartnerSlug(p.slug)
    bundles.push(...res.programs)
  }
  return bundles
}

export async function getPublicProgramById(
  programId: string
): Promise<PublicProgramBundle | null> {
  const settings = await getMentoringSettings()
  if (!settings.moduleEnabled) return null

  const prog = await getProgramById(programId)
  if (!prog || !prog.isPublic || prog.status === 'draft' || prog.status === 'archived') {
    return null
  }
  const partner = await getPartnerById(prog.partnerId)
  if (!partner) return null
  const publicPartner = toPublicPartner(partner)
  if (!publicPartner) return null

  const tracks = (await listTracks({ programId: prog.id }))
    .filter((t) => t.status !== 'draft' && t.status !== 'archived')
    .map(({ deletedAt: _d, allocatedVouchers: _v, ...rest }) => rest)

  const formVersion = prog.activeFormVersionId
    ? (await getFormVersionById(prog.activeFormVersionId)) ?? undefined
    : undefined

  const { deletedAt: _pd, ...safeProg } = prog
  return {
    partner: publicPartner,
    program: {
      ...safeProg,
      voucherCoverageLabel: prog.voucherConfirmed ? prog.voucherCoverageLabel : undefined,
      totalSeats: prog.confirmedSeats ? prog.totalSeats : 0,
    },
    tracks,
    formVersion,
  }
}

// ============================================================
// Applications Submission (Atomic Duplicate Protection + Server Validation)
// ============================================================
async function acquireDuplicateLock(programId: string, identityKey: string): Promise<boolean> {
  const hash = hashIdentifier(identityKey)
  const lockKey = K.appDupLock(programId, hash)
  if (!shouldUseRedis()) {
    if (mem.appDupLocks.has(lockKey)) return false
    mem.appDupLocks.add(lockKey)
    return true
  }
  const res = await redisCommandResult<string | null>(['SET', lockKey, '1', 'NX'])
  return res.ok && res.result === 'OK'
}

async function releaseDuplicateLock(programId: string, identityKey: string): Promise<void> {
  const hash = hashIdentifier(identityKey)
  const lockKey = K.appDupLock(programId, hash)
  if (!shouldUseRedis()) {
    mem.appDupLocks.delete(lockKey)
    return
  }
  await redisCommand(['DEL', lockKey]).catch(() => null)
}

export async function submitApplication(input: {
  programId: string
  trackId: string
  answers: Record<string, unknown>
  documentIds?: string[]
  userId?: string
}): Promise<
  | { ok: true; application: Application; notification: NotificationLog }
  | { ok: false; status: number; error: string; fieldErrors?: Record<string, string> }
> {
  await ensureMentoringSeeded()
  const settings = await getMentoringSettings()
  if (!settings.moduleEnabled || !settings.allowPublicApplications) {
    return { ok: false, status: 403, error: 'Applications are currently disabled.' }
  }
  if (settings.requireLoginToApply && !input.userId) {
    return { ok: false, status: 401, error: 'Please sign in to submit an application.' }
  }

  const program = await getProgramById(input.programId)
  if (!program) return { ok: false, status: 404, error: 'Program not found.' }

  const partner = await getPartnerById(program.partnerId)
  if (!partner || !toPublicPartner(partner)) {
    return { ok: false, status: 403, error: 'This partner program is not publicly active.' }
  }

  const openCheck = isProgramOpenForApplications(program)
  if (!openCheck.open) {
    return { ok: false, status: 400, error: openCheck.reason || 'Program is not accepting applications.' }
  }

  const track = await getTrackById(input.trackId)
  if (!track || track.programId !== program.id || track.status !== 'active') {
    return { ok: false, status: 400, error: 'Selected learning track is not available.' }
  }

  const formVersion = program.activeFormVersionId
    ? await getFormVersionById(program.activeFormVersionId)
    : null
  const fields = formVersion?.fields ?? DEFAULT_APPLICATION_FIELDS

  const validation = validateDynamicAnswers(fields, input.answers)
  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      error: 'Please correct the highlighted application fields.',
      fieldErrors: validation.errors,
    }
  }

  const applicantEmail = String(validation.sanitized.email || '').trim().toLowerCase()
  const applicantName = String(validation.sanitized.full_name || '').trim()
  const applicantCountry = String(validation.sanitized.country || 'Morocco').trim()
  const applicantPhone = String(validation.sanitized.phone || '').trim() || undefined
  const consentAccepted = Boolean(validation.sanitized.data_consent)

  if (!isValidEmail(applicantEmail)) {
    return { ok: false, status: 400, error: 'A valid email address is required.' }
  }
  if (!consentAccepted) {
    return { ok: false, status: 400, error: 'You must accept the data privacy consent to apply.' }
  }

  // Atomic duplicate application guard (by userId or email)
  const identityKeys: string[] = []
  if (settings.preventDuplicateByEmail) identityKeys.push(`email:${applicantEmail}`)
  if (input.userId) identityKeys.push(`user:${input.userId.toLowerCase()}`)

  const acquired: string[] = []
  for (const key of identityKeys) {
    const ok = await acquireDuplicateLock(program.id, key)
    if (!ok) {
      for (const prev of acquired) await releaseDuplicateLock(program.id, prev)
      return {
        ok: false,
        status: 409,
        error: 'You have already submitted an application for this program.',
      }
    }
    acquired.push(key)
  }

  // Verify ownership, program match, and unattached status for every submitted documentId
  const verifiedDocIds: string[] = []
  const docsToBind: MentoringDocument[] = []
  const rawDocIds = Array.isArray(input.documentIds)
    ? Array.from(new Set(input.documentIds.filter((d): d is string => typeof d === 'string' && d.trim().length > 0))).slice(0, 5)
    : []
  for (const docId of rawDocIds) {
    const doc = await getMentoringDocumentById(docId)
    if (!doc) continue
    if (doc.programId !== program.id) continue
    if (doc.applicationId) continue
    const matchesUser = Boolean(input.userId && doc.uploaderUserId && doc.uploaderUserId === input.userId)
    const matchesEmail = Boolean(applicantEmail && doc.uploaderEmail && doc.uploaderEmail.toLowerCase() === applicantEmail)
    if (!matchesUser && !matchesEmail) continue
    verifiedDocIds.push(doc.id)
    docsToBind.push(doc)
  }

  const now = new Date().toISOString()
  const refCode = `AIH-${program.slug.slice(0, 4).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`
  const application: Application = {
    id: `app_${randomUUID().slice(0, 12)}`,
    referenceCode: refCode,
    partnerId: partner.id,
    programId: program.id,
    trackId: track.id,
    formVersionId: formVersion?.id || 'default',
    userId: input.userId,
    applicantName: applicantName || 'Applicant',
    applicantEmail,
    applicantCountry,
    applicantPhone,
    answers: validation.sanitized,
    documentIds: verifiedDocIds,
    consentAccepted: true,
    consentAcceptedAt: now,
    status: 'submitted',
    statusHistory: [
      {
        from: null,
        to: 'submitted',
        changedBy: input.userId || applicantEmail,
        note: 'Application submitted',
        changedAt: now,
      },
    ],
    averageWeightedScore: null,
    evaluationCount: 0,
    submittedAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  try {
    await hSet(K.applications, application, mem.applications)
    await Promise.all([
      sAddIndex(K.idxAppsByProgram(application.programId), application.id),
      sAddIndex(K.idxAppsByEmail(hashIdentifier(applicantEmail)), application.id),
    ])
    for (const doc of docsToBind) {
      await saveMentoringDocument({ ...doc, applicationId: application.id })
    }
  } catch (err) {
    // Roll back duplicate locks so the applicant can safely retry after a transient storage failure
    for (const key of acquired) {
      await releaseDuplicateLock(program.id, key)
    }
    return {
      ok: false,
      status: 503,
      error:
        err instanceof MentoringPersistenceError
          ? 'Could not save your application due to a temporary storage issue. Please try again.'
          : 'Failed to save your application. Please try again.',
    }
  }

  // Fail-soft confirmation email (never invalidates submission)
  const notification = await dispatchMentoringNotification(
    {
      idempotencyKey: `app_confirm:${application.id}`,
      eventType: 'application_confirmation',
      recipientEmail: applicantEmail,
      recipientName: application.applicantName,
      variables: {
        programTitle: program.title,
        trackName: track.name,
        referenceCode: application.referenceCode,
      },
    },
    {
      hasSentBefore: hasNotificationIdemKey,
      persistLog: saveNotificationLog,
      replyTo: settings.defaultReplyToEmail,
    }
  )

  return { ok: true, application, notification }
}

export async function listApplications(filters?: {
  partnerId?: string
  programId?: string
  trackId?: string
  status?: ApplicationStatus
  country?: string
  search?: string
  userId?: string
  email?: string
}): Promise<Application[]> {
  await ensureMentoringSeeded()
  let rawItems: Application[]
  if (filters?.email && (await ensureMentoringIndexesReady())) {
    const emailHash = hashIdentifier(filters.email.trim().toLowerCase())
    const ids = await sMembersIndex(K.idxAppsByEmail(emailHash))
    rawItems =
      ids !== null
        ? await hGetMany(K.applications, ids, mem.applications)
        : await hGetAll(K.applications, mem.applications)
  } else if (filters?.programId && (await ensureMentoringIndexesReady())) {
    const ids = await sMembersIndex(K.idxAppsByProgram(filters.programId))
    rawItems =
      ids !== null
        ? await hGetMany(K.applications, ids, mem.applications)
        : await hGetAll(K.applications, mem.applications)
  } else {
    rawItems = await hGetAll(K.applications, mem.applications)
  }
  let items = rawItems.filter((a) => !a.deletedAt)
  if (filters?.partnerId) items = items.filter((a) => a.partnerId === filters.partnerId)
  if (filters?.programId) items = items.filter((a) => a.programId === filters.programId)
  if (filters?.trackId) items = items.filter((a) => a.trackId === filters.trackId)
  if (filters?.status) items = items.filter((a) => a.status === filters.status)
  if (filters?.country) {
    const c = filters.country.trim().toLowerCase()
    items = items.filter((a) => a.applicantCountry.toLowerCase() === c)
  }
  if (filters?.userId) items = items.filter((a) => a.userId === filters.userId)
  if (filters?.email) {
    const e = filters.email.trim().toLowerCase()
    items = items.filter((a) => a.applicantEmail.toLowerCase() === e)
  }
  if (filters?.search) {
    const q = filters.search.trim().toLowerCase()
    items = items.filter(
      (a) =>
        a.applicantName.toLowerCase().includes(q) ||
        a.applicantEmail.toLowerCase().includes(q) ||
        a.referenceCode.toLowerCase().includes(q)
    )
  }
  return items.sort((a, b) => {
    const scoreDiff = (b.averageWeightedScore ?? -1) - (a.averageWeightedScore ?? -1)
    if (scoreDiff !== 0) return scoreDiff
    return b.submittedAt.localeCompare(a.submittedAt)
  })
}

export async function getApplicationById(id: string): Promise<Application | null> {
  await ensureMentoringSeeded()
  const app = await hGet(K.applications, id, mem.applications)
  if (!app || app.deletedAt) return null
  return app
}

// ============================================================
// Manual Reviewer Evaluation & Weighted Ranking (No AI Auto-Reject)
// ============================================================
export async function listAllEvaluations(): Promise<CandidateEvaluation[]> {
  return hGetAll(K.evaluations, mem.evaluations)
}

export async function listEvaluationsByApplication(
  applicationId: string
): Promise<CandidateEvaluation[]> {
  if (await ensureMentoringIndexesReady()) {
    const ids = await sMembersIndex(K.idxEvalsByApp(applicationId))
    if (ids !== null) {
      return (await hGetMany(K.evaluations, ids, mem.evaluations)).filter(
        (e) => e.applicationId === applicationId
      )
    }
  }
  const all = await listAllEvaluations()
  return all.filter((e) => e.applicationId === applicationId)
}

export async function scoreApplication(input: {
  applicationId: string
  reviewerId: string
  reviewerName: string
  scores: Record<string, number>
  notes?: string
}): Promise<
  | { ok: true; evaluation: CandidateEvaluation; application: Application }
  | { ok: false; error: string }
> {
  const app = await getApplicationById(input.applicationId)
  if (!app) return { ok: false, error: 'Application not found.' }
  const program = await getProgramById(app.programId)
  if (!program) return { ok: false, error: 'Program not found.' }

  const computed = computeWeightedScore(program.evaluationCriteria, input.scores)
  if (!computed.ok) {
    return { ok: false, error: computed.error || 'Invalid evaluation scores.' }
  }

  const existingEvals = await listEvaluationsByApplication(app.id)
  const prev = existingEvals.find((e) => e.reviewerId === input.reviewerId)
  const now = new Date().toISOString()

  const evaluation: CandidateEvaluation = {
    id: prev?.id ?? `eval_${randomUUID().slice(0, 10)}`,
    applicationId: app.id,
    programId: program.id,
    reviewerId: input.reviewerId,
    reviewerName: sanitizeText(input.reviewerName, 100) || input.reviewerId,
    scores: input.scores,
    weightedScore: computed.weightedScore,
    notes: sanitizeText(input.notes, 2000) || undefined,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  }

  try {
    await hSet(K.evaluations, evaluation, mem.evaluations)
    await sAddIndex(K.idxEvalsByApp(app.id), evaluation.id)
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save evaluation.',
    }
  }

  const updatedEvals = [
    ...existingEvals.filter((e) => e.id !== evaluation.id),
    evaluation,
  ]
  const avg =
    Math.round(
      (updatedEvals.reduce((acc, e) => acc + e.weightedScore, 0) / updatedEvals.length) * 100
    ) / 100

  app.averageWeightedScore = avg
  app.evaluationCount = updatedEvals.length
  if (app.status === 'submitted') {
    app.status = 'under_review'
    app.statusHistory.push({
      from: 'submitted',
      to: 'under_review',
      changedBy: input.reviewerId,
      note: 'Evaluation recorded',
      changedAt: now,
    })
  }
  app.updatedAt = now
  try {
    await hSet(K.applications, app, mem.applications)
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update application score.',
    }
  }

  await recordMentoringAudit({
    actorId: input.reviewerId,
    actorRole: 'admin',
    action: 'application.evaluate',
    entityType: 'application',
    entityId: app.id,
    summary: `Scored application ${app.referenceCode}: ${evaluation.weightedScore}/100 (avg ${avg})`,
  })

  return { ok: true, evaluation, application: app }
}

// ============================================================
// Atomic Seat Capacity Reservation (Lua Script + In-Memory Mirror)
// ============================================================
const RESERVE_SEAT_LUA = `
local progKey = KEYS[1]
local trackKey = KEYS[2]
local progMax = tonumber(ARGV[1])
local trackMax = tonumber(ARGV[2])
local progCur = tonumber(redis.call('GET', progKey) or '0')
local trackCur = tonumber(redis.call('GET', trackKey) or '0')
if progCur >= progMax then
  return {0, 'program_full', progCur, trackCur}
end
if trackCur >= trackMax then
  return {0, 'track_full', progCur, trackCur}
end
progCur = redis.call('INCR', progKey)
trackCur = redis.call('INCR', trackKey)
return {1, 'ok', progCur, trackCur}
`

async function atomicReserveSeat(
  programId: string,
  trackId: string,
  programMax: number,
  trackMax: number
): Promise<{ ok: true } | { ok: false; reason: 'program_full' | 'track_full' }> {
  if (!shouldUseRedis()) {
    const pCur = mem.programSeatCounts.get(programId) ?? 0
    const tCur = mem.trackSeatCounts.get(trackId) ?? 0
    if (pCur >= programMax) return { ok: false, reason: 'program_full' }
    if (tCur >= trackMax) return { ok: false, reason: 'track_full' }
    mem.programSeatCounts.set(programId, pCur + 1)
    mem.trackSeatCounts.set(trackId, tCur + 1)
    return { ok: true }
  }
  const res = await redisEval<[number, string, number, number]>(
    RESERVE_SEAT_LUA,
    [K.programSeatCount(programId), K.trackSeatCount(trackId)],
    [programMax, trackMax]
  )
  if (!Array.isArray(res)) {
    return { ok: false, reason: 'program_full' }
  }
  if (res[0] === 1) return { ok: true }
  return {
    ok: false,
    reason: res[1] === 'track_full' ? 'track_full' : 'program_full',
  }
}

export async function updateApplicationStatus(input: {
  applicationId: string
  newStatus: ApplicationStatus
  actorId: string
  note?: string
  internalNotes?: string
}): Promise<
  | { ok: true; application: Application; beneficiary?: Beneficiary }
  | { ok: false; status: number; error: string }
> {
  const app = await getApplicationById(input.applicationId)
  if (!app) return { ok: false, status: 404, error: 'Application not found.' }
  const program = await getProgramById(app.programId)
  const track = await getTrackById(app.trackId)
  if (!program || !track) {
    return { ok: false, status: 404, error: 'Associated program or track not found.' }
  }

  const prevStatus = app.status
  let createdBeneficiary: Beneficiary | undefined

  if (input.newStatus === 'accepted' && prevStatus !== 'accepted') {
    // Check if a beneficiary record already exists for this application (idempotency / duplicate guard)
    const allBens = await hGetAll(K.beneficiaries, mem.beneficiaries)
    const existingBen = allBens.find((b) => b.applicationId === app.id && !b.deletedAt)

    const seatRes = await atomicReserveSeat(
      program.id,
      track.id,
      program.totalSeats,
      track.availableSeats
    )
    if (!seatRes.ok) {
      return {
        ok: false,
        status: 409,
        error:
          seatRes.reason === 'track_full'
            ? `Cannot accept: track "${track.name}" has reached its ${track.availableSeats}-seat capacity.`
            : `Cannot accept: program "${program.title}" has reached its ${program.totalSeats}-seat capacity.`,
      }
    }

    const now = new Date().toISOString()
    try {
      if (existingBen) {
        createdBeneficiary = {
          ...existingBen,
          status: 'enrolled',
          updatedAt: now,
        }
        await hSet(K.beneficiaries, createdBeneficiary, mem.beneficiaries)
      } else {
        createdBeneficiary = {
          id: `ben_${randomUUID().slice(0, 12)}`,
          applicationId: app.id,
          partnerId: app.partnerId,
          programId: app.programId,
          trackId: app.trackId,
          userId: app.userId,
          fullName: app.applicantName,
          email: app.applicantEmail,
          country: app.applicantCountry,
          status: 'enrolled',
          progressPct: 0,
          attendancePct: 0,
          assessmentScore: 0,
          completedAssignments: [],
          mentorApprovedForVoucher: false,
          certificationEarned: false,
          enrolledAt: now,
          updatedAt: now,
          deletedAt: null,
        }
        await hSet(K.beneficiaries, createdBeneficiary, mem.beneficiaries)
        await sAddIndex(K.idxBensByProgram(createdBeneficiary.programId), createdBeneficiary.id)
      }
    } catch (err) {
      return {
        ok: false,
        status: 503,
        error:
          err instanceof Error
            ? err.message
            : 'Could not save beneficiary record due to a temporary storage error.',
      }
    }
  } else if (prevStatus === 'accepted' && input.newStatus !== 'accepted') {
    // Release seat capacity when reverting an accepted application
    if (shouldUseRedis()) {
      const releaseLua = `
        local p = tonumber(redis.call('GET', KEYS[1]) or '0')
        local t = tonumber(redis.call('GET', KEYS[2]) or '0')
        if p > 0 then redis.call('DECR', KEYS[1]) end
        if t > 0 then redis.call('DECR', KEYS[2]) end
        return 1
      `
      await redisEval(releaseLua, [K.programSeatCount(program.id), K.trackSeatCount(track.id)], []).catch(() => null)
    } else {
      const pCur = mem.programSeatCounts.get(program.id) ?? 0
      const tCur = mem.trackSeatCounts.get(track.id) ?? 0
      if (pCur > 0) mem.programSeatCounts.set(program.id, pCur - 1)
      if (tCur > 0) mem.trackSeatCounts.set(track.id, tCur - 1)
    }
    const allBens = await hGetAll(K.beneficiaries, mem.beneficiaries)
    const existingBen = allBens.find((b) => b.applicationId === app.id && !b.deletedAt)
    if (existingBen) {
      await hSet(
        K.beneficiaries,
        { ...existingBen, status: 'dropped', updatedAt: new Date().toISOString() },
        mem.beneficiaries
      )
    }
  }

  const now = new Date().toISOString()
  app.status = input.newStatus
  if (input.internalNotes !== undefined) {
    app.internalNotes = sanitizeText(input.internalNotes, 3000)
  }
  app.statusHistory.push({
    from: prevStatus,
    to: input.newStatus,
    changedBy: input.actorId,
    note: sanitizeText(input.note, 500) || undefined,
    changedAt: now,
  })
  app.updatedAt = now
  try {
    await hSet(K.applications, app, mem.applications)
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error:
        err instanceof Error
          ? err.message
          : 'Could not persist application status due to a temporary storage error.',
    }
  }

  await recordMentoringAudit({
    actorId: input.actorId,
    actorRole: 'admin',
    action: 'application.status',
    entityType: 'application',
    entityId: app.id,
    summary: `Changed application ${app.referenceCode} from ${prevStatus} to ${input.newStatus}`,
  })

  if (
    input.newStatus === 'shortlisted' ||
    input.newStatus === 'accepted' ||
    input.newStatus === 'waitlisted' ||
    input.newStatus === 'rejected'
  ) {
    await dispatchMentoringNotification(
      {
        idempotencyKey: `app_status:${app.id}:${input.newStatus}`,
        eventType: input.newStatus,
        recipientEmail: app.applicantEmail,
        recipientName: app.applicantName,
        variables: {
          programTitle: program.title,
          trackName: track.name,
          referenceCode: app.referenceCode,
        },
      },
      { hasSentBefore: hasNotificationIdemKey, persistLog: saveNotificationLog }
    )
  }

  return { ok: true, application: app, beneficiary: createdBeneficiary }
}

/**
 * Sends an Early Access inscription link email (e.g., EnglishCamp signup link) to an applicant.
 * The external platform (EnglishCamp) issues the access/invitation code after the user finishes
 * inscription via this link. Tracks inviteLinkSentAt / inviteLinkUrl / inviteLinkSentCount on the
 * application, optionally advances status to 'accepted' (without sending a duplicate generic email),
 * and logs an audit entry.
 */
export async function sendApplicationInviteLink(input: {
  applicationId: string
  inviteUrl: string
  actorId: string
  customNote?: string
  markAccepted?: boolean
}): Promise<
  | { ok: true; application: Application; notification: NotificationLog }
  | { ok: false; status: number; error: string }
> {
  const cleanUrl = input.inviteUrl.trim()
  if (!isSafeHttpUrl(cleanUrl)) {
    return { ok: false, status: 400, error: 'A valid https:// or http:// inscription URL is required.' }
  }

  const app = await getApplicationById(input.applicationId)
  if (!app) return { ok: false, status: 404, error: 'Application not found.' }

  const [program, track, partner, settings] = await Promise.all([
    getProgramById(app.programId),
    getTrackById(app.trackId),
    getPartnerById(app.partnerId),
    getMentoringSettings(),
  ])
  if (!program || !track) {
    return { ok: false, status: 404, error: 'Associated program or track not found.' }
  }

  const now = new Date().toISOString()
  const nextCount = (app.inviteLinkSentCount ?? 0) + 1
  const cleanNote = sanitizeText(input.customNote, 500)

  const notification = await dispatchMentoringNotification(
    {
      idempotencyKey: `early_invite:${app.id}:${nextCount}`,
      eventType: 'early_access_invite',
      recipientEmail: app.applicantEmail,
      recipientName: app.applicantName,
      variables: {
        partnerName: partner?.name || 'EnglishCamp',
        programTitle: program.title,
        trackName: track.name,
        referenceCode: app.referenceCode,
        inviteUrl: cleanUrl,
        batchCadence: '20 invitations / day per batch',
        customNote: cleanNote ? `Note: ${cleanNote}\n` : '',
      },
    },
    {
      hasSentBefore: hasNotificationIdemKey,
      persistLog: saveNotificationLog,
      replyTo: settings.defaultReplyToEmail,
    }
  )

  if (notification.status === 'failed') {
    return {
      ok: false,
      status: 502,
      error: notification.error || 'Email delivery failed while sending inscription link.',
    }
  }

  app.inviteLinkSentAt = now
  app.inviteLinkUrl = cleanUrl
  app.inviteLinkSentCount = nextCount

  if (
    input.markAccepted !== false &&
    app.status !== 'accepted' &&
    app.status !== 'rejected' &&
    app.status !== 'withdrawn'
  ) {
    const prevStatus = app.status
    const seatRes = await atomicReserveSeat(
      program.id,
      track.id,
      program.totalSeats,
      track.availableSeats
    )
    if (seatRes.ok) {
      app.status = 'accepted'
      app.statusHistory.push({
        from: prevStatus,
        to: 'accepted',
        changedBy: input.actorId,
        note: `Early-access inscription link sent (${cleanUrl})`,
        changedAt: now,
      })

      const allBens = await hGetAll(K.beneficiaries, mem.beneficiaries)
      const existingBen = allBens.find((b) => b.applicationId === app.id && !b.deletedAt)
      if (!existingBen) {
        const ben: Beneficiary = {
          id: `ben_${randomUUID().slice(0, 10)}`,
          applicationId: app.id,
          partnerId: app.partnerId,
          programId: app.programId,
          trackId: app.trackId,
          ...(app.userId ? { userId: app.userId } : {}),
          fullName: app.applicantName,
          email: app.applicantEmail,
          country: app.applicantCountry,
          status: 'enrolled',
          progressPct: 0,
          attendancePct: 0,
          assessmentScore: 0,
          completedAssignments: [],
          mentorApprovedForVoucher: false,
          certificationEarned: false,
          enrolledAt: now,
          updatedAt: now,
          deletedAt: null,
        }
        try {
          await hSet(K.beneficiaries, ben, mem.beneficiaries)
          await sAddIndex(K.idxBensByProgram(ben.programId), ben.id)
        } catch (err) {
          return {
            ok: false,
            status: 503,
            error:
              err instanceof Error
                ? err.message
                : 'Could not persist enrolled beneficiary record due to a temporary storage error.',
          }
        }
      }
    }
  }

  app.updatedAt = now
  try {
    await hSet(K.applications, app, mem.applications)
  } catch (err) {
    return {
      ok: false,
      status: 503,
      error:
        err instanceof Error
          ? err.message
          : 'Could not save invite tracking state due to a temporary storage error.',
    }
  }

  await recordMentoringAudit({
    actorId: input.actorId,
    actorRole: 'admin',
    action: 'application.send_invite_link',
    entityType: 'application',
    entityId: app.id,
    summary: `Sent early-access inscription link (#${nextCount}) to ${app.applicantEmail} (${app.referenceCode})`,
    metadata: {
      inviteUrl: cleanUrl,
      emailStatus: notification.status,
      sendCount: nextCount,
    },
  })

  return { ok: true, application: app, notification }
}

// ============================================================
// Beneficiaries CRUD & Progress
// ============================================================
export async function listBeneficiaries(filters?: {
  partnerId?: string
  programId?: string
  trackId?: string
  mentorId?: string
  userId?: string
  email?: string
}): Promise<Beneficiary[]> {
  await ensureMentoringSeeded()
  let rawItems: Beneficiary[]
  if (filters?.programId && (await ensureMentoringIndexesReady())) {
    const ids = await sMembersIndex(K.idxBensByProgram(filters.programId))
    rawItems =
      ids !== null
        ? await hGetMany(K.beneficiaries, ids, mem.beneficiaries)
        : await hGetAll(K.beneficiaries, mem.beneficiaries)
  } else {
    rawItems = await hGetAll(K.beneficiaries, mem.beneficiaries)
  }
  let items = rawItems.filter((b) => !b.deletedAt)
  if (filters?.partnerId) items = items.filter((b) => b.partnerId === filters.partnerId)
  if (filters?.programId) items = items.filter((b) => b.programId === filters.programId)
  if (filters?.trackId) items = items.filter((b) => b.trackId === filters.trackId)
  if (filters?.mentorId) items = items.filter((b) => b.assignedMentorId === filters.mentorId)
  if (filters?.userId) items = items.filter((b) => b.userId === filters.userId)
  if (filters?.email) {
    const e = filters.email.trim().toLowerCase()
    items = items.filter((b) => b.email.toLowerCase() === e)
  }
  return items.sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt))
}

export async function getBeneficiaryById(id: string): Promise<Beneficiary | null> {
  await ensureMentoringSeeded()
  const b = await hGet(K.beneficiaries, id, mem.beneficiaries)
  if (!b || b.deletedAt) return null
  return b
}

export async function updateBeneficiary(
  id: string,
  patch: Partial<Beneficiary>,
  actorId: string,
  actorRole: 'admin' | 'mentor' = 'admin'
): Promise<{ ok: true; beneficiary: Beneficiary } | { ok: false; error: string }> {
  const existing = await getBeneficiaryById(id)
  if (!existing) return { ok: false, error: 'Beneficiary not found.' }

  const next: Beneficiary = {
    ...existing,
    ...(patch.assignedMentorId !== undefined ? { assignedMentorId: patch.assignedMentorId } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.progressPct !== undefined
      ? { progressPct: Math.max(0, Math.min(100, Number(patch.progressPct))) }
      : {}),
    ...(patch.attendancePct !== undefined
      ? { attendancePct: Math.max(0, Math.min(100, Number(patch.attendancePct))) }
      : {}),
    ...(patch.assessmentScore !== undefined
      ? { assessmentScore: Math.max(0, Math.min(100, Number(patch.assessmentScore))) }
      : {}),
    ...(patch.completedAssignments !== undefined
      ? { completedAssignments: patch.completedAssignments }
      : {}),
    ...(patch.mentorApprovedForVoucher !== undefined
      ? { mentorApprovedForVoucher: Boolean(patch.mentorApprovedForVoucher) }
      : {}),
    ...(patch.certificationEarned !== undefined
      ? { certificationEarned: Boolean(patch.certificationEarned) }
      : {}),
    ...(patch.certificationName !== undefined
      ? { certificationName: sanitizeText(patch.certificationName, 160) }
      : {}),
    ...(patch.certificationDate !== undefined ? { certificationDate: patch.certificationDate } : {}),
    ...(patch.certificateUrl !== undefined
      ? { certificateUrl: sanitizeText(patch.certificateUrl, 300) }
      : {}),
    updatedAt: new Date().toISOString(),
  }

  await hSet(K.beneficiaries, next, mem.beneficiaries)
  await recordMentoringAudit({
    actorId,
    actorRole,
    action: 'beneficiary.update',
    entityType: 'beneficiary',
    entityId: next.id,
    summary: `Updated beneficiary ${next.fullName} (status=${next.status}, progress=${next.progressPct}%)`,
  })
  return { ok: true, beneficiary: next }
}

// ============================================================
// Mentors & Sessions
// ============================================================
export async function listMentors(includeInactive = true): Promise<Mentor[]> {
  await ensureMentoringSeeded()
  const all = (await hGetAll(K.mentors, mem.mentors)).filter((m) => !m.deletedAt)
  return all
    .filter((m) => includeInactive || m.isActive)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
}

export async function getMentorById(id: string): Promise<Mentor | null> {
  await ensureMentoringSeeded()
  const m = await hGet(K.mentors, id, mem.mentors)
  if (!m || m.deletedAt) return null
  return m
}

export async function getMentorByUserId(userId: string): Promise<Mentor | null> {
  const mentors = await listMentors(false)
  return mentors.find((m) => m.userId && m.userId.toLowerCase() === userId.toLowerCase()) ?? null
}

export async function createMentor(
  input: Partial<Mentor> & { fullName: string; email: string },
  actorId: string
): Promise<{ ok: true; mentor: Mentor } | { ok: false; error: string }> {
  const fullName = sanitizeText(input.fullName, 120)
  const email = sanitizeText(input.email, 160).toLowerCase()
  if (!fullName || !isValidEmail(email)) {
    return { ok: false, error: 'Mentor full name and valid email are required.' }
  }
  const now = new Date().toISOString()
  const mentor: Mentor = {
    id: `mentor_${randomUUID().slice(0, 10)}`,
    userId: sanitizeText(input.userId, 40).toLowerCase() || undefined,
    fullName,
    email,
    headline: sanitizeText(input.headline, 180) || 'Technical Mentor',
    bio: sanitizeText(input.bio, 1500),
    expertise: Array.isArray(input.expertise) ? input.expertise : [],
    linkedinUrl: sanitizeText(input.linkedinUrl, 300) || undefined,
    assignedProgramIds: Array.isArray(input.assignedProgramIds) ? input.assignedProgramIds : [],
    assignedTrackIds: Array.isArray(input.assignedTrackIds) ? input.assignedTrackIds : [],
    isActive: input.isActive !== false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
  await hSet(K.mentors, mentor, mem.mentors)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'mentor.create',
    entityType: 'mentor',
    entityId: mentor.id,
    summary: `Added mentor "${mentor.fullName}"`,
  })
  return { ok: true, mentor }
}

export async function updateMentor(
  id: string,
  patch: Partial<Mentor>,
  actorId: string
): Promise<{ ok: true; mentor: Mentor } | { ok: false; error: string }> {
  const existing = await getMentorById(id)
  if (!existing) return { ok: false, error: 'Mentor not found.' }
  const next: Mentor = {
    ...existing,
    ...(patch.fullName !== undefined ? { fullName: sanitizeText(patch.fullName, 120) } : {}),
    ...(patch.email !== undefined && isValidEmail(patch.email)
      ? { email: patch.email.trim().toLowerCase() }
      : {}),
    ...(patch.userId !== undefined ? { userId: sanitizeText(patch.userId, 40).toLowerCase() || undefined } : {}),
    ...(patch.headline !== undefined ? { headline: sanitizeText(patch.headline, 180) } : {}),
    ...(patch.bio !== undefined ? { bio: sanitizeText(patch.bio, 1500) } : {}),
    ...(patch.expertise !== undefined ? { expertise: patch.expertise } : {}),
    ...(patch.linkedinUrl !== undefined ? { linkedinUrl: sanitizeText(patch.linkedinUrl, 300) } : {}),
    ...(patch.assignedProgramIds !== undefined ? { assignedProgramIds: patch.assignedProgramIds } : {}),
    ...(patch.assignedTrackIds !== undefined ? { assignedTrackIds: patch.assignedTrackIds } : {}),
    ...(patch.isActive !== undefined ? { isActive: Boolean(patch.isActive) } : {}),
    updatedAt: new Date().toISOString(),
  }
  await hSet(K.mentors, next, mem.mentors)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'mentor.update',
    entityType: 'mentor',
    entityId: next.id,
    summary: `Updated mentor "${next.fullName}"`,
  })
  return { ok: true, mentor: next }
}

export async function listSessions(filters?: {
  programId?: string
  mentorId?: string
  trackId?: string
}): Promise<MentoringSession[]> {
  await ensureMentoringSeeded()
  let items = await hGetAll(K.sessions, mem.sessions)
  if (filters?.programId) items = items.filter((s) => s.programId === filters.programId)
  if (filters?.mentorId) items = items.filter((s) => s.mentorId === filters.mentorId)
  if (filters?.trackId) items = items.filter((s) => s.trackId === filters.trackId)
  return items.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
}

export async function createSession(
  input: Omit<MentoringSession, 'id' | 'createdAt' | 'updatedAt'>,
  actorId: string,
  actorRole: 'admin' | 'mentor'
): Promise<MentoringSession> {
  const now = new Date().toISOString()
  const rawMeetingUrl = typeof input.meetingUrl === 'string' ? input.meetingUrl.trim() : ''
  const safeMeetingUrl = rawMeetingUrl && isSafeHttpUrl(rawMeetingUrl) ? rawMeetingUrl : undefined
  const session: MentoringSession = {
    id: `sess_${randomUUID().slice(0, 10)}`,
    ...input,
    title: sanitizeText(input.title, 180),
    description: sanitizeText(input.description, 1500) || undefined,
    meetingUrl: safeMeetingUrl,
    notes: sanitizeText(input.notes, 2000) || undefined,
    createdAt: now,
    updatedAt: now,
  }
  await hSet(K.sessions, session, mem.sessions)
  await recordMentoringAudit({
    actorId,
    actorRole,
    action: 'session.create',
    entityType: 'session',
    entityId: session.id,
    summary: `Scheduled session "${session.title}"`,
  })
  return session
}

// ============================================================
// Vouchers (AES-256-GCM Encrypted at Rest + Atomic Single Assignment)
// ============================================================
export function toMaskedVoucher(v: VoucherRecord): MaskedVoucher {
  return {
    id: v.id,
    partnerId: v.partnerId,
    programId: v.programId,
    trackId: v.trackId,
    certificationName: v.certificationName,
    maskedCode: maskVoucherCode(v.codeLast4),
    codeLast4: v.codeLast4,
    status: v.status,
    beneficiaryId: v.beneficiaryId,
    assignedAt: v.assignedAt,
    deliveredAt: v.deliveredAt,
    usedAt: v.usedAt,
    expiresAt: v.expiresAt,
    notes: v.notes,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
  }
}

export async function listMaskedVouchers(filters?: {
  partnerId?: string
  programId?: string
  status?: VoucherStatus
}): Promise<MaskedVoucher[]> {
  await ensureMentoringSeeded()
  let items = (await hGetAll(K.vouchers, mem.vouchers)).filter((v) => !v.deletedAt)
  if (filters?.partnerId) items = items.filter((v) => v.partnerId === filters.partnerId)
  if (filters?.programId) items = items.filter((v) => v.programId === filters.programId)
  if (filters?.status) items = items.filter((v) => v.status === filters.status)
  return items
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toMaskedVoucher)
}

export async function createVoucher(
  input: {
    programId: string
    trackId?: string
    certificationName: string
    code: string
    expiresAt?: string
    notes?: string
  },
  actorId: string
): Promise<{ ok: true; voucher: MaskedVoucher } | { ok: false; error: string }> {
  const program = await getProgramById(input.programId)
  if (!program) return { ok: false, error: 'Program not found.' }
  const cleanCode = input.code.trim()
  if (cleanCode.length < 4 || cleanCode.length > 128) {
    return { ok: false, error: 'Voucher code must be between 4 and 128 characters.' }
  }

  const codeHash = hashIdentifier(cleanCode)
  const existing = (await hGetAll(K.vouchers, mem.vouchers)).filter((v) => !v.deletedAt)
  if (existing.some((v) => v.codeHash === codeHash)) {
    return { ok: false, error: 'This voucher code has already been imported.' }
  }

  const now = new Date().toISOString()
  const record: VoucherRecord = {
    id: `vch_${randomUUID().slice(0, 12)}`,
    partnerId: program.partnerId,
    programId: program.id,
    trackId: input.trackId || undefined,
    certificationName: sanitizeText(input.certificationName, 160) || 'Certification Exam Voucher',
    encryptedCode: encryptSensitiveString(cleanCode),
    codeLast4: extractLast4(cleanCode),
    codeHash,
    status: 'available',
    expiresAt: input.expiresAt || undefined,
    notes: sanitizeText(input.notes, 500) || undefined,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  await hSet(K.vouchers, record, mem.vouchers)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'voucher.create',
    entityType: 'voucher',
    entityId: record.id,
    summary: `Added encrypted voucher (${maskVoucherCode(record.codeLast4)}) for ${record.certificationName}`,
  })
  return { ok: true, voucher: toMaskedVoucher(record) }
}

export function checkBeneficiaryVoucherEligibility(
  program: Program,
  beneficiary: Beneficiary
): { eligible: boolean; reasons: string[] } {
  const rules = program.voucherEligibilityRules
  const reasons: string[] = []
  if (beneficiary.attendancePct < rules.minAttendancePct) {
    reasons.push(
      `Attendance ${beneficiary.attendancePct}% is below required ${rules.minAttendancePct}%.`
    )
  }
  if (beneficiary.progressPct < rules.minCompletionPct) {
    reasons.push(
      `Completion ${beneficiary.progressPct}% is below required ${rules.minCompletionPct}%.`
    )
  }
  if (beneficiary.assessmentScore < rules.minAssessmentScore) {
    reasons.push(
      `Assessment score ${beneficiary.assessmentScore}% is below required ${rules.minAssessmentScore}%.`
    )
  }
  if (rules.requireMentorApproval && !beneficiary.mentorApprovedForVoucher) {
    reasons.push('Mentor approval is required before voucher assignment.')
  }
  return { eligible: reasons.length === 0, reasons }
}

async function acquireVoucherSingleAssignLock(voucherId: string): Promise<boolean> {
  const key = K.voucherLock(voucherId)
  if (!shouldUseRedis()) {
    if (mem.voucherLocks.has(key)) return false
    mem.voucherLocks.add(key)
    return true
  }
  const res = await redisCommandResult<string | null>(['SET', key, '1', 'NX'])
  return res.ok && res.result === 'OK'
}

async function releaseVoucherSingleAssignLock(voucherId: string): Promise<void> {
  const key = K.voucherLock(voucherId)
  mem.voucherLocks.delete(key)
  if (shouldUseRedis()) {
    await redisCommand(['DEL', key]).catch(() => null)
  }
}

async function acquireBeneficiaryVoucherLock(beneficiaryId: string): Promise<boolean> {
  const key = `${PREFIX}lock:ben_voucher:${beneficiaryId}`
  if (!shouldUseRedis()) {
    if (mem.voucherLocks.has(key)) return false
    mem.voucherLocks.add(key)
    return true
  }
  const res = await redisCommandResult<string | null>(['SET', key, '1', 'EX', '30', 'NX'])
  return res.ok && res.result === 'OK'
}

async function releaseBeneficiaryVoucherLock(beneficiaryId: string): Promise<void> {
  const key = `${PREFIX}lock:ben_voucher:${beneficiaryId}`
  mem.voucherLocks.delete(key)
  if (shouldUseRedis()) {
    await redisCommand(['DEL', key]).catch(() => null)
  }
}

export async function assignVoucherToBeneficiary(input: {
  voucherId: string
  beneficiaryId: string
  actorId: string
  overrideEligibility?: boolean
}): Promise<{ ok: true; voucher: MaskedVoucher } | { ok: false; status: number; error: string }> {
  const record = await hGet(K.vouchers, input.voucherId, mem.vouchers)
  if (!record || record.deletedAt) {
    return { ok: false, status: 404, error: 'Voucher not found.' }
  }
  if (record.status !== 'available' || record.beneficiaryId) {
    return { ok: false, status: 409, error: 'Voucher is already assigned or unavailable.' }
  }

  const beneficiary = await getBeneficiaryById(input.beneficiaryId)
  if (!beneficiary) return { ok: false, status: 404, error: 'Beneficiary not found.' }
  if (beneficiary.programId !== record.programId) {
    return { ok: false, status: 400, error: 'Voucher does not belong to the beneficiary program.' }
  }
  if (beneficiary.voucherId) {
    return { ok: false, status: 409, error: 'This beneficiary already has an assigned voucher.' }
  }

  const program = await getProgramById(record.programId)
  if (!program) return { ok: false, status: 404, error: 'Program not found.' }

  if (!input.overrideEligibility) {
    const elig = checkBeneficiaryVoucherEligibility(program, beneficiary)
    if (!elig.eligible) {
      return {
        ok: false,
        status: 400,
        error: `Beneficiary does not meet voucher eligibility criteria: ${elig.reasons.join(' ')}`,
      }
    }
  }

  // Atomic single-assignment locks on BOTH voucher and beneficiary prevent double assignment races
  const benLocked = await acquireBeneficiaryVoucherLock(beneficiary.id)
  if (!benLocked) {
    return { ok: false, status: 409, error: 'A voucher assignment is already in progress for this beneficiary.' }
  }
  const locked = await acquireVoucherSingleAssignLock(record.id)
  if (!locked) {
    await releaseBeneficiaryVoucherLock(beneficiary.id)
    return { ok: false, status: 409, error: 'Voucher has already been assigned concurrently.' }
  }

  try {
    const freshBen = await getBeneficiaryById(beneficiary.id)
    if (freshBen?.voucherId) {
      await releaseVoucherSingleAssignLock(record.id)
      return { ok: false, status: 409, error: 'This beneficiary already has an assigned voucher.' }
    }

    const now = new Date().toISOString()
    record.status = 'delivered'
    record.beneficiaryId = beneficiary.id
    record.assignedAt = now
    record.deliveredAt = now
    record.updatedAt = now
    await hSet(K.vouchers, record, mem.vouchers)

    beneficiary.voucherId = record.id
    beneficiary.updatedAt = now
    await hSet(K.beneficiaries, beneficiary, mem.beneficiaries)
  } finally {
    await releaseBeneficiaryVoucherLock(beneficiary.id)
  }

  await recordMentoringAudit({
    actorId: input.actorId,
    actorRole: 'admin',
    action: 'voucher.assign',
    entityType: 'voucher',
    entityId: record.id,
    summary: `Assigned voucher ${maskVoucherCode(record.codeLast4)} to beneficiary ${beneficiary.fullName}`,
  })

  await dispatchMentoringNotification(
    {
      idempotencyKey: `voucher_assigned:${record.id}:${beneficiary.id}`,
      eventType: 'voucher_assigned',
      recipientEmail: beneficiary.email,
      recipientName: beneficiary.fullName,
      variables: {
        certificationName: record.certificationName,
      },
    },
    { hasSentBefore: hasNotificationIdemKey, persistLog: saveNotificationLog }
  )

  return { ok: true, voucher: toMaskedVoucher(record) }
}

export async function revealVoucherCodeAuthorized(input: {
  voucherId: string
  actorId: string
  actorRole: 'admin' | 'learner'
}): Promise<{ ok: true; code: string; voucher: MaskedVoucher } | { ok: false; status: number; error: string }> {
  const record = await hGet(K.vouchers, input.voucherId, mem.vouchers)
  if (!record || record.deletedAt) {
    return { ok: false, status: 404, error: 'Voucher not found.' }
  }

  if (input.actorRole === 'learner') {
    if (!record.beneficiaryId) {
      return { ok: false, status: 403, error: 'Forbidden.' }
    }
    const beneficiary = await getBeneficiaryById(record.beneficiaryId)
    if (!beneficiary || beneficiary.userId?.toLowerCase() !== input.actorId.toLowerCase()) {
      return { ok: false, status: 403, error: 'Forbidden: voucher belongs to another learner.' }
    }
    if (record.status !== 'delivered' && record.status !== 'used') {
      return { ok: false, status: 403, error: 'Voucher is not yet released for viewing.' }
    }
  }

  const code = decryptSensitiveString(record.encryptedCode)
  await recordMentoringAudit({
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: 'voucher.reveal',
    entityType: 'voucher',
    entityId: record.id,
    summary: `${input.actorRole} revealed voucher ${maskVoucherCode(record.codeLast4)}`,
  })

  return { ok: true, code, voucher: toMaskedVoucher(record) }
}

export async function updateVoucherStatus(
  voucherId: string,
  status: VoucherStatus,
  actorId: string
): Promise<{ ok: true; voucher: MaskedVoucher } | { ok: false; error: string }> {
  const record = await hGet(K.vouchers, voucherId, mem.vouchers)
  if (!record || record.deletedAt) return { ok: false, error: 'Voucher not found.' }
  const now = new Date().toISOString()
  const prevBeneficiaryId = record.beneficiaryId
  record.status = status
  if (status === 'used') record.usedAt = now
  if (status === 'available' || status === 'revoked') {
    if (prevBeneficiaryId) {
      const ben = await getBeneficiaryById(prevBeneficiaryId)
      if (ben && ben.voucherId === record.id) {
        ben.voucherId = undefined
        ben.updatedAt = now
        await hSet(K.beneficiaries, ben, mem.beneficiaries)
      }
    }
    if (status === 'available') {
      record.beneficiaryId = undefined
      record.assignedAt = undefined
      record.deliveredAt = undefined
    }
    await releaseVoucherSingleAssignLock(record.id)
  }
  record.updatedAt = now
  await hSet(K.vouchers, record, mem.vouchers)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'voucher.status',
    entityType: 'voucher',
    entityId: record.id,
    summary: `Updated voucher ${maskVoucherCode(record.codeLast4)} status to ${status}`,
  })
  return { ok: true, voucher: toMaskedVoucher(record) }
}

// ============================================================
// Announcements, Documents, Notifications
// ============================================================
export async function listAnnouncements(filters?: {
  programId?: string
  partnerId?: string
}): Promise<Announcement[]> {
  await ensureMentoringSeeded()
  let items = await hGetAll(K.announcements, mem.announcements)
  if (filters?.programId) items = items.filter((a) => !a.programId || a.programId === filters.programId)
  if (filters?.partnerId) items = items.filter((a) => !a.partnerId || a.partnerId === filters.partnerId)
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function createAnnouncement(
  input: Omit<Announcement, 'id' | 'createdAt'>,
  actorId: string
): Promise<Announcement> {
  const ann: Announcement = {
    id: `ann_${randomUUID().slice(0, 10)}`,
    ...input,
    title: sanitizeText(input.title, 180),
    body: sanitizeText(input.body, 3000),
    publishedBy: actorId,
    createdAt: new Date().toISOString(),
  }
  await hSet(K.announcements, ann, mem.announcements)
  await recordMentoringAudit({
    actorId,
    actorRole: 'admin',
    action: 'announcement.create',
    entityType: 'announcement',
    entityId: ann.id,
    summary: `Published announcement "${ann.title}"`,
  })
  return ann
}

export async function saveMentoringDocument(doc: MentoringDocument): Promise<void> {
  await hSet(K.documents, doc, mem.documents)
}

export async function getMentoringDocumentById(id: string): Promise<MentoringDocument | null> {
  return hGet(K.documents, id, mem.documents)
}

async function hasNotificationIdemKey(key: string): Promise<boolean> {
  if (!shouldUseRedis()) return mem.notifIdem.has(key)
  const exists = await redisCommand<number | null>(['SISMEMBER', K.notifIdem, key])
  return exists === 1
}

async function saveNotificationLog(log: NotificationLog): Promise<void> {
  if (!shouldUseRedis()) {
    mem.notifIdem.add(log.idempotencyKey)
    mem.notifications.unshift(log)
    if (mem.notifications.length > 300) mem.notifications.length = 300
    return
  }
  await redisPipeline([
    ['SADD', K.notifIdem, log.idempotencyKey],
    ['LPUSH', K.notifications, JSON.stringify(log)],
    ['LTRIM', K.notifications, '0', '299'],
  ]).catch(() => null)
}

export async function listNotificationLogs(limit = 50): Promise<NotificationLog[]> {
  const capped = Math.max(1, Math.min(200, limit))
  if (!shouldUseRedis()) return mem.notifications.slice(0, capped)
  const raw = await redisCommand<string[] | null>(['LRANGE', K.notifications, '0', String(capped - 1)])
  if (!Array.isArray(raw)) return []
  return raw
    .map((s) => {
      try {
        return JSON.parse(s) as NotificationLog
      } catch {
        return null
      }
    })
    .filter((x): x is NotificationLog => Boolean(x))
}

export async function purgeUserMentoringData(username: string): Promise<void> {
  const clean = username.trim().toLowerCase()
  if (!clean) return
  await ensureMentoringSeeded()
  const [apps, bens, mentors, docs] = await Promise.all([
    hGetAll(K.applications, mem.applications),
    hGetAll(K.beneficiaries, mem.beneficiaries),
    hGetAll(K.mentors, mem.mentors),
    hGetAll(K.documents, mem.documents),
  ])
  const now = new Date().toISOString()
  const tasks: Array<Promise<unknown>> = []
  for (const app of apps) {
    if (app.userId?.toLowerCase() === clean) {
      tasks.push(
        hSet(
          K.applications,
          {
            ...app,
            userId: undefined,
            applicantName: '[Deleted Account]',
            applicantEmail: `deleted+${app.id}@invalid.local`,
            applicantPhone: undefined,
            deletedAt: app.deletedAt || now,
            updatedAt: now,
          },
          mem.applications
        )
      )
    }
  }
  for (const ben of bens) {
    if (ben.userId?.toLowerCase() === clean) {
      tasks.push(
        hSet(
          K.beneficiaries,
          {
            ...ben,
            userId: undefined,
            fullName: '[Deleted Account]',
            email: `deleted+${ben.id}@invalid.local`,
            status: 'dropped',
            updatedAt: now,
          },
          mem.beneficiaries
        )
      )
    }
  }
  for (const mentor of mentors) {
    if (mentor.userId?.toLowerCase() === clean) {
      tasks.push(
        hSet(K.mentors, { ...mentor, userId: undefined, isActive: false, updatedAt: now }, mem.mentors)
      )
    }
  }
  for (const doc of docs) {
    if (doc.uploaderUserId?.toLowerCase() === clean) {
      if (shouldUseRedis()) {
        tasks.push(redisCommand(['HDEL', K.documents, doc.id]))
      } else {
        mem.documents.delete(doc.id)
      }
    }
  }
  await Promise.allSettled(tasks)
}

export async function migrateUserMentoringIdentity(
  oldUsername: string,
  newUsername: string
): Promise<void> {
  const oldU = oldUsername.trim().toLowerCase()
  const newU = newUsername.trim().toLowerCase()
  if (!oldU || !newU || oldU === newU) return
  await ensureMentoringSeeded()
  const [apps, bens, mentors, docs] = await Promise.all([
    hGetAll(K.applications, mem.applications),
    hGetAll(K.beneficiaries, mem.beneficiaries),
    hGetAll(K.mentors, mem.mentors),
    hGetAll(K.documents, mem.documents),
  ])
  const now = new Date().toISOString()
  const tasks: Array<Promise<unknown>> = []
  for (const app of apps) {
    if (app.userId?.toLowerCase() === oldU) {
      tasks.push(hSet(K.applications, { ...app, userId: newU, updatedAt: now }, mem.applications))
    }
  }
  for (const ben of bens) {
    if (ben.userId?.toLowerCase() === oldU) {
      tasks.push(hSet(K.beneficiaries, { ...ben, userId: newU, updatedAt: now }, mem.beneficiaries))
    }
  }
  for (const mentor of mentors) {
    if (mentor.userId?.toLowerCase() === oldU) {
      tasks.push(hSet(K.mentors, { ...mentor, userId: newU, updatedAt: now }, mem.mentors))
    }
  }
  for (const doc of docs) {
    if (doc.uploaderUserId?.toLowerCase() === oldU) {
      tasks.push(hSet(K.documents, { ...doc, uploaderUserId: newU }, mem.documents))
    }
  }
  await Promise.allSettled(tasks)
}
