'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { PricingBadge } from '@/components/ui/Badges'
import { KIT_CATEGORIES, kitHref } from '@/lib/kits/catalog'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'
import { KitActions } from './KitActions'
import { KitPreview } from './KitPreview'

export function KitCard({
  kit,
  preview = false,
  inputLabel,
  headingLevel = 2,
}: {
  kit: Kit
  preview?: boolean
  inputLabel?: string
  headingLevel?: 2 | 3
}) {
  const category = KIT_CATEGORIES.find((item) => item.slug === kit.category)!
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  return (
    <article
      className={cn(
        'liquid-glass-card group relative flex h-full min-w-0 flex-col rounded-2xl focus-within:ring-2 focus-within:ring-brand-orange/40',
        preview && 'overflow-hidden',
      )}
    >
      <Link
        prefetch={false}
        href={kitHref(kit)}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none"
        aria-label={`${kit.name} - open kit`}
      />
      {preview && <KitPreview kit={kit} />}
      <div className="flex flex-1 flex-col p-5">
        <div className="relative mb-3 flex items-start gap-3.5">
          <span className="liquid-glass-control flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-brand-orange">
            <FacetedGlyph kind={category.icon} size={28} />
          </span>
          <div className="min-w-0 flex-1">
            <Heading
              className="line-clamp-2 break-words font-heading text-base font-bold text-foreground transition-colors group-hover:text-brand-orange"
              title={kit.name}
            >
              {kit.name}
            </Heading>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {inputLabel ? `Works with ${inputLabel}` : 'Kits workspace'}
            </p>
          </div>
          <KitActions kit={kit} action="bookmark" className="relative z-20 -mr-1 -mt-1" />
        </div>
        <p className="mb-3 h-[2.85rem] overflow-hidden line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {kit.description}
        </p>
        <div className="mb-3 flex h-[26px] flex-nowrap items-center gap-1.5 overflow-hidden">
          <span className="liquid-glass-badge inline-flex shrink-0 items-center whitespace-nowrap rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange">
            {category.name}
          </span>
          <PricingBadge pricing="free" />
        </div>
        <div className="relative z-20 mt-auto flex items-center justify-between border-t border-border/50 pt-3">
          <Link
            prefetch={false}
            href={kitHref(kit)}
            aria-label={`Open ${kit.name}`}
            className="inline-flex min-h-[24px] items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-brand-orange"
          >
            Open kit <FacetedGlyph kind="arrow" size={12} />
          </Link>
          <KitActions kit={kit} action="upvote" />
        </div>
      </div>
    </article>
  )
}
