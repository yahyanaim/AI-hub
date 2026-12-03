'use client'

import Link from 'next/link'
import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge } from '@/components/ui/Badges'
import { StarRating } from '@/components/ui/StarRating'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { useApp } from '@/lib/store'
import { cn, formatNumber, ratingFor } from '@/lib/utils'
import type { Tool } from '@/types'

export function ToolCard({
  tool,
  className,
  rank,
  verifiedBadge,
}: {
  tool: Tool
  className?: string
  rank?: number
  verifiedBadge?: boolean
}) {
  const { getUser, currentUser, deleteTool, openDetailModal } = useApp()
  const submitter = getUser(tool.submittedBy)
  const rating = ratingFor(tool.upvotes, tool.bookmarks)

  const [failedLogo, setFailedLogo] = useState<string | null>(null)
  const logoSrc = tool.logoUrl?.trim() ?? ''
  if (!logoSrc || logoSrc.includes('placeholder') || failedLogo === logoSrc) return null

  return (
    <article
      className={cn(
        'liquid-glass-card group relative flex h-full flex-col rounded-2xl p-5 focus-within:ring-2 focus-within:ring-brand-orange/40',
        className
      )}
    >
      <Link
        href={`/tools/${tool.category}/${tool.slug}`}
        onClick={(e) => {
          // Allow modifier/middle-click to open the real page; plain click opens the modal.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return
          e.preventDefault()
          openDetailModal(tool.id)
        }}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none"
        aria-label={`${tool.name} - open details`}
      />
      {/* ===== Header: icon with optional rank badge ===== */}
      <div className="relative mb-3 flex items-start gap-3.5">
        <div className="relative">
          <Logo src={tool.logoUrl} name={tool.name} size={56} onUnavailable={() => setFailedLogo(logoSrc)} />
          {verifiedBadge && (
            <span
              className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand-orange text-white ring-2 ring-card"
              title="Verified listing"
              aria-label={`${tool.name} is a verified listing`}
            >
              <FacetedGlyph kind="check-circle" onAccent className="h-3.5 w-3.5" />
            </span>
          )}
          {rank && (
            <span className="absolute -left-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand-orange to-orange-400 text-[11px] font-bold text-white shadow-md ring-2 ring-background">
              {rank}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-heading text-base font-bold text-foreground transition-colors group-hover:text-brand-orange">
              {tool.name}
            </h3>
            <FacetedGlyph kind="external" className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          {/* Star rating row */}
          <div className="mt-1 flex items-center gap-1.5">
            <StarRating value={rating} size={13} />
            <span className="text-xs font-medium text-muted-foreground">{rating.toFixed(1)}</span>
          </div>
        </div>
        {/* Actions, top-right */}
        <div className="relative z-20 -mr-1 -mt-1 flex items-center gap-0.5">
          {currentUser?.id === tool.submittedBy && (
            <button
              onClick={() => {
                if (window.confirm(`Delete "${tool.name}"?`)) deleteTool(tool.id)
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-all hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100 focus-visible:opacity-100"
              aria-label="Delete tool"
            >
              <FacetedGlyph kind="trash" className="h-3.5 w-3.5" />
            </button>
          )}
          <BookmarkButton itemType="tool" itemId={tool.id} />
        </div>
      </div>

      {/* ===== Description ===== */}
      <p className="mb-3 h-[2.85rem] overflow-hidden line-clamp-2 text-sm leading-relaxed text-muted-foreground">
        {tool.tagline}
      </p>

      {/* ===== Badges ===== */}
      <div className="mb-3 flex h-[26px] flex-nowrap items-center gap-1.5 overflow-hidden">
        <CategoryBadge kind="tool" category={tool.category} />
        <PricingBadge pricing={tool.pricing} />
      </div>

      {/* ===== Footer: submitter + likes ===== */}
      <div className="relative z-20 mt-auto flex items-center justify-between border-t border-border/50 pt-3">
        <div className="flex items-center gap-2">
          {submitter ? (
            <>
              <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={22} />
              <Link
                href={`/profile/${submitter.username}`}
                className="inline-flex min-h-[24px] items-center text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                @{submitter.username}
              </Link>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">Community</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-brand-orange/8 px-2.5 py-1">
          <FacetedGlyph kind="heart" className="h-3.5 w-3.5 text-brand-orange" />
          <span className="text-xs font-semibold text-brand-orange">
            {formatNumber(tool.upvotes)}
          </span>
        </div>
      </div>
    </article>
  )
}
