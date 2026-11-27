import 'server-only'
import { randomUUID } from 'node:crypto'
import { isFailClosedMode, isRedisConfigured, redisCommand, redisCommandResult } from '@/lib/server/redis'
import {
  SPONSOR_PACKAGE_META,
  type PublicSponsorSlot,
  type SponsorInquiry,
  type SponsorInquiryStatus,
  type SponsorPackageId,
  type SponsorPlacement,
  type SponsorSlot,
} from '@/lib/sponsors'

export type {
  PublicSponsorSlot,
  SponsorInquiry,
  SponsorInquiryStatus,
  SponsorPackageId,
  SponsorPlacement,
  SponsorSlot,
}

const SLOTS_KEY = 'aihunt:sponsors:slots:v1'
const INQUIRIES_KEY = 'aihunt:sponsors:inquiries:v1'
const CLICKS_HASH_KEY = 'aihunt:sponsors:clicks:v1'

const MAX_SLOTS = 40
const MAX_INQUIRIES = 100

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

let memSlots: SponsorSlot[] = []
let memInquiries: SponsorInquiry[] = []
const memClicks = new Map<string, number>()

export function __resetSponsorsForTests(): void {
  memSlots = []
  memInquiries = []
  memClicks.clear()
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

function sanitizeMultiline(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen)
}

/** Accept strictly http(s) URLs to prevent javascript:/data:/protocol-relative open redirects. */
export function isSafeHttpUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Logo URLs allow http(s) URLs or single-origin local /logos/ or /illustrations/ asset paths. */
export function isSafeLogoUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500) return false
  if (
    (trimmed.startsWith('/logos/') ||
      trimmed.startsWith('/illustrations/') ||
      trimmed.startsWith('/icons/')) &&
    !trimmed.startsWith('//') &&
    !trimmed.includes('..')
  ) {
    return true
  }
  return isSafeHttpUrl(trimmed)
}

function normalizePackageId(raw: unknown): SponsorPackageId {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (s === 'spotlight' || s === 'featured_pin' || s === 'launch_bundle' || s === 'custom') {
    return s
  }
  return 'launch_bundle'
}

function normalizePlacement(raw: unknown): SponsorPlacement {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (s === 'homepage' || s === 'tools' || s === 'dev-tools' || s === 'courses') {
    return s
  }
  return 'tools'
}

function parseHgetallClicks(raw: unknown): Map<string, number> {
  const map = new Map<string, number>()
  if (Array.isArray(raw)) {
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const id = String(raw[i] ?? '')
      const val = Number.parseInt(String(raw[i + 1] ?? '0'), 10)
      if (id && Number.isFinite(val) && val >= 0) map.set(id, val)
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const val = Number.parseInt(String(v ?? '0'), 10)
      if (k && Number.isFinite(val) && val >= 0) map.set(k, val)
    }
  }
  return map
}

async function readSlotsRaw(): Promise<SponsorSlot[]> {
  if (!isRedisConfigured()) return memSlots.map((s) => ({ ...s }))
  const raw = await redisCommand<string | null>(['GET', SLOTS_KEY])
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as SponsorSlot[]) : []
  } catch {
    return []
  }
}

async function writeSlotsRaw(slots: SponsorSlot[]): Promise<boolean> {
  const trimmed = slots.slice(0, MAX_SLOTS)
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['SET', SLOTS_KEY, JSON.stringify(trimmed)])
    return res.ok
  }
  if (isFailClosedMode()) return false
  memSlots = trimmed.map((s) => ({ ...s }))
  return true
}

async function readInquiriesRaw(): Promise<SponsorInquiry[]> {
  if (!isRedisConfigured()) return memInquiries.map((q) => ({ ...q }))
  const raw = await redisCommand<string | null>(['GET', INQUIRIES_KEY])
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as SponsorInquiry[]) : []
  } catch {
    return []
  }
}

async function writeInquiriesRaw(inquiries: SponsorInquiry[]): Promise<boolean> {
  const trimmed = inquiries.slice(0, MAX_INQUIRIES)
  if (isRedisConfigured()) {
    const res = await redisCommandResult<string>(['SET', INQUIRIES_KEY, JSON.stringify(trimmed)])
    return res.ok
  }
  if (isFailClosedMode()) return false
  memInquiries = trimmed.map((q) => ({ ...q }))
  return true
}

async function readClicksMap(): Promise<Map<string, number>> {
  if (!isRedisConfigured()) return new Map(memClicks)
  const raw = await redisCommand(['HGETALL', CLICKS_HASH_KEY])
  return parseHgetallClicks(raw)
}

function isSlotLive(slot: SponsorSlot, nowMs: number): boolean {
  if (!slot.active) return false
  if (slot.expiresAt) {
    const exp = Date.parse(slot.expiresAt)
    if (!Number.isFinite(exp) || exp <= nowMs) return false
  }
  return isSafeHttpUrl(slot.targetUrl)
}

