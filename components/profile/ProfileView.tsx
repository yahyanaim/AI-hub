'use client'

import { notFound, useParams } from 'next/navigation'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Github } from 'lucide-react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { Avatar } from '@/components/ui/Avatar'
import { ToolCard } from '@/components/cards/ToolCard'
import { DevToolCard } from '@/components/cards/DevToolCard'
import { RepoCard } from '@/components/cards/RepoCard'
import { OfferCard } from '@/components/cards/OfferCard'
import { CourseCard } from '@/components/cards/CourseCard'
import { cn, formatNumber, formatDate } from '@/lib/utils'

type Tab = 'submitted' | 'upvoted' | 'bookmarked'

function hashStr(s: string): number {
  let hash = 0
  for (let i = 0; i < s.length; i++) {
    hash = s.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash)
}

const HEAT_LEVELS = [
  'linear-gradient(145deg, rgba(255,255,255,0.68), rgba(255,255,255,0.28))',
  'linear-gradient(145deg, rgba(255,148,72,0.42), rgba(255,107,0,0.22))',
  'linear-gradient(145deg, rgba(255,134,42,0.62), rgba(255,107,0,0.42))',
  'linear-gradient(145deg, rgba(255,124,28,0.82), rgba(245,98,0,0.66))',
  'linear-gradient(145deg, rgba(255,138,48,0.96), rgba(255,107,0,0.92))',
]

const SVG_HEAT_STOPS: Array<{ top: string; bottom: string; stroke: string }> = [
  { top: 'rgba(255,255,255,0.62)', bottom: 'rgba(148,163,184,0.16)', stroke: 'rgba(255,255,255,0.65)' },
  { top: 'rgba(255,156,82,0.46)', bottom: 'rgba(255,107,0,0.22)', stroke: 'rgba(255,255,255,0.7)' },
  { top: 'rgba(255,142,56,0.66)', bottom: 'rgba(255,107,0,0.42)', stroke: 'rgba(255,255,255,0.72)' },
  { top: 'rgba(255,130,36,0.84)', bottom: 'rgba(240,94,0,0.68)', stroke: 'rgba(255,255,255,0.68)' },
  { top: 'rgba(255,148,62,0.98)', bottom: 'rgba(255,107,0,0.92)', stroke: 'rgba(255,255,255,0.75)' },
]

/** GitHub-style contribution heatmap rendered as a Liquid Glass profile banner.
 *  The glossy glass dot grid always spans the full banner width, newest week on the right. */
