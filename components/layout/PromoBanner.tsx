'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

const DISMISS_KEY = 'aihunt-promo-bundle-30-dismissed'

export function PromoBanner() {
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true)
      }
    } catch {
      // Ignore storage access errors in private contexts.
    }
  }, [])

  if (dismissed) return null

  const handleDismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Ignore storage access errors.
    }
  }

  return (
    <div className="relative z-30 px-3 pt-2.5 sm:px-5 sm:pt-3">
      <div className="relative mx-auto flex w-full max-w-7xl flex-nowrap items-center justify-center gap-1.5 rounded-2xl border border-brand-orange/20 bg-gradient-to-r from-brand-orange/[0.10] via-background/85 to-brand-orange/[0.10] py-1.5 pl-2.5 pr-8 shadow-[0_6px_24px_-12px_rgba(249,115,22,0.2)] backdrop-blur-xl sm:gap-2.5 sm:px-12 sm:py-2 dark:from-brand-orange/[0.16] dark:via-[#0F1422]/90 dark:to-brand-orange/[0.16]">
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-brand-orange px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide text-white shadow-sm shadow-brand-orange/25 sm:px-2.5 sm:text-[11px]">
          <FacetedGlyph kind="sparkles" className="hidden h-3 w-3 sm:inline" aria-hidden="true" />
          -30%<span className="hidden sm:inline"> OFF</span>
        </span>

        <p className="min-w-0 truncate whitespace-nowrap text-center text-[10px] font-medium tracking-tight text-foreground sm:text-[13px] sm:tracking-normal">
          Get <span className="font-semibold">5 ATS CVs</span> &amp;{' '}
          <span className="font-semibold">1 Portfolio</span> for only{' '}
          <span className="font-bold text-brand-orange">$5</span>
          <span className="hidden text-muted-foreground md:inline">
            {' '}· Promo code <span className="font-mono font-semibold text-foreground">Welcome2026</span> · 3d
          </span>
        </p>

        <Link
          href="/chat?promo=bundle"
          className="inline-flex min-h-6 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-brand-orange/30 bg-background/90 px-2 py-0.5 text-[10px] font-semibold text-foreground transition-colors hover:border-brand-orange hover:bg-brand-orange hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange sm:gap-1 sm:px-3 sm:py-1 sm:text-xs"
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
