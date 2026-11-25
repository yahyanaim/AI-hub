'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import {
  OpenVoucherProgramTicket,
  UPCOMING_VOUCHER_TICKETS,
  UpcomingVoucherTicket,
  VoucherTicketCard,
  type OpenVoucherProgramSummary,
  type VoucherTicketBeneficiary,
} from '@/components/mentoring/VoucherTicketCard'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

interface LearnerPayload {
  username: string
  email?: string | null
  emailRequired?: boolean
  applications: Array<{
    id: string
    referenceCode: string
    status: string
    submittedAt: string
    partner: { id?: string; name: string; slug: string; logoUrl?: string } | null
    program: { id?: string; title: string; slug: string; durationLabel?: string; status?: string } | null
    track: { id?: string; name: string } | null
  }>
  beneficiaries: VoucherTicketBeneficiary[]
  sessions: Array<{
    id: string
    title: string
    description?: string
    scheduledAt: string
    durationMinutes?: number
    meetingUrl?: string
  }>
  announcements: Array<{
    id: string
    title: string
    body: string
    createdAt: string
  }>
  openPrograms?: OpenVoucherProgramSummary[]
}

interface MentorPayload {
  mentor: { id: string; fullName: string; headline: string }
  programs: Array<{ id: string; title: string; status: string; durationLabel?: string }>
  beneficiaries: Array<{
    id: string
    fullName: string
    email: string
    progressPct: number
    attendancePct: number
    assessmentScore: number
    mentorApprovedForVoucher: boolean
  }>
  sessions: Array<{ id: string; title: string; scheduledAt: string; meetingUrl?: string }>
}

type MainTab = 'programs' | 'applications' | 'open' | 'mentor'
type VoucherFilter = 'all' | 'ready' | 'progress' | 'redeemed'

function stageIndex(status: string): number {
  switch (status) {
    case 'submitted':
      return 0
    case 'under_review':
      return 1
    case 'shortlisted':
    case 'waitlisted':
      return 2
    case 'accepted':
      return 3
    default:
      return 0
  }
}

function statusDotClass(status: string): string {
  switch (status) {
    case 'accepted':
    case 'active':
    case 'open':
    case 'enrolled':
    case 'completed':
    case 'certified':
    case 'delivered':
    case 'used':
      return 'bg-emerald-500'
    case 'shortlisted':
    case 'under_review':
    case 'upcoming':
    case 'assigned':
      return 'bg-brand-orange'
    case 'waitlisted':
    case 'submitted':
      return 'bg-amber-500'
    case 'rejected':
    case 'withdrawn':
    case 'dropped':
      return 'bg-rose-500'
    default:
      return 'bg-slate-400'
  }
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className="liquid-glass-chip inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize text-foreground">
      <span className={cn('h-1.5 w-1.5 rounded-full', statusDotClass(status))} />
      {status.replace(/_/g, ' ')}
    </span>
  )
}