function ContributionBanner({
  username,
  contributions,
}: {
  username: string
  contributions: number
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [bannerW, setBannerW] = useState(1200)
  const [bannerH, setBannerH] = useState(160)
  const cell = 12
  const gap = 3.5
  const step = cell + gap

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const update = () => {
      setBannerW(el.offsetWidth)
      setBannerH(el.offsetHeight)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const weeks = Math.max(8, Math.floor(bannerW / step))
  // Full-depth grid from the top, with a small breathing gap above so the
  // dots don't butt against the banner's edge.
  const rows = Math.max(4, Math.floor((bannerH - 12) / step))
  const width = weeks * step
  const height = rows * step
  const density = contributions === 0 ? 0 : Math.min(56, 10 + contributions * 3)

  const cells: Array<{ x: number; y: number; level: number }> = []
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < rows; d++) {
      // Unsigned conversion: the raw hash can exceed int32 and bitwise ops
      // would flip it negative, producing negative array indices.
      const h = hashStr(`${username}:${w}:${d}`) >>> 0
      const level = h % 100 < density ? 1 + ((h >>> 3) % 4) : 0
      cells.push({ x: w * step, y: d * step, level })
    }
  }

  return (
    <div
      ref={rowRef}
      className="relative h-36 overflow-hidden border-b border-white/55 bg-gradient-to-br from-orange-400/15 via-white/30 to-sky-400/15 dark:border-white/10 dark:from-orange-500/15 dark:via-slate-900/35 dark:to-sky-500/15 md:h-44"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute right-0 top-1.5 drop-shadow-[0_2px_4px_rgba(15,23,42,0.08)]"
        aria-hidden
      >
        <defs>
          {SVG_HEAT_STOPS.map((s, idx) => (
            <linearGradient key={idx} id={`glass-dot-${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.top} />
              <stop offset="100%" stopColor={s.bottom} />
            </linearGradient>
          ))}
        </defs>
        {cells.map((c, i) => (
          <g key={i}>
            <rect
              x={c.x + 0.5}
              y={c.y + 0.5}
              width={cell - 1}
              height={cell - 1}
              rx={3.5}
              fill={`url(#glass-dot-${c.level})`}
              stroke={SVG_HEAT_STOPS[c.level]!.stroke}
              strokeWidth={0.85}
            />
            <rect
              x={c.x + 2}
              y={c.y + 1.5}
              width={cell - 4}
              height={2.2}
              rx={1.1}
              fill="rgba(255,255,255,0.52)"
            />
          </g>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/75 via-white/30 to-transparent dark:from-slate-950/75 dark:via-slate-950/30 dark:to-transparent" />
      <div className="liquid-glass-chip absolute left-5 top-4 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-foreground">
        <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5 text-brand-orange" />
        {formatNumber(contributions)} contributions
      </div>
      <div className="liquid-glass-chip absolute bottom-3 right-5 flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-medium text-foreground/80">
        Less
        {HEAT_LEVELS.map((bg, i) => (
          <span
            key={i}
            className="inline-block size-3 rounded-[4px] border border-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-white/25"
            style={{ background: bg }}
          />
        ))}
        More
      </div>
    </div>
  )
}

export function ProfileView({ username }: { username: string }) {
  const {
    getUserByUsername,
    tools,
    devTools,
    repos,
    courses,
    offers,
    currentUser,
  } = useApp()

  const [tab, setTab] = useState<Tab>('submitted')
  const [accountEmail, setAccountEmail] = useState<string | null>(null)
  const [emailLoaded, setEmailLoaded] = useState(false)
  const [editingEmail, setEditingEmail] = useState(false)
  const [emailInput, setEmailInput] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)
  const [emailFeedback, setEmailFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const user = getUserByUsername(username)
  const isOwnAccount = Boolean(user && currentUser?.id === user.id)

  useEffect(() => {
    if (!isOwnAccount) return
    let active = true
    fetch('/api/auth/email', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { email?: string | null } | null) => {
        if (!active) return
        const found = typeof d?.email === 'string' && d.email.trim() ? d.email.trim() : null
        setAccountEmail(found)
        setEmailInput(found ?? '')
        setEmailLoaded(true)
      })
      .catch(() => {
        if (active) setEmailLoaded(true)
      })
    return () => {
      active = false
    }
  }, [isOwnAccount])

  useEffect(() => {
    if (!editingEmail) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingEmail(false)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [editingEmail])

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = emailInput.trim()
    if (!trimmed) {
      setEmailFeedback({ type: 'err', text: 'Please enter a valid email address.' })
      return
    }
    setSavingEmail(true)
    setEmailFeedback(null)
    try {
      const res = await fetch('/api/auth/email', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      })
      const json = (await res.json().catch(() => ({}))) as { email?: string; error?: string }
      if (!res.ok || !json.email) {
        setEmailFeedback({ type: 'err', text: json.error || 'Could not save email.' })
        return
      }
      setAccountEmail(json.email)
      setEmailInput(json.email)
      setEditingEmail(false)
      setEmailFeedback({ type: 'ok', text: 'Email saved for voucher notifications.' })
      setTimeout(() => setEmailFeedback(null), 3500)
    } catch {
      setEmailFeedback({ type: 'err', text: 'Network error. Please try again.' })
    } finally {
      setSavingEmail(false)
    }
  }

  if (!user) {
    return (
      <div className="container-page flex flex-col items-center justify-center py-20 text-center">
        <h2 className="font-heading text-2xl font-bold">User not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          @{username} doesn&apos;t exist yet.
        </p>
        <Link href="/" className="btn-primary mt-6">
          Back home
        </Link>
      </div>
    )
  }

  const submittedTools = tools.filter((t) => t.submittedBy === user.id)
  const submittedDevTools = devTools.filter((d) => d.submittedBy === user.id)
  const submittedRepos = repos.filter((r) => r.submittedBy === user.id)

  const upvotedTools = tools.filter((t) => user.upvotedItems.includes(t.id))
  const upvotedDevTools = devTools.filter((d) => user.upvotedItems.includes(d.id))
  const upvotedRepos = repos.filter((r) => user.upvotedItems.includes(r.id))

  const bookmarkedTools = tools.filter((t) => user.bookmarkedItems.includes(t.id))
  const bookmarkedDevTools = devTools.filter((d) => user.bookmarkedItems.includes(d.id))
  const bookmarkedRepos = repos.filter((r) => user.bookmarkedItems.includes(r.id))
  const bookmarkedCourses = courses.filter((c) => user.bookmarkedItems.includes(c.id))
  const bookmarkedOffers = offers.filter((o) => user.bookmarkedItems.includes(o.id))

  const totalSubmitted =
    user.submittedTools.length +
    user.submittedDevTools.length +
    user.submittedRepos.length
  const totalContributions = totalSubmitted + user.upvotedItems.length + user.bookmarkedItems.length

  const isOwn = currentUser?.id === user.id

  const tabs = [
    { value: 'submitted' as Tab, label: 'Submitted', count: totalSubmitted },
    { value: 'upvoted' as Tab, label: 'Upvoted', count: user.upvotedItems.length },
    ...(isOwn
      ? [{ value: 'bookmarked' as Tab, label: 'Bookmarked', count: user.bookmarkedItems.length }]
      : []),
  ]

  return (
    <div className="container-page py-8">
      <div className="liquid-glass-sidebar overflow-hidden rounded-3xl">
        {/* Banner: GitHub-style Liquid Glass contribution heatmap */}
        <ContributionBanner username={user.username} contributions={totalContributions} />

        {/* Twitter-style header: overlapping avatar + top-right Account Settings */}
        <div className="px-5 pb-4 md:px-7">
          <div className="relative -mt-10 mb-3 flex items-end justify-between gap-3 sm:-mt-12">
            <Avatar
              name={user.displayName}
              src={user.avatarUrl}
              size={88}
              className="rounded-full shadow-lg ring-4 ring-white/85 dark:ring-slate-900/80"
            />
            {isOwn && emailLoaded && (
              <button
                type="button"
                onClick={() => {
                  setEmailInput(accountEmail ?? '')
                  setEmailFeedback(null)
                  setEditingEmail(true)
                }}
                className="liquid-glass-btn relative inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs font-semibold"
              >
                <FacetedGlyph kind="settings" className="h-3.5 w-3.5" />
                <span>{accountEmail ? 'Account Settings' : 'Add Email'}</span>
                {!accountEmail && (
                  <span
                    aria-label="Email required"
                    className="h-2 w-2 rounded-full bg-brand-orange ring-2 ring-background"
                  />
                )}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <h1 className="font-heading text-2xl font-bold leading-tight">{user.displayName}</h1>
            {/* Legacy members signed up before the counter existed have no
                signupNumber, they are early members by definition. */}
            {(user.signupNumber == null || user.signupNumber <= 1000) && (
              <span
                title={user.signupNumber ? `Verified, member #${user.signupNumber}` : 'Verified, early member'}
                className="inline-flex"
              >
                <FacetedGlyph kind="check-circle" className="h-5 w-5" />
              </span>
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            @{user.username}
            {user.signupNumber != null && (
              <span
                title={`Member number ${user.signupNumber}`}
                aria-label={`Member number ${user.signupNumber}`}
                className="font-heading text-xs font-bold text-brand-orange"
              >
                #{user.signupNumber}
              </span>
            )}
          </p>

          {isOwn && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {emailLoaded && !accountEmail ? (
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput('')
                    setEmailFeedback({
                      type: 'err',
                      text: 'Add your email address first to unlock My Mentoring Programs.',
                    })
                    setEditingEmail(true)
                  }}
                  className="liquid-glass-badge group inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/12 px-3 py-1 text-xs font-semibold text-orange-700 transition-all hover:border-brand-orange/60 hover:bg-brand-orange/20 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange"
                >
                  <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
                  My Mentoring Programs
                  <FacetedGlyph kind="lock" className="h-3 w-3 opacity-80" />
                </button>
              ) : (
                <Link
                  href="/my-mentoring"
                  className="liquid-glass-badge group inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/12 px-3 py-1 text-xs font-semibold text-orange-700 transition-all hover:border-brand-orange/60 hover:bg-brand-orange/20 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange"
                >
                  <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
                  My Mentoring Programs
                  <FacetedGlyph kind="chevron-right" className="h-3 w-3 opacity-75 transition-transform group-hover:translate-x-0.5" />
                </Link>
              )}
            </div>
          )}

          {isOwn && !editingEmail && emailFeedback && (
            <p
              className={cn(
                'mt-1.5 text-left text-xs font-medium',
                emailFeedback.type === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {emailFeedback.text}
            </p>
          )}

          {/* Pro Account & Voucher Email Settings Modal */}
          {isOwn && editingEmail && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Account Settings"
              className="fixed inset-0 z-50 flex items-center justify-center px-4"
            >
              <div
                className="absolute inset-0 bg-black/55 backdrop-blur-sm animate-fade-in"
                onClick={() => setEditingEmail(false)}
              />
              <div className="liquid-glass-modal relative w-full max-w-md overflow-hidden rounded-3xl animate-slide-up">
                {/* Modal Navy Accent Header */}
                <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 bg-brand-navy px-6 py-5 text-white">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-orange/20 ring-1 ring-brand-orange/40">
                      <FacetedGlyph kind="mail" onAccent className="h-5 w-5" />
                    </span>
                    <div>
                      <h2 className="font-heading text-base font-bold text-white">
                        Account Settings
                      </h2>
                      <p className="text-left text-xs text-slate-300">
                        Private email for exam vouchers &amp; cohorts
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingEmail(false)}
                    aria-label="Close account settings"
                    className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <FacetedGlyph kind="close" onAccent className="h-4 w-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveEmail} className="space-y-4 p-6">
                  {/* Account Identity & Status Row */}
                  <div className="liquid-glass-vault flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Profile Handle
                      </p>
                      <p className="truncate font-mono text-xs font-bold text-foreground">
                        @{user.username}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        accountEmail
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-brand-orange/15 text-brand-orange'
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          accountEmail ? 'bg-emerald-500' : 'bg-brand-orange'
                        )}
                      />
                      {accountEmail ? 'Email linked' : 'Email required'}
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-account-email"
                      className="block text-left text-xs font-semibold text-foreground"
                    >
                      Email address
                    </label>
                    <input
                      id="profile-account-email"
                      type="email"
                      required
                      autoFocus
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value)
                        setEmailFeedback(null)
                      }}
                      placeholder="you@example.com"
                      className="mt-1.5 h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/20"
                    />
                    <p className="mt-1.5 flex items-start gap-1.5 text-left text-[11px] leading-relaxed text-muted-foreground">
                      <FacetedGlyph kind="shield-check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>
                        Kept strictly private — never displayed publicly on your profile. Used only to deliver exam vouchers and scholarship updates.
                      </span>
                    </p>
                  </div>

                  {emailFeedback && (
                    <div
                      role="alert"
                      className={cn(
                        'rounded-xl px-3.5 py-2.5 text-left text-xs font-medium',
                        emailFeedback.type === 'ok'
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      )}
                    >
                      {emailFeedback.text}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 border-t border-border/60 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEmail(false)
                        setEmailInput(accountEmail ?? '')
                        setEmailFeedback(null)
                      }}
                      className="liquid-glass-btn h-9 rounded-full px-4 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingEmail || !emailInput.trim()}
                      className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold disabled:opacity-50"
                    >
                      <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                      {savingEmail ? 'Saving...' : 'Save Email'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {user.bio && (
            <p className="mt-2 max-w-lg text-sm text-foreground">{user.bio}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>Joined {formatDate(user.createdAt)}</span>
            {user.website && (
              <a
                href={user.website}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-accent hover:underline"
              >
                <FacetedGlyph kind="external" className="h-3 w-3" />
                Website
              </a>
            )}
            {user.githubHandle && (
              <a
                href={`https://github.com/${user.githubHandle}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 hover:text-foreground"
              >
                <Github className="h-3 w-3" />
                {user.githubHandle}
              </a>
            )}
          </div>

          {/* Twitter-style inline stats */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="wrench" className="h-3.5 w-3.5 text-brand-orange" />
              <b>{formatNumber(totalSubmitted)}</b>
              <span className="text-muted-foreground">Submitted</span>
            </span>
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="star" className="h-3.5 w-3.5 text-brand-orange" />
              <b>{formatNumber(user.upvotedItems.length)}</b>
              <span className="text-muted-foreground">Upvoted</span>
            </span>
            {isOwn && (
              <span className="flex items-center gap-1.5">
                <FacetedGlyph kind="bookmark" className="h-3.5 w-3.5 text-brand-orange" />
                <b>{formatNumber(user.bookmarkedItems.length)}</b>
                <span className="text-muted-foreground">Bookmarked</span>
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <FacetedGlyph kind="flame" className="h-3.5 w-3.5 text-brand-orange" />
              <span className="text-muted-foreground">{formatNumber(user.karma)} karma</span>
            </span>
          </div>
        </div>

        {/* Liquid Glass tab bar */}
        <div className="flex items-center gap-1.5 border-t border-white/55 px-4 py-2.5 dark:border-white/10 md:px-6">
          {tabs.map(({ value, label, count }) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={cn(
                'relative flex-1 rounded-full px-4 py-2 text-sm font-semibold transition-all sm:flex-none sm:px-5',
                tab === value
                  ? 'liquid-glass-pill-active text-brand-orange'
                  : 'text-muted-foreground hover:bg-white/45 hover:text-foreground dark:hover:bg-white/10'
              )}
            >
              {label}
              <span className="ml-1.5 text-xs opacity-75">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="mt-6">
        {tab === 'submitted' && (
          <div className="space-y-8">
            {submittedTools.length > 0 && (
              <Section items={submittedTools} label="Tools" type="tool" />
            )}
            {submittedDevTools.length > 0 && (
              <Section items={submittedDevTools} label="Dev Tools" type="devtool" />
            )}
            {submittedRepos.length > 0 && (
              <Section items={submittedRepos} label="Repos" type="repo" />
            )}
            {submittedTools.length === 0 &&
              submittedDevTools.length === 0 &&
              submittedRepos.length === 0 && (
                <EmptyState message="No submissions yet." />
              )}
          </div>
        )}

        {tab === 'upvoted' && (
          <div className="space-y-8">
            {upvotedTools.length > 0 && (
              <Section items={upvotedTools} label="Tools" type="tool" />
            )}
            {upvotedDevTools.length > 0 && (
              <Section items={upvotedDevTools} label="Dev Tools" type="devtool" />
            )}
            {upvotedRepos.length > 0 && (
              <Section items={upvotedRepos} label="Repos" type="repo" />
            )}
            {upvotedTools.length === 0 &&
              upvotedDevTools.length === 0 &&
              upvotedRepos.length === 0 && (
                <EmptyState message="No upvotes yet." />
              )}
          </div>
        )}

        {tab === 'bookmarked' && (
          <div className="space-y-8">
            {bookmarkedTools.length > 0 && (
              <Section items={bookmarkedTools} label="Tools" type="tool" />
            )}
            {bookmarkedDevTools.length > 0 && (
              <Section items={bookmarkedDevTools} label="Dev Tools" type="devtool" />
            )}
            {bookmarkedRepos.length > 0 && (
              <Section items={bookmarkedRepos} label="Repos" type="repo" />
            )}
            {bookmarkedCourses.length > 0 && (
              <Section items={bookmarkedCourses} label="Courses" type="course" />
            )}
            {bookmarkedOffers.length > 0 && (
              <Section items={bookmarkedOffers} label="Offers" type="offer" />
            )}
            {bookmarkedTools.length === 0 &&
              bookmarkedDevTools.length === 0 &&
              bookmarkedRepos.length === 0 &&
              bookmarkedCourses.length === 0 &&
              bookmarkedOffers.length === 0 && <EmptyState message="No bookmarks yet." />}
          </div>
        )}
      </div>
    </div>
  )
}

const SECTION_PAGE = 12

function Section({
  items,
  label,
  type,
}: {
  items: Array<{ id: string }>
  label: string
  type: 'tool' | 'devtool' | 'prompt' | 'repo' | 'course' | 'offer'
}) {
  const [visible, setVisible] = useState(SECTION_PAGE)
  const shown = items.slice(0, visible)
  const remaining = items.length - shown.length

  return (
    <div>
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label} ({items.length})
      </h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => {
          if (type === 'tool')
            return <ToolCard key={item.id} tool={item as import('@/types').Tool} />
          if (type === 'devtool')
            return (
              <DevToolCard
                key={item.id}
                devtool={item as import('@/types').DevTool}
              />
            )
          if (type === 'course')
            return (
              <CourseCard key={item.id} course={item as import('@/types').Course} />
            )
          if (type === 'offer')
            return (
              <OfferCard key={item.id} offer={item as import('@/types').Offer} />
            )
          return (
            <RepoCard key={item.id} repo={item as import('@/types').Repo} />
          )
        })}
      </div>
      {remaining > 0 && (
        <div className="mt-5 flex justify-center">
          <button
            onClick={() => setVisible((v) => v + SECTION_PAGE)}
            className="liquid-glass-action rounded-full px-5 py-2 text-sm font-semibold text-foreground hover:text-brand-orange"
          >
            Show more ({remaining} remaining)
          </button>
        </div>
      )}
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="liquid-glass-sidebar rounded-2xl py-12 text-center text-sm text-muted-foreground">
      {message}
    </div>
  )
}
