'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

interface PartnerSpotlightSlotProps {
  totalResources?: number
}

/**
 * Editorial B2B Partnership Announcement rendered at the bottom of the Home Page
 * (replacing the old SupportReminder banner on `/`).
 */
export function PartnerSpotlightSlot({ totalResources }: PartnerSpotlightSlotProps) {
  const catalogLabel =
    totalResources && totalResources > 0
      ? `${(Math.floor(totalResources / 100) * 100).toLocaleString('en-US')}+ curated tools, repos & courses`
      : '2,800+ curated tools, repos & courses'

  return (
    <section aria-label="Partner with AIHubTools" className="cv-below-fold w-full pt-2">
      <div className="liquid-glass-sidebar overflow-hidden rounded-3xl border border-border/80">
        <div className="grid divide-y divide-border/70 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left: Editorial Partnership Statement */}
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-orange" aria-hidden="true" />
                <span>Partnerships &amp; Sponsorships</span>
              </div>

              <h2 className="mt-4 max-w-xl font-heading text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-[30px] sm:leading-[1.15]">
                Put your AI or developer product in front of active builders.
              </h2>

              <p className="mt-3 max-w-xl text-left text-sm leading-relaxed text-muted-foreground">
                Partner with AIHubTools through clearly labeled native placements across our directory,
                weekly tools drop, and student scholarship tracks — no ad networks, no bought rankings.
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/sponsor"
                className="btn-primary inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
              >
                Explore Media Kit
                <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/sponsor#inquire"
                className="liquid-glass-btn inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Book a Placement
              </Link>
            </div>
          </div>

          {/* Right: Structured Spec Ledger (Console.dev / Stripe aesthetic) */}
          <div className="flex flex-col justify-between bg-foreground/[0.015] p-6 sm:p-8 lg:col-span-5 lg:p-10 dark:bg-white/[0.015]">
            <dl className="divide-y divide-border/70 text-left">
              <div className="pb-4">
                <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Catalog Surface
                </dt>
                <dd className="mt-1 text-sm font-semibold text-foreground">{catalogLabel}</dd>
              </div>

              <div className="py-4">
                <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Core Audience
                </dt>
                <dd className="mt-1 text-sm font-semibold text-foreground">
                  AI builders, software engineers &amp; CS students
                </dd>
              </div>

              <div className="pt-4">
                <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Available Formats
                </dt>
                <dd className="mt-1 text-sm font-semibold text-foreground">
                  Category Pin · Homepage · Newsletter · Scholarships
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex items-center justify-between border-t border-border/70 pt-4 font-mono text-[11px] text-muted-foreground">
              <span>Vetted tech &amp; edu brands only</span>
              <span className="text-foreground/80">24h reply</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
