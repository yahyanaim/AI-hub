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
  type UpcomingVoucherItem,
  type VoucherTicketBeneficiary,
} from '@/components/mentoring/VoucherTicketCard'
import {
  VoucherGuideDrawer,
  VoucherGuidePanel,
  type DrawerApplicationRecord,
  type VoucherDrawerSelection,
} from '@/components/mentoring/VoucherGuideDrawer'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

interface LearnerPayload {
  username: string
  email?: string | null
  emailRequired?: boolean
  applications: DrawerApplicationRecord[]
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
  voucherDrops?: UpcomingVoucherItem[]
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

type MainTab = 'programs' | 'open' | 'mentor'
type VoucherFilter = 'all' | 'ready' | 'progress' | 'redeemed'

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
  const [inspected, setInspected] = useState<VoucherDrawerSelection | null>(null)

  const fetchPortal = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const meRes = await fetch('/api/mentoring/me', { cache: 'no-store' })
      if (meRes.status === 401) {
        setAuthRequired(true)
        setData(null)
        setMentorData(null)
        return
      }
      setAuthRequired(false)
      let nextData: (LearnerPayload & { isMentor?: boolean }) | null = null
      if (meRes.ok) {
        nextData = (await meRes.json()) as LearnerPayload & { isMentor?: boolean }
        setData(nextData)
      }
      if (nextData?.isMentor) {
        const mentorRes = await fetch('/api/mentoring/mentor', { cache: 'no-store' })
        if (mentorRes.ok) {
          setMentorData((await mentorRes.json()) as MentorPayload)
        } else {
          setMentorData(null)
        }
      } else {
        setMentorData(null)
      }
      if (!isRefresh && nextData && nextData.beneficiaries.length === 0 && nextData.applications.length === 0) {
        if ((nextData.openPrograms?.length ?? 0) > 0) setActiveTab('open')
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

  // Map programId -> application so opening a voucher ticket combines its real application timeline
  const applicationByProgramId = useMemo(() => {
    const map = new Map<string, DrawerApplicationRecord>()
    for (const app of data?.applications ?? []) {
      const pid = app.program?.id
      if (pid && !map.has(pid)) map.set(pid, app)
    }
    return map
  }, [data?.applications])

  // Applications that do NOT yet have a beneficiary voucher card (so users still track & open them in the sidebar)
  const standaloneApplications = useMemo(() => {
    const benProgramIds = new Set(
      (data?.beneficiaries ?? []).map((b) => b.program?.id).filter((x): x is string => Boolean(x))
    )
    return (data?.applications ?? []).filter((app) => !app.program?.id || !benProgramIds.has(app.program.id))
  }, [data?.applications, data?.beneficiaries])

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

  const inspectedBeneficiaryVoucherId =
    inspected?.kind === 'beneficiary'
      ? inspected.beneficiary.voucher?.id
      : inspected?.kind === 'application'
        ? inspected.beneficiary?.voucher?.id
        : undefined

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
    {
      id: 'programs',
      label: 'Voucher Hub',
      count: data.beneficiaries.length + standaloneApplications.length,
    },
    ...(openPrograms.length > 0
      ? [{ id: 'open' as MainTab, label: 'Open Programs', count: openPrograms.length }]
      : []),
    ...(mentorData
      ? [{ id: 'mentor' as MainTab, label: 'Mentor', count: mentorData.beneficiaries.length }]
      : []),
  ]

