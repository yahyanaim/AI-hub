'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

/**
 * Phase 1 Native Partner Spotlight Slot.
 *
 * Strategy rule: NEVER display an empty "Your Ad Here!" box.
 * Until a vetted paid sponsor books this slot, it cleanly promotes AIHubTools'
 * flagship in-house experience (AI Career Advisor + Interactive Learning Calendar)
 * alongside a discreet "Partner with us" link to /sponsor.
 */
export function PartnerSpotlightSlot() {
  return (
    <section aria-label="Featured spotlight" className="w-full">
      <div className="liquid-glass-card relative overflow-hidden rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-brand-orange/15 blur-2xl"
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex min-w-0 items-start gap-3 sm:items-center">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-brand-orange shadow-sm ring-1 ring-brand-orange/30">
              <FacetedGlyph kind="calendar" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-brand-orange/35 bg-brand-orange/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-orange">
                  Featured
                </span>
                <h2 className="truncate font-heading text-sm font-bold tracking-tight text-foreground sm:text-[15px]">
                  AI Career Advisor &amp; Interactive Learning Calendar
                </h2>
              </div>
              <p className="mt-0.5 text-left text-xs leading-relaxed text-muted-foreground">
                Turn any tech goal into a lesson-by-lesson weekly calendar grounded in verified courses, plus 1-page ATS CV rewrites.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            <Link
              href="/chat"
              className="btn-primary inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold"
            >
              Try Free
              <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
            </Link>
            <Link
              href="/sponsor"
              className="liquid-glass-btn inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-brand-orange"
              title="Sponsor AIHubTools"
            >
              Partner with us
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
