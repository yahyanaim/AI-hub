'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

interface LearnerPayload {
  username: string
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
      requiredAssignments?: string[]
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

type MainTab = 'enrolled' | 'applications' | 'mentor'

const STAGES = ['Submitted', 'Review', 'Shortlisted', 'Accepted'] as const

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
    case 'enrolled':
    case 'completed':
    case 'certified':
    case 'delivered':
    case 'used':
      return 'bg-emerald-500'
    case 'shortlisted':
    case 'under_review':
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

function StatusTag({ status }: { status: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2.5 py-0.5 text-[11px] font-medium capitalize text-foreground">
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
  const [activeTab, setActiveTab] = useState<MainTab>('enrolled')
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
      // On initial load, default to Applications if user has applications but no cohort yet.
      if (!isRefresh && nextData && nextData.beneficiaries.length === 0 && nextData.applications.length > 0) {
        setActiveTab('applications')
      }
    } catch {
      setNotice({ type: 'err', text: 'Unable to load mentoring data. Please try again.' })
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

  const voucherCount = useMemo(
    () => (data ? data.beneficiaries.filter((b) => Boolean(b.voucher)).length : 0),
    [data]
  )

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-7 w-44 animate-pulse rounded-lg bg-foreground/10" />
        <div className="mt-2 h-4 w-72 animate-pulse rounded bg-foreground/5" />
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="liquid-glass-card h-72 animate-pulse rounded-2xl lg:col-span-8" />
          <div className="liquid-glass-card h-72 animate-pulse rounded-2xl lg:col-span-4" />
        </div>
      </main>
    )
  }

