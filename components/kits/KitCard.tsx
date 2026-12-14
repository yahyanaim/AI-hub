'use client'

import { SocialLogo } from './social-media/SocialLogo'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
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
  const social = kit.engine === 'social-media'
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
        <div className={cn('relative mb-3 flex items-start', social ? 'gap-2.5' : 'gap-3.5')}>
          {!preview && (
            <span className={cn(
              'liquid-glass-control flex shrink-0 items-center justify-center rounded-xl text-brand-orange',
              social ? 'h-11 w-11' : 'h-14 w-14',
            )}>
              {social ? <SocialLogo slug={kit.slug} /> : <FacetedGlyph kind={kit.slug === 'meeting-studio' ? 'meeting-camera' : category.icon} size={28} />}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <Heading
              className={cn(
                'break-words font-heading font-bold text-foreground transition-colors group-hover:text-brand-orange',
                social ? 'text-[15px] leading-snug tracking-tight' : 'line-clamp-2 text-base',
              )}
              title={kit.name}
            >
              {kit.name}
            </Heading>
            {(!social || !inputLabel) && (
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                {social ? 'Online · Monid' : inputLabel ? `Works with ${inputLabel}` : 'Kits workspace'}
              </p>
            )}
          </div>
          <KitActions kit={kit} action="bookmark" className="relative z-20 -mr-1 -mt-1" />
        </div>
        <p className={cn(
          'mb-3 text-sm leading-relaxed text-muted-foreground',
          social ? 'min-h-[2.85rem]' : 'h-[2.85rem] overflow-hidden line-clamp-2',
        )}>
          {kit.description}
        </p>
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
