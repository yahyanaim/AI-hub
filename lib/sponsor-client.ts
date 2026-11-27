'use client'

import type { PublicSponsorSlot } from '@/lib/sponsors'

const CACHE_TTL_MS = 60_000

let cachedSlots: PublicSponsorSlot[] | null = null
let cachedAt = 0
let inflight: Promise<PublicSponsorSlot[]> | null = null

export function invalidatePublicSponsorCache(): void {
  cachedSlots = null
  cachedAt = 0
  inflight = null
}

export async function fetchActivePublicSponsors(): Promise<PublicSponsorSlot[]> {
  if (cachedSlots && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedSlots
  }
  if (inflight) return inflight
  inflight = fetch('/api/sponsor/active', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((json: { slots?: PublicSponsorSlot[] } | null) => {
      const list = Array.isArray(json?.slots) ? json.slots : []
      cachedSlots = list
      cachedAt = Date.now()
      return list
    })
    .catch(() => [])
    .finally(() => {
      inflight = null
    })
  return inflight
}
