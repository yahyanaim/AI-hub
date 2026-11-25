'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import {
  OpenVoucherProgramTicket,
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
          {/* TAB 1: MY PROGRAMS & VOUCHERS (Exact Binance Horizontal Ticket + Apple Liquid Glass) */}
          {activeTab === 'programs' && (
            <>
              {data.beneficiaries.length === 0 ? (
                <div className="mx-auto max-w-lg">
                  <div className="binance-ticket-wrap">
                    <div className="binance-ticket-shell binance-ticket-shell-ready flex min-h-[148px] items-stretch gap-1.5">
                      <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[11px] py-3.5 pl-4 pr-3.5">
                        <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-brand-orange" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <FacetedGlyph kind="key" className="h-3.5 w-3.5 shrink-0" />
                            <h2 className="truncate font-heading text-[15px] font-bold leading-snug text-foreground">
                              Exam Voucher Hub
                            </h2>
                          </div>
                          <p className="mt-1 text-left text-[11px] leading-relaxed text-muted-foreground">
                            {openPrograms.length > 0
                              ? 'Apply to an open scholarship to receive your exam voucher ticket.'
                              : 'Your assigned certification exam vouchers will appear here.'}
                          </p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-md bg-brand-navy/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground/85 dark:bg-white/[0.08]">
                              100% Certification Exam
                            </span>
                            {data.applications.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setActiveTab('applications')}
                                className="inline-flex items-center rounded-md bg-brand-orange/12 px-2 py-0.5 text-[11px] font-semibold text-brand-orange hover:bg-brand-orange/20"
                              >
                                {data.applications.length} application{data.applications.length === 1 ? '' : 's'}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-1.5 border-t border-foreground/[0.07] pt-2 text-[11px] text-muted-foreground dark:border-white/[0.08]">
                          <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-brand-navy text-[10px] font-bold text-white dark:bg-white/80 dark:text-brand-navy">
                            i
                          </span>
                          <span>Encrypted AES-256 · Personal to @{data.username}</span>
                        </div>
                      </div>

                      <div
                        aria-hidden="true"
                        className="my-2 w-0 shrink-0 border-l-[1.5px] border-dashed border-brand-orange/35 dark:border-white/20"
                      />

                      <div className="binance-ticket-stub-navy relative flex w-[122px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] px-2.5 py-3 text-center text-white">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
                        />
                        <span className="relative font-heading text-[24px] font-extrabold leading-none text-white">
                          0
                        </span>
                        <span className="relative mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-orange">
                          Active
                        </span>
                        {openPrograms.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('open')}
                            className="relative mt-3 h-7 w-full max-w-[94px] rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-110"
                          >
                            Explore
                          </button>
                        ) : (
                          <span className="relative mt-3 inline-flex h-7 w-full max-w-[94px] items-center justify-center rounded-lg border border-white/15 bg-white/10 text-[11px] font-semibold text-slate-300">
                            Standby
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Binance Rewards Hub–style Status Filter Pills */}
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
                      'grid gap-4',
                      filteredBeneficiaries.length === 1 && !hasSidebarContent
                        ? 'max-w-lg grid-cols-1'
                        : 'lg:grid-cols-2'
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
            </>
          )}

          {/* TAB 2: APPLICATIONS (Vertical Timeline Progress) */}
          {activeTab === 'applications' && (
            <>
              {data.applications.length === 0 ? (
                <div className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-8">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-brand-orange/12 blur-3xl dark:bg-brand-orange/15"
                  />

                  <div className="relative flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-5">
                    <div className="flex items-start gap-3.5">
                      <span className="liquid-glass-badge inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-brand-orange/35 bg-brand-orange/12">
                        <FacetedGlyph kind="file" className="h-5 w-5 text-brand-orange" />
                      </span>
                      <div>
                        <p className="text-left text-[11px] font-bold uppercase tracking-wider text-brand-orange">
                          Application Timeline
                        </p>
                        <h2 className="mt-0.5 font-heading text-lg font-bold text-foreground">
                          No scholarship applications yet
                        </h2>
                        <p className="mt-1 max-w-lg text-left text-xs leading-relaxed text-muted-foreground">
                          Once you apply to a voucher program, your live review milestones will progress down this timeline.
                        </p>
                      </div>
                    </div>

                    {openPrograms.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab('open')}
                        className="btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
                      >
                        <FacetedGlyph kind="sparkles" onAccent className="h-3.5 w-3.5" />
                        Apply to Open Program ({openPrograms.length})
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('programs')}
                        className="liquid-glass-btn inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                      >
                        <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
                        Voucher Hub
                      </button>
                    )}
                  </div>

                  {/* Vertical Timeline Preview of the 4 Scholarship Stages */}
                  <ol className="relative mt-6 space-y-5 pl-2">
                    {[
                      {
                        step: 1,
                        title: 'Submit Scholarship Formulaire',
                        status: 'Start here',
                        desc: 'Choose your certification track, share your goals, and receive a personal reference code.',
                      },
                      {
                        step: 2,
                        title: 'Operations Research Evaluation',
                        status: 'Automated + Human review',
                        desc: 'Applications are scored across motivation, readiness, commitment, and track fit.',
                      },
                      {
                        step: 3,
                        title: 'Shortlist & Cohort Admission',
                        status: 'Seat confirmation',
                        desc: 'Top-ranked candidates are admitted into their track cohort with mentor guidance.',
                      },
                      {
                        step: 4,
                        title: 'Exam Voucher Ticket Unlocked',
                        status: 'Final reward',
                        desc: 'Meet cohort progress milestones to receive your encrypted 100% exam voucher ticket.',
                      },
                    ].map((node, i, arr) => {
                      const isLast = i === arr.length - 1
                      return (
                        <li key={node.step} className="relative flex gap-4 pb-1">
                          {!isLast && (
                            <span
                              aria-hidden="true"
                              className="absolute left-[13px] top-7 h-[calc(100%+4px)] w-[2px] border-l-2 border-dashed border-brand-orange/30"
                            />
                          )}
                          <span
                            className={cn(
                              'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                              i === 0
                                ? 'bg-brand-orange text-white ring-4 ring-brand-orange/20'
                                : 'border border-border bg-background text-muted-foreground'
                            )}
                          >
                            {node.step}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-heading text-xs font-bold text-foreground sm:text-sm">
                                {node.title}
                              </p>
                              <span className="liquid-glass-chip rounded-full px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {node.status}
                              </span>
                            </div>
                            <p className="mt-1 text-left text-xs leading-relaxed text-muted-foreground">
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
                        label: 'Application Submitted',
                        meta: formatShortDate(app.submittedAt),
                        desc: `Formulaire recorded under reference ${app.referenceCode}.`,
                      },
                      {
                        label: 'Under Review · OR Evaluation',
                        meta: idx > 1 ? 'Completed' : idx === 1 ? 'In progress' : 'Pending',
                        desc: 'Multi-criteria TOPSIS evaluation and reviewer verification.',
                      },
                      {
                        label: app.status === 'waitlisted' ? 'Waitlisted' : 'Shortlisted',
                        meta: idx > 2 ? 'Completed' : idx === 2 ? 'Current stage' : 'Upcoming',
                        desc:
                          app.status === 'waitlisted'
                            ? 'Placed on priority waitlist for available track seats.'
                            : 'Ranked among top candidates for track seat allocation.',
                      },
                      {
                        label: 'Accepted & Enrolled',
                        meta: idx >= 3 ? 'Confirmed' : 'Final step',
                        desc: 'Cohort access unlocked — complete milestones to earn your exam voucher ticket.',
                      },
                    ]

                    return (
                      <article
                        key={app.id}
                        className="liquid-glass-sidebar overflow-hidden rounded-2xl p-5 sm:p-6"
                      >
                        {/* Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-4">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {app.partner?.name && (
                                <span className="inline-flex items-center rounded-md bg-brand-navy px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-orange">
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
                            </div>

                            <h2 className="mt-2 font-heading text-base font-bold text-foreground sm:text-lg">
                              {app.program?.title || 'Voucher Program'}
                            </h2>
                            {app.track?.name && (
                              <p className="mt-0.5 text-left text-xs text-muted-foreground">
                                Track:{' '}
                                <span className="font-semibold text-foreground">{app.track.name}</span>
                              </p>
                            )}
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

                        {/* Vertical Timeline Progress */}
                        <ol className="relative mt-5 space-y-5 pl-1">
                          {closedNegative ? (
                            <>
                              <li className="relative flex gap-3.5 pb-1">
                                <span
                                  aria-hidden="true"
                                  className="absolute left-[13px] top-7 h-[calc(100%+4px)] w-[2px] bg-rose-500/35"
                                />
                                <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange text-white">
                                  <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                                </span>
                                <div className="min-w-0 flex-1 pt-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-heading text-xs font-bold text-foreground">
                                      Application Submitted
                                    </p>
                                    <span className="text-[11px] text-muted-foreground">
                                      {formatShortDate(app.submittedAt)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-left text-xs text-muted-foreground">
                                    Reference {app.referenceCode} received for review.
                                  </p>
                                </div>
                              </li>
                              <li className="relative flex gap-3.5">
                                <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white ring-4 ring-rose-500/20">
                                  <FacetedGlyph kind="close" onAccent className="h-3.5 w-3.5" />
                                </span>
                                <div className="min-w-0 flex-1 pt-0.5">
                                  <p className="font-heading text-xs font-bold capitalize text-rose-600 dark:text-rose-400">
                                    Application {app.status}
                                  </p>
                                  <p className="mt-0.5 text-left text-xs text-muted-foreground">
                                    This cycle is closed for this submission. You can apply to any other open voucher program.
                                  </p>
                                </div>
                              </li>
                            </>
                          ) : (
                            timelineStages.map((stage, sIdx) => {
                              const passed = sIdx < idx
                              const current = sIdx === idx
                              const isLast = sIdx === timelineStages.length - 1
                              return (
                                <li key={stage.label} className="relative flex gap-3.5">
                                  {!isLast && (
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        'absolute left-[13px] top-7 h-[calc(100%+12px)] w-[2px] transition-colors',
                                        passed ? 'bg-brand-orange' : 'bg-foreground/12'
                                      )}
                                    />
                                  )}
                                  <span
                                    className={cn(
                                      'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold transition-all',
                                      passed
                                        ? 'border-brand-orange bg-brand-orange text-white shadow-sm'
                                        : current
                                          ? 'border-brand-orange bg-brand-navy text-brand-orange ring-4 ring-brand-orange/25'
                                          : 'border-border bg-background text-muted-foreground'
                                    )}
                                  >
                                    {passed ? (
                                      <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                                    ) : (
                                      sIdx + 1
                                    )}
                                  </span>
                                  <div className="min-w-0 flex-1 pt-0.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                                              : 'text-muted-foreground/70'
                                        )}
                                      >
                                        {stage.meta}
                                      </span>
                                    </div>
                                    <p
                                      className={cn(
                                        'mt-0.5 text-left text-xs leading-relaxed',
                                        current || passed ? 'text-muted-foreground' : 'text-muted-foreground/65'
                                      )}
                                    >
                                      {stage.desc}
                                    </p>
                                  </div>
                                </li>
                              )
                            })
                          )}
                        </ol>
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 3: OPEN VOUCHER PROGRAMS (Binance Ticket Style) */}
          {activeTab === 'open' && openPrograms.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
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
