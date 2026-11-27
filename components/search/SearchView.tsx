'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import { useApp } from '@/lib/store'
import { ToolCard } from '@/components/cards/ToolCard'
import { DevToolCard } from '@/components/cards/DevToolCard'
import { RepoCard } from '@/components/cards/RepoCard'
import { CourseCard } from '@/components/cards/CourseCard'
import { OfferCard } from '@/components/cards/OfferCard'
import {
  TOOL_CATEGORY_LABELS,
  DEVTOOL_CATEGORY_LABELS,
  REPO_CATEGORY_LABELS,
  COURSE_CATEGORY_LABELS,
  OFFER_CATEGORY_LABELS,
} from '@/types'
import type { Tool, DevTool, Repo, Course, Offer } from '@/types'
import { cn } from '@/lib/utils'

function tokenize(s: string): string[] {
  return s.toLowerCase().split(/\s+/).filter(Boolean)
}

type Scored<T> = { item: T; score: number }

function scoreItem(queryWords: string[], fields: string[]): number {
  let score = 0
  for (const word of queryWords) {
    for (const field of fields) {
      const lower = field.toLowerCase()
      if (lower === word) score += 100
      else if (lower.startsWith(word)) score += 50
      else if (lower.includes(word)) score += 10
    }
  }
  return score
}

function rankItems<T>(
  items: T[],
  queryWords: string[],
  extractFields: (item: T) => string[],
): T[] {
  if (!queryWords.length) return items
  return items
    .map((item): Scored<T> => ({
      item,
      score: scoreItem(queryWords, extractFields(item)),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item)
}

function matchesWords(queryWords: string[], fields: string[]): boolean {
  if (!queryWords.length) return false
  const lowerFields = fields.map((f) => f.toLowerCase())
  return queryWords.some((word) => lowerFields.some((f) => f.includes(word)))
}

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'tool', label: 'Tools' },
  { value: 'devtool', label: 'Dev Tools' },
  { value: 'course', label: 'Courses' },
  { value: 'repo', label: 'Repos' },
  { value: 'offer', label: 'Offers' },
] as const

type TabValue = (typeof TABS)[number]['value']

const MAX_RESULTS_PER_SECTION = 24

