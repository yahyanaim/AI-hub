'use client'

import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import Link from 'next/link'
import { useApp } from '@/lib/store'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge, Tag, HighRecommendedBadge } from '@/components/ui/Badges'
import { StarRating } from '@/components/ui/StarRating'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { formatNumber, ratingFor } from '@/lib/utils'
import type { Repo } from '@/types'

export function RepoDetailModal() {
  const { detailModalRepoId, closeDetailModalForRepo, repos, getUser, currentUser, deleteRepo } = useApp()
  const router = useRouter()
  const repo = repos.find((r) => r.id === detailModalRepoId) ?? null

  useEffect(() => {
    if (!detailModalRepoId) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetailModalForRepo()
    }
    window.addEventListener('keydown', onEsc)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onEsc)
      document.body.style.overflow = ''
    }
  }, [detailModalRepoId, closeDetailModalForRepo])

  return (
    <AnimatePresence>
      {repo && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${repo.name} details`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={closeDetailModalForRepo}
          />

          <motion.div
            className="liquid-glass-modal relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              onClick={closeDetailModalForRepo}
              className="liquid-glass-control absolute right-3.5 top-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground"
              aria-label="Close"
            >
              <FacetedGlyph kind="close" className="h-4 w-4" />
            </button>

            <div className="flex items-start gap-4 px-6 pb-0 pt-6">
              <div className="liquid-glass-chip shrink-0 rounded-2xl p-1.5">
                <Logo src={repo.logoUrl} name={repo.name} size={48} />
              </div>
              <div className="min-w-0 flex-1 pr-6">
                <h2 className="text-lg font-semibold text-foreground">
                  {repo.name}
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {repo.tagline}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {(() => {
                const submitter = getUser(repo.submittedBy)
                return submitter ? (
                  <div className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={18} />
                    <span>by</span>
                    <Link
                      href={`/profile/${submitter.username}`}
                      onClick={closeDetailModalForRepo}
                      className="font-medium text-foreground hover:text-brand-orange"
                    >
                      @{submitter.username}
                    </Link>
                  </div>
                ) : null
              })()}

              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                <CategoryBadge kind="repo" category={repo.category} />
                <PricingBadge pricing={repo.pricing} />
                {repo.tags.includes('high-recommended') && <HighRecommendedBadge />}
                {repo.tags.filter((tag) => tag !== 'high-recommended').slice(0, 4).map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
              </div>

              <div className="liquid-glass-card rounded-2xl p-4">
                <p className="text-sm leading-relaxed text-foreground/90">
                  {stripMarkdown(repo.description)}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <FacetedGlyph kind="star" className="h-3.5 w-3.5" />
                  {ratingFor(repo.upvotes, repo.bookmarks).toFixed(1)}
                </span>
                <span>{formatNumber(repo.upvotes)} upvotes</span>
                <span>Since {new Date(repo.createdAt).getFullYear()}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/55 px-6 py-4 dark:border-white/10">
              <div className="flex items-center gap-2">
                <UpvoteButton itemType="repo" itemId={repo.id} count={repo.upvotes} variant="detail" />
                <BookmarkButton itemType="repo" itemId={repo.id} variant="detail" />
                {currentUser?.id === repo.submittedBy && (
                  <button
                    onClick={() => {
                      if (window.confirm(`Delete "${repo.name}"?`)) {
                        deleteRepo(repo.id)
                        closeDetailModalForRepo()
                        router.push('/edittools')
                      }
                    }}
                    className="btn-secondary text-red-500 hover:border-red-500/30 hover:bg-red-500/10"
                    aria-label="Delete repo"
                  >
                    <FacetedGlyph kind="trash" className="h-4 w-4" />
                  </button>
                )}
              </div>
              <a
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary rounded-full px-5 py-2 text-sm"
              >
                Visit
                <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function RepoDetail({ slug, initial }: { slug: string; initial?: Repo }) {
  const { repos, getUser, currentUser, deleteRepo } = useApp()
  const router = useRouter()
  const repo = repos.find((r) => r.slug === slug) ?? initial

  if (!repo) return null

  const submitter = getUser(repo.submittedBy)

  return (
    <div className="container-page py-8">
      <Link
        href="/edittools"
        className="liquid-glass-btn mb-6 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-foreground transition-all hover:text-brand-orange"
      >
        <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
        All editing tools
      </Link>

      <div className="liquid-glass-sidebar rounded-3xl p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <div className="liquid-glass-chip shrink-0 self-start rounded-2xl p-2">
            <Logo src={repo.logoUrl} name={repo.name} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground">
              {repo.name}
            </h1>
            <p className="mt-2 w-full text-base leading-relaxed text-muted-foreground">
              {repo.tagline}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CategoryBadge kind="repo" category={repo.category} />
              <PricingBadge pricing={repo.pricing} />
              {repo.tags.includes('high-recommended') && <HighRecommendedBadge />}
              {repo.tags.filter((tag) => tag !== 'high-recommended').map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
            {submitter && (
              <Link
                href={`/profile/${submitter.username}`}
                className="mt-4 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={24} />
                Submitted by @{submitter.username}
              </Link>
            )}
          </div>
        </div>

        {/* Dedicated Liquid Glass Description Card */}
        <div className="liquid-glass-card mt-6 rounded-2xl p-5 md:p-6">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            About {repo.name}
          </h2>
          <p className="text-[15px] leading-7 text-foreground/90">
            {repo.description}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <UpvoteButton itemType="repo" itemId={repo.id} count={repo.upvotes} variant="detail" />
          <BookmarkButton itemType="repo" itemId={repo.id} variant="detail" />
          <a
            href={repo.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary rounded-full px-6 py-2.5"
          >
            Visit site
            <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
          </a>
          {currentUser?.id === repo.submittedBy && (
            <button
              onClick={() => {
                if (window.confirm(`Delete "${repo.name}"?`)) {
                  deleteRepo(repo.id)
                  router.push('/edittools')
                }
              }}
              className="btn-secondary rounded-full text-red-500 hover:border-red-500/30 hover:bg-red-500/10"
              aria-label="Delete repo"
            >
              <FacetedGlyph kind="trash" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function stripMarkdown(md: string): string {
  return md
    .replace(/^[-*]\s+/gm, '• ')
    .replace(/[#*`_>]/g, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
