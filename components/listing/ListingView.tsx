'use client'

import { useMemo, useState, useEffect, useRef } from 'react'
import { Suspense } from 'react'
import Image from 'next/image'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import { CardGrid } from '@/components/cards/CardPrimitives'
import { Dropdown, ChipFilter, ClearButton } from '@/components/layout/FilterBar'
import type { FilterOption } from '@/components/layout/FilterBar'
export type { FilterOption }
import { ViewToggle } from '@/components/layout/ViewToggle'
import { SponsoredListingCard } from '@/components/sponsor/SponsoredListingCard'
import { fetchActivePublicSponsors } from '@/lib/sponsor-client'
import type { PublicSponsorSlot } from '@/lib/sponsors'
import { cn } from '@/lib/utils'

export type SortKey = 'trending' | 'top' | 'new' | 'bookmarked'

const SORT_OPTIONS: FilterOption[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'top', label: 'Top' },
  { value: 'new', label: 'New' },
  { value: 'bookmarked', label: 'Most Bookmarked' },
]

const PAGE_SIZE = 12

interface SavedListingState {
  sort?: SortKey
  category?: string
  pricing?: string
  language?: string
  view?: 'grid' | 'list'
  page?: number
}

function loadSavedState(key: string): SavedListingState {
  if (typeof window === 'undefined') return {}
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const o = parsed as Record<string, unknown>
    const validSort: SortKey[] = ['trending', 'top', 'new', 'bookmarked']
    return {
      sort: validSort.includes(o.sort as SortKey) ? (o.sort as SortKey) : undefined,
      category: typeof o.category === 'string' ? o.category.slice(0, 60) : undefined,
      pricing: typeof o.pricing === 'string' ? o.pricing.slice(0, 60) : undefined,
      language: typeof o.language === 'string' ? o.language.slice(0, 60) : undefined,
      view: o.view === 'grid' || o.view === 'list' ? o.view : undefined,
      page: typeof o.page === 'number' && Number.isFinite(o.page) ? Math.min(500, Math.max(1, Math.floor(o.page))) : undefined,
    }
  } catch {
    return {}
  }
}

/** Optional per-page H1/eyebrow/intro override (e.g. category hubs). */
export interface ListingHeading {
  title: string
  eyebrow: string
  description: string
}

export interface ListingConfig<T = unknown> {
  title: string
  eyebrow: string
  description: string
  descriptionExtra?: React.ReactNode
  categoryLabel: string
  categoryOptions: FilterOption[]
  itemLabel?: string
  extraFilters?: 'pricing' | 'language'
  pricingOptions?: FilterOption[]
  languageOptions?: FilterOption[]
  customCategoryFilter?: (itemCategory: string, item: T, selectedCategory: string) => boolean
  subcategoryOptions?: FilterOption[]
  subcategoryLabel?: string
  subcategoryFilter?: (item: T, subcategory: string) => boolean
  initialCategory?: string
  /** Default sort for first-time visitors (returning visitors restore their saved sort) */
  defaultSort?: SortKey
  /** Mirror the selected category into ?category=<key> so filters are shareable */
  syncCategoryToUrl?: boolean
  sponsorPlacement?: 'tools' | 'dev-tools' | 'courses'
  onCategoryChange?: (category: string) => void
}

interface ListingViewProps<T> {
  items: T[]
  config: ListingConfig<T>
  renderCard: (item: T, view: 'grid' | 'list') => React.ReactNode
  getCategory: (item: T) => string
  getPricing?: (item: T) => string
  getLanguage?: (item: T) => string
  getUpvotes: (item: T) => number
  getBookmarks: (item: T) => number
  getCreatedAt: (item: T) => string
  getTrendingScore?: (item: T) => number
  pageSize?: number
}

