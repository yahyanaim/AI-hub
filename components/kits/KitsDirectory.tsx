'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { cn } from '@/lib/utils'

const FAVORITES = 'aihubtools-kits-favorites'
export function readKitList(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}
export const RECENT_KITS = 'aihubtools-kits-recent'
export function KitsDirectory({ category = 'all' }: { category?: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const [query, setQuery] = useState(params.get('q') || '')
  const [favorites, setFavorites] = useState<string[]>([])
  const [recent, setRecent] = useState<string[]>([])
  const [view, setView] = useState('all')
  const [limit, setLimit] = useState(36)
  useEffect(() => {
    setFavorites(readKitList(FAVORITES))
    setRecent(readKitList(RECENT_KITS))
  }, [])
  const filtered = useMemo(
    () =>
      KITS.filter(
        (k) =>
          (category === 'all' || k.category === category) &&
          (view !== 'favorites' || favorites.includes(k.slug)) &&
          (view !== 'recent' || recent.includes(k.slug)) &&
          `${k.name} ${k.category}`.toLowerCase().includes(query.trim().toLowerCase()),
      ).sort((a, b) =>
        view === 'recent'
          ? recent.indexOf(a.slug) - recent.indexOf(b.slug)
          : a.name.localeCompare(b.name),
      ),
    [category, query, view, favorites, recent],
  )
  const active = KIT_CATEGORIES.find((c) => c.slug === category)
  function toggleFavorite(slug: string) {
    setFavorites((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
      try {
        localStorage.setItem(FAVORITES, JSON.stringify(next))
      } catch {
        /* Optional local preferences. */
      }
      return next
    })
  }
  return (
    <div className="container-page py-8">
      <header className="mb-7">
        <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-orange">
          <FacetedGlyph kind="wrench" size={15} /> Your everyday toolkit
        </div>
        <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
          {active ? `${active.name} kits` : 'Kits'}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {active?.description ||
            'Small tools for the work in front of you. Edit images, organize PDFs, format code and get things done right here.'}
        </p>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <FacetedGlyph kind="lock" size={13} /> Free to use · Files stay on your device · No
          account required
        </p>
      </header>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="liquid-glass-control flex h-12 flex-1 items-center gap-3 rounded-2xl px-4">
          <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
          <input
            type="search"
            aria-label="Search Kits"
            placeholder={`Search ${KITS.length} kits…`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(36)
              const url = new URL(window.location.href)
              if (e.target.value) url.searchParams.set('q', e.target.value)
              else url.searchParams.delete('q')
              window.history.replaceState(null, '', url.pathname + url.search)
            }}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <div
          className="flex gap-1 rounded-full bg-secondary/50 p-1"
          role="group"
          aria-label="Kits collection"
        >
          {['all', 'favorites', 'recent'].map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => {
                setView(v)
                setLimit(36)
              }}
              className={cn(
                'rounded-full px-4 py-2 text-xs font-medium capitalize transition-colors',
                view === v
                  ? 'liquid-glass-pill-active text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {v === 'all' ? 'All kits' : v}
            </button>
          ))}
        </div>
      </div>
      <nav
        aria-label="Kit categories"
        className="mb-6 flex flex-wrap gap-2 border-b border-border pb-5"
      >
        <Link
          href="/kits"
          className={cn(
            'rounded-full px-3 py-2 text-xs font-medium',
            category === 'all' ? 'liquid-glass-pill-active' : 'liquid-glass-control',
          )}
        >
          All <span className="ml-1 opacity-50">{KITS.length}</span>
        </Link>
        {KIT_CATEGORIES.map((c) => (
          <Link
            key={c.slug}
            href={`/kits/${c.slug}`}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium',
              category === c.slug ? 'liquid-glass-pill-active' : 'liquid-glass-control',
            )}
          >
            <FacetedGlyph kind={c.icon} size={12} />
            {c.name}
            <span className="opacity-50">{KITS.filter((k) => k.category === c.slug).length}</span>
          </Link>
        ))}
      </nav>
      <p className="mb-4 text-xs text-muted-foreground" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? 'kit' : 'kits'}
        {query ? ` matching “${query}”` : ''}
      </p>
      {filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.slice(0, limit).map((kit) => {
            const categoryInfo = KIT_CATEGORIES.find((c) => c.slug === kit.category)!
            return (
              <article
                key={kit.slug}
                className="liquid-glass-card group relative flex min-h-[190px] flex-col rounded-2xl p-5 focus-within:ring-2 focus-within:ring-brand-orange/50"
              >
                <div className="mb-4 flex items-start justify-between">
                  <span className="liquid-glass-control flex h-11 w-11 items-center justify-center rounded-xl">
                    <FacetedGlyph kind={categoryInfo.icon} size={23} />
                  </span>
                  <button
                    aria-label={`${favorites.includes(kit.slug) ? 'Remove' : 'Save'} ${kit.name} ${favorites.includes(kit.slug) ? 'from' : 'to'} favorites`}
                    aria-pressed={favorites.includes(kit.slug)}
                    onClick={() => toggleFavorite(kit.slug)}
                    className={cn(
                      'relative z-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-brand-orange/10',
                      favorites.includes(kit.slug) ? 'text-brand-orange' : 'text-muted-foreground',
                    )}
                  >
                    <FacetedGlyph kind="bookmark" size={15} />
                  </button>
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
                <p className="mt-2 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {kit.description}
                </p>
                <div className="mt-4 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{categoryInfo.name}</span>
                  <span className="flex items-center gap-1 text-brand-orange">
                    Open kit <FacetedGlyph kind="arrow" size={12} />
                  </span>
                </div>
              </article>
            )
          })}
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
              if (category !== 'all') router.push('/kits')
            }}
            className="liquid-glass-btn mt-5 rounded-full px-5 py-2 text-sm"
          >
            Browse all kits
          </button>
        </div>
      )}
      {limit < filtered.length && (
        <div className="mt-8 text-center">
          <button
            onClick={() => setLimit((v) => v + 36)}
            className="liquid-glass-btn rounded-full px-6 py-2.5 text-sm font-semibold"
          >
            Show more kits
          </button>
        </div>
      )}
    </div>
  )
}
