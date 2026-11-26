import 'server-only'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'
import { normalizeUsername } from '@/lib/server/user-auth'

export interface UserProfileData {
  username: string
  avatarUrl?: string
  bio?: string
  headline?: string
  workplace?: string
  education?: string
  location?: string
  website?: string
  github?: string
  linkedin?: string
  twitter?: string
  portfolio?: string
  updatedAt: string
}

const PROFILE_KEY_PREFIX = 'aihunt:user:profile:v1:'
const memProfiles = new Map<string, UserProfileData>()

function cleanText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen)
  return s || undefined
}

function cleanHttpUrl(raw: unknown, maxLen = 220): string | undefined {
  if (typeof raw !== 'string') return undefined
  let s = raw.trim()
  if (!s) return undefined
  if (!/^https?:\/\//i.test(s) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) {
    s = `https://${s}`
  }
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
    return u.toString().slice(0, maxLen)
  } catch {
    return undefined
  }
}

function cleanHandleOrUrl(raw: unknown, baseUrl: string): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  if (!s) return undefined
  if (/^https?:\/\//i.test(s) || /^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) {
    return cleanHttpUrl(s)
  }
  const handle = s.replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 60)
  return handle ? `${baseUrl}${handle}` : undefined
}

export async function getUserProfile(rawUsername: string): Promise<UserProfileData | null> {
  const uname = normalizeUsername(rawUsername)
  if (!uname || uname.length < 2) return null

  if (!isRedisConfigured()) {
    return memProfiles.get(uname) ?? null
  }
  const raw = await redisCommand<string>(['get', `${PROFILE_KEY_PREFIX}${uname}`])
  if (!raw || typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw) as UserProfileData
    return parsed && typeof parsed.username === 'string' ? parsed : null
  } catch {
    return null
  }
}

export async function updateUserProfile(
  rawUsername: string,
  patch: Partial<Omit<UserProfileData, 'username' | 'updatedAt'>>
): Promise<{ ok: true; profile: UserProfileData } | { ok: false; error: string }> {
  const uname = normalizeUsername(rawUsername)
  if (!uname || uname.length < 2) {
    return { ok: false, error: 'Invalid username.' }
  }

  const existing = (await getUserProfile(uname)) ?? {
    username: uname,
    updatedAt: new Date().toISOString(),
  }

  const next: UserProfileData = {
    ...existing,
    username: uname,
    updatedAt: new Date().toISOString(),
  }

  if ('bio' in patch) next.bio = cleanText(patch.bio, 240)
  if ('headline' in patch) next.headline = cleanText(patch.headline, 80)
  if ('workplace' in patch) next.workplace = cleanText(patch.workplace, 80)
  if ('education' in patch) next.education = cleanText(patch.education, 80)
  if ('location' in patch) next.location = cleanText(patch.location, 80)
  if ('website' in patch) next.website = cleanHttpUrl(patch.website)
  if ('github' in patch) next.github = cleanHandleOrUrl(patch.github, 'https://github.com/')
  if ('linkedin' in patch) next.linkedin = cleanHandleOrUrl(patch.linkedin, 'https://linkedin.com/in/')
  if ('twitter' in patch) next.twitter = cleanHandleOrUrl(patch.twitter, 'https://x.com/')
  if ('portfolio' in patch) next.portfolio = cleanHttpUrl(patch.portfolio)
  if ('avatarUrl' in patch) {
    const av = patch.avatarUrl
    if (!av) {
      next.avatarUrl = undefined
    } else if (
      typeof av === 'string' &&
      (av.startsWith('https://res.cloudinary.com/') ||
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(av))
    ) {
      next.avatarUrl = av.slice(0, 120_000)
    }
  }

  if (!isRedisConfigured()) {
    memProfiles.set(uname, next)
    return { ok: true, profile: next }
  }

  const res = await redisCommand<string>(['set', `${PROFILE_KEY_PREFIX}${uname}`, JSON.stringify(next)])
  if (res === null) {
    return { ok: false, error: 'Could not save profile right now.' }
  }
  return { ok: true, profile: next }
}

export async function migrateUserProfileUsername(
  oldUsername: string,
  newUsername: string
): Promise<void> {
  const oldU = normalizeUsername(oldUsername)
  const newU = normalizeUsername(newUsername)
  if (!oldU || !newU || oldU === newU) return

  const existing = await getUserProfile(oldU)
  if (!existing) return
  const migrated: UserProfileData = {
    ...existing,
    username: newU,
    updatedAt: new Date().toISOString(),
  }
  if (!isRedisConfigured()) {
    memProfiles.set(newU, migrated)
    memProfiles.delete(oldU)
    return
  }
  await redisCommand(['set', `${PROFILE_KEY_PREFIX}${newU}`, JSON.stringify(migrated)]).catch(() => null)
  await redisCommand(['del', `${PROFILE_KEY_PREFIX}${oldU}`]).catch(() => null)
}
