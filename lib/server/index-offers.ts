import 'server-only'
import { SEED_OFFERS } from '@/lib/seed/offers'
import type { Offer } from '@/types'

const byCategorySlug = new Map<string, Offer>()
const bySlug = new Map<string, Offer>()

for (const offer of SEED_OFFERS) {
  byCategorySlug.set(`${offer.category}/${offer.slug}`, offer)
  if (!bySlug.has(offer.slug)) bySlug.set(offer.slug, offer)
}

export function findOfferByCategorySlug(category: string, slug: string): Offer | undefined {
  return byCategorySlug.get(`${category}/${slug}`)
}

export function findOfferBySlug(slug: string): Offer | undefined {
  return bySlug.get(slug)
}

export const OFFERS_COUNT = SEED_OFFERS.length