export async function listActivePublicSponsorSlots(now = new Date()): Promise<PublicSponsorSlot[]> {
  const slots = await readSlotsRaw()
  const nowMs = now.getTime()
  return slots
    .filter((s) => isSlotLive(s, nowMs))
    .map((s) => ({
      id: s.id,
      brandName: s.brandName,
      tagline: s.tagline,
      logoUrl: isSafeLogoUrl(s.logoUrl) ? s.logoUrl : '',
      targetUrl: s.targetUrl,
      ctaLabel: s.ctaLabel || 'Explore',
      ...(s.promoCode ? { promoCode: s.promoCode } : {}),
      ...(s.badgeLabel ? { badgeLabel: s.badgeLabel } : {}),
      placement: s.placement,
      ...(s.categoryFilter ? { categoryFilter: s.categoryFilter } : {}),
      expiresAt: s.expiresAt ?? null,
    }))
}

export async function getActiveSponsorSlotById(
  id: string,
  now = new Date()
): Promise<SponsorSlot | null> {
  const cleanId = sanitizeText(id, 64)
  if (!cleanId) return null
  const [slots, clicks] = await Promise.all([readSlotsRaw(), readClicksMap()])
  const found = slots.find((s) => s.id === cleanId)
  if (!found || !isSlotLive(found, now.getTime())) return null
  return {
    ...found,
    clicks: clicks.get(found.id) ?? found.clicks ?? 0,
  }
}

export async function incrementSponsorClick(id: string): Promise<void> {
  const cleanId = sanitizeText(id, 64)
  if (!cleanId) return
  if (isRedisConfigured()) {
    await redisCommandResult(['HINCRBY', CLICKS_HASH_KEY, cleanId, '1']).catch(() => null)
    return
  }
  memClicks.set(cleanId, (memClicks.get(cleanId) ?? 0) + 1)
}

export async function createSponsorInquiry(input: {
  name?: unknown
  email?: unknown
  productUrl?: unknown
  packageId?: unknown
  notes?: unknown
}): Promise<{ ok: true; inquiry: SponsorInquiry } | { ok: false; error: string; status: number }> {
  const name = sanitizeText(input.name, 100)
  const email = sanitizeText(input.email, 140).toLowerCase()
  const productUrl = sanitizeText(input.productUrl, 500)
  const packageId = normalizePackageId(input.packageId)
  const notes = sanitizeMultiline(input.notes, 1200)

  if (name.length < 2) {
    return { ok: false, error: 'Please enter your name or company.', status: 400 }
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'Please enter a valid work email address.', status: 400 }
  }
  if (!isSafeHttpUrl(productUrl)) {
    return {
      ok: false,
      error: 'Please enter a valid product URL starting with https:// or http://.',
      status: 400,
    }
  }

  const nowIso = new Date().toISOString()
  const inquiry: SponsorInquiry = {
    id: `inq_${randomUUID().slice(0, 12)}`,
    name,
    email,
    productUrl,
    packageId: packageId in SPONSOR_PACKAGE_META ? packageId : 'launch_bundle',
    notes,
    status: 'new',
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  const existing = await readInquiriesRaw()
  const saved = await writeInquiriesRaw([inquiry, ...existing])
  if (!saved) {
    return { ok: false, error: 'Partner inquiry service temporarily unavailable.', status: 503 }
  }
  return { ok: true, inquiry }
}

export async function listAdminSponsorData(): Promise<{
  slots: SponsorSlot[]
  inquiries: SponsorInquiry[]
}> {
  const [slots, inquiries, clicks] = await Promise.all([
    readSlotsRaw(),
    readInquiriesRaw(),
    readClicksMap(),
  ])
  return {
    slots: slots.map((s) => ({
      ...s,
      clicks: clicks.get(s.id) ?? s.clicks ?? 0,
    })),
    inquiries,
  }
}

