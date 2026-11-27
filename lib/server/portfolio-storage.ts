import 'server-only'
import { randomBytes } from 'node:crypto'
import {
  cloudinaryDestroyRaw,
  cloudinaryDownloadUrl,
  cloudinaryUploadRaw,
  isCloudinaryConfigured,
} from '@/lib/server/cloudinary'
import { isFailClosedMode, isRedisConfigured, redisCommand } from '@/lib/server/redis'
import { hmacIdentifier } from '@/lib/server/visitor'

export type StoredPortfolioMeta = {
  id: string
  slug?: string
  title: string
  fullName: string
  headline: string
  htmlUrl: string | null
  publicId: string
  bytes: number
  hasPhoto: boolean
  createdAt: number
  updatedAt: number
}

type PublicPortfolioPointer = {
  username: string
  id: string
  publicId: string
  htmlUrl: string | null
  fullName: string
  updatedAt: number
}

const PORTFOLIO_LIST_PREFIX = 'aihunt:portfolios:'
const PORTFOLIO_SLUG_PREFIX = 'aihunt:portfolio:slug:'
const PORTFOLIO_LIST_TTL_SECONDS = 60 * 60 * 24 * 180 // 180 days
const MAX_PORTFOLIOS_PER_USER = 15
const MAX_HTML_BYTES = 1_200_000 // 1.2 MB cap per portfolio HTML (includes embedded font/engine/photo)

const memPortfolioMeta = new Map<string, StoredPortfolioMeta[]>()
const memPortfolioHtml = new Map<string, string>()
const memPortfolioSlugs = new Map<string, PublicPortfolioPointer>()

export function normalizePortfolioSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

async function readSlugPointer(slug: string): Promise<PublicPortfolioPointer | null> {
  if (!slug) return null
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', `${PORTFOLIO_SLUG_PREFIX}${slug}`])
    if (typeof raw === 'string' && raw.trim()) {
      try {
        return JSON.parse(raw) as PublicPortfolioPointer
      } catch {
        return null
      }
    }
    return null
  }
  return memPortfolioSlugs.get(slug) ?? null
}

async function writeSlugPointer(slug: string, ptr: PublicPortfolioPointer): Promise<boolean> {
  if (!slug) return false
  if (isRedisConfigured()) {
    const res = await redisCommand<string>([
      'SET',
      `${PORTFOLIO_SLUG_PREFIX}${slug}`,
      JSON.stringify(ptr),
      'EX',
      String(PORTFOLIO_LIST_TTL_SECONDS),
    ])
    return res !== null
  }
  memPortfolioSlugs.set(slug, ptr)
  return true
}

async function deleteSlugPointer(slug: string | undefined): Promise<void> {
  if (!slug) return
  if (isRedisConfigured()) {
    await redisCommand(['DEL', `${PORTFOLIO_SLUG_PREFIX}${slug}`])
  } else {
    memPortfolioSlugs.delete(slug)
  }
}

async function allocatePortfolioSlug(desiredRaw: string, ownerUsername: string, portfolioId: string): Promise<string> {
  const base = normalizePortfolioSlug(desiredRaw) || normalizePortfolioSlug(ownerUsername) || portfolioId
  const candidates = [base, `${base}-${portfolioId.slice(-4)}`, portfolioId]
  for (const cand of candidates) {
    const existing = await readSlugPointer(cand)
    if (!existing || (existing.username === ownerUsername && existing.id === portfolioId)) {
      return cand
    }
  }
  return portfolioId
}

function userHashFor(username: string): string {
  return hmacIdentifier('usr', username.trim().toLowerCase())
}

export function portfolioListKeyFor(username: string): string {
  return `${PORTFOLIO_LIST_PREFIX}${userHashFor(username)}`
}

function listKeyFor(username: string): string {
  return portfolioListKeyFor(username)
}

function publicIdFor(username: string, id: string): string {
  return `aihunt/portfolios/${userHashFor(username)}/${id}.html`
}

async function readPortfolioList(username: string): Promise<StoredPortfolioMeta[]> {
  const key = listKeyFor(username)
  if (isRedisConfigured()) {
    const raw = await redisCommand<string>(['GET', key])
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? (parsed as StoredPortfolioMeta[]) : []
      } catch {
        return []
      }
    }
    return []
  }
  return memPortfolioMeta.get(key) ?? []
}