export function SearchView() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { tools, devTools, courses, repos, offers, hydrated } = useApp()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [tab, setTab] = useState<TabValue>('all')
  const [visibleCount, setVisibleCount] = useState(MAX_RESULTS_PER_SECTION)

  // Re-sync input when the URL ?q= changes (e.g. new palette search on same page)
  const qParam = searchParams.get('q') ?? ''
  useEffect(() => {
    setQuery(qParam)
    setVisibleCount(MAX_RESULTS_PER_SECTION)
  }, [qParam])

  const deferredQuery = useDeferredValue(query)
  const q = deferredQuery.trim().toLowerCase()
  const queryWords = useMemo(() => tokenize(q), [q])

  const toolResults = useMemo(
    () =>
      rankItems(tools, queryWords, (t) => [
        t.name, t.tagline, t.description, ...t.tags,
        TOOL_CATEGORY_LABELS[t.category as keyof typeof TOOL_CATEGORY_LABELS] ?? '',
      ]),
    [tools, queryWords],
  )

  const devToolResults = useMemo(
    () =>
      rankItems(devTools, queryWords, (d) => [
        d.name, d.tagline, d.description, ...d.tags,
        DEVTOOL_CATEGORY_LABELS[d.category as keyof typeof DEVTOOL_CATEGORY_LABELS] ?? '',
      ]),
    [devTools, queryWords],
  )

  const courseResults = useMemo(
    () =>
      rankItems(courses, queryWords, (c) => [
        c.name, c.tagline, c.description, c.duration, c.difficulty,
        c.nameAr ?? '', c.taglineAr ?? '', c.descriptionAr ?? '',
        COURSE_CATEGORY_LABELS[c.category as keyof typeof COURSE_CATEGORY_LABELS] ?? '',
        ...(c.roadmap?.flatMap((s) => [s.title, ...(s.topics ?? [])]) ?? []),
      ]),
    [courses, queryWords],
  )

  const repoResults = useMemo(
    () =>
      rankItems(repos, queryWords, (r) => [
        r.name, r.description, ...(r.tags ?? []),
        REPO_CATEGORY_LABELS[r.category as keyof typeof REPO_CATEGORY_LABELS] ?? '',
      ]),
    [repos, queryWords],
  )

  const offerResults = useMemo(
    () =>
      rankItems(offers, queryWords, (o) => [
        o.name, o.tagline, o.description, ...o.tags,
        o.nameAr ?? '', o.taglineAr ?? '', o.descriptionAr ?? '',
        OFFER_CATEGORY_LABELS[o.category as keyof typeof OFFER_CATEGORY_LABELS] ?? '',
      ]),
    [offers, queryWords],
  )

  const total =
    toolResults.length +
    devToolResults.length +
    courseResults.length +
    repoResults.length +
    offerResults.length

  const showing =
    tab === 'tool'
      ? toolResults.length
      : tab === 'devtool'
        ? devToolResults.length
        : tab === 'course'
          ? courseResults.length
          : tab === 'repo'
            ? repoResults.length
            : tab === 'offer'
              ? offerResults.length
              : total

  return (
    <div className="container-page py-8">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-heading text-3xl font-bold sm:text-4xl">Search</h1>
        <p className="mx-auto mt-2 text-center text-sm text-muted-foreground">
          Find AI tools, dev tools, courses, and repos across the platform.
        </p>
      </div>

      <div className="mx-auto mt-8 max-w-xl">
        <div className="relative">
          <FacetedGlyph kind="search" className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="site-search" className="sr-only">Search tools, courses and repos</label>
          <input
            id="site-search"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setVisibleCount(MAX_RESULTS_PER_SECTION) }}
            placeholder="Search anything - 'HTML', 'React', 'SEO'…"
            className="w-full rounded-xl border border-input bg-card py-3 pl-12 pr-10 text-base font-normal text-foreground shadow-sm outline-none transition-colors placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            autoFocus
            autoComplete="off"
            maxLength={120}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim()) {
                router.push(`/search?q=${encodeURIComponent(query.trim())}`)
              }
            }}
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear"
            >
              <FacetedGlyph kind="close" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto mt-4 flex max-w-xl items-center justify-center gap-1 rounded-md border border-border bg-card p-0.5" role="tablist" aria-label="Search categories">
        {TABS.map(({ value, label }) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            onClick={() => { setTab(value); setVisibleCount(MAX_RESULTS_PER_SECTION) }}
            className={cn(
              'rounded-sm px-3 py-1.5 text-sm font-medium transition-colors',
              tab === value
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-muted-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mx-auto mt-8 max-w-4xl">
        {!q && (
          <div className="py-16 text-center text-sm text-muted-foreground">
            Type something to search.
          </div>
        )}

        {q && total === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <FacetedArt kind="search" size={80} className="mb-3 h-20 w-20" />
            {!hydrated ? (
              <p className="text-sm text-muted-foreground">Loading library…</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  No results for &ldquo;{query}&rdquo;.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Try a different query or browse the categories.
                </p>
              </>
            )}
          </div>
        )}

        {q && total > 0 && (
          <>
            <p className="mb-6 text-sm text-muted-foreground">
              {showing} result{showing !== 1 ? 's' : ''} for &ldquo;{query}&rdquo;
            </p>

            {(tab === 'all' || tab === 'tool') && toolResults.length > 0 && (
              <section className="mb-10" aria-live="polite">
                <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tools ({toolResults.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {toolResults.slice(0, visibleCount).map((t) => (
                    <ToolCard key={t.id} tool={t} />
                  ))}
                </div>
                {toolResults.length > visibleCount && (
                  <button onClick={() => setVisibleCount((c) => c + MAX_RESULTS_PER_SECTION)} className="btn-ghost mt-4 w-full py-2 text-sm">
                    Show more tools ({toolResults.length - visibleCount} remaining)
                  </button>
                )}
              </section>
            )}

            {(tab === 'all' || tab === 'devtool') && devToolResults.length > 0 && (
              <section className="mb-10">
                <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Dev Tools ({devToolResults.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {devToolResults.slice(0, visibleCount).map((d) => (
                    <DevToolCard key={d.id} devtool={d} />
                  ))}
                </div>
                {devToolResults.length > visibleCount && (
                  <button onClick={() => setVisibleCount((c) => c + MAX_RESULTS_PER_SECTION)} className="btn-ghost mt-4 w-full py-2 text-sm">
                    Show more ({devToolResults.length - visibleCount} remaining)
                  </button>
                )}
              </section>
            )}

            {(tab === 'all' || tab === 'course') && courseResults.length > 0 && (
              <section className="mb-10">
                <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Courses ({courseResults.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {courseResults.slice(0, visibleCount).map((c) => (
                    <CourseCard key={c.id} course={c} />
                  ))}
                </div>
                {courseResults.length > visibleCount && (
                  <button onClick={() => setVisibleCount((c) => c + MAX_RESULTS_PER_SECTION)} className="btn-ghost mt-4 w-full py-2 text-sm">
                    Show more ({courseResults.length - visibleCount} remaining)
                  </button>
                )}
              </section>
            )}

            {(tab === 'all' || tab === 'repo') && repoResults.length > 0 && (
              <section className="mb-10">
                <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Repos ({repoResults.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {repoResults.slice(0, visibleCount).map((r) => (
                    <RepoCard key={r.id} repo={r} />
                  ))}
                </div>
                {repoResults.length > visibleCount && (
                  <button onClick={() => setVisibleCount((c) => c + MAX_RESULTS_PER_SECTION)} className="btn-ghost mt-4 w-full py-2 text-sm">
                    Show more ({repoResults.length - visibleCount} remaining)
                  </button>
                )}
              </section>
            )}

            {(tab === 'all' || tab === 'offer') && offerResults.length > 0 && (
              <section className="mb-10">
                <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Offers ({offerResults.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {offerResults.slice(0, visibleCount).map((o) => (
                    <OfferCard key={o.id} offer={o} />
                  ))}
                </div>
                {offerResults.length > visibleCount && (
                  <button onClick={() => setVisibleCount((c) => c + MAX_RESULTS_PER_SECTION)} className="btn-ghost mt-4 w-full py-2 text-sm">
                    Show more ({offerResults.length - visibleCount} remaining)
                  </button>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
