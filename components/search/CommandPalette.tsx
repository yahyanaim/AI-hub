'use client'

import { useDeferredValue, useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import { useApp } from '@/lib/store'
import { cn, formatNumber } from '@/lib/utils'
import { Logo } from '@/components/ui/Logo'
import {
  TOOL_CATEGORY_LABELS,
  DEVTOOL_CATEGORY_LABELS,
  REPO_CATEGORY_LABELS,
  COURSE_CATEGORY_LABELS,
  OFFER_CATEGORY_LABELS,
  type Tool,
  type DevTool,
  type Repo,
  type Course,
  type Offer,
} from '@/types'

interface SearchResult {
  type: 'tool' | 'devtool' | 'course' | 'repo' | 'offer'
  id: string
  slug: string
  title: string
  subtitle: string
  meta?: string
  href: string
  item: Tool | DevTool | Repo | Course | Offer
}

function tokenize(s: string): string[] {
  return s.toLowerCase().split(/\s+/).filter(Boolean)
}

function matchesQuery(queryWords: string[], fields: string[]): boolean {
  if (!queryWords.length) return false
  const lowerFields = fields.filter(Boolean).map((f) => f.toLowerCase())
  return queryWords.every((word) => lowerFields.some((f) => f.includes(word)))
}

export function CommandPalette() {
  const {
    paletteOpen,
    setPaletteOpen,
    tools,
    devTools,
    courses,
    repos,
    offers,
    hydrated,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
  } = useApp()
  const router = useRouter()
  const [query, setQuery] = useState('')
  // Defer expensive filtering (~2500 items + Arabic fields) so typing stays
  // responsive; the list updates a render behind the input.
  const deferredQuery = useDeferredValue(query)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen(true)
      }
      if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setPaletteOpen, paletteOpen])

  useEffect(() => {
    if (paletteOpen) {
      setQuery('')
      setActiveIndex(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [paletteOpen])

  useEffect(() => {
    if (paletteOpen) {
      document.body.style.overflow = 'hidden'
      return () => { document.body.style.overflow = '' }
    }
  }, [paletteOpen])

  const queryWords = useMemo(() => tokenize(deferredQuery), [deferredQuery])

  const results = useMemo<SearchResult[]>(() => {
    if (!queryWords.length) return []

    const build = (strict: boolean): SearchResult[] => {
      const match = (fields: string[]) =>
        strict
          ? matchesQuery(queryWords, fields)
          : queryWords.some((word) =>
              fields.filter(Boolean).some((f) => f.toLowerCase().includes(word))
            )

      const toolResults: SearchResult[] = tools
        .filter((t) =>
          match([
            t.name, t.tagline, t.description, ...t.tags,
            TOOL_CATEGORY_LABELS[t.category as keyof typeof TOOL_CATEGORY_LABELS] ?? '',
          ])
        )
        .slice(0, 4)
        .map((t) => ({
          type: 'tool' as const,
          id: t.id,
          slug: t.slug,
          title: t.name,
          subtitle: t.tagline,
          meta: formatNumber(t.upvotes) + ' upvotes',
          href: `/tools/${t.category}/${t.slug}`,
          item: t,
        }))

      const devToolResults: SearchResult[] = devTools
        .filter((d) =>
          match([
            d.name, d.tagline, d.description, ...d.tags,
            DEVTOOL_CATEGORY_LABELS[d.category as keyof typeof DEVTOOL_CATEGORY_LABELS] ?? '',
          ])
        )
        .slice(0, 4)
        .map((d) => ({
          type: 'devtool' as const,
          id: d.id,
          slug: d.slug,
          title: d.name,
          subtitle: d.tagline,
          meta: formatNumber(d.upvotes) + ' upvotes',
          href: `/dev-tools/${d.category}/${d.slug}`,
          item: d,
        }))

      const courseResults: SearchResult[] = courses
        .filter((c) =>
          match([
            c.name, c.tagline, c.description, c.difficulty, c.duration,
            c.nameAr ?? '', c.taglineAr ?? '', c.descriptionAr ?? '',
            COURSE_CATEGORY_LABELS[c.category as keyof typeof COURSE_CATEGORY_LABELS] ?? '',
            ...(c.roadmap?.flatMap((s) => [s.title, ...(s.topics ?? [])]) ?? []),
          ])
        )
        .slice(0, 4)
        .map((c) => ({
          type: 'course' as const,
          id: c.id,
          slug: c.slug,
          title: c.name,
          subtitle: c.tagline,
          meta: c.duration,
          href: `/courses/${c.category}/${c.slug}`,
          item: c,
        }))

      const repoResults: SearchResult[] = repos
        .filter((r) =>
          match([
            r.name, r.description, ...(r.tags ?? []),
            REPO_CATEGORY_LABELS[r.category as keyof typeof REPO_CATEGORY_LABELS] ?? '',
          ])
        )
        .slice(0, 4)
        .map((r) => ({
          type: 'repo' as const,
          id: r.id,
          slug: r.slug,
          title: r.name,
          subtitle: r.tagline ?? r.description,
          meta: formatNumber(r.upvotes) + ' upvotes',
          href: `/edittools/${r.slug}`,
          item: r,
        }))

      const offerResults: SearchResult[] = offers
        .filter((o) =>
          match([
            o.name, o.tagline, o.description, ...o.tags,
            o.nameAr ?? '', o.taglineAr ?? '', o.descriptionAr ?? '',
            OFFER_CATEGORY_LABELS[o.category as keyof typeof OFFER_CATEGORY_LABELS] ?? '',
          ])
        )
        .slice(0, 4)
        .map((o) => ({
          type: 'offer' as const,
          id: o.id,
          slug: o.slug,
          title: o.name,
          subtitle: o.tagline,
          meta: formatNumber(o.upvotes) + ' upvotes',
          href: `/offers/${o.category}/${o.slug}`,
          item: o,
        }))

      return [...toolResults, ...devToolResults, ...courseResults, ...repoResults, ...offerResults]
    }

    // Strict (all words must match) first; loosen if nothing found.
    const strict = build(true)
    return strict.length ? strict : build(false)
  }, [queryWords, tools, devTools, courses, repos, offers])

  const grouped = useMemo(() => {
    const g: Record<string, SearchResult[]> = {}
    for (const r of results) {
      ;(g[r.type] ??= []).push(r)
    }
    return g
  }, [results])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  // Keep the keyboard-selected row visible while navigating with arrows
  useEffect(() => {
    const list = listRef.current
    if (!list || !paletteOpen) return
    const el = list.querySelector<HTMLElement>(`[data-result-index="${activeIndex}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, paletteOpen])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, Math.max(results.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const r = results[activeIndex]
      if (r) go(r)
    }
  }

  const go = (r: SearchResult) => {
    addRecentSearch(query.trim())
    setPaletteOpen(false)
    router.push(r.href)
  }

  if (!paletteOpen) return null

  const showRecents = !query.trim() && recentSearches.length > 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] sm:pt-[15vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Search"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in"
        onClick={() => setPaletteOpen(false)}
      />
      <div
        className="relative w-full max-w-xl overflow-hidden rounded-lg border border-border bg-card shadow-2xl animate-slide-up"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <FacetedGlyph kind="search" className="h-5 w-5 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search AI tools, dev tools, courses, repos…"
            className="w-full bg-transparent py-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            aria-label="Search query"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={results.length ? `palette-option-${activeIndex}` : undefined}
          />
          <button
            onClick={() => setPaletteOpen(false)}
            className="rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close search"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>

        <div ref={listRef} id="palette-listbox" role="listbox" aria-label="Search results" className="max-h-[60vh] overflow-y-auto p-2">
          {showRecents && (
            <div className="mb-2">
              <div className="flex items-center justify-between px-2 py-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Recent
                </span>
                <button
                  onClick={clearRecentSearches}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              </div>
              {recentSearches.map((s) => (
                <button
                  key={s}
                  onClick={() => setQuery(s)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <FacetedGlyph kind="clock" className="h-4 w-4 text-muted-foreground" />
                  {s}
                </button>
              ))}
            </div>
          )}

          {query.trim() && results.length === 0 && (
            <div className="px-4 py-12 text-center">
              <FacetedArt kind="search" size={64} className="mx-auto mb-3 h-16 w-16" />
              <p className="text-sm text-muted-foreground">
                {!hydrated ? 'Loading library…' : (
                  <>
                    No results for &ldquo;{query}&rdquo;.
                  </>
                )}
              </p>
              {hydrated && (
                <Link
                  href={`/search?q=${encodeURIComponent(query)}`}
                  onClick={() => {
                    addRecentSearch(query.trim())
                    setPaletteOpen(false)
                  }}
                  className="mt-3 inline-flex items-center gap-1 text-sm text-accent hover:underline"
                >
                  Full search <FacetedGlyph kind="arrow" className="h-3 w-3" />
                </Link>
              )}
            </div>
          )}

          {Object.entries(grouped).map(([group, items]) => {
            const label =
              group === 'tool'
                ? 'Tools'
                : group === 'devtool'
                  ? 'Dev Tools'
                  : group === 'course'
                    ? 'Courses'
                    : group === 'offer'
                      ? 'Offers'
                      : 'Repos'
            // Precompute a stable id->index map once per render instead of indexOf per row.
            const indexById = new Map(results.map((r, i) => [`${r.type}:${r.id}`, i]))
            return (
              <div key={group} className="mb-1">
                <div className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {label}
                </div>
                {items.map((r) => {
                  const flatIndex = indexById.get(`${r.type}:${r.id}`) ?? 0
                  const active = flatIndex === activeIndex
                  return (
                    <button
                      key={`${r.type}-${r.id}`}
                      id={`palette-option-${flatIndex}`}
                      role="option"
                      aria-selected={active}
                      data-result-index={flatIndex}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => go(r)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors',
                        active
                          ? 'bg-muted'
                          : 'hover:bg-muted/60'
                      )}
                    >
                      {r.type === 'tool' || r.type === 'devtool' || r.type === 'course' ? (
                        <Logo
                          src={(r.item as Tool | DevTool | Course).logoUrl}
                          name={r.title}
                          size={32}
                        />
                      ) : (
                        <Logo
                          src={(r.item as Repo).logoUrl}
                          name={r.title}
                          size={32}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-foreground">
                          {r.title}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {r.subtitle}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {r.meta}
                      </span>
                      {active && (
                        <FacetedGlyph kind="return" className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="rounded-sm border border-border bg-muted px-1 py-0.5 font-mono">↑↓</kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded-sm border border-border bg-muted px-1 py-0.5 font-mono">↵</kbd>
              open
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded-sm border border-border bg-muted px-1 py-0.5 font-mono">esc</kbd>
              close
            </span>
          </div>
          <Link
            href={query.trim() ? `/search?q=${encodeURIComponent(query)}` : '/search'}
            onClick={() => {
              if (query.trim()) addRecentSearch(query.trim())
              setPaletteOpen(false)
            }}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            Advanced search <FacetedGlyph kind="arrow" className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  )
}
