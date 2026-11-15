import 'server-only'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'

export type AdminProfile = {
  displayName: string
  roleTitle: string
  phone: string
  updatedAt: string
}

const ADMIN_PROFILE_KEY = 'aihunt:admin:profile'
const DEFAULT_ADMIN_PHONE = '+212 625889397'

let memAdminProfile: AdminProfile | null = null

export async function getAdminProfile(fallbackName: string): Promise<AdminProfile> {
  const fallback: AdminProfile = {
    displayName: fallbackName || 'Admin',
    roleTitle: 'Platform Owner',
    phone: DEFAULT_ADMIN_PHONE,
    updatedAt: '',
  }

  if (isRedisConfigured()) {
    const res = await redisCommand<string>(['GET', ADMIN_PROFILE_KEY])
    if (typeof res === 'string' && res.trim()) {
      try {
        const parsed = JSON.parse(res) as Partial<AdminProfile>
        return {
          displayName:
            typeof parsed.displayName === 'string' && parsed.displayName.trim()
              ? parsed.displayName.trim()
              : fallback.displayName,
          roleTitle:
            typeof parsed.roleTitle === 'string' && parsed.roleTitle.trim()
              ? parsed.roleTitle.trim()
              : fallback.roleTitle,
          phone:
            typeof parsed.phone === 'string' && parsed.phone.trim()
              ? parsed.phone.trim()
              : fallback.phone,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        }
      } catch {
        return fallback
      }
    }
    return fallback
  }

  return memAdminProfile ?? fallback
}

export async function saveAdminProfile(input: {
  displayName: string
  roleTitle: string
  phone?: string
}): Promise<{ ok: true; profile: AdminProfile } | { ok: false; error: string }> {
  const displayName = input.displayName.trim().slice(0, 60)
  const roleTitle = input.roleTitle.trim().slice(0, 60) || 'Platform Owner'
  const phone = (input.phone ?? '').trim().slice(0, 30) || DEFAULT_ADMIN_PHONE
  if (!displayName) {
    return { ok: false, error: 'Display name is required.' }
  }

  const profile: AdminProfile = {
    displayName,
    roleTitle,
    phone,
    updatedAt: new Date().toISOString(),
  }

  if (isRedisConfigured()) {
    const res = await redisCommand<string>(['SET', ADMIN_PROFILE_KEY, JSON.stringify(profile)])
    if (res === null) {
      return { ok: false, error: 'Could not save admin profile to Redis.' }
    }
    return { ok: true, profile }
  }

  memAdminProfile = profile
  return { ok: true, profile }
}