async function writePortfolioList(username: string, list: StoredPortfolioMeta[]): Promise<boolean> {
  const trimmed = list.slice(0, MAX_PORTFOLIOS_PER_USER)
  const key = listKeyFor(username)
  if (isRedisConfigured()) {
    const res = await redisCommand<string>([
      'SET',
      key,
      JSON.stringify(trimmed),
      'EX',
      String(PORTFOLIO_LIST_TTL_SECONDS),
    ])
    return res !== null
  }
  if (isFailClosedMode()) return false
  memPortfolioMeta.set(key, trimmed)
  return true
}

export async function listUserPortfolios(username: string): Promise<StoredPortfolioMeta[]> {
  return readPortfolioList(username)
}

export async function getUserPortfolioWithHtml(
  username: string,
  id: string
): Promise<{ meta: StoredPortfolioMeta; html: string } | null> {
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return null
  const list = await readPortfolioList(username)
  const meta = list.find((p) => p.id === id)
  if (!meta) return null

  if (meta.htmlUrl && isCloudinaryConfigured()) {
    const buf = await cloudinaryDownloadUrl(meta.htmlUrl)
    if (buf) {
      return { meta, html: buf.toString('utf8') }
    }
  }

  const fallback = memPortfolioHtml.get(meta.publicId)
  if (fallback) {
    return { meta, html: fallback }
  }
  return null
}

export async function saveUserPortfolio(input: {
  username: string
  fullName: string
  headline: string
  html: string
  hasPhoto?: boolean
}): Promise<{ ok: true; meta: StoredPortfolioMeta } | { ok: false; error: string; status?: number }> {
  const htmlBytes = Buffer.byteLength(input.html, 'utf8')
  if (htmlBytes === 0 || htmlBytes > MAX_HTML_BYTES) {
    return { ok: false, error: 'Generated portfolio exceeds size limit.', status: 413 }
  }

  const id = `pf${randomBytes(6).toString('hex')}`
  const publicId = publicIdFor(input.username, id)
  let htmlUrl: string | null = null

  if (isCloudinaryConfigured()) {
    htmlUrl = await cloudinaryUploadRaw(publicId, Buffer.from(input.html, 'utf8'), 'text/html')
    if (!htmlUrl && isRedisConfigured()) {
      return { ok: false, error: 'Could not store generated portfolio code in Cloudinary.', status: 503 }
    }
  } else if (isFailClosedMode()) {
    return { ok: false, error: 'Portfolio storage service is not configured.', status: 503 }
  }

  if (!htmlUrl) {
    memPortfolioHtml.set(publicId, input.html)
  }

  const now = Date.now()
  const cleanName = input.fullName.trim().slice(0, 100) || 'Portfolio'
  const slug = await allocatePortfolioSlug(cleanName, input.username, id)
  const meta: StoredPortfolioMeta = {
    id,
    slug,
    title: `${cleanName} — Portfolio`,
    fullName: cleanName,
    headline: input.headline.trim().slice(0, 120) || 'Developer Portfolio',
    htmlUrl,
    publicId,
    bytes: htmlBytes,
    hasPhoto: Boolean(input.hasPhoto),
    createdAt: now,
    updatedAt: now,
  }

  const prev = await readPortfolioList(input.username)
  const dropped = prev.slice(MAX_PORTFOLIOS_PER_USER - 1)
  for (const old of dropped) {
    if (old.htmlUrl && isCloudinaryConfigured()) {
      void cloudinaryDestroyRaw(old.publicId)
    }
    memPortfolioHtml.delete(old.publicId)
    void deleteSlugPointer(old.slug)
  }

  const saved = await writePortfolioList(input.username, [meta, ...prev.slice(0, MAX_PORTFOLIOS_PER_USER - 1)])
  if (!saved) {
    return { ok: false, error: 'Could not save portfolio metadata.', status: 503 }
  }

  await writeSlugPointer(slug, {
    username: input.username,
    id,
    publicId,
    htmlUrl,
    fullName: cleanName,
    updatedAt: now,
  })

  return { ok: true, meta }
}

