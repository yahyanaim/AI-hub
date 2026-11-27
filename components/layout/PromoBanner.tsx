'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

type LivePromoBanner = {
  code: string
  displayCode: string
  credits: number
  cvCredits: number
  priceLabel: string
  badgeText: string
  bannerMessage: string
  expiresAt: string
  remainingDays: number
  remainingHours: number
}

const PROMO_CACHE_KEY = 'aihunt_promo_banner_cache_v4'
const PROMO_CACHE_TTL_MS = 60_000

export function PromoBanner() {
  const [promo, setPromo] = useState<LivePromoBanner | null>(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let active = true
    const applyPromo = (data: { enabled?: boolean; promo?: LivePromoBanner | null } | null) => {
      if (!active || !data?.enabled || !data.promo) return
      const dismissKey = `aihunt-promo-dismissed-${data.promo.code}-${data.promo.expiresAt.slice(0, 10)}`
      try {
        if (sessionStorage.getItem(dismissKey) === '1') {
          setDismissed(true)
          return
        }
      } catch {
        // Ignore storage access errors in private contexts.
      }
      setPromo(data.promo)
    }

    try {
      const cached = sessionStorage.getItem(PROMO_CACHE_KEY)
      if (cached) {
        const parsed = JSON.parse(cached) as {
          ts?: number
          data?: { enabled?: boolean; promo?: LivePromoBanner | null }
        }
        if (typeof parsed.ts === 'number' && Date.now() - parsed.ts < PROMO_CACHE_TTL_MS && parsed.data) {
          applyPromo(parsed.data)
          return () => {
            active = false
          }
        }
      }
    } catch {
      // Ignore storage access errors.
    }

    fetch('/api/promo/banner')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { enabled?: boolean; promo?: LivePromoBanner | null } | null) => {
        if (data) {
          try {
            sessionStorage.setItem(PROMO_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }))
          } catch {}
        }
        applyPromo(data)
      })
      .catch(() => {
        // Hide banner silently on network failure.
      })
    return () => {
      active = false
    }
  }, [])

  if (dismissed || !promo) return null

  const dismissKey = `aihunt-promo-dismissed-${promo.code}-${promo.expiresAt.slice(0, 10)}`
  const durationBadge =
    promo.remainingHours < 24 ? `${promo.remainingHours}h` : `${promo.remainingDays}d`

  const handleDismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(dismissKey, '1')
    } catch {
      // Ignore storage access errors.
    }
  }

  return (
    <div
      role="region"
      aria-label="Special promotion"
      className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-3 sm:bottom-4 sm:px-5"
    >
      <div className="pointer-events-auto relative mx-auto flex w-full max-w-4xl flex-nowrap items-center justify-center gap-1.5 rounded-2xl border border-brand-orange/25 bg-gradient-to-r from-brand-orange/[0.14] via-background/95 to-brand-orange/[0.14] py-2 pl-3 pr-9 shadow-[0_14px_38px_-12px_rgba(15,23,42,0.28)] backdrop-blur-xl animate-slide-up sm:gap-2.5 sm:px-12 sm:py-2.5 dark:from-brand-orange/[0.2] dark:via-[#0F1422]/95 dark:to-brand-orange/[0.2]">
        {promo.badgeText && (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand-orange px-2 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-sm shadow-brand-orange/25 sm:px-2.5">
            <FacetedGlyph kind="sparkles" className="hidden h-3 w-3 sm:inline" aria-hidden="true" />
            {promo.badgeText}
          </span>
        )}

        <p className="min-w-0 truncate whitespace-nowrap text-center text-xs font-medium tracking-tight text-foreground sm:text-[13px] sm:tracking-normal">
          {promo.bannerMessage.replace(/^\s*[-–—]?\s*\d{1,2}%\s*OFF\b[\s:·—–-]*/i, '').trim()}
          <span className="hidden text-muted-foreground md:inline">
            {' '}· Promo code{' '}
            <span className="font-mono font-semibold text-foreground">{promo.displayCode}</span> · {durationBadge}
          </span>
        </p>

        <Link
          href={`/chat?promo=${encodeURIComponent(promo.displayCode)}`}
          className="liquid-glass-btn-accent inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange sm:px-3.5 sm:text-xs"
        >
          <span className="sm:hidden">Claim</span>
          <span className="hidden sm:inline">Claim Offer</span>
          <FacetedGlyph kind="arrow" className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
        </Link>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss promotion"
          className="absolute right-1.5 top-1/2 inline-flex min-h-7 min-w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange sm:right-3.5"
        >
          <FacetedGlyph kind="close" className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
