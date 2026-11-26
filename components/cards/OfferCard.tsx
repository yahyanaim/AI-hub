'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { OfferLogo } from '@/components/ui/OfferLogo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge, OfferUrgencyBadge, OfferDateBadge, HotBadge, isHotOffer } from '@/components/ui/Badges'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'
import { HoverTranslate } from '@/components/ui/HoverTranslate'
import type { Offer } from '@/types'
import { isPaidGuide, formatRating, GUIDE_PRICE_LABEL, GUIDES_ENABLED } from '@/lib/guides'

export function OfferCard({ offer, className, lang }: { offer: Offer; className?: string; lang?: 'en' | 'ar' }) {
  const { getUser } = useApp()
  const submitter = getUser(offer.submittedBy)
  const hasAr = !!(offer.nameAr && offer.taglineAr)
  const paid = isPaidGuide(offer)
  if (paid && !GUIDES_ENABLED) return null
  const detailHref =
    paid && GUIDES_ENABLED
      ? `/guides/${offer.slug}`
      : `/offers/${offer.category}/${offer.slug}`
  const rating = formatRating(offer)

  return (
    <article
      className={cn(
        'liquid-glass-card group relative flex h-full cursor-pointer flex-col rounded-2xl p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/40',
        className
      )}
    >
      <Link
        href={detailHref}
        className="absolute inset-0 z-10"
        aria-label={`${offer.name} - open details`}
      >
        <span className="sr-only">{offer.name}</span>
      </Link>

      <div className="relative mb-3 flex items-start gap-3.5">
        <OfferLogo offer={offer} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="min-w-0 flex-1 line-clamp-2 font-heading text-base font-bold leading-snug text-foreground transition-colors group-hover:text-brand-orange sm:truncate">
              <HoverTranslate en={offer.name} ar={offer.nameAr} className="line-clamp-2 font-heading sm:truncate" />
            </h3>
          </div>
          <p className="mt-0.5 h-8 overflow-hidden text-xs leading-4 text-muted-foreground">
            <HoverTranslate en={offer.tagline} ar={offer.taglineAr} className="line-clamp-2" />
          </p>
          <div className="mt-1.5 flex h-5 items-center gap-2 overflow-hidden whitespace-nowrap text-xs text-muted-foreground">
            <span className="flex shrink-0 items-center gap-1">
              <FacetedGlyph kind="checklist" className="h-3.5 w-3.5" />
              {offer.steps.length} steps
              {offer.pages ? ` · ${offer.pages} pages` : ''}
              {hasAr && <span className="text-[10px] opacity-60">· مرّر للترجمة</span>}
            </span>
            {paid && (
              <span className="shrink-0 rounded bg-green-600/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-green-700 dark:text-green-400">
                Guide • {GUIDE_PRICE_LABEL(offer)}
              </span>
            )}
            {rating && <span className="shrink-0 font-medium text-amber-600">{rating}</span>}
            {offer.featured && (
              <span className={cn(
                'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider',
                'bg-brand-orange/10 text-brand-orange'
              )}
                title="Featured: hand-picked by the AI Hunt team as a top offer"
              >
                Featured
              </span>
            )}
            {isHotOffer(offer) && <HotBadge />}
          </div>
        </div>
      </div>

      <div className="mb-3 flex h-[26px] flex-nowrap items-center gap-1.5 overflow-hidden">
        <CategoryBadge kind="offer" category={offer.category} />
        {offer.pricing && <PricingBadge pricing={offer.pricing} />}
        <OfferUrgencyBadge endsAt={offer.endsAt} />
        <OfferDateBadge endsAt={offer.endsAt} />
      </div>

      <p className="mb-4 h-[2.85rem] overflow-hidden text-sm leading-relaxed text-muted-foreground">
        <HoverTranslate en={offer.description} ar={offer.descriptionAr} className="line-clamp-2" />
      </p>

      <div className="mt-auto flex items-center justify-between border-t border-border/50 pt-3">
        <div className="flex items-center gap-2">
          {submitter && (
            <>
              <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={22} />
              <Link
                href={`/profile/${submitter.username}`}
                className="inline-flex min-h-[24px] items-center text-xs text-muted-foreground transition-colors hover:text-foreground"
                onClick={(e) => e.stopPropagation()}
              >
                @{submitter.username}
              </Link>
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          {paid ? (
            <span className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-green-600/10 px-2.5 py-1.5 text-xs font-semibold text-green-700 dark:text-green-400">
              Get PDF
              <FacetedGlyph kind="external" className="h-3 w-3" />
            </span>
          ) : (
            <a
              href={offer.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-brand-orange/10 px-2.5 py-1.5 text-xs font-semibold text-brand-orange transition-colors hover:bg-brand-orange/20"
            >
              Visit
              <FacetedGlyph kind="external" className="h-3 w-3" />
            </a>
          )}
          <div className="relative z-20">
            <BookmarkButton itemType="offer" itemId={offer.id} />
          </div>
        </div>
      </div>
    </article>
  )
}