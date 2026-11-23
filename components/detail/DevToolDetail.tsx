'use client'

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { useState, useEffect } from 'react'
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
import { relativeTime, formatDate, formatNumber } from '@/lib/utils'
import type { DevTool } from '@/types'

export function DevToolDetail({ slug, initial }: { slug: string; initial?: DevTool }) {
  const { devTools, getUser, currentUser, deleteDevTool } = useApp()
  const router = useRouter()
  const [notFoundFlag, setNotFoundFlag] = useState(false)
  const live = devTools.find((d) => d.slug === slug)
  const [devtool, setDevTool] = useState<DevTool | undefined>(
    live ?? initial
  )

  useEffect(() => {
    const found = devTools.find((d) => d.slug === slug) ?? initial
    // Reset on every lookup: hydration merges local submissions after mount,
    // so a slug missing from seed-only state may resolve a render later.
    setNotFoundFlag(!found)
    setDevTool(found)
  }, [slug, devTools, initial])

  if (notFoundFlag && !devtool) {
    notFound()
  }
  if (!devtool) return null

  const submitter = getUser(devtool.submittedBy)

  const share = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    try {
      await navigator.share?.({ title: devtool.name, url })
    } catch {
      navigator.clipboard?.writeText(url)
    }
  }

  return (
    <div className="container-page py-8">
      <Link
        href="/dev-tools"
        className="liquid-glass-chip mb-6 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
      >
        <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
        All dev tools
      </Link>

      {/* Hero */}
      <div className="liquid-glass-sidebar rounded-3xl p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <div className="liquid-glass-chip shrink-0 self-start rounded-2xl p-2">
            <Logo src={devtool.logoUrl} name={devtool.name} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-3xl font-bold tracking-tight">
                {devtool.name}
              </h1>
              {devtool.featured && (
                <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/40 bg-brand-orange px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-md">
                  <FacetedGlyph onAccent kind="sparkles" className="h-3 w-3" />
                  Featured
                </span>
              )}
            </div>
            <p className="mt-2 w-full text-base leading-relaxed text-muted-foreground">
              {devtool.tagline}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CategoryBadge kind="tool" category={devtool.category} />
              <PricingBadge pricing={devtool.pricing} />
              {devtool.tags.map((t) => (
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
                Submitted by @{submitter.username} &middot; {relativeTime(devtool.createdAt)}
              </Link>
            )}
          </div>

          {/* Actions */}
          <div className="flex shrink-0 flex-wrap gap-2">
            <UpvoteButton
              itemType="devtool"
              itemId={devtool.id}
              count={devtool.upvotes}
              variant="detail"
            />
            <BookmarkButton
              itemType="devtool"
              itemId={devtool.id}
              variant="detail"
            />
            <a
              href={devtool.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary rounded-full"
            >
              <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
              Visit
            </a>
            <button onClick={share} className="btn-secondary rounded-full" aria-label="Share">
              <FacetedGlyph kind="share" className="h-4 w-4" />
            </button>
            {currentUser?.id === devtool.submittedBy && (
              <button
                onClick={() => {
                  if (window.confirm(`Delete "${devtool.name}"?`)) {
                    deleteDevTool(devtool.id)
                    router.push('/dev-tools')
                  }
                }}
                className="btn-secondary rounded-full text-red-500 hover:border-red-500/30 hover:bg-red-500/10"
                aria-label="Delete dev tool"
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
            <Markdown>{devtool.description}</Markdown>
          </div>

          {/* Meta stats in mobile-friendly layout */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:hidden">
            <MetaStat label="Upvotes" value={formatNumber(devtool.upvotes)} />
            <MetaStat label="Bookmarks" value={formatNumber(devtool.bookmarks)} />
            <MetaStat label="Added" value={formatDate(devtool.createdAt)} />
            <MetaStat label="Updated" value={relativeTime(devtool.updatedAt)} />
          </div>

          {/* Discussion */}
          <div className="mt-8">
            <CommentThread itemId={devtool.id} />
          </div>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="liquid-glass-sidebar rounded-2xl p-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stats
            </h3>
            <div className="space-y-3">
              <SidebarStat label="Upvotes" value={formatNumber(devtool.upvotes)} />
              <SidebarStat label="Bookmarks" value={formatNumber(devtool.bookmarks)} />
              <SidebarStat label="Added" value={formatDate(devtool.createdAt)} />
              <SidebarStat label="Updated" value={relativeTime(devtool.updatedAt)} />
            </div>
          </div>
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