export async function upsertSponsorSlot(input: {
  id?: unknown
  brandName?: unknown
  tagline?: unknown
  logoUrl?: unknown
  targetUrl?: unknown
  ctaLabel?: unknown
  promoCode?: unknown
  badgeLabel?: unknown
  placement?: unknown
  categoryFilter?: unknown
  active?: unknown
  validDays?: unknown
  expiresAt?: unknown
}): Promise<{ ok: true; slot: SponsorSlot } | { ok: false; error: string; status: number }> {
  const brandName = sanitizeText(input.brandName, 48)
  const tagline = sanitizeText(input.tagline, 110)
  const logoUrl = sanitizeText(input.logoUrl, 500)
  const targetUrl = sanitizeText(input.targetUrl, 500)
  const ctaLabel = sanitizeText(input.ctaLabel, 28) || 'Visit Partner'
  const promoCode = sanitizeText(input.promoCode, 24).toUpperCase()
  const badgeLabel = sanitizeText(input.badgeLabel, 20) || 'Partner'
  const placement = normalizePlacement(input.placement)
  const categoryFilter = sanitizeText(input.categoryFilter, 40).toLowerCase()
  const active = typeof input.active === 'boolean' ? input.active : true

  if (brandName.length < 2) {
    return { ok: false, error: 'Brand name must be at least 2 characters.', status: 400 }
  }
  if (tagline.length < 8) {
    return { ok: false, error: 'Tagline must be 8–110 characters.', status: 400 }
  }
  if (!isSafeHttpUrl(targetUrl)) {
    return {
      ok: false,
      error: 'Target URL must be a valid https:// or http:// link.',
      status: 400,
    }
  }
  if (logoUrl && !isSafeLogoUrl(logoUrl)) {
    return {
      ok: false,
      error: 'Logo URL must be a valid https:// link or /logos/... path.',
      status: 400,
    }
  }

  let expiresAt: string | null = null
  if (typeof input.validDays === 'number' && Number.isFinite(input.validDays) && input.validDays > 0) {
    const days = Math.min(365, Math.max(1, Math.floor(input.validDays)))
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
  } else if (typeof input.expiresAt === 'string' && input.expiresAt.trim()) {
    const parsed = Date.parse(input.expiresAt)
    if (Number.isFinite(parsed)) {
      expiresAt = new Date(parsed).toISOString()
    }
  }

  const slots = await readSlotsRaw()
  const clicks = await readClicksMap()
  const cleanId = sanitizeText(input.id, 64)
  const existingIdx = cleanId ? slots.findIndex((s) => s.id === cleanId) : -1
  const existing = existingIdx >= 0 ? slots[existingIdx]! : null
  const nowIso = new Date().toISOString()

  const slot: SponsorSlot = {
    id: existing?.id ?? `sp_${randomUUID().slice(0, 10)}`,
    brandName,
    tagline,
    logoUrl,
    targetUrl,
    ctaLabel,
    ...(promoCode ? { promoCode } : {}),
    badgeLabel,
    placement,
    ...(categoryFilter && categoryFilter !== 'all' ? { categoryFilter } : {}),
    active,
    expiresAt,
    clicks: existing ? clicks.get(existing.id) ?? existing.clicks ?? 0 : 0,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  }

  const nextSlots =
    existingIdx >= 0
      ? slots.map((s, idx) => (idx === existingIdx ? slot : s))
      : [slot, ...slots]

  const saved = await writeSlotsRaw(nextSlots)
  if (!saved) {
    return { ok: false, error: 'Could not save sponsor slot right now.', status: 503 }
  }
  return { ok: true, slot }
}

export async function toggleSponsorSlotActive(
  id: string,
  active: boolean
): Promise<SponsorSlot | null> {
  const cleanId = sanitizeText(id, 64)
  if (!cleanId) return null
  const [slots, clicks] = await Promise.all([readSlotsRaw(), readClicksMap()])
  const idx = slots.findIndex((s) => s.id === cleanId)
  if (idx === -1) return null
  const updated: SponsorSlot = {
    ...slots[idx]!,
    active,
    clicks: clicks.get(cleanId) ?? slots[idx]!.clicks ?? 0,
    updatedAt: new Date().toISOString(),
  }
  slots[idx] = updated
  const ok = await writeSlotsRaw(slots)
  return ok ? updated : null
}

export async function updateSponsorInquiryStatus(
  id: string,
  status: SponsorInquiryStatus
): Promise<SponsorInquiry | null> {
  const cleanId = sanitizeText(id, 64)
  if (!cleanId) return null
  if (status !== 'new' && status !== 'replied' && status !== 'active' && status !== 'archived') {
    return null
  }
  const inquiries = await readInquiriesRaw()
  const idx = inquiries.findIndex((q) => q.id === cleanId)
  if (idx === -1) return null
  const updated: SponsorInquiry = {
    ...inquiries[idx]!,
    status,
    updatedAt: new Date().toISOString(),
  }
  inquiries[idx] = updated
  const ok = await writeInquiriesRaw(inquiries)
  return ok ? updated : null
}

export async function deleteSponsorItem(
  kind: 'slot' | 'inquiry',
  id: string
): Promise<boolean> {
  const cleanId = sanitizeText(id, 64)
  if (!cleanId) return false
  if (kind === 'slot') {
    const slots = await readSlotsRaw()
    const next = slots.filter((s) => s.id !== cleanId)
    if (next.length === slots.length) return false
    const ok = await writeSlotsRaw(next)
    if (ok) {
      if (isRedisConfigured()) {
        await redisCommand(['HDEL', CLICKS_HASH_KEY, cleanId]).catch(() => null)
      } else {
        memClicks.delete(cleanId)
      }
    }
    return ok
  }
  const inquiries = await readInquiriesRaw()
  const next = inquiries.filter((q) => q.id !== cleanId)
  if (next.length === inquiries.length) return false
  return writeInquiriesRaw(next)
}
