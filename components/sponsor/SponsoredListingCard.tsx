'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Logo } from '@/components/ui/Logo'
import type { PublicSponsorSlot } from '@/lib/sponsors'
import { cn } from '@/lib/utils'

export function SponsoredListingCard({
  slot,
  view = 'grid',
}: {
  slot: PublicSponsorSlot
  view?: 'grid' | 'list'
}) {
  const clickHref = `/api/sponsor/click?id=${encodeURIComponent(slot.id)}`

  if (view === 'list') {
    return (
      <article className="liquid-glass-card group relative flex flex-col gap-4 rounded-2xl border-brand-orange/30 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <Logo src={slot.logoUrl} name={slot.brandName} size={48} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-heading text-base font-bold text-foreground">
                {slot.brandName}
              </h3>
              <span className="rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange">
                {slot.badgeLabel || 'Partner'}
              </span>
              {slot.promoCode && (
                <span className="rounded-md border border-border/70 bg-background/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                  {slot.promoCode}
                </span>
              )}
            </div>
            <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{slot.tagline}</p>
          </div>
        </div>

        <a
          href={clickHref}
          target="_blank"
          rel="noopener sponsored"
          className="btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full px-4 py-2 text-xs font-semibold sm:self-center"
        >
          {slot.ctaLabel || 'Visit Partner'}
          <FacetedGlyph kind="external" onAccent className="h-3 w-3" />
        </a>
      </article>
    )
  }

  return (
    <article
      className={cn(
        'liquid-glass-card group relative flex h-full flex-col rounded-2xl border-brand-orange/30 p-5 focus-within:ring-2 focus-within:ring-brand-orange/40'
      )}
    >
      <a
        href={clickHref}
        target="_blank"
        rel="noopener sponsored"
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none"
        aria-label={`${slot.brandName} - sponsored partner link`}
      />

      {/* Header matching ToolCard geometry */}
      <div className="relative mb-3 flex items-start gap-3.5">
        <div className="relative">
          <Logo src={slot.logoUrl} name={slot.brandName} size={56} />
          <span
            className="absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-orange to-orange-400 text-[10px] font-bold text-white shadow-md ring-2 ring-background"
            title="Featured Partner"
          >
            ★
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-heading text-base font-bold text-foreground transition-colors group-hover:text-brand-orange">
              {slot.brandName}
            </h3>
            <FacetedGlyph
              kind="external"
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
            />
          </div>
          <p className="mt-1 font-mono text-[11px] font-medium text-brand-orange">
            Featured Placement
          </p>
        </div>

        <span className="relative z-20 shrink-0 rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange">
          {slot.badgeLabel || 'Partner'}
        </span>
      </div>

      {/* 2-line description matching ToolCard */}
      <p className="mb-3 h-[2.85rem] overflow-hidden line-clamp-2 text-sm leading-relaxed text-muted-foreground">
        {slot.tagline}
      </p>

      {/* Badges row matching ToolCard */}
      <div className="mb-3 flex h-[26px] flex-nowrap items-center gap-1.5 overflow-hidden">
        <span className="liquid-glass-badge inline-flex shrink-0 items-center rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:text-brand-orange">
          Sponsored
        </span>
        {slot.promoCode && (
          <span className="liquid-glass-badge inline-flex shrink-0 items-center rounded-full border-border/70 bg-background/60 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
            Code: {slot.promoCode}
          </span>
        )}
      </div>

      {/* Footer matching ToolCard */}
      <div className="relative z-20 mt-auto flex items-center justify-between border-t border-border/50 pt-3">
        <span className="text-xs text-muted-foreground">Verified Partner</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-orange">
          {slot.ctaLabel || 'Explore'}
          <FacetedGlyph kind="arrow" className="h-3 w-3" />
        </span>
      </div>
    </article>
  )
}