  if (authRequired || !data) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 sm:px-6">
        <div className="liquid-glass-card rounded-2xl p-7 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border/70 bg-background/70 text-brand-orange">
            <FacetedGlyph kind="graduation" className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-heading text-xl font-bold tracking-tight text-foreground">
            Sign in to Mentoring
          </h1>
          <p className="mt-2 text-center text-sm leading-relaxed text-muted-foreground">
            Access your scholarship applications, enrolled cohorts, mentoring sessions, and exam vouchers.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="btn-primary w-full rounded-full py-2.5 text-sm font-semibold"
            >
              Sign in
            </button>
            <Link
              href="/courses"
              className="liquid-glass-btn w-full rounded-full py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Browse courses
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const tabs: Array<{ id: MainTab; label: string; count: number }> = [
    { id: 'enrolled', label: 'Programs', count: data.beneficiaries.length },
    { id: 'applications', label: 'Applications', count: data.applications.length },
    ...(mentorData
      ? [{ id: 'mentor' as MainTab, label: 'Mentor', count: mentorData.beneficiaries.length }]
      : []),
  ]

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Minimal Editorial Header */}
      <header className="flex flex-col gap-4 border-b border-border/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Link
              href={`/profile/${data.username}`}
              className="transition-colors hover:text-foreground"
            >
              @{data.username}
            </Link>
            <span>/</span>
            <span className="text-foreground">Mentoring</span>
          </nav>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            My Mentoring Programs
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchPortal(true)}
            disabled={refreshing}
            className="liquid-glass-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium disabled:opacity-50"
          >
            <FacetedGlyph
              kind="refresh"
              className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
            />
            {refreshing ? 'Refreshing' : 'Refresh'}
          </button>
          <Link
            href="/courses"
            className="liquid-glass-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-foreground"
          >
            Browse courses
            <FacetedGlyph kind="chevron-right" className="h-3 w-3 opacity-60" />
          </Link>
        </div>
      </header>

      {/* Subtle Toast Notice */}
      {notice && (
        <div
          role="status"
          className="liquid-glass-card mt-5 flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs"
        >
          <span className="flex items-center gap-2 text-foreground">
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

      {/* Main 2-Column Workspace */}
      <div className="mt-7 grid items-start gap-6 lg:grid-cols-12">
        {/* Primary Column */}
        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Quiet Segmented Tab Switcher */}
          <div className="flex items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Mentoring views"
              className="liquid-glass-nav inline-flex items-center gap-1 rounded-full p-1"
            >
              {tabs.map((tab) => {
                const selected = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition-all',
                      selected
                        ? 'bg-foreground text-background shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'font-mono text-[11px] tabular-nums',
                        selected ? 'opacity-75' : 'opacity-60'
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* VIEW 1: ENROLLED PROGRAMS */}
          {activeTab === 'enrolled' && (
            <>
              {data.beneficiaries.length === 0 ? (
                <div className="liquid-glass-card rounded-2xl px-6 py-12 text-center">
                  <p className="font-heading text-sm font-semibold text-foreground">
                    No active enrollments
                  </p>
                  <p className="mx-auto mt-1.5 max-w-sm text-center text-xs leading-relaxed text-muted-foreground">
                    When you are accepted into a scholarship cohort, your progress, mentor details,
                    resources, and exam vouchers will appear here.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-2.5">
                    {data.applications.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab('applications')}
                        className="btn-primary rounded-full px-5 py-2 text-xs font-semibold"
                      >
                        View applications ({data.applications.length})
                      </button>
                    ) : (
                      <Link
                        href="/courses"
                        className="btn-primary rounded-full px-5 py-2 text-xs font-semibold"
                      >
                        Explore courses
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.beneficiaries.map((b) => {
                    const resources = [
                      ...(b.track?.learningResources ?? []),
                      ...(b.track?.officialExternalLinks ?? []),
                    ]
                    const voucherCode = b.voucher ? revealed[b.voucher.id] : undefined

                    return (
                      <article key={b.id} className="liquid-glass-card overflow-hidden rounded-2xl">
                        {/* Cohort Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-5">
                          <div className="min-w-0">
                            <p className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {b.partner?.name || 'Partner Program'}
                              {b.track?.name ? ` · ${b.track.name}` : ''}
                            </p>
                            <h2 className="mt-1 font-heading text-lg font-bold tracking-tight text-foreground">
                              {b.program?.title || 'Scholarship Cohort'}
                            </h2>
                          </div>
                          <div className="flex items-center gap-2">
                            {b.certificationEarned && <StatusTag status="certified" />}
                            <StatusTag status={b.status} />
                          </div>
                        </div>

                        {/* Clean Metric Strip with Hairline Dividers */}
                        <div className="grid grid-cols-3 divide-x divide-border/60 border-t border-border/60">
                          {[
                            { label: 'Course progress', value: b.progressPct },
                            { label: 'Attendance', value: b.attendancePct },
                            { label: 'Assessment', value: b.assessmentScore },
                          ].map((metric) => {
                            const pct = Math.max(0, Math.min(100, Math.round(metric.value)))
                            return (
                              <div key={metric.label} className="px-5 py-4">
                                <p className="text-left text-[11px] text-muted-foreground">
                                  {metric.label}
                                </p>
                                <p className="mt-1 font-heading text-lg font-bold tabular-nums text-foreground">
                                  {pct}%
                                </p>
                                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                                  <div
                                    className="h-full rounded-full bg-brand-orange transition-all duration-300"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>

                        {/* Assigned Mentor Row */}
                        {b.mentor && (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-6 py-4">
                            <div className="min-w-0">
                              <p className="text-left text-[11px] font-medium text-muted-foreground">
                                Assigned mentor
                              </p>
                              <p className="mt-0.5 text-left text-sm font-semibold text-foreground">
                                {b.mentor.fullName}
                                <span className="font-normal text-muted-foreground">
                                  {' '}· {b.mentor.headline}
                                </span>
                              </p>
                            </div>
                            {b.mentor.email && (
                              <a
                                href={`mailto:${b.mentor.email}`}
                                className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                              >
                                <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                                Contact
                              </a>
                            )}
                          </div>
                        )}

                        {/* Track Resources Row */}
                        {resources.length > 0 && (
                          <div className="border-t border-border/60 px-6 py-4">
                            <p className="text-left text-[11px] font-medium text-muted-foreground">
                              Learning resources
                            </p>
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                              {resources.slice(0, 6).map((res, idx) => (
                                <a
                                  key={`${res.url}-${idx}`}
                                  href={res.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline-offset-4 hover:text-brand-orange hover:underline"
                                >
                                  <span>{res.title}</span>
                                  <FacetedGlyph kind="external" className="h-3 w-3 opacity-60" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Exam Voucher Row (Stripe-style clean credential row) */}
                        {b.voucher && (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-foreground/[0.02] px-6 py-4 dark:bg-white/[0.02]">
                            <div className="min-w-0">
                              <p className="text-left text-[11px] font-medium text-muted-foreground">
                                Exam voucher · {b.voucher.certificationName}
                              </p>
                              <code className="mt-1 block font-mono text-sm font-semibold tracking-wide text-foreground">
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
                                  {copiedId === `v-${b.voucher.id}` ? 'Copied' : 'Copy'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={revealingId === b.voucher.id}
                                  onClick={() => void revealVoucher(b.voucher!.id)}
                                  className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
                                >
                                  <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                                  {revealingId === b.voucher.id ? 'Unlocking...' : 'Reveal code'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {/* VIEW 2: APPLICATIONS */}
          {activeTab === 'applications' && (
            <>
              {data.applications.length === 0 ? (
                <div className="liquid-glass-card rounded-2xl px-6 py-12 text-center">
                  <p className="font-heading text-sm font-semibold text-foreground">
                    No applications yet
                  </p>
                  <p className="mx-auto mt-1.5 max-w-sm text-center text-xs leading-relaxed text-muted-foreground">
                    Applications you submit to partner mentoring programs will be tracked here.
                  </p>
                  <div className="mt-5">
                    <Link
                      href="/courses"
                      className="btn-primary inline-flex rounded-full px-5 py-2 text-xs font-semibold"
                    >
                      Explore courses
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="liquid-glass-card divide-y divide-border/60 overflow-hidden rounded-2xl">
                  {data.applications.map((app) => {
                    const idx = stageIndex(app.status)
                    const closedNegative = app.status === 'rejected' || app.status === 'withdrawn'
                    return (
                      <article key={app.id} className="px-6 py-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              {app.partner?.name && (
                                <span className="font-medium text-foreground">{app.partner.name}</span>
                              )}
                              <span>·</span>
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
                              <span>·</span>
                              <span>{formatShortDate(app.submittedAt)}</span>
                            </div>
                            <h2 className="mt-1 font-heading text-base font-semibold text-foreground">
                              {app.program?.title || 'Scholarship Program'}
                              {app.track?.name ? (
                                <span className="font-normal text-muted-foreground">
                                  {' '}· {app.track.name}
                                </span>
                              ) : null}
                            </h2>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <StatusTag status={app.status} />
                            {app.partner?.slug && app.program?.slug && (
                              <Link
                                href={`/mentoring/${app.partner.slug}/${app.program.slug}`}
                                className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                              >
                                Details
                              </Link>
                            )}
                          </div>
                        </div>

                        {/* Minimal Step Indicator */}
                        {!closedNegative && (
                          <div className="mt-4 flex items-center gap-2">
                            {STAGES.map((label, sIdx) => {
                              const complete = sIdx <= idx
                              const current = sIdx === idx
                              return (
                                <div key={label} className="flex flex-1 items-center gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div
                                      className={cn(
                                        'h-1 w-full rounded-full',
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

          {/* VIEW 3: MENTOR WORKSPACE (Strictly Scoped) */}
          {activeTab === 'mentor' && mentorData && (
            <div className="liquid-glass-card overflow-hidden rounded-2xl">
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
                  No scholars assigned to your cohorts yet.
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
                        <StatusTag status={b.mentorApprovedForVoucher ? 'certified' : 'under_review'} />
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

        {/* Right Sidebar: Quiet Overview, Schedule & Announcements */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Compact Summary Table */}
          <section className="liquid-glass-card overflow-hidden rounded-2xl">
            <div className="border-b border-border/60 px-5 py-3.5">
              <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Overview
              </h2>
            </div>
            <dl className="divide-y divide-border/50 text-xs">
              {[
                { label: 'Active programs', value: data.beneficiaries.length },
                { label: 'Applications', value: data.applications.length },
                { label: 'Upcoming sessions', value: upcomingSessions.length },
                { label: 'Exam vouchers', value: voucherCount },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between px-5 py-3">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Upcoming Sessions */}
          <section className="liquid-glass-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
              <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Upcoming Sessions
              </h2>
              <FacetedGlyph kind="calendar" className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            {upcomingSessions.length === 0 ? (
              <p className="px-5 py-6 text-left text-xs text-muted-foreground">
                No sessions scheduled.
              </p>
            ) : (
              <div className="divide-y divide-border/50">
                {upcomingSessions.map((s) => {
                  const dt = new Date(s.scheduledAt)
                  return (
                    <div key={s.id} className="flex items-start justify-between gap-3 px-5 py-3.5">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="w-10 shrink-0 text-center">
                          <p className="text-center text-[10px] font-semibold uppercase text-brand-orange">
                            {dt.toLocaleDateString('en-US', { month: 'short' })}
                          </p>
                          <p className="text-center font-heading text-base font-bold leading-tight text-foreground">
                            {dt.getDate()}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-left text-xs font-semibold text-foreground">
                            {s.title}
                          </p>
                          <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                            {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {s.durationMinutes ? ` · ${s.durationMinutes}m` : ''}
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
            )}
          </section>

          {/* Announcements */}
          <section className="liquid-glass-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
              <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Updates
              </h2>
              <FacetedGlyph kind="megaphone" className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            {data.announcements.length === 0 ? (
              <p className="px-5 py-6 text-left text-xs text-muted-foreground">
                No announcements yet.
              </p>
            ) : (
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
            )}
          </section>
        </aside>
      </div>
    </main>
  )
}
