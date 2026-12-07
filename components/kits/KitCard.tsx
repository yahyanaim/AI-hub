'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, kitHref } from '@/lib/kits/catalog'
import type { Kit } from '@/lib/kits/types'
import { KitActions } from './KitActions'

export function KitCard({ kit }: { kit: Kit }) {
  const category = KIT_CATEGORIES.find((item) => item.slug === kit.category)!
  return (
    <article className="liquid-glass-card group relative flex min-h-[190px] flex-col rounded-2xl p-5 focus-within:ring-2 focus-within:ring-brand-orange/50">
      <div className="mb-4 flex items-start justify-between gap-3">
        <span className="liquid-glass-control flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
          <FacetedGlyph kind={category.icon} size={23} />
        </span>
        <KitActions kit={kit} />
      </div>
      <h2 className="text-sm font-bold leading-snug group-hover:text-brand-orange">
        <Link
          prefetch={false}
          href={kitHref(kit)}
          className="after:absolute after:inset-0 focus:outline-none"
        >
          {kit.name}
        </Link>
      </h2>
      <p className="mt-2 flex-1 text-xs leading-relaxed text-muted-foreground">{kit.description}</p>
      <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{category.name}</span>
        <span className="flex items-center gap-1 text-brand-orange">
          Open kit <FacetedGlyph kind="arrow" size={12} />
        </span>
      </div>
    </article>
  )
}
