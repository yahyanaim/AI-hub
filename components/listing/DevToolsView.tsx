'use client'
import { ListingView, ListingCrawlLinks, type FilterOption } from '@/components/listing/ListingView'
import { DevToolCard } from '@/components/cards/DevToolCard'
import { useApp } from '@/lib/store'
import { useRouter } from 'next/navigation'
import {
  DEVTOOL_CATEGORY_LABELS,
  PRICING_LABELS,
  type DevTool,
} from '@/types'
import { devToolTrendingScore } from '@/lib/listing-order'
const categoryOptions: FilterOption[] = Object.entries(DEVTOOL_CATEGORY_LABELS).map(
  ([value, label]) => ({ value, label })
)
const pricingOptions: FilterOption[] = Object.entries(PRICING_LABELS).map(
  ([value, label]) => ({ value, label })
)
export function DevToolsView({
  initialCategory,
  initialItems = [],
}: {
  initialCategory?: string
  initialItems?: DevTool[]
}) {
  const { devTools } = useApp()
  const router = useRouter()
  // Server-prerendered first page so the Suspense fallback is not empty
  // (see lib/listing-order.ts).
  const items = devTools.length ? devTools : initialItems
  // Category hubs get their own H1 + intro (unique per category for SEO);
  // the main hub keeps the generic header.
  const catLabel = initialCategory
    ? DEVTOOL_CATEGORY_LABELS[initialCategory as keyof typeof DEVTOOL_CATEGORY_LABELS]
    : undefined
  const title = catLabel ? `${catLabel} Developer Tools` : 'Dev Tools'
  const eyebrow = catLabel ?? 'For developers'
  const description = catLabel
    ? `Community-ranked ${catLabel.toLowerCase()} tools for developers, compare options and discover what engineers actually use.`
    : 'Essential tools for modern development workflows, from IDEs and debugging to CI/CD and monitoring.'

  return (
    <>
      {/* Server-rendered crawl links: cards open modals on plain click, so
          this invisible nav is what ships real item URLs to non-JS crawlers. */}
      <ListingCrawlLinks
        items={items}
        label="Dev tools quick links"
        getHref={(t) => `/dev-tools/${t.category}/${t.slug}`}
      />
      <ListingView<DevTool>
        key={initialCategory ?? 'all'}
        items={items}
        config={{
          title,
          eyebrow,
          description,
          categoryLabel: 'Category',
          categoryOptions,
          itemLabel: 'dev-tools',
          extraFilters: 'pricing',
          pricingOptions,
          sponsorPlacement: 'dev-tools',
          initialCategory,
          onCategoryChange: (cat) => {
            router.push(cat === 'all' ? '/dev-tools' : `/dev-tools/${cat}`)
          },
        }}
        renderCard={(devtool) => <DevToolCard devtool={devtool} />}
        getCategory={(t) => t.category}
        getPricing={(t) => t.pricing}
        getUpvotes={(t) => t.upvotes}
        getBookmarks={(t) => t.bookmarks}
        getCreatedAt={(t) => t.createdAt}
        getTrendingScore={devToolTrendingScore}
      />
    </>
  )
}
