'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt } from '@/components/ui/FacetedArt'
import { Avatar } from '@/components/ui/Avatar'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

interface OpenProgramSummary {
  id: string
  slug: string
  title: string
  description: string
  status: string
  durationLabel: string
  totalSeats: number
  applicationDeadline?: string
  voucherCoverageLabel?: string
  partner: { id?: string; name: string; slug: string; logoUrl?: string } | null
  trackCount: number
}

interface LearnerPayload {
  username: string
  email?: string | null
  applications: Array<{
    id: string
    referenceCode: string
    status: string
    submittedAt: string
    partner: { id?: string; name: string; slug: string; logoUrl?: string } | null
    program: { id?: string; title: string; slug: string; durationLabel?: string; status?: string } | null
    track: { id?: string; name: string } | null
  }>
  beneficiaries: Array<{
    id: string
    status: string
    progressPct: number
    attendancePct: number
    assessmentScore: number
    certificationEarned: boolean
    partner: { id?: string; name: string; slug?: string } | null
    program: { id?: string; title: string; slug?: string; durationLabel?: string } | null
    track: {
      id?: string
      name: string
      learningResources?: Array<{ title: string; url: string }>
      officialExternalLinks?: Array<{ title: string; url: string }>
    } | null
    mentor: { id?: string; fullName: string; headline: string; email: string } | null
    voucher: {
      id: string
      maskedCode: string
      status: string
      certificationName: string
      expiresAt?: string
    } | null
  }>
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
  openPrograms?: OpenProgramSummary[]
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

const STAGES = ['Submitted', 'Under Review', 'Shortlisted', 'Accepted'] as const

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

function ProgressRing({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const r = 22
  const circumference = 2 * Math.PI * r
  const offset = circumference - (pct / 100) * circumference
  return (
    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
      <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
          className="text-foreground/10"
        />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="text-brand-orange transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="absolute font-heading text-xs font-bold tabular-nums text-foreground">
        {pct}%
      </span>
    </div>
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
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [revealingId, setRevealingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [updatingBenId, setUpdatingBenId] = useState<string | null>(null)
  const [emailDraft, setEmailDraft] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)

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

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = emailDraft.trim()
    if (!trimmed) return
    setSavingEmail(true)
    try {
      const res = await fetch('/api/auth/email', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      })
      const json = (await res.json().catch(() => ({}))) as { email?: string; error?: string }
      if (!res.ok || !json.email) {
        showNotice('err', json.error || 'Could not save email address.')
        return
      }
      setData((prev) => (prev ? { ...prev, email: json.email } : prev))
      setEmailDraft('')
      showNotice('ok', `Saved ${json.email} for exam voucher notifications.`)
    } finally {
      setSavingEmail(false)
    }
  }

  const upcomingSessions = useMemo(() => {
    if (!data) return []
    return [...data.sessions].sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))
  }, [data])

  const openPrograms = data?.openPrograms ?? []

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

      {/* Missing Email Prompt for Voucher Delivery */}
      {!data.email && (
        <form
          onSubmit={handleSaveEmail}
          className="liquid-glass-sidebar mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2.5 text-xs">
            <FacetedGlyph kind="mail" className="h-4 w-4 shrink-0 text-brand-orange" />
            <span className="text-foreground">
              Add your email address to receive certification vouchers and status updates.
            </span>
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
            <input
              type="email"
              required
              value={emailDraft}
              onChange={(e) => setEmailDraft(e.target.value)}
              placeholder="you@example.com"
              aria-label="Email address for exam vouchers"
              className="h-8 min-w-[200px] rounded-full border border-border bg-background px-3.5 text-xs text-foreground outline-none focus:border-brand-orange"
            />
            <button
              type="submit"
              disabled={savingEmail}
              className="btn-primary h-8 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
            >
              {savingEmail ? 'Saving...' : 'Save email'}
            </button>
          </div>
        </form>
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
          {/* TAB 1: MY PROGRAMS & VOUCHERS */}
          {activeTab === 'programs' && (
            <>
              {data.beneficiaries.length === 0 ? (
                <div className="liquid-glass-sidebar flex flex-col items-center rounded-2xl px-6 py-12 text-center">
                  <span className="liquid-glass-badge inline-flex h-11 w-11 items-center justify-center rounded-2xl border-brand-orange/30 bg-brand-orange/12 text-brand-orange">
                    <FacetedGlyph kind="key" className="h-5 w-5" />
                  </span>
                  <h2 className="mt-3.5 font-heading text-base font-bold text-foreground">
                    No active voucher program yet
                  </h2>
                  <p className="mt-1.5 max-w-md text-center text-xs leading-relaxed text-muted-foreground">
                    {openPrograms.length > 0
                      ? 'Apply to an open voucher program to unlock your cohort progress, mentor access, and certification exam voucher.'
                      : 'Once you are enrolled in a partner certification voucher program, your cohort progress and exam voucher will appear here.'}
                  </p>
                  {(openPrograms.length > 0 || data.applications.length > 0) && (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {openPrograms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('open')}
                          className="btn-primary rounded-full px-5 py-2 text-xs font-semibold"
                        >
                          View open programs ({openPrograms.length})
                        </button>
                      )}
                      {data.applications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('applications')}
                          className="liquid-glass-btn rounded-full px-4 py-2 text-xs font-semibold"
                        >
                          My applications ({data.applications.length})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                data.beneficiaries.map((b) => {
                  const resources = [
                    ...(b.track?.learningResources ?? []),
                    ...(b.track?.officialExternalLinks ?? []),
                  ]
                  const voucherCode = b.voucher ? revealed[b.voucher.id] : undefined

                  return (
                    <article key={b.id} className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                      {/* Program Header */}
                      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
                        <div className="flex min-w-0 items-center gap-4">
                          <ProgressRing value={b.progressPct} />
                          <div className="min-w-0">
                            <p className="truncate text-left text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                              {b.partner?.name || 'Partner Program'}
                              {b.track?.name ? ` · ${b.track.name}` : ''}
                            </p>
                            <h2 className="mt-0.5 truncate font-heading text-lg font-bold text-foreground">
                              {b.program?.title || 'Voucher Program'}
                            </h2>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {b.certificationEarned && <StatusPill status="certified" />}
                          <StatusPill status={b.status} />
                        </div>
                      </div>

                      {/* Voucher Eligibility Metrics */}
                      <div className="grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 text-xs">
                        <div className="px-5 py-3.5">
                          <p className="text-left text-[11px] text-muted-foreground">Progress</p>
                          <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-foreground">
                            {Math.round(b.progressPct)}%
                          </p>
                        </div>
                        <div className="px-5 py-3.5">
                          <p className="text-left text-[11px] text-muted-foreground">Attendance</p>
                          <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-foreground">
                            {Math.round(b.attendancePct)}%
                          </p>
                        </div>
                        <div className="px-5 py-3.5">
                          <p className="text-left text-[11px] text-muted-foreground">Assessment</p>
                          <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-foreground">
                            {Math.round(b.assessmentScore)}%
                          </p>
                        </div>
                      </div>

                      {/* Exam Voucher Credential Row */}
                      {b.voucher && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-brand-orange/[0.04] px-6 py-4 dark:bg-brand-orange/[0.07]">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-left text-[11px] font-semibold text-brand-orange">
                              <FacetedGlyph kind="key" className="h-3.5 w-3.5" />
                              Certification Voucher · {b.voucher.certificationName}
                            </p>
                            <code className="mt-1 block font-mono text-sm font-bold tracking-wider text-foreground">
                              {voucherCode || b.voucher.maskedCode}
                            </code>
                          </div>
                          <div className="flex items-center gap-2">
                            {voucherCode ? (
                              <button
                                type="button"
                                onClick={() => void copyText(`v-${b.voucher!.id}`, voucherCode)}
                                className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                              >
                                <FacetedGlyph
                                  kind={copiedId === `v-${b.voucher.id}` ? 'check' : 'copy'}
                                  className="h-3.5 w-3.5"
                                />
                                {copiedId === `v-${b.voucher.id}` ? 'Copied' : 'Copy code'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={revealingId === b.voucher.id}
                                onClick={() => void revealVoucher(b.voucher!.id)}
                                className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
                              >
                                <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                                {revealingId === b.voucher.id ? 'Unlocking...' : 'Reveal voucher'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Assigned Mentor */}
                      {b.mentor && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-6 py-3.5">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar name={b.mentor.fullName} size={30} />
                            <div className="min-w-0">
                              <p className="text-left text-[11px] text-muted-foreground">Mentor</p>
                              <p className="truncate text-left text-xs font-semibold text-foreground">
                                {b.mentor.fullName}
                                <span className="font-normal text-muted-foreground">
                                  {' '}· {b.mentor.headline}
                                </span>
                              </p>
                            </div>
                          </div>
                          {b.mentor.email && (
                            <a
                              href={`mailto:${b.mentor.email}`}
                              className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
                            >
                              <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                              Email
                            </a>
                          )}
                        </div>
                      )}

                      {/* Track Learning Links */}
                      {resources.length > 0 && (
                        <div className="border-t border-border/60 px-6 py-3.5">
                          <p className="text-left text-[11px] font-medium text-muted-foreground">
                            Program resources
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {resources.slice(0, 6).map((res, idx) => (
                              <a
                                key={`${res.url}-${idx}`}
                                href={res.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
                              >
                                <span className="max-w-[180px] truncate">{res.title}</span>
                                <FacetedGlyph kind="external" className="h-3 w-3 shrink-0 opacity-65" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })
              )}
            </>
          )}

          {/* TAB 2: APPLICATIONS */}
          {activeTab === 'applications' && (
            <>
              {data.applications.length === 0 ? (
                <div className="liquid-glass-sidebar rounded-2xl px-6 py-12 text-center">
                  <p className="font-heading text-sm font-bold text-foreground">
                    No applications yet
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-center text-xs text-muted-foreground">
                    Your submitted voucher program applications and review status will appear here.
                  </p>
                </div>
              ) : (
                <div className="liquid-glass-sidebar divide-y divide-border/60 overflow-hidden rounded-2xl">
                  {data.applications.map((app) => {
                    const idx = stageIndex(app.status)
                    const closedNegative = app.status === 'rejected' || app.status === 'withdrawn'
                    return (
                      <article key={app.id} className="px-6 py-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              {app.partner?.name && (
                                <span className="font-semibold text-brand-orange">{app.partner.name}</span>
                              )}
                              <button
                                type="button"
                                onClick={() => void copyText(`ref-${app.id}`, app.referenceCode)}
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                                title="Copy reference code"
                              >
                                {app.referenceCode}
                                <FacetedGlyph
                                  kind={copiedId === `ref-${app.id}` ? 'check' : 'copy'}
                                  className="h-3 w-3"
                                />
                              </button>
                              <span>· {formatShortDate(app.submittedAt)}</span>
                            </div>
                            <h2 className="mt-1 font-heading text-base font-bold text-foreground">
                              {app.program?.title || 'Voucher Program'}
                              {app.track?.name ? (
                                <span className="font-normal text-muted-foreground">
                                  {' '}· {app.track.name}
                                </span>
                              ) : null}
                            </h2>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <StatusPill status={app.status} />
                            {app.partner?.slug && app.program?.slug && (
                              <Link
                                href={`/mentoring/${app.partner.slug}/${app.program.slug}`}
                                className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold"
                              >
                                View
                                <FacetedGlyph kind="external" className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        </div>

                        {!closedNegative && (
                          <div className="mt-4 grid grid-cols-4 gap-2">
                            {STAGES.map((label, sIdx) => {
                              const complete = sIdx <= idx
                              const current = sIdx === idx
                              return (
                                <div key={label}>
                                  <div
                                    className={cn(
                                      'h-1.5 w-full rounded-full',
                                      complete ? 'bg-brand-orange' : 'bg-foreground/10'
                                    )}
                                  />
                                  <p
                                    className={cn(
                                      'mt-1.5 truncate text-left text-[11px]',
                                      current
                                        ? 'font-semibold text-foreground'
                                        : complete
                                          ? 'text-muted-foreground'
                                          : 'text-muted-foreground/60'
                                    )}
                                  >
                                    {label}
                                  </p>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {/* TAB 3: OPEN VOUCHER PROGRAMS */}
          {activeTab === 'open' && openPrograms.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {openPrograms.map((prog) => (
                <article
                  key={prog.id}
                  className="liquid-glass-card flex h-full flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-brand-orange">
                        {prog.partner?.name || 'Partner'}
                      </span>
                      <StatusPill status={prog.status} />
                    </div>
                    <h2 className="mt-2 font-heading text-base font-bold text-foreground">
                      {prog.title}
                    </h2>
                    <p className="mt-1.5 line-clamp-2 text-left text-xs leading-relaxed text-muted-foreground">
                      {prog.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                      <span>{prog.durationLabel}</span>
                      <span>· {prog.trackCount} tracks</span>
                      {prog.totalSeats > 0 && <span>· {prog.totalSeats} seats</span>}
                      {prog.voucherCoverageLabel && <span>· {prog.voucherCoverageLabel}</span>}
                    </div>
                  </div>
                  {prog.partner?.slug && (
                    <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3.5">
                      <span className="text-[11px] text-muted-foreground">
                        {prog.applicationDeadline
                          ? `Deadline ${formatShortDate(prog.applicationDeadline)}`
                          : 'Rolling review'}
                      </span>
                      <Link
                        href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
                        className="btn-primary rounded-full px-4 py-1.5 text-xs font-semibold"
                      >
                        {prog.status === 'open' ? 'Apply now' : 'Details'}
                      </Link>
                    </div>
                  )}
                </article>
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
