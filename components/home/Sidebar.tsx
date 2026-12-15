'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useApp } from '@/lib/store'
import { TOOL_CATEGORY_LABELS, type Tool } from '@/types'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export function Sidebar({
  initialTools = [],
  initialCategoryCounts,
}: {
  initialTools?: Tool[]
  initialCategoryCounts?: Record<string, number>
}) {
  const { tools } = useApp()

  const allCategories = useMemo(() => {
    const raw =
      tools.length === 0 && initialCategoryCounts
        ? Object.entries(TOOL_CATEGORY_LABELS).map(([key, label]) => ({
            key,
            label,
            type: 'tools' as const,
            count: initialCategoryCounts[key] ?? 0,
          }))
        : (() => {
            const counts = new Map<string, number>()
            for (const t of tools) counts.set(t.category, (counts.get(t.category) ?? 0) + 1)
            return Object.entries(TOOL_CATEGORY_LABELS).map(([key, label]) => ({
              key,
              label,
              type: 'tools' as const,
              count: counts.get(key) ?? 0,
            }))
          })()
    // Hide empty categories (e.g. count === 0) so users never land on an empty filter.
    return raw.filter((cat) => cat.count > 0)
  }, [tools, initialCategoryCounts])

  // Distinct from "Today's top tools" (which shows the top 6 by upvotes) so the
  // sidebar always highlights fresh/rising picks instead of repeating the same 5 cards.
  const trendingTools = useMemo(() => {
    const src = tools.length ? tools : initialTools
    const byUpvotes = [...src].sort((a, b) => b.upvotes - a.upvotes)
    const topSixIds = new Set(byUpvotes.slice(0, 6).map((t) => t.id))
    const remaining = byUpvotes.filter((t) => !topSixIds.has(t.id))
    const pool = remaining.length >= 5 ? remaining : byUpvotes
    return [...pool]
      .sort((a, b) => {
        const scoreA = (a.featured ? 150 : 0) + a.bookmarks * 1.2 + a.upvotes * 0.6
        const scoreB = (b.featured ? 150 : 0) + b.bookmarks * 1.2 + b.upvotes * 0.6
        return scoreB - scoreA
      })
      .slice(0, 5)
  }, [tools, initialTools])

  return (
    <aside className="flex flex-1 flex-col justify-between gap-6">
      {/* Categories */}
      <div className="liquid-glass-sidebar rounded-3xl p-5">
        <h3 className="mb-3.5 flex items-center gap-2 font-heading text-sm font-bold text-foreground">
          <span className="liquid-glass-badge inline-flex h-6 w-6 items-center justify-center rounded-lg border-brand-orange/35 bg-brand-orange/15 text-brand-orange">
            <FacetedGlyph kind="wrench" className="h-3.5 w-3.5" />
          </span>
          Categories
        </h3>
        <div className="space-y-0.5">
          {allCategories.map((cat) => (
            <Link
              key={cat.key}
              href={`/tools?category=${cat.key}`}
              className="group flex items-center justify-between rounded-xl px-3 py-1.5 text-sm text-muted-foreground transition-all hover:bg-white/60 hover:text-foreground dark:hover:bg-white/10"
            >
              <span className="font-medium">{cat.label}</span>
              <div className="flex items-center gap-1.5">
                <span className="liquid-glass-chip rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors group-hover:border-brand-orange/40 group-hover:text-brand-orange">
                  {cat.count}
                </span>
                <FacetedGlyph kind="external" className="h-3 w-3 text-brand-orange opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Trending */}
      <div className="liquid-glass-sidebar rounded-3xl p-5">
        <h3 className="mb-4 flex items-center gap-2 font-heading text-sm font-bold text-foreground">
          <span className="liquid-glass-badge inline-flex h-6 w-6 items-center justify-center rounded-lg border-brand-orange/35 bg-brand-orange/15 text-brand-orange">
            <FacetedGlyph kind="trending" className="h-3.5 w-3.5" />
          </span>
          Trending Tools
        </h3>
        <div className="space-y-2">
          {trendingTools.map((tool, i) => (
            <Link
              key={tool.id}
              href={`/tools/${tool.category}/${tool.slug}`}
              className="group flex items-center gap-3 rounded-xl p-2 transition-all hover:bg-white/60 dark:hover:bg-white/10"
            >
              <span className="liquid-glass-badge flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-brand-orange/35 bg-brand-orange/15 text-xs font-bold text-brand-orange">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground transition-colors group-hover:text-brand-orange">{tool.name}</p>
                <p className="truncate text-xs text-muted-foreground">{tool.tagline}</p>
              </div>
              <div className="liquid-glass-chip flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                <FacetedGlyph kind="flame" className="h-3 w-3 text-brand-orange" />
                {tool.upvotes}
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Quick Links */}
      <div className="liquid-glass-sidebar rounded-3xl p-5">
        <h3 className="mb-4 flex items-center gap-2 font-heading text-sm font-bold text-foreground">
          <span className="liquid-glass-badge inline-flex h-6 w-6 items-center justify-center rounded-lg border-brand-orange/35 bg-brand-orange/15 text-brand-orange">
            <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
          </span>
          Quick Links
        </h3>
        <div className="space-y-2.5">
          <Link
            href="/kits"
            className="liquid-glass-btn-accent group/kits flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold active:scale-[0.98]"
          >
            <FacetedGlyph kind="grid" className="h-4 w-4 group-hover/kits:hidden" />
            <FacetedGlyph kind="grid" onAccent className="hidden h-4 w-4 group-hover/kits:block" />
            Explore Free Kits
          </Link>
          <Link
            href="/submit"
            className="liquid-glass-btn-accent group/submit flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-semibold active:scale-[0.98]"
          >
            <FacetedGlyph kind="star" className="h-4 w-4 group-hover/submit:hidden" />
            <FacetedGlyph kind="star" onAccent className="hidden h-4 w-4 group-hover/submit:block" />
            Submit a Tool
          </Link>
        </div>
      </div>
    </aside>
  )
}