function formatShortDate(iso: string): string {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default function MyMentoringPage() {
  const { currentUser, setAuthModalOpen } = useApp()
  const [data, setData] = useState<LearnerPayload | null>(null)
  const [mentorData, setMentorData] = useState<MentorPayload | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<MainTab>('programs')
  const [voucherFilter, setVoucherFilter] = useState<VoucherFilter>('all')
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [revealingId, setRevealingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [updatingBenId, setUpdatingBenId] = useState<string | null>(null)

  const fetchPortal = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const [meRes, mentorRes] = await Promise.all([
        fetch('/api/mentoring/me', { cache: 'no-store' }),
        fetch('/api/mentoring/mentor', { cache: 'no-store' }),
      ])
      if (meRes.status === 401) {
        setAuthRequired(true)
        setData(null)
        setMentorData(null)
        return
      }
      setAuthRequired(false)
      let nextData: LearnerPayload | null = null
      if (meRes.ok) {
        nextData = (await meRes.json()) as LearnerPayload
        setData(nextData)
      }
      if (mentorRes.ok) {
        setMentorData((await mentorRes.json()) as MentorPayload)
      } else {
        setMentorData(null)
      }
      if (!isRefresh && nextData && nextData.beneficiaries.length === 0) {
        if (nextData.applications.length > 0) setActiveTab('applications')
        else if ((nextData.openPrograms?.length ?? 0) > 0) setActiveTab('open')
      }
    } catch {
      setNotice({ type: 'err', text: 'Unable to load voucher programs. Please try again.' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void fetchPortal(false)
  }, [fetchPortal, currentUser?.username])

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text })
    setTimeout(() => setNotice((cur) => (cur?.text === text ? null : cur)), 4000)
  }

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600)
    } catch {
      showNotice('err', 'Could not copy to clipboard.')
    }
  }

  const revealVoucher = async (voucherId: string) => {
    setRevealingId(voucherId)
    try {
      const res = await fetch('/api/mentoring/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reveal_voucher', voucherId }),
      })
      const json = (await res.json()) as { code?: string; error?: string }
      if (res.ok && json.code) {
        setRevealed((prev) => ({ ...prev, [voucherId]: json.code! }))
        showNotice('ok', 'Voucher code revealed.')
      } else {
        showNotice('err', json.error || 'Could not reveal voucher code.')
      }
    } finally {
      setRevealingId(null)
    }
  }

  const handleMentorToggleApprove = async (
    ben: MentorPayload['beneficiaries'][number],
    nextApproved: boolean
  ) => {
    setUpdatingBenId(ben.id)
    try {
      const res = await fetch('/api/mentoring/mentor', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          beneficiaryId: ben.id,
          mentorApprovedForVoucher: nextApproved,
        }),
      })
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string }
        showNotice('err', j.error || 'Failed to update scholar status.')
        return
      }
      setMentorData((prev) =>
        prev
          ? {
              ...prev,
              beneficiaries: prev.beneficiaries.map((item) =>
                item.id === ben.id ? { ...item, mentorApprovedForVoucher: nextApproved } : item
              ),
            }
          : prev
      )
      showNotice(
        'ok',
        nextApproved
          ? `Approved ${ben.fullName} for certification voucher.`
          : `Removed voucher approval for ${ben.fullName}.`
      )
    } finally {
      setUpdatingBenId(null)
    }
  }

  const upcomingSessions = useMemo(() => {
    if (!data) return []
    return [...data.sessions].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
  }, [data])

  const openPrograms = data?.openPrograms ?? []

  const voucherCounts = useMemo(() => {
    const bens = data?.beneficiaries ?? []
    let ready = 0
    let progress = 0
    let redeemed = 0
    for (const b of bens) {
      const used = b.certificationEarned || b.voucher?.status === 'used' || b.status === 'certified'
      if (used) redeemed++
      else if (b.voucher) ready++
      else progress++
    }
    return { all: bens.length, ready, progress, redeemed }
  }, [data?.beneficiaries])

  const filteredBeneficiaries = useMemo(() => {
    const bens = data?.beneficiaries ?? []
    if (voucherFilter === 'all') return bens
    return bens.filter((b) => {
      const used = b.certificationEarned || b.voucher?.status === 'used' || b.status === 'certified'
      if (voucherFilter === 'redeemed') return used
      if (voucherFilter === 'ready') return Boolean(b.voucher) && !used
      return !b.voucher && !used
    })
  }, [data?.beneficiaries, voucherFilter])

  if (loading) {
    return (
      <div className="container-page py-8">
        <div className="h-36 animate-pulse rounded-2xl bg-brand-navy/90" />
        <div className="liquid-glass-sidebar mt-6 h-56 animate-pulse rounded-2xl" />
      </div>
    )
  }

  if (authRequired || !data) {
    return (
      <div className="container-page py-16">
        <div className="mx-auto max-w-lg overflow-hidden rounded-3xl">
          <div className="border-b border-slate-800/80 bg-brand-navy px-6 py-6 text-white">
            <span className="inline-flex items-center rounded-md bg-brand-orange px-2.5 py-1 text-[11px] font-semibold text-brand-navy">
              Voucher Programs
            </span>
            <h1 className="mt-3 font-heading text-xl font-bold tracking-tight text-white">
              My Mentoring &amp; Voucher Programs
            </h1>
            <p className="mt-1.5 text-left text-xs leading-relaxed text-slate-300">
              Sign in to view your certification voucher applications, active cohorts, and assigned exam vouchers.
            </p>
          </div>
          <div className="liquid-glass-sidebar rounded-b-3xl border-t-0 p-6">
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="btn-primary w-full rounded-full py-2.5 text-sm font-semibold"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (data.emailRequired || !data.email) {
    return (
      <div className="container-page py-16">
        <div className="mx-auto max-w-lg overflow-hidden rounded-3xl">
          <div className="border-b border-slate-800/80 bg-brand-navy px-6 py-6 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-[11px] font-semibold text-brand-navy">
              <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
              Email Required
            </span>
            <h1 className="mt-3 font-heading text-xl font-bold tracking-tight text-white">
              Add your email to access Voucher Programs
            </h1>
            <p className="mt-1.5 text-left text-xs leading-relaxed text-slate-300">
              Your account (@{data.username}) needs a valid email address before opening My Mentoring &amp; Voucher Programs so we can deliver exam vouchers and status updates.
            </p>
          </div>
          <div className="liquid-glass-sidebar flex flex-col gap-2.5 rounded-b-3xl border-t-0 p-6">
            <Link
              href={`/profile/${data.username}`}
              className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold"
            >
              <FacetedGlyph kind="mail" onAccent className="h-4 w-4" />
              Add email in my profile
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const hasSidebarContent = upcomingSessions.length > 0 || data.announcements.length > 0

  const tabs: Array<{ id: MainTab; label: string; count: number }> = [
    { id: 'programs', label: 'My Programs & Vouchers', count: data.beneficiaries.length },
    { id: 'applications', label: 'Applications', count: data.applications.length },
    ...(openPrograms.length > 0
      ? [{ id: 'open' as MainTab, label: 'Open Programs', count: openPrograms.length }]
      : []),
    ...(mentorData
      ? [{ id: 'mentor' as MainTab, label: 'Mentor', count: mentorData.beneficiaries.length }]
      : []),
  ]

  return (
    <div className="container-page py-8">
      {/* AIHubTools Navy Header Banner */}
      <section
        aria-label="My Mentoring and Voucher Programs"
        className="relative mb-6 overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8"
      >
        <div className="relative flex items-center justify-between gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[26px]">
                My Voucher Programs
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy">
                Mentoring
              </span>
            </div>
            <p className="mt-2 text-left text-sm leading-relaxed text-slate-300 md:whitespace-nowrap">
              Track your certification scholarship applications, cohort progress, and assigned exam vouchers.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href={`/profile/${data.username}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <FacetedGlyph kind="chevron-left" onAccent className="h-3 w-3" />
                @{data.username}
              </Link>
              <button
                type="button"
                onClick={() => void fetchPortal(true)}
                disabled={refreshing}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15 disabled:opacity-50"
              >
                <FacetedGlyph
                  kind="refresh"
                  onAccent
                  className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
                />
                {refreshing ? 'Syncing' : 'Refresh'}
              </button>
            </div>
          </div>

          <div aria-hidden="true" className="hidden shrink-0 items-center justify-center sm:flex">
            <FacetedArt
              kind="banner-layers"
              size={140}
              className="h-[96px] w-[124px]"
            />
          </div>
        </div>
      </section>

      {/* Inline Feedback Notice */}
      {notice && (
        <div
          role="status"
          className="liquid-glass-sidebar mb-5 flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs"
        >
          <span className="flex items-center gap-2 font-medium text-foreground">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                notice.type === 'ok' ? 'bg-emerald-500' : 'bg-rose-500'
              )}
            />
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Dismiss"
          >
            <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-3.5">
        {tabs.map((tab) => {
          const selected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition-all',
                selected
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'liquid-glass-chip text-muted-foreground hover:text-foreground'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'font-mono text-[11px] tabular-nums',
                  selected ? 'text-white/85' : 'text-muted-foreground'
                )}
              >
                {tab.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Main Content (2-column ONLY when sessions/announcements exist; single clean column otherwise) */}
      <div className={cn('grid items-start gap-6', hasSidebarContent ? 'lg:grid-cols-12' : 'grid-cols-1')}>
        <div className={cn('min-w-0 space-y-4', hasSidebarContent && 'lg:col-span-8')}>
          {/* TAB 1: MY PROGRAMS & VOUCHERS (AIHubTools Brand-Navy + Orange Horizontal Tickets) */}
          {activeTab === 'programs' && (
            <div className="space-y-6">
              {data.beneficiaries.length > 0 && (
                <div className="space-y-4">
                  {/* Status Filter Pills */}
                  {data.beneficiaries.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'all', label: 'All Vouchers', count: voucherCounts.all },
                          { id: 'ready', label: 'Ongoing / Ready', count: voucherCounts.ready },
                          { id: 'progress', label: 'In Progress', count: voucherCounts.progress },
                          { id: 'redeemed', label: 'Used / Certified', count: voucherCounts.redeemed },
                        ] as const
                      )
                        .filter((f) => f.id === 'all' || f.count > 0)
                        .map((f) => {
                          const active = voucherFilter === f.id
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setVoucherFilter(f.id)}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition-all',
                                active
                                  ? 'bg-foreground text-background shadow-sm'
                                  : 'liquid-glass-chip text-muted-foreground hover:text-foreground'
                              )}
                            >
                              <span>{f.label}</span>
                              <span className="font-mono text-[11px] opacity-75">{f.count}</span>
                            </button>
                          )
                        })}
                    </div>
                  )}

                  <div
                    className={cn(
                      'grid gap-4 md:grid-cols-2',
                      !hasSidebarContent && 'xl:grid-cols-3'
                    )}
                  >
                    {filteredBeneficiaries.map((b) => (
                      <VoucherTicketCard
                        key={b.id}
                        beneficiary={b}
                        revealedCode={b.voucher ? revealed[b.voucher.id] : undefined}
                        revealing={Boolean(b.voucher && revealingId === b.voucher.id)}
                        copied={Boolean(b.voucher && copiedId === `v-${b.voucher.id}`)}
                        onReveal={(voucherId) => void revealVoucher(voucherId)}
                        onCopy={(copyKey, value) => void copyText(copyKey, value)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Upcoming Certification Voucher Tickets: 3 per line on desktop (Cisco vibrant + 5 disabled) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-heading text-sm font-bold text-foreground">
                      Upcoming Voucher Drops
                    </h2>
                    <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-orange">
                      {UPCOMING_VOUCHER_TICKETS.length}
                    </span>
                  </div>
                  {openPrograms.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('open')}
                      className="text-xs font-semibold text-brand-orange hover:underline"
                    >
                      View open programs ({openPrograms.length}) →
                    </button>
                  )}
                </div>

                <div
                  className={cn(
                    'grid gap-4 md:grid-cols-2',
                    !hasSidebarContent && 'xl:grid-cols-3'
                  )}
                >
                  {UPCOMING_VOUCHER_TICKETS.map((item) => (
                    <UpcomingVoucherTicket key={item.id} item={item} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: APPLICATIONS (Advanced Executive Liquid Glass Tracker — Horizontal on Web, Vertical on Mobile) */}
          {activeTab === 'applications' && (
            <div className="space-y-5">
              {/* Brand-Navy Executive Application Command Strip */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-5 py-4 text-white shadow-sm dark:border-white/10 sm:px-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-brand-orange/20 blur-3xl"
                />
                <div className="relative flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-orange/20 ring-1 ring-brand-orange/40">
                      <FacetedGlyph kind="file" onAccent className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-left text-[10px] font-bold uppercase tracking-[0.14em] text-brand-orange">
                        Scholarship Admissions
                      </p>
                      <h2 className="font-heading text-base font-bold text-white">
                        Application Progress Tracker
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    {[
                      { label: 'Submitted', value: data.applications.length },
                      {
                        label: 'In Review',
                        value: data.applications.filter(
                          (a) =>
                            a.status === 'submitted' ||
                            a.status === 'under_review' ||
                            a.status === 'shortlisted' ||
                            a.status === 'waitlisted'
                        ).length,
                      },
                      {
                        label: 'Accepted',
                        value: data.applications.filter((a) => a.status === 'accepted').length,
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-center backdrop-blur-md"
                      >
                        <p className="font-heading text-sm font-extrabold tabular-nums text-white">
                          {stat.value}
                        </p>
                        <p className="text-[10px] font-medium text-slate-300">{stat.label}</p>
                      </div>
                    ))}
                    {openPrograms.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('open')}
                        className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
                      >
                        <FacetedGlyph kind="sparkles" onAccent className="h-3.5 w-3.5" />
                        Apply Now
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {data.applications.length === 0 ? (
                <div className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
                    <div>
                      <h3 className="font-heading text-base font-bold text-foreground">
                        How your scholarship application progresses
                      </h3>
                      <p className="mt-0.5 text-left text-xs text-muted-foreground">
                        Submit your first voucher application to activate live stage tracking below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab(openPrograms.length > 0 ? 'open' : 'programs')}
                      className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                    >
                      <FacetedGlyph kind="key" className="h-3.5 w-3.5" />
                      {openPrograms.length > 0
                        ? `Open Programs (${openPrograms.length})`
                        : 'View Upcoming Vouchers'}
                    </button>
                  </div>

                  {/* Responsive Glass Stage Cards Timeline: Horizontal on Web (md+), Vertical on Mobile */}
                  <ol className="relative space-y-4 pl-2 md:grid md:grid-cols-4 md:gap-4 md:space-y-0 md:pl-0">
                    {/* Desktop horizontal gradient rail */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[15px] hidden h-[2px] bg-gradient-to-r from-brand-orange via-brand-orange/40 to-foreground/15 md:block"
                    />
                    {[
                      {
                        step: '01',
                        icon: 'checklist' as const,
                        title: 'Submit Formulaire',
                        status: 'Start here',
                        desc: 'Pick your track, share your goals & get a reference code.',
                      },
                      {
                        step: '02',
                        icon: 'target' as const,
                        title: 'OR Evaluation',
                        status: 'TOPSIS + Human',
                        desc: 'Scored on motivation, readiness, commitment & track fit.',
                      },
                      {
                        step: '03',
                        icon: 'graduation' as const,
                        title: 'Cohort Admission',
                        status: 'Seat confirmed',
                        desc: 'Join your track cohort with mentor guidance & labs.',
                      },
                      {
                        step: '04',
                        icon: 'key' as const,
                        title: 'Exam Voucher',
                        status: '100% Exam',
                        desc: 'Complete milestones to unlock your exam voucher ticket.',
                      },
                    ].map((node, i, arr) => {
                      const isLast = i === arr.length - 1
                      return (
                        <li
                          key={node.step}
                          className="relative flex gap-3.5 md:flex-col md:items-center md:gap-3"
                        >
                          {/* Mobile vertical spine */}
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute left-[15px] top-8 h-[calc(100%+8px)] w-[2px] border-l-2 border-dashed border-brand-orange/35 md:hidden"
                            />
                          )}

                          {/* Milestone Node */}
                          <span
                            className={cn(
                              'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold shadow-sm',
                              i === 0
                                ? 'bg-brand-orange text-white ring-4 ring-brand-orange/25'
                                : 'border border-border bg-background text-muted-foreground'
                            )}
                          >
                            {node.step}
                          </span>

                          {/* Glass Stage Card */}
                          <div
                            className={cn(
                              'liquid-glass-vault flex-1 rounded-2xl p-4 transition-colors md:w-full md:text-center',
                              i === 0 && 'border-brand-orange/35 bg-brand-orange/[0.04]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 md:justify-center">
                              <FacetedGlyph kind={node.icon} className="h-4 w-4 text-brand-orange" />
                              <span
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                  i === 0
                                    ? 'bg-brand-orange/15 text-brand-orange'
                                    : 'bg-foreground/[0.06] text-muted-foreground'
                                )}
                              >
                                {node.status}
                              </span>
                            </div>
                            <p className="mt-2 font-heading text-xs font-bold text-foreground sm:text-[13px]">
                              {node.title}
                            </p>
                            <p className="mt-1 text-left text-[11px] leading-relaxed text-muted-foreground md:text-center">
                              {node.desc}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.applications.map((app) => {
                    const idx = stageIndex(app.status)
                    const closedNegative = app.status === 'rejected' || app.status === 'withdrawn'
                    const timelineStages = [
                      {
                        label: 'Submitted',
                        icon: 'checklist' as const,
                        meta: formatShortDate(app.submittedAt),
                        desc: `Ref ${app.referenceCode} logged.`,
                      },
                      {
                        label: 'Under Review',
                        icon: 'target' as const,
                        meta: idx > 1 ? 'Done' : idx === 1 ? 'Active' : 'Pending',
                        desc: 'OR TOPSIS & panel review.',
                      },
                      {
                        label: app.status === 'waitlisted' ? 'Waitlisted' : 'Shortlisted',
                        icon: 'award' as const,
                        meta: idx > 2 ? 'Done' : idx === 2 ? 'Current' : 'Next',
                        desc:
                          app.status === 'waitlisted'
                            ? 'Priority seat waitlist.'
                            : 'Ranked for cohort seat.',
                      },
                      {
                        label: 'Accepted',
                        icon: 'key' as const,
                        meta: idx >= 3 ? 'Enrolled' : 'Final',
                        desc: 'Cohort & voucher unlocked.',
                      },
                    ]

                    return (
                      <article
                        key={app.id}
                        className="liquid-glass-sidebar overflow-hidden rounded-3xl"
                      >
                        {/* Elevated Card Header Band */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-foreground/[0.02] px-5 py-4 dark:bg-white/[0.02] sm:px-6">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {app.partner?.name && (
                                <span className="inline-flex items-center rounded-md bg-brand-navy px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-orange">
                                  {app.partner.name}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => void copyText(`ref-${app.id}`, app.referenceCode)}
                                className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground transition-colors hover:border-brand-orange/45"
                                title="Copy reference code"
                              >
                                {app.referenceCode}
                                <FacetedGlyph
                                  kind={copiedId === `ref-${app.id}` ? 'check' : 'copy'}
                                  className="h-3 w-3 text-brand-orange"
                                />
                              </button>
                              {app.track?.name && (
                                <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                  {app.track.name}
                                </span>
                              )}
                            </div>

                            <h3 className="mt-2 font-heading text-base font-bold text-foreground sm:text-lg">
                              {app.program?.title || 'Voucher Program'}
                            </h3>
                          </div>

                          <div className="flex items-center gap-2">
                            <StatusPill status={app.status} />
                            {app.partner?.slug && app.program?.slug && (
                              <Link
                                href={`/mentoring/${app.partner.slug}/${app.program.slug}`}
                                className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                              >
                                View
                                <FacetedGlyph kind="external" className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        </div>

                        {/* Responsive Glass Stage Cards Timeline */}
                        <div className="p-5 sm:p-6">
                          {closedNegative ? (
                            <ol className="relative space-y-4 pl-1 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 md:pl-0">
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute left-[25%] right-[25%] top-[15px] hidden h-[2px] bg-rose-500/40 md:block"
                              />
                              <li className="relative flex gap-3.5 md:flex-col md:items-center md:gap-3">
                                <span
                                  aria-hidden="true"
                                  className="absolute left-[15px] top-8 h-[calc(100%+8px)] w-[2px] bg-rose-500/35 md:hidden"
                                />
                                <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-orange text-white shadow-sm">
                                  <FacetedGlyph kind="check" onAccent className="h-4 w-4" />
                                </span>
                                <div className="liquid-glass-vault flex-1 rounded-2xl p-4 md:w-full md:text-center">
                                  <p className="font-heading text-xs font-bold text-foreground">
                                    Application Submitted · {formatShortDate(app.submittedAt)}
                                  </p>
                                  <p className="mt-1 text-left text-[11px] text-muted-foreground md:text-center">
                                    Reference {app.referenceCode} received for review.
                                  </p>
                                </div>
                              </li>
                              <li className="relative flex gap-3.5 md:flex-col md:items-center md:gap-3">
                                <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white ring-4 ring-rose-500/20">
                                  <FacetedGlyph kind="close" onAccent className="h-4 w-4" />
                                </span>
                                <div className="liquid-glass-vault flex-1 rounded-2xl border-rose-500/30 bg-rose-500/[0.04] p-4 md:w-full md:text-center">
                                  <p className="font-heading text-xs font-bold capitalize text-rose-600 dark:text-rose-400">
                                    Application {app.status}
                                  </p>
                                  <p className="mt-1 text-left text-[11px] text-muted-foreground md:text-center">
                                    This cycle is closed. You can apply to other open voucher programs.
                                  </p>
                                </div>
                              </li>
                            </ol>
                          ) : (
                            <ol className="relative space-y-4 pl-1 md:grid md:grid-cols-4 md:gap-4 md:space-y-0 md:pl-0">
                              {/* Desktop horizontal track + orange filled rail */}
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[15px] hidden h-[2px] bg-foreground/12 md:block"
                              />
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute left-[12.5%] top-[15px] hidden h-[2px] bg-gradient-to-r from-brand-orange to-amber-500 transition-[width] duration-500 md:block"
                                style={{ width: `${(idx / (timelineStages.length - 1)) * 75}%` }}
                              />

                              {timelineStages.map((stage, sIdx) => {
                                const passed = sIdx < idx
                                const current = sIdx === idx
                                const isLast = sIdx === timelineStages.length - 1
                                return (
                                  <li
                                    key={stage.label}
                                    className="relative flex gap-3.5 md:flex-col md:items-center md:gap-3"
                                  >
                                    {/* Mobile vertical spine */}
                                    {!isLast && (
                                      <span
                                        aria-hidden="true"
                                        className={cn(
                                          'absolute left-[15px] top-8 h-[calc(100%+8px)] w-[2px] transition-colors md:hidden',
                                          passed ? 'bg-brand-orange' : 'bg-foreground/12'
                                        )}
                                      />
                                    )}

                                    {/* Stage Circle Node */}
                                    <span
                                      className={cn(
                                        'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold transition-all',
                                        passed
                                          ? 'border-brand-orange bg-brand-orange text-white shadow-sm'
                                          : current
                                            ? 'border-brand-orange bg-brand-navy text-brand-orange ring-4 ring-brand-orange/25'
                                            : 'border-border bg-background text-muted-foreground'
                                      )}
                                    >
                                      {passed ? (
                                        <FacetedGlyph kind="check" onAccent className="h-4 w-4" />
                                      ) : (
                                        `0${sIdx + 1}`
                                      )}
                                    </span>

                                    {/* Glass Stage Card */}
                                    <div
                                      className={cn(
                                        'liquid-glass-vault flex-1 rounded-2xl p-3.5 transition-all md:w-full md:text-center',
                                        current && 'border-brand-orange/45 bg-brand-orange/[0.05] shadow-sm',
                                        passed && 'border-emerald-500/25'
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-2 md:flex-col md:justify-center md:gap-1">
                                        <p
                                          className={cn(
                                            'font-heading text-xs sm:text-[13px]',
                                            current
                                              ? 'font-bold text-foreground'
                                              : passed
                                                ? 'font-semibold text-foreground/90'
                                                : 'font-medium text-muted-foreground'
                                          )}
                                        >
                                          {stage.label}
                                        </p>
                                        <span
                                          className={cn(
                                            'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                            current
                                              ? 'bg-brand-orange/15 text-brand-orange'
                                              : passed
                                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                                : 'bg-foreground/[0.05] text-muted-foreground/75'
                                          )}
                                        >
                                          {stage.meta}
                                        </span>
                                      </div>
                                      <p
                                        className={cn(
                                          'mt-1.5 text-left text-[11px] leading-relaxed md:text-center',
                                          current || passed ? 'text-muted-foreground' : 'text-muted-foreground/65'
                                        )}
                                      >
                                        {stage.desc}
                                      </p>
                                    </div>
                                  </li>
                                )
                              })}
                            </ol>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: OPEN VOUCHER PROGRAMS (Binance Ticket Style) */}
          {activeTab === 'open' && openPrograms.length > 0 && (
            <div className={cn('grid gap-4 md:grid-cols-2', !hasSidebarContent && 'xl:grid-cols-3')}>
              {openPrograms.map((prog) => (
                <OpenVoucherProgramTicket key={prog.id} program={prog} />
              ))}
            </div>
          )}

          {/* TAB 4: MENTOR WORKSPACE */}
          {activeTab === 'mentor' && mentorData && (
            <div className="liquid-glass-sidebar overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-6 py-4">
                <div>
                  <h2 className="font-heading text-sm font-bold text-foreground">
                    Assigned Scholars
                  </h2>
                  <p className="mt-0.5 text-left text-xs text-muted-foreground">
                    {mentorData.mentor.fullName} · {mentorData.mentor.headline}
                  </p>
                </div>
                <span className="font-mono text-xs text-muted-foreground">
                  {mentorData.beneficiaries.length} scholars
                </span>
              </div>
              {mentorData.beneficiaries.length === 0 ? (
                <p className="px-6 py-10 text-center text-xs text-muted-foreground">
                  No scholars assigned yet.
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {mentorData.beneficiaries.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-left text-sm font-semibold text-foreground">
                          {b.fullName}
                        </p>
                        <p className="mt-0.5 truncate text-left text-xs text-muted-foreground">
                          {b.email} · Progress {b.progressPct}% · Attendance {b.attendancePct}% · Score {b.assessmentScore}%
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <StatusPill status={b.mentorApprovedForVoucher ? 'certified' : 'under_review'} />
                        <button
                          type="button"
                          disabled={updatingBenId === b.id}
                          onClick={() =>
                            void handleMentorToggleApprove(b, !b.mentorApprovedForVoucher)
                          }
                          className="liquid-glass-btn inline-flex h-8 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
                        >
                          {updatingBenId === b.id
                            ? 'Saving...'
                            : b.mentorApprovedForVoucher
                              ? 'Revoke'
                              : 'Approve voucher'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: Rendered ONLY when user has active Sessions or Cohort Announcements */}
        {hasSidebarContent && (
          <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-4">
            {upcomingSessions.length > 0 && (
              <section className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
                  <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Upcoming Sessions
                  </h2>
                  <FacetedGlyph kind="calendar" className="h-3.5 w-3.5 text-brand-orange" />
                </div>
                <div className="divide-y divide-border/50">
                  {upcomingSessions.map((s) => {
                    const dt = new Date(s.scheduledAt)
                    return (
                      <div key={s.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="w-10 shrink-0 rounded-lg border border-border/70 bg-background/60 py-1 text-center">
                            <p className="text-center text-[9px] font-bold uppercase text-brand-orange">
                              {dt.toLocaleDateString('en-US', { month: 'short' })}
                            </p>
                            <p className="text-center font-heading text-sm font-bold leading-tight text-foreground">
                              {dt.getDate()}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-left text-xs font-semibold text-foreground">
                              {s.title}
                            </p>
                            <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                              {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {s.durationMinutes ? ` · ${s.durationMinutes} min` : ''}
                            </p>
                          </div>
                        </div>
                        {s.meetingUrl && (
                          <a
                            href={s.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 text-xs font-semibold text-brand-orange hover:underline"
                          >
                            Join
                          </a>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {data.announcements.length > 0 && (
              <section className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
                  <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Program Updates
                  </h2>
                  <FacetedGlyph kind="megaphone" className="h-3.5 w-3.5 text-brand-orange" />
                </div>
                <div className="divide-y divide-border/50">
                  {data.announcements.map((ann) => (
                    <article key={ann.id} className="px-5 py-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-xs font-semibold text-foreground">{ann.title}</h3>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {formatShortDate(ann.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-left text-xs leading-relaxed text-muted-foreground">
                        {ann.body}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
