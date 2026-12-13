'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS } from '@/lib/kits/catalog'
import { ListingHeader } from '@/components/listing/ListingView'
import { ChipFilter } from '@/components/layout/FilterBar'
import { useKitPreferences } from '@/lib/kits/preferences'
import { KitsDashboard } from './KitsDashboard'
import { KitCard } from './KitCard'
import { KitPagination, useKitPagination } from './KitPagination'
import styles from './workbench.module.css'

export function KitsDirectory({ category = 'all' }: { category?: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const [query, setQuery] = useState(params.get('q') || '')
  const { favorites, recent } = useKitPreferences()
  const [view, setView] = useState(params.get('view') || 'all')
  const collection = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setQuery(params.get('q') || '')
    setView(params.get('view') || 'all')
  }, [params])
  const filtered = useMemo(
    () =>
      KITS.filter(
        (k) =>
          (category === 'all' || k.category === category) &&
          (view !== 'favorites' || favorites.includes(k.slug)) &&
          (view !== 'recent' || recent.includes(k.slug)) &&
          [k.name, k.category, ...(k.keywords || [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
      ).sort((a, b) =>
        view === 'recent'
          ? recent.indexOf(a.slug) - recent.indexOf(b.slug)
          : a.name.localeCompare(b.name),
      ),
    [category, query, view, favorites, recent],
  )
  const active = KIT_CATEGORIES.find((c) => c.slug === category)
  const pagination = useKitPagination(filtered.length, collection)
  if (
    category === 'all' &&
    !params.has('q') &&
    !params.has('browse') &&
    !params.has('view') &&
    !params.has('page')
  )
    return <KitsDashboard />
  return (
    <div>
      <ListingHeader
        config={{
          title: active ? `${active.name} kits` : 'All kits',
          eyebrow: 'Your everyday toolkit',
          description:
            active?.description ||
            'Small tools for the work in front of you. Edit images, organize PDFs, format code and get things done right here.',
          descriptionExtra: (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
              <FacetedGlyph kind="lock" size={13} />
              Free to use · Files stay on your device · No account required
            </p>
          ),
          categoryLabel: 'Collection',
          categoryOptions: [],
        }}
      />
      <div
        ref={collection}
        className={`${styles.directoryCollection} mb-6 space-y-3 border-b border-border pb-4`}
      >
        <div className="liquid-glass-control flex h-12 flex-1 items-center gap-3 rounded-2xl px-4">
          <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
          <input
            type="search"
            aria-label="Search Kits"
            placeholder={`Search ${KITS.length} kits…`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              const url = new URL(window.location.href)
              url.searchParams.delete('page')
              if (category === 'all') url.searchParams.set('browse', 'all')
              if (e.target.value) url.searchParams.set('q', e.target.value)
              else url.searchParams.delete('q')
              window.history.replaceState(null, '', url.pathname + url.search)
            }}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <ChipFilter
          label="Collection"
          value={view}
          options={[
            { value: 'all', label: 'All kits' },
            { value: 'favorites', label: 'Favorites' },
            { value: 'recent', label: 'Recent' },
          ]}
          onChange={(value) => {
            setView(value)
            const url = new URL(window.location.href)
            url.searchParams.delete('page')
            url.searchParams.set('browse', 'all')
            url.searchParams.set('view', value)
            window.history.replaceState(null, '', url.pathname + url.search)
          }}
        />
      </div>
      <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
        <span className="font-semibold text-foreground">{filtered.length}</span>{' '}
        {filtered.length === 1 ? 'kit' : 'kits'}
        {query ? ` matching “${query}”` : ''}
        {' · '}Page {pagination.page} of {pagination.totalPages}
      </p>
      {filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.slice(pagination.start, pagination.end).map((kit) => (
            <KitCard key={kit.slug} kit={kit} />
          ))}
        </div>
      ) : (
        <div className="liquid-glass-card rounded-2xl px-6 py-14 text-center">
          <FacetedGlyph kind="search-off" className="mx-auto mb-4 h-8 w-8" />
          <h2 className="font-semibold">
            {view === 'favorites'
              ? 'Save your go-to kits'
              : view === 'recent'
                ? 'Your recently opened kits will appear here'
                : 'No matching kits'}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {view === 'favorites'
              ? 'Use the bookmark on any kit to keep it here.'
              : 'Try another category or search term.'}
          </p>
          <button
            onClick={() => {
              setQuery('')
              setView('all')
              router.push('/kits?browse=all')
            }}
            className="liquid-glass-btn mt-5 rounded-full px-5 py-2 text-sm"
          >
            Browse all kits
          </button>
        </div>
      )}
      <KitPagination pagination={pagination} />
    </div>
  )
}