function ListingViewInner<T extends { id: string }>({
  items,
  config,
  renderCard,
  getCategory,
  getPricing,
  getLanguage,
  getUpvotes,
  getBookmarks,
  getCreatedAt,
  getTrendingScore,
  pageSize = PAGE_SIZE,
}: ListingViewProps<T>) {
  // Restore last-visited state (page/filters/view) when coming back to this listing.
  // NOTE: `||` (not `??`) so empty-string titles fall through to the default key
  // instead of colliding on `listing-view:` with other title-less listings.
  const storageKey = `listing-view:${config.itemLabel || config.title || 'default'}`
  const [saved] = useState<SavedListingState>(() => loadSavedState(storageKey))

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const urlCategory = searchParams.get('category')
  const validUrlCategory =
    config.syncCategoryToUrl && urlCategory && config.categoryOptions.some((o) => o.value === urlCategory)
      ? urlCategory
      : null
  const urlPage = (() => {
    const p = Number(searchParams.get('page') ?? '')
    return Number.isFinite(p) && p >= 1 && p <= 500 ? Math.floor(p) : null
  })()
  const urlSort = searchParams.get('sort') as SortKey | null
  const validUrlSort: SortKey | null =
    urlSort === 'trending' || urlSort === 'top' || urlSort === 'new' || urlSort === 'bookmarked' ? urlSort : null

  const [sort, setSort] = useState<SortKey>(validUrlSort ?? saved.sort ?? config.defaultSort ?? 'trending')
  const [category, setCategory] = useState(
    config.initialCategory ?? validUrlCategory ?? saved.category ?? 'all'
  )
  const [pricing, setPricing] = useState(saved.pricing ?? 'all')
  const [language, setLanguage] = useState(saved.language ?? 'all')
  const [view, setView] = useState<'grid' | 'list'>(saved.view ?? 'grid')
  const [page, setPage] = useState(urlPage ?? saved.page ?? 1)
  const [sponsorSlots, setSponsorSlots] = useState<PublicSponsorSlot[]>([])

  useEffect(() => {
    if (!config.sponsorPlacement) return
    let mounted = true
    fetchActivePublicSponsors()
      .then((slots) => {
        if (mounted) setSponsorSlots(slots)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [config.sponsorPlacement])

  const activeSponsorSlot = useMemo(() => {
    if (!config.sponsorPlacement || page !== 1) return null
    return (
      sponsorSlots.find(
        (s) =>
          s.placement === config.sponsorPlacement &&
          (!s.categoryFilter || s.categoryFilter === 'all' || s.categoryFilter === category)
      ) ?? null
    )
  }, [sponsorSlots, config.sponsorPlacement, category, page])

  const syncListingToUrl = (next: { category?: string; sort?: SortKey; page?: number }) => {
    const params = new URLSearchParams(searchParams.toString())
    const cat = next.category ?? category
    const s = next.sort ?? sort
    const p = next.page ?? page
    if (config.syncCategoryToUrl) {
      if (cat === 'all') params.delete('category')
      else params.set('category', cat)
    }
    if (s === (config.defaultSort ?? 'trending')) params.delete('sort')
    else params.set('sort', s)
    if (p <= 1) params.delete('page')
    else params.set('page', String(p))
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  // Persist state on every change
  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ sort, category, pricing, language, view, page })
      )
    } catch {
      // storage unavailable
    }
  }, [storageKey, sort, category, pricing, language, view, page])

  // Track scroll position so returning from a detail page restores it.
  // Writes are rAF-throttled: at most one sessionStorage write per frame.
  useEffect(() => {
    const scrollKey = `${storageKey}:scroll`
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        try {
          sessionStorage.setItem(scrollKey, String(window.scrollY))
        } catch {
          // storage unavailable
        }
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [storageKey])

  // Restore scroll once the list has data and rendered
  const [scrollRestored, setScrollRestored] = useState(false)
  useEffect(() => {
    if (scrollRestored || items.length === 0) return
    setScrollRestored(true)
    let target = 0
    try {
      target = Number(sessionStorage.getItem(`${storageKey}:scroll`) ?? 0)
    } catch {
      target = 0
    }
    if (!target) return
    const raf = requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      window.scrollTo(0, Math.max(0, Math.min(target, max)))
    })
    return () => cancelAnimationFrame(raf)
  }, [items.length, scrollRestored, storageKey])

  // React to external category changes (skip first run to preserve restored state)
  const firstCategoryRun = useRef(true)
  useEffect(() => {
    if (config.syncCategoryToUrl) return // URL drives category instead
    if (firstCategoryRun.current) {
      firstCategoryRun.current = false
      return
    }
    const next = config.initialCategory ?? 'all'
    setCategory(next)
    setPage(1)
  }, [config.initialCategory, config.syncCategoryToUrl])

  // Follow ?category= in the URL when syncing is enabled
  const firstUrlRun = useRef(true)
  useEffect(() => {
    if (!config.syncCategoryToUrl) return
    if (firstUrlRun.current) {
      firstUrlRun.current = false
      return
    }
    if (validUrlCategory && validUrlCategory !== category) {
      setCategory(validUrlCategory)
      setPage(1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validUrlCategory, config.syncCategoryToUrl])

  const setCategoryWithUrl = (v: string) => {
    changeFilter(setCategory, v)
    syncListingToUrl({ category: v, page: 1 })
  }

  const setSortWithUrl = (v: SortKey) => {
    changeFilter(setSort, v)
    syncListingToUrl({ sort: v, page: 1 })
  }

  // Store function props in refs so inline closures from callers
  // (e.g. getCategory={(t) => t.category}) don't defeat the filter memo.
  const gettersRef = useRef({ getCategory, getPricing, getLanguage, getUpvotes, getBookmarks, getCreatedAt, getTrendingScore, customCategoryFilter: config.customCategoryFilter })
  gettersRef.current = { getCategory, getPricing, getLanguage, getUpvotes, getBookmarks, getCreatedAt, getTrendingScore, customCategoryFilter: config.customCategoryFilter }

  const filtered = useMemo(() => {
    const g = gettersRef.current
    let arr = [...items]
    // Position in the unfiltered catalogue: the seed files are append-only,
    // so a higher index means a later addition. Used as the 'new' tiebreak.
    const position = new Map<T, number>()
    items.forEach((item, i) => {
      if (!position.has(item)) position.set(item, i)
    })
    if (category !== 'all') {
      if (g.customCategoryFilter) {
        arr = arr.filter((i) => g.customCategoryFilter!(g.getCategory(i), i, category))
      } else {
        arr = arr.filter((i) => g.getCategory(i) === category)
      }
    }
    if (pricing !== 'all' && g.getPricing) arr = arr.filter((i) => g.getPricing!(i) === pricing)
    if (language !== 'all' && g.getLanguage) arr = arr.filter((i) => g.getLanguage!(i) === language)

    // Precompute timestamps once in O(N) instead of allocating new Date() on
    // every comparator call during O(N log N) sorting.
    const timestamps =
      sort === 'new'
        ? new Map<T, number>(arr.map((item) => [item, Date.parse(g.getCreatedAt(item))]))
        : null

    arr.sort((a, b) => {
      switch (sort) {
        case 'top':
          return g.getUpvotes(b) - g.getUpvotes(a)
        case 'new': {
          const ta = timestamps!.get(a) ?? Number.NaN
          const tb = timestamps!.get(b) ?? Number.NaN
          if (Number.isNaN(ta)) return 1
          if (Number.isNaN(tb)) return -1
          if (tb !== ta) return tb - ta
          // Same timestamp (420+ seed tools share daysAgo(0)): the catalogue
          // is append-only, so the later array position is the newer addition.
          // Without this, newly added tools stable-sort behind every older
          // same-day tool and land on the last page.
          return (position.get(b) ?? 0) - (position.get(a) ?? 0)
        }
        case 'bookmarked':
          return g.getBookmarks(b) - g.getBookmarks(a)
        case 'trending':
        default: {
          const sa = g.getTrendingScore?.(a) ?? g.getUpvotes(a)
          const sb = g.getTrendingScore?.(b) ?? g.getUpvotes(b)
          return sb - sa
        }
      }
    })
    return arr
  }, [items, sort, category, pricing, language])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const setPageAndScroll = (next: number | ((p: number) => number)) => {
    setPage((prev) => {
      const resolved = typeof next === 'function' ? (next as (p: number) => number)(prev) : next
      syncListingToUrl({ page: resolved })
      return resolved
    })
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  }

  const pageHref = (p: number) => {
    const params = new URLSearchParams(searchParams.toString())
    if (config.syncCategoryToUrl) {
      if (category === 'all') params.delete('category')
      else params.set('category', category)
    }
    if (sort === (config.defaultSort ?? 'trending')) params.delete('sort')
    else params.set('sort', sort)
    if (p <= 1) params.delete('page')
    else params.set('page', String(p))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  // Keep restored page valid if the item count shrinks. Must wait until the
  // store has hydrated: items start EMPTY and fill asynchronously, so clamping
  // early would wrongly reset a restored page (e.g. page 5) to 1 on every
  // return visit. A legit empty result still has items.length > 0 (only the
  // *filtered* list is empty), so this guard only skips the pre-hydration state.
  useEffect(() => {
    if (items.length === 0) return
    if (page > totalPages) setPage(totalPages)
  }, [totalPages, page, items.length])

  const defaultSort: SortKey = config.defaultSort ?? 'trending'
  const hasFilters =
    category !== 'all' || pricing !== 'all' || language !== 'all' || sort !== defaultSort

  const clearFilters = () => {
    setCategory('all')
    setPricing('all')
    setLanguage('all')
    setSort(defaultSort)
    setPage(1)
    if (config.syncCategoryToUrl && urlCategory) {
      const params = new URLSearchParams(searchParams.toString())
      params.delete('category')
      const qs = params.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    }
  }

  const changeFilter = <T,>(setter: (v: T) => void, value: T) => {
    setter(value)
    setPage(1)
  }

  return (
    <div className={config.title ? 'container-page py-8' : ''}>
      <ListingHeader config={config as ListingConfig<never>} activeCategory={category} />

      {/* Filters */}
      <div className="mb-6 space-y-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <FacetedGlyph kind="sliders" className="h-3.5 w-3.5" />
            Sort
          </span>
          <Dropdown label="" value={sort} options={SORT_OPTIONS} onChange={(v) => setSortWithUrl(v as SortKey)} />
          {config.extraFilters?.includes('pricing') && config.pricingOptions && (
            <Dropdown label="Pricing" value={pricing} options={config.pricingOptions} onChange={(v) => changeFilter(setPricing, v)} />
          )}
          {config.extraFilters?.includes('language') && config.languageOptions && (
            <Dropdown label="Language" value={language} options={config.languageOptions} onChange={(v) => changeFilter(setLanguage, v)} />
          )}
          <div className="ml-auto flex items-center gap-2">
            {hasFilters && <ClearButton onClick={clearFilters} />}
            <ViewToggle view={view} onChange={setView} />
          </div>
        </div>

        {/* Category chips */}
        <ChipFilter
          label={config.categoryLabel}
          options={[{ value: 'all', label: 'All' }, ...config.categoryOptions]}
          value={category}
          onChange={(v) => {
            setCategoryWithUrl(v)
            config.onCategoryChange?.(v)
          }}
        />
      </div>

      {/* Results count */}
      <div className="mb-4 text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{filtered.length}</span> {config.itemLabel ?? 'tools'} &middot; Page {page} of {totalPages}
      </div>

      {/* Grid / List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-20 text-center">
          <FacetedArt kind="search" size={80} className="mb-3 h-20 w-20" />
          <p className="text-sm text-muted-foreground">No results match your filters.</p>
          <button onClick={clearFilters} className="btn-ghost mt-3">
            Clear filters
          </button>
        </div>
      ) : view === 'grid' ? (
        <CardGrid>
          {activeSponsorSlot && (
            <div key={`sponsor-${activeSponsorSlot.id}`} role="listitem">
              <SponsoredListingCard slot={activeSponsorSlot} view="grid" />
            </div>
          )}
          {paginated.map((item) => (
            <div key={item.id} role="listitem">
              {renderCard(item, 'grid')}
            </div>
          ))}
        </CardGrid>
      ) : (
        <div className="flex flex-col gap-3" role="list">
          {activeSponsorSlot && (
            <div key={`sponsor-${activeSponsorSlot.id}`} role="listitem">
              <SponsoredListingCard slot={activeSponsorSlot} view="list" />
            </div>
          )}
          {paginated.map((item) => (
            <div key={item.id} role="listitem">
              {renderCard(item, 'list')}
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2">
          <a
            href={pageHref(Math.max(1, page - 1))}
            onClick={(e) => { e.preventDefault(); setPageAndScroll((p) => Math.max(1, p - 1)) }}
            aria-disabled={page === 1}
            aria-label="Previous page"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-foreground transition-all hover:text-brand-orange aria-disabled:pointer-events-none aria-disabled:opacity-35"
          >
            <FacetedGlyph kind="chevron-left" className="h-4 w-4" />
            Prev
          </a>          <div className="flex items-center gap-1">
            {(() => {
              const pages: (number | '...')[] = [1]
              if (page > 3) pages.push('...')
              for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
                if (i > 1 && i < totalPages) pages.push(i)
              }
              if (page < totalPages - 2) pages.push('...')
              if (totalPages > 1) pages.push(totalPages)
              return pages.map((p, idx) =>
                p === '...' ? (
                  <span key={`e-${idx}`} className="flex h-8 w-8 items-center justify-center text-sm text-muted-foreground" aria-hidden="true">
                    ...
                  </span>
                ) : (
                  <a
                    key={p}
                    href={pageHref(p)}
                    onClick={(e) => { e.preventDefault(); setPageAndScroll(p) }}
                    aria-label={`Page ${p}`}
                    aria-current={p === page ? 'page' : undefined}
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-lg text-sm font-medium transition-colors',
                      p === page
                        ? 'bg-brand-orange text-white'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    )}
                  >
                    {p}
                  </a>
                )
              )
            })()}
          </div>
          <a
            href={pageHref(Math.min(totalPages, page + 1))}
            onClick={(e) => { e.preventDefault(); setPageAndScroll((p) => Math.min(totalPages, p + 1)) }}
            aria-disabled={page === totalPages}
            aria-label="Next page"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-foreground transition-all hover:text-brand-orange aria-disabled:pointer-events-none aria-disabled:opacity-35"
          >
            Next
            <FacetedGlyph kind="chevron-right" className="h-4 w-4" />
          </a>
        </nav>
      )}
    </div>
  )
}

/**
 * Shared header block (eyebrow + <h1> + description card).
 * Extracted so the static fallback and the interactive view render byte-identical
 * markup — the <h1> must exist in the prerendered HTML.
 */
function ListingHeader({
  config,
  activeCategory,
}: {
  config: ListingConfig<never>
  activeCategory?: string
}) {
  if (!config.title) return null
  const isDataCamp =
    activeCategory === 'datacamp' ||
    config.initialCategory === 'datacamp' ||
    config.eyebrow?.toLowerCase() === 'datacamp'

  if (isDataCamp) {
    return (
      <section aria-label="DataCamp Official Partner" className="mb-6 w-full">
        <div className="sr-only">
          <span>{config.eyebrow}, Official Partner of AIHubTools</span>
          <h1>{config.title}</h1>
          <p>
            DataCamp is an official partner of AIHubTools. {config.description}
          </p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-[#03EF62]/35 bg-[#05192D] px-6 py-8 text-white shadow-[0_8px_32px_rgba(3,239,98,0.12)] sm:px-10 sm:py-10">
          {/* DataCamp official geometric corner accents */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 280"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {/* Top-left green diagonal + blue/purple arc */}
            <polygon points="0,0 245,0 0,145" fill="#03EF62" />
            <polygon points="0,0 135,0 0,80" fill="#05192D" />
            <circle cx="0" cy="118" r="24" fill="#00C5FF" />
            <circle cx="0" cy="108" r="18" fill="#7933FF" />
            {/* Top-right cyan geometric block */}
            <polygon points="1030,0 1200,0 1200,105 1095,155" fill="#56E1FF" />
            <polygon points="1105,0 1200,0 1200,105 1148,130" fill="#00B4FF" />
            {/* Bottom-left purple geometric block */}
            <polygon points="0,280 0,210 215,120 305,280" fill="#7933FF" />
            <polygon points="105,280 215,120 305,280" fill="#975EFF" />
            {/* Bottom-right green + purple diagonal bars */}
            <polygon points="945,280 1200,145 1200,200 1050,280" fill="#03EF62" />
            <polygon points="1035,280 1200,192 1200,280" fill="#7933FF" />
          </svg>

          <div className="relative flex flex-col items-center justify-center text-center">
            <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#03EF62]/40 bg-[#05192D]/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#03EF62] backdrop-blur-sm">
              Official Partner of AIHubTools
            </span>
            <h2 className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
              Build data skills online
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3.5">
              <Image
                src="/datacamp-donates-logo.png"
                alt="DataCamp Donates"
                width={1024}
                height={282}
                priority
                className="h-8 w-auto object-contain sm:h-10"
              />
              <span className="text-base font-light text-white/40" aria-hidden="true">
                ×
              </span>
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-white shadow-sm">
                  <Image
                    src="/logo.png"
                    alt="AIHubTools"
                    width={24}
                    height={24}
                    className="h-6 w-6 object-contain"
                  />
                </div>
                <span className="font-heading text-base font-bold tracking-tight text-white sm:text-lg">
                  AIHubTools
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const badgeLabel = config.eyebrow?.trim() || 'Curated Hub'

  return (
    <section
      aria-label={config.title}
      className="relative mb-7 overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8 sm:py-7"
    >
      {/* Subtle warm brand-orange ambient highlight on the right behind the vector art */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-brand-orange/15 blur-3xl"
      />

      <div className="relative flex items-center justify-between gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
              {config.title}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy shadow-sm">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                className="h-3.5 w-3.5 shrink-0"
              >
                <path
                  d="M8 2 14 5.2 8 8.4 2 5.2 8 2Z"
                  fill="currentColor"
                />
                <path
                  d="M2.5 8.2 8 11.1 13.5 8.2M2.5 11 8 13.9 13.5 11"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {badgeLabel}
            </span>
          </div>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-[15px]">
            {config.description}
          </p>
          {config.descriptionExtra}
        </div>

        <div
          aria-hidden="true"
          className="hidden shrink-0 items-center justify-center sm:flex"
        >
          <FacetedArt
            kind="banner-layers"
            size={156}
            className="h-[104px] w-[132px] md:h-[116px] md:w-[148px]"
          />
        </div>
      </div>
    </section>
  )
}

/**
 * Hook-free mirror of the default listing view.
 *
 * This is the <Suspense> fallback, so it is what gets written into the static
 * HTML for every hub page. ListingViewInner calls useSearchParams(), which opts
 * the whole boundary out of prerendering — without a content-rich fallback,
 * crawlers that do not execute JavaScript (GPTBot, ClaudeBot, PerplexityBot,
 * CCBot, OAI-SearchBot) receive a bare "Loading results…" skeleton with no
 * <h1> and no links.
 *
 * `items` is the first page supplied by the server page (see lib/listing-order.ts),
 * so the prerendered cards match what hydrates over them.
 */
function ListingStatic<T extends { id: string }>({
  items,
  config,
  renderCard,
  pageSize = PAGE_SIZE,
}: ListingViewProps<T>) {
  const initial = items.slice(0, pageSize)

  return (
    <div className={config.title ? 'container-page py-8' : ''}>
      <ListingHeader config={config as ListingConfig<never>} activeCategory={config.initialCategory} />
      {initial.length > 0 && (
        <>
          <div className="mb-4 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{items.length}</span>{' '}
            {config.itemLabel ?? 'tools'}
          </div>
          <CardGrid>
            {initial.map((item) => (
              <div key={item.id} role="listitem">
                {renderCard(item, 'grid')}
              </div>
            ))}
          </CardGrid>
        </>
      )}
    </div>
  )
}

/**
 * SEO crawl links: hub listings render their cards through client modals, so
 * the only real <a href> in a listing is a profile credit. This invisible nav
 * gives crawlers (GPTBot, ClaudeBot, PerplexityBot — no JS) the direct item
 * URLs. `sr-only` keeps it out of the visual design; crawlers still read it.
 */
export function ListingCrawlLinks<T extends { id: string }>({
  items,
  getHref,
  label,
}: {
  items: T[]
  getHref: (item: T) => string
  label: string
}) {
  if (!items.length) return null
  // Cap at 24 links so SSR ships the full initial page for crawlers without
  // mounting 1,300+ hidden DOM nodes after client-side catalog hydration.
  const visible = items.length > 24 ? items.slice(0, 24) : items
  return (
    <nav aria-label={label} className="sr-only">
      <ul>
        {visible.map((item) => {
          const href = getHref(item)
          return (
            <li key={item.id}>
              <a href={href}>{href}</a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/**
 * Suspense boundary lives here (not in each page) because the inner component
 * calls useSearchParams, required for static prerendering in Next 14.
 *
 * The fallback is deliberately the content-rich ListingStatic rather than a
 * spinner: it is the only markup a non-JS crawler will ever see.
 */
export function ListingView<T extends { id: string }>(props: ListingViewProps<T>) {
  return (
    <Suspense fallback={<ListingStatic {...props} />}>
      <ListingViewInner {...props} />
    </Suspense>
  )
}

