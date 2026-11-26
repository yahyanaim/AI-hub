'use client'
import { useMemo } from 'react'
import { ListingView, ListingCrawlLinks, type FilterOption, type ListingHeading } from '@/components/listing/ListingView'
import { OfferCard } from '@/components/cards/OfferCard'
import { useApp } from '@/lib/store'
import { OFFER_CATEGORY_LABELS, type Offer } from '@/types'
import { GUIDES_ENABLED, isPaidGuide } from '@/lib/guides'
import { offerTrendingScore } from '@/lib/listing-order'
import { getOfferUrgency } from '@/components/ui/Badges'
import { useRouter } from 'next/navigation'
const categoryOptions: FilterOption[] = Object.entries(OFFER_CATEGORY_LABELS).map(
  ([value, label]) => ({ value, label })
)
export function OffersView({
  initialCategory,
  initialItems = [],
  heading,
}: {
  initialCategory?: string
  initialItems?: Offer[]
  heading?: ListingHeading
}) {
  const { offers } = useApp()
  const router = useRouter()
  // Server-prerendered first page (see lib/listing-order.ts). Guides stay hidden
  // from it while GUIDES_ENABLED is false, matching the client filter below.
  const source = offers.length ? offers : initialItems
  // Offers past their end date leave the feed entirely — a dead offer sitting
  // between ongoing ones reads as still claimable. Their detail URLs remain
  // reachable where the Ended badge tells the story.
  const visibleOffers = useMemo(() => {
    const activeOffers = source.filter((o) => getOfferUrgency(o.endsAt) !== 'ended')
    return GUIDES_ENABLED ? activeOffers : activeOffers.filter((o) => !isPaidGuide(o))
  }, [source])
  return (
    <>
      <div className="container-page pt-2 text-center text-xs text-muted-foreground">
        <span className="hidden md:inline">
          مرّر فوق أي نص للترجمة للعربية · Hover any text to see Arabic
        </span>
        <span className="md:hidden">
          انقر على النص للترجمة للعربية · Tap text for Arabic
        </span>
      </div>
        {/* Server-rendered crawl links: cards open modals on plain click, so
            this invisible nav is what ships real item URLs to non-JS crawlers. */}
        <ListingCrawlLinks
          items={visibleOffers}
          label="Offers quick links"
          getHref={(o) => `/offers/${o.category}/${o.slug}`}
        />
    <ListingView<Offer>
      items={visibleOffers}
      config={{
      title: heading?.title ?? 'Offers & Deals',
      eyebrow: heading?.eyebrow ?? 'Offers',
      description:
        heading?.description ??
        'Free programs, developer tools, and API access worth claiming. Each offer includes a step-by-step guide - student vs non-student paths + how to get EDU proof. Hover any title or description to auto-translate to Arabic.',
      categoryLabel: 'Category',
      categoryOptions,
      itemLabel: 'offers',
      defaultSort: 'new',
      initialCategory,
      onCategoryChange: (cat) => {
      router.push(cat === 'all' ? '/offers' : `/offers/${cat}`)
      },
      }}
      renderCard={(o) => <OfferCard offer={o} />}
      getCategory={(o) => o.category}
      getUpvotes={(o) => o.upvotes}
      getBookmarks={(o) => o.bookmarks}
      getCreatedAt={(o) => o.createdAt}
      getTrendingScore={offerTrendingScore}
    />
    </>
  )
}
