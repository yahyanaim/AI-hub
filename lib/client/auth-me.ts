'use client'

export type AuthMeResponse = {
  user: {
    username: string
    displayName?: string
    avatarUrl?: string
    emailVerified?: boolean
  } | null
} | null

const CACHE_TTL_MS = 10_000

let inflight: Promise<AuthMeResponse> | null = null
let cachedValue: AuthMeResponse = null
let cachedAt = 0

/**
 * Deduplicated client fetcher for /api/auth/me so AppProvider and /chat
 * share a single network round-trip on mount instead of firing two identical
 * requests simultaneously.
 */
export function fetchAuthMe(force = false): Promise<AuthMeResponse> {
  const now = Date.now()
  if (!force && cachedAt > 0 && now - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedValue)
  }
  if (!force && inflight) {
    return inflight
  }
  const req = fetch('/api/auth/me', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<AuthMeResponse>) : null))
    .then((data) => {
      cachedValue = data
      cachedAt = Date.now()
      return data
    })
    .catch(() => null)
    .finally(() => {
      if (inflight === req) inflight = null
    })
  inflight = req
  return req
}

export function invalidateAuthMeCache(): void {
  inflight = null
  cachedValue = null
  cachedAt = 0
}
