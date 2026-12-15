// ============================================================
// Paid guides MVP — direct virement + WhatsApp manual delivery
// No PayPal, no webhook, no ?paid=1 gating.
// Flow: Pay -> "Hi I paid" + receipt on WhatsApp -> PDF back on WhatsApp.
// ============================================================

import type { Offer } from '@/types'

const RAW_WHATSAPP = (process.env.WHATSAPP_NUMBER ?? '').replace(/\D+/g, '')
const RAW_RIB = (process.env.PAYMENT_RIB ?? '').trim()

export const WHATSAPP_NUMBER = RAW_WHATSAPP || ''
export const PAYMENT_RIB = RAW_RIB || ''

// Feature flag — guides stay disabled unless explicitly turned on AND real payment details are configured.
export const GUIDES_ENABLED =
  process.env.NEXT_PUBLIC_GUIDES_ENABLED === 'true' &&
  WHATSAPP_NUMBER.length >= 8 &&
  PAYMENT_RIB.length >= 8
export const GUIDE_PRICE_LABEL = (o: Offer) =>
  o.price ? `${o.price} ${o.currency ?? 'MAD'}` : ''

export function isPaidGuide(o: Offer): boolean {
  return o.pricing === 'paid' && typeof o.price === 'number'
}

export function whatsappOrderLink(offer: Offer): string {
  const price = GUIDE_PRICE_LABEL(offer)
  const msg = `Hi, I paid ${price} for "${offer.name}" (${offer.slug}). Here is my receipt:`
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`
}

export function formatRating(offer: Offer): string | null {
  if (typeof offer.rating !== 'number') return null
  const count = offer.reviewsCount ? ` (${offer.reviewsCount})` : ''
  return `★ ${offer.rating.toFixed(1)}${count}`
}

// --- EDU consolidation (audit §6.8) ---
// 25 thin per-college template pages + 1 comprehensive master guide. The
// college pages 308 into the master guide (see middleware.ts) and are
// excluded from the sitemap / llms-full.txt so Google indexes one strong
// page instead of 26 near-duplicates.
export const EDU_MASTER_SLUG = 'how-to-get-us-community-college-edu'

export function isEduCollegePage(o: { category: string; slug: string }): boolean {
  return o.category === 'edu' && o.slug !== EDU_MASTER_SLUG
}