  return (
    <div className="flex w-full items-stretch overflow-x-hidden">
      <div className="min-w-0 flex-1">
        <div className="container-page py-6 sm:py-8">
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
              Click any active voucher ticket to view program details, evaluation steps, and your application timeline.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link
                href={`/profile/${data.username}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 text-xs font-semibold text-white backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-all hover:border-brand-orange/60 hover:bg-white/25"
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

      {/* Tabs (shown only when multiple workspaces exist, e.g. Open Programs or Mentor) */}
      {tabs.length > 1 && (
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
      )}

      {/* Main Content */}
      <div className={cn('grid items-start gap-6', hasSidebarContent ? 'lg:grid-cols-12' : 'grid-cols-1')}>
        <div className={cn('min-w-0 space-y-6', hasSidebarContent && 'lg:col-span-8')}>
          {/* TAB 1: VOUCHER HUB (Active Vouchers + Pending Applications + Upcoming Drops) */}
          {activeTab === 'programs' && (
            <div className="space-y-6">
              {/* Active / Assigned Vouchers */}
              {data.beneficiaries.length > 0 && (
                <div className="space-y-4">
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
                      'grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2',
                      !hasSidebarContent && !inspected && 'xl:grid-cols-3'
                    )}
                  >
                    {filteredBeneficiaries.map((b) => {
                      const matchingApp = b.program?.id
                        ? applicationByProgramId.get(b.program.id) ?? null
                        : null
                      const isInspected =
                        inspected?.kind === 'beneficiary' && inspected.beneficiary.id === b.id
                      return (
                        <VoucherTicketCard
                          key={b.id}
                          beneficiary={b}
                          revealedCode={b.voucher ? revealed[b.voucher.id] : undefined}
                          revealing={Boolean(b.voucher && revealingId === b.voucher.id)}
                          copied={Boolean(b.voucher && copiedId === `v-${b.voucher.id}`)}
                          isInspected={isInspected}
                          onInspect={() =>
                            setInspected({
                              kind: 'beneficiary',
                              beneficiary: b,
                              application: matchingApp,
                            })
                          }
                          onReveal={(voucherId) => void revealVoucher(voucherId)}
                          onCopy={(copyKey, value) => void copyText(copyKey, value)}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Pending Applications (merged cleanly — click any card to open its full timeline & program guide in the sidebar) */}
              {standaloneApplications.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <h2 className="font-heading text-sm font-bold text-foreground">
                      Submitted Applications
                    </h2>
                    <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-orange">
                      {standaloneApplications.length}
                    </span>
                  </div>

                  <div
                    className={cn(
                      'grid grid-cols-1 gap-3 md:grid-cols-2',
                      !hasSidebarContent && !inspected && 'xl:grid-cols-3'
                    )}
                  >
                    {standaloneApplications.map((app) => {
                      const isInspected =
                        inspected?.kind === 'application' && inspected.application.id === app.id
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => setInspected({ kind: 'application', application: app })}
                          className={cn(
                            'liquid-glass-sidebar group flex flex-col justify-between rounded-2xl p-4 text-left transition-all hover:border-brand-orange/45',
                            isInspected && 'border-brand-orange/60 ring-2 ring-brand-orange/20'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-heading text-sm font-bold text-foreground">
                                {app.program?.title || 'Voucher Program'}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {app.partner?.name || 'Partner'}
                                {app.track?.name ? ` · ${app.track.name}` : ''}
                              </p>
                            </div>
                            <StatusPill status={app.status} />
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-[11px]">
                            <span className="font-mono font-semibold text-brand-orange">
                              {app.referenceCode}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground group-hover:text-foreground">
                              Timeline &amp; Guide
                              <FacetedGlyph kind="chevron-right" className="h-3 w-3" />
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Upcoming Certification Voucher Tickets: 3 per line on desktop (Cisco vibrant + 5 disabled) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-heading text-sm font-bold text-foreground">
                      Live &amp; Upcoming Voucher Drops
                    </h2>
                    <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-orange">
                      {(data.voucherDrops && data.voucherDrops.length > 0 ? data.voucherDrops : UPCOMING_VOUCHER_TICKETS).length}
                    </span>
                  </div>
                  {openPrograms.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('open')}
                      className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
                    >
                      View open programs ({openPrograms.length})
                      <FacetedGlyph kind="arrow" className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div
                  className={cn(
                    'grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2',
                    !hasSidebarContent && !inspected && 'xl:grid-cols-3'
                  )}
                >
                  {(data.voucherDrops && data.voucherDrops.length > 0 ? data.voucherDrops : UPCOMING_VOUCHER_TICKETS).map((item) => {
                    const interactive = item.state === 'live' || item.state === 'preview' || (item.state === undefined && Boolean(item.featured))
                    return (
                      <UpcomingVoucherTicket
                        key={item.id}
                        item={item}
                        isInspected={inspected?.kind === 'upcoming' && inspected.item.id === item.id}
                        onInspect={
                          interactive
                            ? () => setInspected({ kind: 'upcoming', item })
                            : undefined
                        }
                      />
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: OPEN VOUCHER PROGRAMS */}
          {activeTab === 'open' && openPrograms.length > 0 && (
            <div className={cn('grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2', !hasSidebarContent && !inspected && 'xl:grid-cols-3')}>
              {openPrograms.map((prog) => (
                <OpenVoucherProgramTicket
                  key={prog.id}
                  program={prog}
                  isInspected={inspected?.kind === 'open_program' && inspected.program.id === prog.id}
                  onInspect={() =>
                    setInspected({
                      kind: 'open_program',
                      program: prog,
                      application: applicationByProgramId.get(prog.id) ?? null,
                    })
                  }
                />
              ))}
            </div>
          )}

          {/* TAB 3: MENTOR WORKSPACE */}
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
                        {s.meetingUrl && /^https?:\/\//i.test(s.meetingUrl) && (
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
      </div>

      {/* Right docked push panel on desktop (lg+) — sits cleanly under the sticky navbar */}
      <div
        className={cn(
          'hidden shrink-0 transition-[width,opacity] duration-300 ease-out lg:block',
          inspected
            ? 'w-[416px] pr-4 pt-8 pb-4 opacity-100 xl:w-[456px]'
            : 'pointer-events-none w-0 overflow-hidden opacity-0'
        )}
      >
        {inspected && (
          <aside
            aria-label="Voucher details"
            className="sticky top-[6.25rem] z-30 h-[calc(100dvh-7.25rem)] w-[400px] xl:w-[440px]"
          >
            <VoucherGuidePanel
              selection={inspected}
              userEmail={data.email}
              revealedCode={inspectedBeneficiaryVoucherId ? revealed[inspectedBeneficiaryVoucherId] : undefined}
              revealing={Boolean(inspectedBeneficiaryVoucherId && revealingId === inspectedBeneficiaryVoucherId)}
              copiedId={copiedId}
              onClose={() => setInspected(null)}
              onReveal={(voucherId) => void revealVoucher(voucherId)}
              onCopy={(copyKey, value) => void copyText(copyKey, value)}
            />
          </aside>
        )}
      </div>

      {/* Mobile / Tablet Non-Blocking Slide Drawer (< lg) — exact Courses opening */}
      <VoucherGuideDrawer
        selection={inspected}
        userEmail={data.email}
        revealedCode={inspectedBeneficiaryVoucherId ? revealed[inspectedBeneficiaryVoucherId] : undefined}
        revealing={Boolean(inspectedBeneficiaryVoucherId && revealingId === inspectedBeneficiaryVoucherId)}
        copiedId={copiedId}
        onClose={() => setInspected(null)}
        onReveal={(voucherId) => void revealVoucher(voucherId)}
        onCopy={(copyKey, value) => void copyText(copyKey, value)}
      />
    </div>
  )
}
