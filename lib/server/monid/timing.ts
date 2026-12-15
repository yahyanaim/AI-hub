import 'server-only'
import type { SocialSlug } from '@/lib/kits/social-media/catalog'

// Synchronous calls only. Leave room for Redis round trips inside the 60s route budget.
export const inspectionMs = 7500
export const executionMs = (slug: SocialSlug) => (slug === 'reddit-search' ? 30000 : 10500)
export const ownerSeconds = 55
export const minimumRemainingSeconds = (slug: SocialSlug) => Math.ceil(executionMs(slug) / 1000) + 6
export const joinMs = (slug: SocialSlug) => inspectionMs + executionMs(slug) + 6000
