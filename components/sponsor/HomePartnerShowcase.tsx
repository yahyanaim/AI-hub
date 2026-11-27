'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Logo } from '@/components/ui/Logo'
import { fetchActivePublicSponsors } from '@/lib/sponsor-client'
import type { PublicSponsorSlot } from '@/lib/sponsors'

function OverflowBadgeIcon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <Image
        src={`/illustrations/overflow/${name}-light.svg`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        loading="lazy"
        className="block h-full w-full select-none object-contain dark:hidden"
      />
      <Image
        src={`/illustrations/overflow/${name}-dark.svg`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        loading="lazy"
        className="hidden h-full w-full select-none object-contain dark:block"
      />
    </span>
  )
}

const CAPABILITY_PILLS = [
  { icon: 'iso-48-bolt', label: 'Category #1 Pin' },
  { icon: 'iso-48-chat', label: 'Newsletter Top Slot' },
  { icon: 'iso-48-star', label: 'Scholarship & Perk Tracks' },
] as const

const BLUEPRINT_TIERS = [
  {
    name: 'Category #1 Pin',
    spec: '/tools · /dev-tools · /courses',
    price: '$129/mo',
    accent: false,
  },
  {
    name: 'Launch Bundle',
    spec: 'Pin + Homepage + Newsletter',
    price: '$199/mo',
    accent: true,
  },
  {
    name: 'Weekly Spotlight',
    spec: '1 issue or 7-day feature',
    price: '$79',
    accent: false,
  },
] as const

export function HomePartnerShowcase({ totalResources }: { totalResources?: number }) {
  const [homepageSlot, setHomepageSlot] = useState<PublicSponsorSlot | null>(null)

  useEffect(() => {
    let active = true
    fetchActivePublicSponsors()
      .then((slots) => {
        if (!active) return
        const found = slots.find((s) => s.placement === 'homepage') ?? null
        setHomepageSlot(found)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const roundedTotal =
    totalResources && totalResources > 0
      ? `${(Math.floor(totalResources / 100) * 100).toLocaleString('en-US')}+`
      : '2,800+'

  return (
    <section aria-label="Partner with AIHubTools" className="cv-below-fold-lg mt-8">
      <div className="liquid-glass-sidebar overflow-hidden rounded-3xl p-5 sm:p-8">
        <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-10">
          {/* Left 7 columns: crisp value proposition & founding capabilities */}
          <div className="min-w-0 lg:col-span-7">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="inline-block size-1.5 rounded-full bg-brand-orange" />
              Partnerships &amp; Media Kit
            </p>
            <h2 className="mt-3 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Put your AI or dev product where builders choose their stack.
            </h2>
            <p className="mt-2.5 max-w-xl text-left text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              Native category #1 pins, weekly newsletter top slots, and student scholarship tracks
              across {roundedTotal} curated resources &mdash; 100% first-party, clearly labeled, and
              ad-blocker safe.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {CAPABILITY_PILLS.map((pill) => (
                <span
                  key={pill.label}
                  className="liquid-glass-chip inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium text-foreground"
                >
                  <OverflowBadgeIcon name={pill.icon} size={18} />
                  <span>{pill.label}</span>
                </span>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/sponsor"
                className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold"
              >
                Explore Media Kit
                <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/sponsor#inquire"
                className="liquid-glass-btn-accent group/book-slot inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
              >
                <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5 group-hover/book-slot:hidden" />
                <FacetedGlyph
                  kind="sparkles"
                  onAccent
                  className="hidden h-3.5 w-3.5 group-hover/book-slot:block"
                />
                Book a Slot
              </Link>
            </div>
          </div>

          {/* Right 5 columns: Live Homepage Partner card (when active) OR Placement Blueprint */}
          <div className="min-w-0 lg:col-span-5">
            {homepageSlot ? (
              <div className="liquid-glass-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Logo src={homepageSlot.logoUrl} name={homepageSlot.brandName} size={48} />
                      <div className="min-w-0">
                        <p className="truncate text-left font-heading text-base font-bold text-foreground">
                          {homepageSlot.brandName}
                        </p>
                        <p className="text-left font-mono text-[11px] text-muted-foreground">
                          Featured AIHubTools Partner
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange">
                      {homepageSlot.badgeLabel || 'Partner'}
                    </span>
                  </div>

                  <p className="mt-3.5 line-clamp-2 text-left text-sm leading-relaxed text-muted-foreground">
                    {homepageSlot.tagline}
                  </p>

                  {homepageSlot.promoCode && (
                    <div className="mt-3 flex items-center gap-2">
                      <span className="rounded-lg border border-border/70 bg-background/60 px-2.5 py-1 font-mono text-xs font-semibold text-foreground">
                        Code: {homepageSlot.promoCode}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-3.5">
                  <a
                    href={`/api/sponsor/click?id=${encodeURIComponent(homepageSlot.id)}`}
                    target="_blank"
                    rel="noopener sponsored"
                    className="btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                  >
                    {homepageSlot.ctaLabel || 'Visit Partner'}
                    <FacetedGlyph kind="external" onAccent className="h-3 w-3" />
                  </a>
                  <Link
                    href="/sponsor"
                    className="text-xs font-medium text-muted-foreground transition-colors hover:text-brand-orange"
                  >
                    Want this spot? Media Kit &rarr;
                  </Link>
                </div>
              </div>
            ) : (
              <div className="liquid-glass-card min-w-0 overflow-hidden rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <OverflowBadgeIcon name="iso-48-network" size={28} />
                    <div className="min-w-0">
                      <p className="text-left font-heading text-sm font-bold text-foreground">
                        Placement Blueprint
                      </p>
                      <p className="text-left font-mono text-[11px] text-muted-foreground">
                        24h live mockup preview
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-orange">
                    100% Native
                  </span>
                </div>

                <div className="mt-3.5 space-y-2">
                  {BLUEPRINT_TIERS.map((tier) => (
                    <Link
                      key={tier.name}
                      href="/sponsor#pricing"
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/45 px-3 py-2.5 transition-all hover:border-brand-orange/45 hover:bg-background/70"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-foreground">
                            {tier.name}
                          </span>
                          {tier.accent && (
                            <span className="rounded-full bg-brand-orange/15 px-1.5 py-0.5 text-[10px] font-semibold text-brand-orange">
                              Popular
                            </span>
                          )}
                        </div>
                        <p className="truncate text-left font-mono text-[11px] text-muted-foreground">
                          {tier.spec}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-bold text-foreground">
                        {tier.price}
                      </span>
                    </Link>
                  ))}
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/50 pt-3 text-left font-mono text-[11px] text-muted-foreground">
                  <span>0% Ad-Block</span>
                  <span>&middot;</span>
                  <span>Unbuyable Rankings</span>
                  <span>&middot;</span>
                  <span>UTM Click Report</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
