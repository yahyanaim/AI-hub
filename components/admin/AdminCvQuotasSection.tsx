'use client'

import { useMemo, useState } from 'react'
import { BarTrendChart, HorizontalBreakdown } from '@/components/admin/AdminCharts'
import type { AdminDashboardPayload, AdminSectionId } from '@/components/admin/types'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import { cn, formatNumber } from '@/lib/utils'

export type CvQuotaPromoItem = {
  code: string
  displayCode: string
  credits: number
  cvCredits?: number
  priceLabel?: string
  badgeText?: string
  bannerMessage?: string
  showOnBanner?: boolean
  createdAt?: string
  expiresAt: string
  active: boolean
  redemptions: number
  maxRedemptions?: number | null
}

type ModuleView = 'all' | 'cv' | 'portfolios' | 'calendars'
type PromoFilter = 'all' | 'active' | 'inactive'

interface AdminCvQuotasSectionProps {
  data: AdminDashboardPayload
  promos: CvQuotaPromoItem[]
  promoBannerEnabled: boolean
  onPromosChange: (next: CvQuotaPromoItem[]) => void
  onBannerEnabledChange: (enabled: boolean) => void
  onNavigateSection: (next: AdminSectionId) => void
}

function SectionKpiCard({
  label,
  value,
  sub,
  icon,
  tone = 'default',
}: {
  label: string
  value: string
  sub: string
  icon: FacetedGlyphKind
  tone?: 'default' | 'orange' | 'emerald' | 'rose'
}) {
  const valueTone =
    tone === 'orange'
      ? 'text-brand-orange'
      : tone === 'emerald'
        ? 'text-emerald-600 dark:text-emerald-400'
        : tone === 'rose'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-slate-900 dark:text-white'

  const iconTone =
    tone === 'orange'
      ? 'bg-brand-orange/12 text-brand-orange'
      : tone === 'emerald'
        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
        : tone === 'rose'
          ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'

  return (
    <div className="liquid-glass-card rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className={cn('mt-1.5 font-heading text-2xl font-bold tracking-tight tabular-nums sm:text-[26px]', valueTone)}>
            {value}
          </p>
        </div>
        <span
          className={cn(
            'liquid-glass-badge inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-white/60 dark:border-white/15',
            iconTone
          )}
        >
          <FacetedGlyph kind={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2 truncate text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  )
}

function InlinePagination({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (next: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null

  const start = (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)

  const pages: number[] = []
  const minP = Math.max(1, page - 2)
  const maxP = Math.min(totalPages, minP + 4)
  for (let p = Math.max(1, maxP - 4); p <= maxP; p++) {
    pages.push(p)
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
      <span>
        Showing <strong className="text-slate-800 dark:text-slate-200">{start}</strong>–
        <strong className="text-slate-800 dark:text-slate-200">{end}</strong> of{' '}
        <strong className="text-slate-800 dark:text-slate-200">{formatNumber(total)}</strong>
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
          Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onPageChange(p)}
            className={cn(
              'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-xs font-semibold transition-colors',
              p === page
                ? 'bg-brand-orange text-white shadow-sm'
                : 'border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
            )}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Next
          <FacetedGlyph kind="chevron-right" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

export function AdminCvQuotasSection({
  data,
  promos,
  promoBannerEnabled,
  onPromosChange,
  onBannerEnabledChange,
  onNavigateSection,
}: AdminCvQuotasSectionProps) {
  const [activeView, setActiveView] = useState<ModuleView>('all')
  const [promoFilter, setPromoFilter] = useState<PromoFilter>('all')
  const [promoPage, setPromoPage] = useState(1)
  const [calendarsPage, setCalendarsPage] = useState(1)
  const [calendarSearch, setCalendarSearch] = useState('')

  // Inline quick promo creation & banner controls (optional collapsible drawer)
  const [showPromoForm, setShowPromoForm] = useState(false)
  const [newPromoCode, setNewPromoCode] = useState('')
  const [newPromoPrice, setNewPromoPrice] = useState('$5')
  const [newPromoBadge, setNewPromoBadge] = useState('-30% OFF')
  const [newPromoDays, setNewPromoDays] = useState(7)
  const [newPromoCvCredits, setNewPromoCvCredits] = useState(5)
  const [newPromoPortfolioCredits, setNewPromoPortfolioCredits] = useState(1)
  const [newPromoMaxRedemptions, setNewPromoMaxRedemptions] = useState('')
  const [newPromoMessage, setNewPromoMessage] = useState('')
  const [newPromoShowOnBanner, setNewPromoShowOnBanner] = useState(true)
  const [promoBusy, setPromoBusy] = useState(false)
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const monthlyLimit = data.cvQuotas.monthlyLimitPerUser
  const partialQuotaLabel =
    monthlyLimit > 2
      ? `1–${monthlyLimit - 1} / ${monthlyLimit} used`
      : monthlyLimit === 2
        ? '1 / 2 used'
        : 'Partial usage'

  const totalQuotaAccounts =
    data.cvQuotas.quotaDistribution.zero +
    data.cvQuotas.quotaDistribution.partial +
    data.cvQuotas.quotaDistribution.maxed
  const maxedPct =
    totalQuotaAccounts > 0 ? Math.min(100, Math.round((data.cvQuotas.accountsAtLimit / totalQuotaAccounts) * 100)) : 0

  const photoRatePct =
    data.portfolioStats.totalSaved > 0
      ? Math.min(100, Math.round((data.portfolioStats.portfoliosWithPhoto / data.portfolioStats.totalSaved) * 100))
      : 0

  const effectivePromos: CvQuotaPromoItem[] = useMemo(() => {
    if (promos.length > 0) return promos
    return data.portfolioStats.promoCodes
  }, [promos, data.portfolioStats.promoCodes])

  const nowMs = Date.now()
  const activePromosCount = useMemo(
    () => effectivePromos.filter((p) => p.active && Date.parse(p.expiresAt) > nowMs).length,
    [effectivePromos, nowMs]
  )

  const filteredPromos = useMemo(() => {
    return effectivePromos.filter((p) => {
      const isLive = p.active && Date.parse(p.expiresAt) > nowMs
      if (promoFilter === 'active') return isLive
      if (promoFilter === 'inactive') return !isLive
      return true
    })
  }, [effectivePromos, promoFilter, nowMs])

  const safePromoPage = Math.min(promoPage, Math.max(1, Math.ceil(filteredPromos.length / 6)))
  const pagedPromos = filteredPromos.slice((safePromoPage - 1) * 6, safePromoPage * 6)

  const allCalendars = useMemo(
    () => data.roadmapsStats?.recentCalendars ?? [],
    [data.roadmapsStats?.recentCalendars]
  )
  const filteredCalendars = useMemo(() => {
    const q = calendarSearch.trim().toLowerCase()
    if (!q) return allCalendars
    return allCalendars.filter(
      (rm) =>
        rm.title.toLowerCase().includes(q) ||
        rm.owner.toLowerCase().includes(q) ||
        rm.careerObjective.toLowerCase().includes(q)
    )
  }, [allCalendars, calendarSearch])

  const safeCalendarsPage = Math.min(calendarsPage, Math.max(1, Math.ceil(filteredCalendars.length / 6)))
  const pagedCalendars = filteredCalendars.slice((safeCalendarsPage - 1) * 6, safeCalendarsPage * 6)

  const toggleBannerEnabled = async () => {
    if (promoBusy) return
    setPromoBusy(true)
    setPromoFeedback(null)
    try {
      const nextEnabled = !promoBannerEnabled
      const res = await fetch('/api/admin/promo', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bannerEnabled: nextEnabled }),
      })
      const json = (await res.json()) as { ok?: boolean; bannerEnabled?: boolean; error?: string }
      if (res.ok && typeof json.bannerEnabled === 'boolean') {
        onBannerEnabledChange(json.bannerEnabled)
        setPromoFeedback({
          ok: true,
          text: json.bannerEnabled
            ? 'Home page promo banner is now ENABLED.'
            : 'Home page promo banner is now DISABLED.',
        })
      } else {
        setPromoFeedback({ ok: false, text: json.error || 'Could not update banner visibility.' })
      }
    } catch {
      setPromoFeedback({ ok: false, text: 'Network error while updating promo banner.' })
    } finally {
      setPromoBusy(false)
    }
  }

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPromoCode.trim() || promoBusy) return
    setPromoBusy(true)
    setPromoFeedback(null)
    try {
      const computedMessage =
        newPromoMessage.trim() ||
        `Get ${newPromoCvCredits} ATS CVs & ${newPromoPortfolioCredits} Portfolio for only ${newPromoPrice.trim() || '$5'}`
      const parsedMax = Number(newPromoMaxRedemptions)
      const res = await fetch('/api/admin/promo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newPromoCode.trim(),
          credits: newPromoPortfolioCredits,
          cvCredits: newPromoCvCredits,
          validDays: newPromoDays,
          priceLabel: newPromoPrice.trim() || '$5',
          badgeText: newPromoBadge.trim() || '-30% OFF',
          bannerMessage: computedMessage,
          showOnBanner: newPromoShowOnBanner,
          maxRedemptions: Number.isFinite(parsedMax) && parsedMax > 0 ? Math.floor(parsedMax) : null,
        }),
      })
      const json = (await res.json()) as {
        ok?: boolean
        promo?: CvQuotaPromoItem
        promos?: CvQuotaPromoItem[]
        error?: string
      }
      if (res.ok && json.promo) {
        if (Array.isArray(json.promos)) {
          onPromosChange(json.promos)
        } else {
          onPromosChange([json.promo, ...effectivePromos.filter((x) => x.code !== json.promo!.code)])
        }
        setNewPromoCode('')
        setNewPromoMessage('')
        setNewPromoMaxRedemptions('')
        setPromoFeedback({
          ok: true,
          text: `Promo "${json.promo.displayCode}" saved (${newPromoPrice.trim() || '$5'} · +${newPromoCvCredits} CVs · +${newPromoPortfolioCredits} Portfolio · ${newPromoDays}d).`,
        })
      } else {
        setPromoFeedback({ ok: false, text: json.error || 'Could not save promo code.' })
      }
    } catch {
      setPromoFeedback({ ok: false, text: 'Network error while saving promo code.' })
    } finally {
      setPromoBusy(false)
    }
  }

  const handleTogglePromoActive = async (p: CvQuotaPromoItem) => {
    if (promoBusy) return
    setPromoBusy(true)
    setPromoFeedback(null)
    try {
      const res = await fetch('/api/admin/promo', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: p.code, active: !p.active }),
      })
      const json = (await res.json()) as { ok?: boolean; promos?: CvQuotaPromoItem[]; error?: string }
      if (res.ok && Array.isArray(json.promos)) {
        onPromosChange(json.promos)
        setPromoFeedback({
          ok: true,
          text: `"${p.displayCode}" is now ${!p.active ? 'Active' : 'Paused'}.`,
        })
      } else {
        setPromoFeedback({ ok: false, text: json.error || 'Could not update promo status.' })
      }
    } finally {
      setPromoBusy(false)
    }
  }

  const handleFeaturePromoOnBanner = async (p: CvQuotaPromoItem) => {
    if (promoBusy) return
    setPromoBusy(true)
    setPromoFeedback(null)
    try {
      const res = await fetch('/api/admin/promo', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: p.code, showOnBanner: true }),
      })
      const json = (await res.json()) as { ok?: boolean; promos?: CvQuotaPromoItem[]; error?: string }
      if (res.ok && Array.isArray(json.promos)) {
        onPromosChange(json.promos)
        setPromoFeedback({
          ok: true,
          text: `"${p.displayCode}" is now featured on the home page banner.`,
        })
      } else {
        setPromoFeedback({ ok: false, text: json.error || 'Could not feature promo on banner.' })
      }
    } finally {
      setPromoBusy(false)
    }
  }

  const showCv = activeView === 'all' || activeView === 'cv'
  const showPortfolios = activeView === 'all' || activeView === 'portfolios'
  const showCalendars = Boolean(data.roadmapsStats) && (activeView === 'all' || activeView === 'calendars')

  return (
    <div className="space-y-6">
      {/* 1. PRIORITY EXECUTIVE COMMAND STRIP — Most important live signals across all 3 modules */}
      <section className="liquid-glass-sidebar rounded-3xl p-4 sm:p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-brand-orange/15 text-brand-orange">
              <FacetedGlyph kind="trending" className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                Key Highlights
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Most important CV quota, portfolio hosting, revenue, and learning roadmap metrics at a glance.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                data.infrastructure.cloudinary.configured
                  ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  data.infrastructure.cloudinary.configured ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              {data.infrastructure.cloudinary.configured ? 'Cloudinary Active' : 'Local Fallback'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/70 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
              <FacetedGlyph kind="calendar" className="h-3 w-3 opacity-70" />
              UTC Reset: {data.cvQuotas.nextResetAt.slice(0, 10)}
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {/* Priority 1: Monthly CV Uploads & Limit Pressure */}
          <button
            type="button"
            onClick={() => setActiveView(activeView === 'cv' ? 'all' : 'cv')}
            className={cn(
              'liquid-glass-card group flex flex-col justify-between rounded-2xl p-4 text-left transition-all',
              activeView === 'cv' && 'ring-2 ring-brand-orange/50'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">CV Quota Throughput</span>
              <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                {monthlyLimit}/mo limit
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {formatNumber(data.overview.totals.cvOk)}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">processed</span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">
                  {formatNumber(data.cvQuotas.accountsAtLimit)} maxed · {formatNumber(data.overview.totals.cvBlocked429)} blocked
                </span>
                <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">{maxedPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-brand-orange to-rose-500 transition-all"
                  style={{ width: `${Math.max(4, maxedPct)}%` }}
                />
              </div>
            </div>
          </button>

          {/* Priority 2: Portfolios Hosted & Photo Coverage */}
          <button
            type="button"
            onClick={() => setActiveView(activeView === 'portfolios' ? 'all' : 'portfolios')}
            className={cn(
              'liquid-glass-card group flex flex-col justify-between rounded-2xl p-4 text-left transition-all',
              activeView === 'portfolios' && 'ring-2 ring-brand-orange/50'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Hosted Portfolios</span>
              <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 text-[10px] font-semibold text-brand-orange">
                {(data.portfolioStats.totalHtmlBytes / 1024).toFixed(1)} KB
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {formatNumber(data.portfolioStats.totalSaved)}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                by {formatNumber(data.portfolioStats.usersWithPortfolios)} creators
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">Portrait photo coverage</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{photoRatePct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.max(4, photoRatePct)}%` }}
                />
              </div>
            </div>
          </button>

          {/* Priority 3: $5 Paid Packs, Revenue & Pending Reviews */}
          <button
            type="button"
            onClick={() => setActiveView(activeView === 'portfolios' ? 'all' : 'portfolios')}
            className={cn(
              'liquid-glass-card group flex flex-col justify-between rounded-2xl p-4 text-left transition-all',
              activeView === 'portfolios' && 'ring-2 ring-brand-orange/50'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">$5 Paid Packs &amp; Promos</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                  data.portfolioStats.requestsPending > 0
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                )}
              >
                {data.portfolioStats.requestsPending > 0
                  ? `${formatNumber(data.portfolioStats.requestsPending)} pending`
                  : 'Queue clear'}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold tracking-tight text-emerald-600 tabular-nums dark:text-emerald-400">
                ${formatNumber(data.portfolioStats.estimatedRevenueUsd)}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                ({formatNumber(data.portfolioStats.requestsApproved)} paid)
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>{formatNumber(data.portfolioStats.promoRedemptionsTotal)} promo unlocks</span>
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                {formatNumber(data.portfolioStats.totalCreditsRemaining)} credits left
              </span>
            </div>
          </button>

          {/* Priority 4: Interactive Career Roadmap Calendars */}
          <button
            type="button"
            onClick={() =>
              data.roadmapsStats
                ? setActiveView(activeView === 'calendars' ? 'all' : 'calendars')
                : setActiveView('all')
            }
            className={cn(
              'liquid-glass-card group flex flex-col justify-between rounded-2xl p-4 text-left transition-all',
              activeView === 'calendars' && 'ring-2 ring-brand-orange/50'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Roadmap Calendars</span>
              <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-orange">
                {data.roadmapsStats ? `${data.roadmapsStats.completionPct}% avg` : '—'}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-heading text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {data.roadmapsStats ? formatNumber(data.roadmapsStats.totalCalendars) : '0'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.roadmapsStats
                  ? `across ${formatNumber(data.roadmapsStats.usersWithCalendars)} learners`
                  : 'no schedules yet'}
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">
                  {data.roadmapsStats
                    ? `${formatNumber(data.roadmapsStats.completedSessions)}/${formatNumber(data.roadmapsStats.totalSessions)} sessions`
                    : '0 sessions'}
                </span>
                <span className="font-mono font-semibold text-brand-orange">
                  {data.roadmapsStats?.completionPct ?? 0}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-brand-orange transition-all"
                  style={{ width: `${Math.max(4, data.roadmapsStats?.completionPct ?? 0)}%` }}
                />
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* 2. SEGMENTED MODULE SWITCHER & QUICK ACTIONS BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="CV and Portfolio modules"
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/80 p-1 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-[#13161E]/85"
        >
          {(
            [
              { id: 'all' as const, label: 'All Modules', count: null },
              { id: 'cv' as const, label: 'CV Quotas', count: data.overview.totals.cvOk },
              { id: 'portfolios' as const, label: 'Portfolios & Offers', count: data.portfolioStats.totalSaved },
              ...(data.roadmapsStats
                ? [{ id: 'calendars' as const, label: 'Learning Calendars', count: data.roadmapsStats.totalCalendars }]
                : []),
            ] satisfies Array<{ id: ModuleView; label: string; count: number | null }>
          ).map((tab) => {
            const active = activeView === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveView(tab.id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all',
                  active
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
                )}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                      active
                        ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    )}
                  >
                    {formatNumber(tab.count)}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={promoBusy}
            onClick={() => void toggleBannerEnabled()}
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50',
              promoBannerEnabled
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
            )}
          >
            <span
              className={cn('h-2 w-2 rounded-full', promoBannerEnabled ? 'bg-emerald-500' : 'bg-slate-400')}
            />
            {promoBannerEnabled ? 'Home Banner: On' : 'Home Banner: Off'}
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('users')}
            className="liquid-glass-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <FacetedGlyph kind="users" className="h-3.5 w-3.5 text-brand-orange" />
            Manage Users &amp; Credits
            <FacetedGlyph kind="arrow" className="h-3 w-3 opacity-70" />
          </button>
        </div>
      </div>

      {/* 3. MODULE A — CV GENERATION & MONTHLY QUOTAS */}
      {showCv && (
        <section className="liquid-glass-sidebar space-y-5 rounded-3xl p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                <FacetedGlyph kind="file" className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                  CV Generation &amp; Monthly Quotas
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Monthly CV upload usage, over-limit blocks, invalid-upload refunds, and per-account quota distribution.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full border border-slate-200/80 bg-white/75 px-2.5 py-1 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                Account Limit: <strong className="font-mono">{monthlyLimit}/mo</strong>
              </span>
              <span className="rounded-full border border-slate-200/80 bg-white/75 px-2.5 py-1 font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                IP Cap: <strong className="font-mono">{data.cvQuotas.ipMonthlyLimit}/mo</strong>
              </span>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <SectionKpiCard
              label="Successful CV Uploads"
              value={formatNumber(data.overview.totals.cvOk)}
              sub={`Limit: ${monthlyLimit}/account/month`}
              icon="file"
              tone="emerald"
            />
            <SectionKpiCard
              label="Accounts at Monthly Limit"
              value={formatNumber(data.cvQuotas.accountsAtLimit)}
              sub={`Reached ${monthlyLimit}/${monthlyLimit} this UTC month`}
              icon="users"
              tone="rose"
            />
            <SectionKpiCard
              label="Over-Limit Blocked (429)"
              value={formatNumber(data.overview.totals.cvBlocked429)}
              sub={`${formatNumber(data.overview.totals.cvRefunded)} invalid uploads refunded`}
              icon="alert"
              tone="orange"
            />
            <SectionKpiCard
              label="Next UTC Monthly Reset"
              value={data.cvQuotas.nextResetAt.slice(0, 10)}
              sub={`${data.cvQuotas.pendingReservations} pending reservations`}
              icon="calendar"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BarTrendChart
              title="CV Uploads, Blocks & Refunds"
              subtitle="No CV files or extracted resume contents are ever stored"
              data={data.series}
              series={[
                { key: 'cv_ok', label: 'Processed', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                { key: 'cv_blocked_429', label: 'Blocked (429)', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                { key: 'cv_refunded', label: 'Refunded', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
              ]}
            />
            <HorizontalBreakdown
              title="Account Quota Distribution"
              subtitle={`Enforced per authenticated account (${monthlyLimit}/month) & IP cap (${data.cvQuotas.ipMonthlyLimit}/month)`}
              variant="donut"
              showLegend
              items={[
                { label: `0 / ${monthlyLimit} used`, value: data.cvQuotas.quotaDistribution.zero, colorClass: 'bg-slate-400' },
                { label: partialQuotaLabel, value: data.cvQuotas.quotaDistribution.partial, colorClass: 'bg-brand-orange' },
                { label: `${monthlyLimit} / ${monthlyLimit} maxed out`, value: data.cvQuotas.quotaDistribution.maxed, colorClass: 'bg-rose-500' },
              ]}
            />
          </div>
        </section>
      )}

      {/* 4. MODULE B — PORTFOLIOS, PAID $5 OFFER & PROMO CODES */}
      {showPortfolios && (
        <section className="liquid-glass-sidebar space-y-5 rounded-3xl p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-brand-orange/12 text-brand-orange">
                <FacetedGlyph kind="sparkles" className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                  Portfolio &amp; Paid Offer Statistics ($5: 5 ATS CVs + 1 Portfolio)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Generated AIHubTools portfolios stored on Cloudinary, public /p/[slug] URLs, $5 paid receipts (5 ATS CVs + 1 Portfolio), and promo unlocks.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                  data.infrastructure.cloudinary.configured
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    data.infrastructure.cloudinary.configured ? 'bg-emerald-500' : 'bg-amber-500'
                  )}
                />
                {data.infrastructure.cloudinary.configured ? 'Cloudinary Active' : 'Local Fallback'}
              </span>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <SectionKpiCard
              label="Saved Portfolios (Cloudinary)"
              value={formatNumber(data.portfolioStats.totalSaved)}
              sub={`${formatNumber(data.portfolioStats.usersWithPortfolios)} creators · ${(data.portfolioStats.totalHtmlBytes / 1024).toFixed(1)} KB HTML`}
              icon="sparkles"
              tone="emerald"
            />
            <SectionKpiCard
              label="Portfolios Generated (Range)"
              value={formatNumber(data.portfolioStats.generatedInRange)}
              sub={`${formatNumber(data.portfolioStats.portfoliosWithPhoto)} with portrait photo · ${formatNumber(data.portfolioStats.errorsInRange)} failed/blocked`}
              icon="activity"
              tone="orange"
            />
            <SectionKpiCard
              label="$5 Paid Packs & Promo Unlocks"
              value={`${formatNumber(data.portfolioStats.requestsApproved)} paid ($${formatNumber(data.portfolioStats.estimatedRevenueUsd)})`}
              sub={`${formatNumber(data.portfolioStats.promoRedemptionsTotal)} promo redemptions · ${formatNumber(data.portfolioStats.requestsPending)} pending review`}
              icon="check"
              tone="emerald"
            />
            <SectionKpiCard
              label="Available Portfolio Credits"
              value={formatNumber(data.portfolioStats.totalCreditsRemaining)}
              sub={`Across ${formatNumber(data.portfolioStats.usersWithCredits)} user accounts`}
              icon="users"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BarTrendChart
              title="Portfolio Generations & Blocks"
              subtitle="HTML code stored in Cloudinary & served publicly at /p/<slug>"
              data={data.series}
              series={[
                { key: 'portfolio_ok', label: 'Generated', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                { key: 'portfolio_err', label: 'Blocked / Failed', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
              ]}
            />
            <HorizontalBreakdown
              title="Portfolio Fulfillment & Requests"
              subtitle="Portrait photos attached, $5 pack receipt approvals, and promo unlocks"
              variant="donut"
              showLegend
              items={[
                { label: 'With Portrait Photo', value: data.portfolioStats.portfoliosWithPhoto, colorClass: 'bg-emerald-500' },
                {
                  label: 'Without Photo (Placeholder)',
                  value: Math.max(0, data.portfolioStats.totalSaved - data.portfolioStats.portfoliosWithPhoto),
                  colorClass: 'bg-slate-400',
                },
                { label: 'Approved $5 Packs', value: data.portfolioStats.requestsApproved, colorClass: 'bg-brand-orange' },
                { label: 'Pending $5 Requests', value: data.portfolioStats.requestsPending, colorClass: 'bg-amber-500' },
                { label: 'Promo Redemptions', value: data.portfolioStats.promoRedemptionsTotal, colorClass: 'bg-violet-500' },
              ]}
            />
          </div>

          {/* Paid Offer & Promo Summary Panel */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                  Paid Offer &amp; Promo Summary
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Live tracking for promo redemptions and manual CIH receipt approvals ($5: 5 ATS CVs + 1 Portfolio).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-300">
                    Approved $5 packs: <strong className="font-mono">{formatNumber(data.portfolioStats.cvPackApproved)}</strong>
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    Dismissed receipts: <strong className="font-mono">{formatNumber(data.portfolioStats.requestsRejected)}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPromoForm((v) => !v)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all',
                    showPromoForm
                      ? 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200'
                      : 'btn-primary'
                  )}
                >
                  <FacetedGlyph kind={showPromoForm ? 'close' : 'plus'} className="h-3 w-3" />
                  {showPromoForm ? 'Close Form' : 'New Promo'}
                </button>
              </div>
            </div>

            {/* Collapsible Quick Promo Creation Form */}
            {showPromoForm && (
              <form
                onSubmit={(e) => void handleSavePromo(e)}
                className="mt-4 space-y-3 rounded-2xl border border-brand-orange/25 bg-brand-orange/[0.04] p-4 dark:border-brand-orange/25 dark:bg-brand-orange/[0.06]"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Create or Update Promo Code
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Applies immediately to Checkout &amp; Home Banner
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Promo Code *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={32}
                      value={newPromoCode}
                      onChange={(e) => setNewPromoCode(e.target.value)}
                      placeholder="e.g. WELCOME2026"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Price Label
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={newPromoPrice}
                      onChange={(e) => setNewPromoPrice(e.target.value)}
                      placeholder="$5 or Free"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Badge Text
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={newPromoBadge}
                      onChange={(e) => setNewPromoBadge(e.target.value)}
                      placeholder="-30% OFF"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Valid Duration (Days)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={newPromoDays}
                      onChange={(e) => setNewPromoDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      CV Credits
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={newPromoCvCredits}
                      onChange={(e) => setNewPromoCvCredits(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Portfolio Credits
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={newPromoPortfolioCredits}
                      onChange={(e) =>
                        setNewPromoPortfolioCredits(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                      }
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Max Redemptions (Optional)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={newPromoMaxRedemptions}
                      onChange={(e) => setNewPromoMaxRedemptions(e.target.value)}
                      placeholder="Unlimited"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Banner Message
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={newPromoMessage}
                      onChange={(e) => setNewPromoMessage(e.target.value)}
                      placeholder={`Get ${newPromoCvCredits} CVs & ${newPromoPortfolioCredits} Portfolio for ${newPromoPrice || '$5'}`}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newPromoShowOnBanner}
                      onChange={(e) => setNewPromoShowOnBanner(e.target.checked)}
                      className="h-3.5 w-3.5 accent-brand-orange"
                    />
                    Feature on Home Page Promo Banner
                  </label>
                  <button
                    type="submit"
                    disabled={promoBusy || !newPromoCode.trim()}
                    className="btn-primary rounded-full px-4 py-1.5 text-xs disabled:opacity-50"
                  >
                    {promoBusy ? 'Saving…' : 'Save Promo Code'}
                  </button>
                </div>
              </form>
            )}

            {promoFeedback && (
              <div
                className={cn(
                  'mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium',
                  promoFeedback.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                )}
              >
                <span>{promoFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setPromoFeedback(null)}
                  aria-label="Dismiss promo status"
                  className="opacity-70 hover:opacity-100"
                >
                  <FacetedGlyph kind="close" className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Promo Filter Pills */}
            {effectivePromos.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/80 p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                  {(
                    [
                      { id: 'all' as const, label: `All (${effectivePromos.length})` },
                      { id: 'active' as const, label: `Active (${activePromosCount})` },
                      {
                        id: 'inactive' as const,
                        label: `Paused / Expired (${Math.max(0, effectivePromos.length - activePromosCount)})`,
                      },
                    ] satisfies Array<{ id: PromoFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setPromoFilter(f.id)
                        setPromoPage(1)
                      }}
                      className={cn(
                        'cursor-pointer rounded-full px-2.5 py-1 font-semibold transition-colors',
                        promoFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatNumber(data.portfolioStats.promoRedemptionsTotal)} total redemptions
                </span>
              </div>
            )}

            {/* Promo Cards Grid */}
            <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {pagedPromos.length === 0 ? (
                <p className="col-span-full rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400 dark:border-white/10">
                  {effectivePromos.length === 0
                    ? 'No promo codes configured.'
                    : 'No promo codes match this filter.'}
                </p>
              ) : (
                pagedPromos.map((p) => {
                  const expired = Date.parse(p.expiresAt) <= nowMs
                  const isLive = p.active && !expired
                  const capPct =
                    p.maxRedemptions && p.maxRedemptions > 0
                      ? Math.min(100, Math.round((p.redemptions / p.maxRedemptions) * 100))
                      : null

                  return (
                    <div
                      key={p.code}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/10 dark:text-white">
                              {p.displayCode}
                            </span>
                            {p.priceLabel && (
                              <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 text-[10px] font-semibold text-brand-orange">
                                {p.priceLabel}
                              </span>
                            )}
                          </div>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                              isLive
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : expired
                                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                  : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                            )}
                          >
                            {expired ? 'Expired' : p.active ? 'Active' : 'Paused'}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {(p.cvCredits ?? 0) > 0 && (
                            <span className="rounded-md bg-white/80 px-1.5 py-0.5 font-medium dark:bg-white/5">
                              +{p.cvCredits} CVs
                            </span>
                          )}
                          <span className="rounded-md bg-white/80 px-1.5 py-0.5 font-medium dark:bg-white/5">
                            +{p.credits} Portfolio
                          </span>
                          {p.showOnBanner && (
                            <span className="rounded-md bg-brand-orange/12 px-1.5 py-0.5 font-semibold text-brand-orange">
                              On Banner
                            </span>
                          )}
                        </div>

                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                          <strong className="font-mono text-slate-900 dark:text-white">
                            {formatNumber(p.redemptions)}
                          </strong>
                          {p.maxRedemptions ? ` / ${formatNumber(p.maxRedemptions)}` : ''} redemptions
                        </p>

                        {capPct !== null && (
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-brand-orange transition-all"
                              style={{ width: `${capPct}%` }}
                            />
                          </div>
                        )}

                        <p className="mt-1.5 text-[11px] text-slate-400">
                          Expires {p.expiresAt.slice(0, 16).replace('T', ' ')} UTC
                        </p>
                      </div>

                      {!expired && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2.5 dark:border-white/10">
                          <button
                            type="button"
                            disabled={promoBusy}
                            onClick={() => void handleTogglePromoActive(p)}
                            className="cursor-pointer rounded-lg border border-slate-200/80 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                          >
                            {p.active ? 'Pause' : 'Activate'}
                          </button>
                          {p.active && !p.showOnBanner && (
                            <button
                              type="button"
                              disabled={promoBusy}
                              onClick={() => void handleFeaturePromoOnBanner(p)}
                              className="cursor-pointer rounded-lg border border-brand-orange/30 bg-brand-orange/10 px-2 py-1 text-[10.5px] font-medium text-brand-orange transition-colors hover:bg-brand-orange/20 disabled:opacity-50"
                            >
                              Show on Banner
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            <InlinePagination
              page={safePromoPage}
              total={filteredPromos.length}
              pageSize={6}
              onPageChange={setPromoPage}
            />
          </div>
        </section>
      )}

      {/* 5. MODULE C — INTERACTIVE CAREER ROADMAP CALENDARS */}
      {showCalendars && data.roadmapsStats && (
        <section className="liquid-glass-sidebar space-y-5 rounded-3xl p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-brand-orange/12 text-brand-orange">
                <FacetedGlyph kind="calendar" className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                  Interactive Career Roadmap Calendars
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Live sync with /chat Career Advisor schedules, progress tracking, and Google Calendar reminders.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center rounded-full bg-brand-orange/12 px-3 py-1 font-mono text-[11px] font-semibold text-brand-orange">
              {formatNumber(data.roadmapsStats.totalCalendars)} calendars · {data.roadmapsStats.completionPct}% avg completion
            </span>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <SectionKpiCard
              label="Saved Calendars"
              value={formatNumber(data.roadmapsStats.totalCalendars)}
              sub={`Across ${formatNumber(data.roadmapsStats.usersWithCalendars)} learners`}
              icon="calendar"
              tone="orange"
            />
            <SectionKpiCard
              label="Scheduled Sessions"
              value={formatNumber(data.roadmapsStats.totalSessions)}
              sub="Course-grounded blocks"
              icon="clock"
            />
            <SectionKpiCard
              label="Completed Sessions"
              value={formatNumber(data.roadmapsStats.completedSessions)}
              sub="Logged by learners"
              icon="check"
              tone="emerald"
            />
            <SectionKpiCard
              label="Avg Completion Rate"
              value={`${data.roadmapsStats.completionPct}%`}
              sub="Across active schedules"
              icon="activity"
            />
          </div>

          {/* Learner Calendars List with Search, Progress Bars & Pagination */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                  Recent Learner Schedules
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatNumber(filteredCalendars.length)} saved schedule{filteredCalendars.length === 1 ? '' : 's'} shown
                </p>
              </div>

              {allCalendars.length > 0 && (
                <div className="relative w-full sm:w-64">
                  <FacetedGlyph
                    kind="search"
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={calendarSearch}
                    onChange={(e) => {
                      setCalendarSearch(e.target.value)
                      setCalendarsPage(1)
                    }}
                    placeholder="Filter learner or roadmap…"
                    className="w-full rounded-full border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                  />
                </div>
              )}
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              {pagedCalendars.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-slate-400 dark:border-white/10">
                  {allCalendars.length === 0
                    ? 'No learner calendars saved yet.'
                    : 'No learner calendars match your search.'}
                </p>
              ) : (
                pagedCalendars.map((rm) => (
                  <div
                    key={rm.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-3 transition-colors hover:border-slate-300 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/20"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{rm.title}</p>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          @{rm.owner}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {rm.careerObjective} · {rm.weeksCount}w · {rm.completedSessions}/{rm.studySessions} lessons
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              rm.completionPct >= 80 ? 'bg-emerald-500' : 'bg-brand-orange'
                            )}
                            style={{ width: `${Math.max(4, Math.min(100, rm.completionPct))}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                            rm.completionPct >= 80
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                              : 'bg-brand-orange/12 text-brand-orange'
                          )}
                        >
                          {rm.completionPct}%
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] text-slate-400">{rm.updatedAt.slice(0, 10)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <InlinePagination
              page={safeCalendarsPage}
              total={filteredCalendars.length}
              pageSize={6}
              onPageChange={setCalendarsPage}
            />
          </div>
        </section>
      )}
    </div>
  )
}