export async function updateUserPortfolioHtml(input: {
  username: string
  id: string
  html: string
  hasPhoto?: boolean
}): Promise<{ ok: true; meta: StoredPortfolioMeta } | { ok: false; error: string; status?: number }> {
  if (!/^[a-z0-9]{6,32}$/i.test(input.id)) {
    return { ok: false, error: 'Invalid portfolio id.', status: 400 }
  }
  const htmlBytes = Buffer.byteLength(input.html, 'utf8')
  if (htmlBytes === 0 || htmlBytes > MAX_HTML_BYTES) {
    return { ok: false, error: 'Portfolio HTML exceeds size limit.', status: 413 }
  }

  const list = await readPortfolioList(input.username)
  const idx = list.findIndex((p) => p.id === input.id)
  if (idx === -1) {
    return { ok: false, error: 'Portfolio not found.', status: 404 }
  }
  const existing = list[idx]!
  let nextUrl = existing.htmlUrl

  if (isCloudinaryConfigured()) {
    const uploaded = await cloudinaryUploadRaw(
      existing.publicId,
      Buffer.from(input.html, 'utf8'),
      'text/html'
    )
    if (!uploaded && isRedisConfigured()) {
      return { ok: false, error: 'Could not update portfolio code in Cloudinary.', status: 503 }
    }
    if (uploaded) nextUrl = uploaded
  }
  if (!nextUrl) {
    memPortfolioHtml.set(existing.publicId, input.html)
  }

  const slug = existing.slug || (await allocatePortfolioSlug(existing.fullName, input.username, existing.id))
  const updated: StoredPortfolioMeta = {
    ...existing,
    slug,
    htmlUrl: nextUrl,
    bytes: htmlBytes,
    hasPhoto: typeof input.hasPhoto === 'boolean' ? input.hasPhoto : existing.hasPhoto,
    updatedAt: Date.now(),
  }
  const nextList = [updated, ...list.filter((_, i) => i !== idx)]
  const saved = await writePortfolioList(input.username, nextList)
  if (!saved) {
    return { ok: false, error: 'Could not update portfolio metadata.', status: 503 }
  }

  await writeSlugPointer(slug, {
    username: input.username,
    id: updated.id,
    publicId: updated.publicId,
    htmlUrl: updated.htmlUrl,
    fullName: updated.fullName,
    updatedAt: updated.updatedAt,
  })

  return { ok: true, meta: updated }
}

export async function getPublicPortfolioHtmlBySlug(
  rawSlug: string
): Promise<{ html: string; fullName: string; slug: string } | null> {
  const slug = normalizePortfolioSlug(rawSlug)
  if (!slug) return null
  const ptr = await readSlugPointer(slug)
  if (!ptr) return null

  if (ptr.htmlUrl && isCloudinaryConfigured()) {
    const buf = await cloudinaryDownloadUrl(ptr.htmlUrl)
    if (buf) {
      return { html: buf.toString('utf8'), fullName: ptr.fullName, slug }
    }
  }
  const memHtml = memPortfolioHtml.get(ptr.publicId)
  if (memHtml) {
    return { html: memHtml, fullName: ptr.fullName, slug }
  }
  return null
}

export async function deleteUserPortfolio(username: string, id: string): Promise<boolean> {
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return false
  const list = await readPortfolioList(username)
  const target = list.find((p) => p.id === id)
  if (!target) return false
  if (target.htmlUrl && isCloudinaryConfigured()) {
    void cloudinaryDestroyRaw(target.publicId)
  }
  memPortfolioHtml.delete(target.publicId)
  await deleteSlugPointer(target.slug).catch(() => null)
  return writePortfolioList(
    username,
    list.filter((p) => p.id !== id)
  )
}

export async function deleteAllUserPortfolios(username: string): Promise<number> {
  const list = await readPortfolioList(username)
  const cleanupTasks: Array<Promise<unknown>> = []
  for (const item of list) {
    if (item.htmlUrl && isCloudinaryConfigured()) {
      cleanupTasks.push(cloudinaryDestroyRaw(item.publicId))
    }
    memPortfolioHtml.delete(item.publicId)
    cleanupTasks.push(deleteSlugPointer(item.slug))
  }
  await Promise.allSettled(cleanupTasks)
  await writePortfolioList(username, [])
  if (isRedisConfigured()) {
    await redisCommand(['DEL', listKeyFor(username)]).catch(() => null)
  }
  return list.length
}
