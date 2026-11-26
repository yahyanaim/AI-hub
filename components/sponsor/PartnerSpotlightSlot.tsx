'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

interface PartnerSpotlightSlotProps {
  totalResources?: number
}

/**
 * High-contrast dark navy Partnership Announcement at the bottom of the Home Page
 * (replaces the old "100% free / No ads" SupportReminder banner on `/`).
 */
export function PartnerSpotlightSlot({ totalResources }: PartnerSpotlightSlotProps) {
  const catalogCount =
    totalResources && totalResources > 0
      ? `${(Math.floor(totalResources / 100) * 100).toLocaleString('en-US')}+`
      : '2,800+'

  return (
    <section aria-label="Partner with AIHubTools" className="cv-below-fold w-full pt-4">
      <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-[#0B1221] px-6 py-10 text-white shadow-xl sm:px-10 sm:py-12 lg:px-12 lg:py-14 dark:border-white/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-orange/20 blur-3xl"
        />

        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <div className="max-w-2xl">
            <p className="text-left text-xs font-semibold uppercase tracking-widest text-brand-orange">
              Partner with AIHubTools
            </p>
            <h2 className="mt-3 font-heading text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl lg:leading-[1.15]">
              Promote your AI or developer product to active builders.
            </h2>
            <p className="mt-3.5 text-left text-[15px] leading-relaxed text-slate-300 sm:text-base">
              Feature your tool in our directory, sponsor a homepage launch week, or partner on
              student scholarships — with clean native placements and zero ad clutter.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm text-slate-200">
              <span className="inline-flex items-center gap-2">
                <FacetedGlyph kind="check-circle" className="h-4 w-4 text-brand-orange" />
                {catalogCount} curated pages
              </span>
              <span className="inline-flex items-center gap-2">
                <FacetedGlyph kind="check-circle" className="h-4 w-4 text-brand-orange" />
                Developers, makers &amp; CS students
              </span>
              <span className="inline-flex items-center gap-2">
                <FacetedGlyph kind="check-circle" className="h-4 w-4 text-brand-orange" />
                24-hour reply
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
            <Link
              href="/sponsor"
              className="btn-primary inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-7 text-sm font-semibold"
            >
              View Media Kit
              <FacetedGlyph kind="arrow" onAccent className="h-4 w-4" />
            </Link>
            <Link
              href="/sponsor#inquire"
              className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/10 px-7 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              Book a Placement
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
