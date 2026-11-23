'use client'

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge, Tag } from '@/components/ui/Badges'
import { Markdown } from '@/components/ui/Markdown'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { CommentThread } from '@/components/detail/CommentThread'
import { SectionHeading } from '@/components/ui/SectionHeading'

import { RepoCard } from '@/components/cards/RepoCard'
import { ToolCard } from '@/components/cards/ToolCard'
import { relativeTime, formatDate, formatNumber } from '@/lib/utils'
import { use, useState, useEffect } from 'react'
import type { Tool } from '@/types'

export function ToolDetail({
  slug,
  initial,
  relatedTools = [],
}: {
  slug: string
  initial?: Tool
  relatedTools?: Tool[]
}) {
  const { tools, repos, getItemBySlug, getUser, currentUser, deleteTool } = useApp()
  const router = useRouter()
  const [notFoundFlag, setNotFoundFlag] = useState(false)
  // Prefer live store data (votes/bookmarks), fall back to SSR seed snapshot
  // so crawlers and first paint see content before hydration merges.
  const live = tools.find((t) => t.slug === slug)
  const [tool, setTool] = useState(live ?? initial)

  useEffect(() => {
    const found = tools.find((t) => t.slug === slug) ?? initial
    // Reset on every lookup: hydration merges local submissions after mount,
    // so a slug missing from seed-only state may resolve a render later.
    setNotFoundFlag(!found)
    setTool(found)
  }, [slug, tools, initial])

  if (notFoundFlag && !tool) {
    notFound()
  }
  if (!tool) return null

  const submitter = getUser(tool.submittedBy)
  const relatedRepos = (tool.relatedRepos ?? [])
    .map((id) => repos.find((r) => r.id === id))
    .filter(Boolean)

  const share = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    try {
      await navigator.share?.({ title: tool.name, url })
    } catch {
      navigator.clipboard?.writeText(url)
    }
  }

  return (
    <div className="container-page py-8">
      <Link
        href="/tools"
        className="liquid-glass-chip mb-6 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
      >
        <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
        All tools
      </Link>

      {/* Hero */}
      <div className="liquid-glass-sidebar rounded-3xl p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <div className="liquid-glass-chip shrink-0 self-start rounded-2xl p-2">
            <Logo src={tool.logoUrl} name={tool.name} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-3xl font-bold tracking-tight">
                {tool.name}
              </h1>
              {tool.featured && (
                <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/40 bg-brand-orange px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-md">
                  <FacetedGlyph onAccent kind="sparkles" className="h-3 w-3" />
                  Featured
                </span>
              )}
            </div>
            <p className="mt-2 w-full text-base leading-relaxed text-muted-foreground">
              {tool.tagline}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CategoryBadge kind="tool" category={tool.category} />
              <PricingBadge pricing={tool.pricing} />
              {tool.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>

            {submitter && (
              <Link
                href={`/profile/${submitter.username}`}
                className="mt-4 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <Avatar
                  name={submitter.displayName}
                  src={submitter.avatarUrl}
                  size={24}
                />
                Submitted by @{submitter.username} · {relativeTime(tool.createdAt)}
              </Link>
            )}
          </div>

          {/* Actions */}
          <div className="flex shrink-0 flex-wrap gap-2">
            <UpvoteButton
              itemType="tool"
              itemId={tool.id}
              count={tool.upvotes}
              variant="detail"
            />
            <BookmarkButton
              itemType="tool"
              itemId={tool.id}
              variant="detail"
            />
            {tool.category === 'ai-skills' ? (
              <a
                href={`/skills/${tool.slug}.md`}
                download={`${tool.slug}.md`}
                className="btn-primary rounded-full"
                aria-label="Download skill as markdown file"
              >
                <FacetedGlyph onAccent kind="download" className="h-4 w-4" />
                Download .md
              </a>
            ) : (
              <a
                href={tool.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary rounded-full"
              >
                <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
                Visit
              </a>
            )}
            <button onClick={share} className="btn-secondary rounded-full" aria-label="Share">
              <FacetedGlyph kind="share" className="h-4 w-4" />
            </button>
            {currentUser?.id === tool.submittedBy && (
              <button
                onClick={() => {
                  if (window.confirm(`Delete "${tool.name}"?`)) {
                    deleteTool(tool.id)
                    router.push('/tools')
                  }
                }}
                className="btn-secondary rounded-full text-red-500 hover:border-red-500/30 hover:bg-red-500/10"
                aria-label="Delete tool"
              >
                <FacetedGlyph kind="trash" className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="liquid-glass-sidebar rounded-3xl p-6 md:p-7">
            <h2 className="mb-3 font-heading text-lg font-bold text-foreground">Overview</h2>
            <Markdown>{tool.description}</Markdown>
          </div>

          {/* Meta sidebar on mobile */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:hidden">
            <MetaStat label="Upvotes" value={formatNumber(tool.upvotes)} />
            <MetaStat label="Bookmarks" value={formatNumber(tool.bookmarks)} />
            <MetaStat label="Added" value={formatDate(tool.createdAt)} />
            <MetaStat label="Updated" value={relativeTime(tool.updatedAt)} />
          </div>

          {/* Discussion */}
          <div className="mt-8">
            <CommentThread itemId={tool.id} />
          </div>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="liquid-glass-sidebar rounded-2xl p-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stats
            </h3>
            <div className="space-y-3">
              <SidebarStat label="Upvotes" value={formatNumber(tool.upvotes)} />
              <SidebarStat label="Bookmarks" value={formatNumber(tool.bookmarks)} />
              <SidebarStat label="Added" value={formatDate(tool.createdAt)} />
              <SidebarStat label="Updated" value={relativeTime(tool.updatedAt)} />
            </div>
          </div>

          {relatedRepos.length > 0 && (
            <div>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Related repos
              </h3>
              <div className="space-y-3">
                {relatedRepos.map((r) => r && <RepoCard key={r.id} repo={r} />)}
              </div>
            </div>
          )}

          {relatedTools.length > 0 && (
            <div>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Related tools
              </h3>
              <div className="space-y-3">
                {relatedTools.map((t) => (
                  <ToolCard key={t.id} tool={t} />
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

function MetaStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="liquid-glass-card rounded-2xl p-3.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 font-heading text-sm font-semibold text-foreground">
        {value}
      </div>
    </div>
  )
}

function SidebarStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  )
}
