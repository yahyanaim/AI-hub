'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { FacetedArt, type FacetedArtKind } from '@/components/ui/FacetedArt'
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

type MainTab = 'enrolled' | 'applications' | 'discover' | 'mentor'
type RailTab = 'sessions' | 'updates'

const STAGES = ['Submitted', 'Under Review', 'Shortlisted', 'Accepted'] as const

const PREP_CARDS: Array<{
  href: string
  art: FacetedArtKind
  tag: string
  title: string
  description: string
  cta: string
}> = [
  {
    href: '/courses/high-recommended',
    art: 'code',
    tag: 'Courses',
    title: 'Free Guided Tracks',
    description: 'Build verified foundations in AI, Cloud, Networking, and Full-Stack before cohorts open.',
    cta: 'Browse courses',
  },
  {
    href: '/chat',
    art: 'document',
    tag: 'Career Studio',
    title: 'ATS CV & Portfolio',
    description: 'Prepare a strong resume and portfolio with the AI Career Advisor for scholarship review.',
    cta: 'Open studio',
  },
  {
    href: '/offers',
    art: 'gift',
    tag: 'Perks',
    title: 'Student & Dev Offers',
    description: 'Claim free cloud credits, learning plans, and developer perks available right now.',
    cta: 'View offers',
  },
]

const HOW_IT_WORKS = [
  { num: '01', title: 'Apply', text: 'Submit your track choice and profile when a partner cohort opens.' },
  { num: '02', title: 'Review', text: 'Committee scores readiness, commitment, and eligibility.' },
  { num: '03', title: 'Cohort', text: 'Join mentored sessions, track milestones, and complete labs.' },
  { num: '04', title: 'Voucher', text: 'Unlock your verified exam voucher upon meeting criteria.' },
] as const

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
  const [activeTab, setActiveTab] = useState<MainTab>('enrolled')
  const [railTab, setRailTab] = useState<RailTab>('sessions')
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
        else if ((nextData.openPrograms?.length ?? 0) > 0) setActiveTab('discover')
      }
    } catch {
      setNotice({ type: 'err', text: 'Unable to sync mentoring data. Please try again.' })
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
      showNotice('err', 'Clipboard access is blocked by your browser.')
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
        showNotice('ok', 'Exam voucher unlocked.')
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

  const openPrograms = data?.openPrograms ?? []

  if (loading) {
    return (
      <main className="container-page py-8">
        <div className="h-40 animate-pulse rounded-2xl bg-brand-navy/90" />
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="liquid-glass-card h-72 animate-pulse rounded-2xl lg:col-span-8" />
          <div className="liquid-glass-card h-72 animate-pulse rounded-2xl lg:col-span-4" />
        </div>
      </main>
    )
  }

  if (authRequired || !data) {
    return (
      <main className="container-page py-12">
        <div className="mx-auto max-w-2xl overflow-hidden rounded-3xl">
          <div className="relative overflow-hidden rounded-t-3xl border border-slate-800/80 bg-brand-navy px-6 py-7 text-white sm:px-8">
            <div className="relative flex items-center justify-between gap-6">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy">
                  Mentoring &amp; Scholarships
                </span>
                <h1 className="mt-3 font-heading text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Sign in to My Mentoring
                </h1>
                <p className="mt-2 max-w-md text-left text-sm leading-relaxed text-slate-300">
                  Track your scholarship applications, active cohorts, mentor sessions, and exam vouchers.
                </p>
              </div>
              <div aria-hidden="true" className="hidden shrink-0 sm:block">
                <FacetedArt kind="banner-layers" size={136} className="h-24 w-32" />
              </div>
            </div>
          </div>

          <div className="liquid-glass-sidebar rounded-b-3xl border-t-0 p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="btn-primary rounded-full px-6 py-2.5 text-sm font-semibold"
              >
                Sign in with AIHubTools
              </button>
              <Link
                href="/courses"
                className="liquid-glass-btn rounded-full px-5 py-2.5 text-xs font-semibold"
              >
                Browse courses
              </Link>
            </div>

            <div className="mt-6 grid gap-3 border-t border-border/60 pt-5 sm:grid-cols-4">
              {HOW_IT_WORKS.map((step) => (
                <div key={step.num}>
                  <span className="font-mono text-[11px] font-bold text-brand-orange">{step.num}</span>
                  <p className="mt-0.5 text-left text-xs font-semibold text-foreground">{step.title}</p>
                  <p className="mt-0.5 text-left text-[11px] leading-relaxed text-muted-foreground">
                    {step.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    )
  }

  const tabs: Array<{ id: MainTab; label: string; count: number }> = [
    { id: 'enrolled', label: 'My Cohorts', count: data.beneficiaries.length },
    { id: 'applications', label: 'Applications', count: data.applications.length },
    ...(openPrograms.length > 0
      ? [{ id: 'discover' as MainTab, label: 'Open Scholarships', count: openPrograms.length }]
      : []),
    ...(mentorData
      ? [{ id: 'mentor' as MainTab, label: 'Mentor', count: mentorData.beneficiaries.length }]
      : []),
  ]

  const displayName = currentUser?.displayName || data.username

  return (
    <main className="container-page py-8">
      {/* Signature AIHubTools Navy Architectural Header (matches /courses, /tools, /offers) */}
      <section
        aria-label="My Mentoring Programs"
        className="relative mb-7 overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8 sm:py-7"
      >
        <div className="relative flex items-center justify-between gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
                My Mentoring Programs
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy shadow-sm">
                <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 shrink-0">
                  <path d="M8 2 14 5.2 8 8.4 2 5.2 8 2Z" fill="currentColor" />
                  <path
                    d="M2.5 8.2 8 11.1 13.5 8.2M2.5 11 8 13.9 13.5 11"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Scholarships
              </span>
            </div>
            <p className="mt-2.5 max-w-2xl text-left text-sm leading-relaxed text-slate-300 sm:text-[15px]">
              Track your scholarship applications, active mentored cohorts, live sessions, and official exam vouchers in one place.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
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
              size={156}
              className="h-[104px] w-[132px] md:h-[116px] md:w-[148px]"
            />
          </div>
        </div>
      </section>

      {/* Inline Feedback Notice */}
      {notice && (
        <div
          role="status"
          className="liquid-glass-card mb-6 flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs"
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

      {/* Main 2-Column Layout */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left Main Workspace */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Clean Filter Tab Row (matches ListingView / ProfileView rhythm) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3.5">
            <div role="tablist" aria-label="Mentoring sections" className="flex flex-wrap items-center gap-1.5">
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
          </div>

          {/* TAB 1: MY COHORTS */}
          {activeTab === 'enrolled' && (
            <>
              {data.beneficiaries.length === 0 ? (
                <div className="space-y-6">
                  {/* Bespoke Illustrated Empty State */}
                  <div className="liquid-glass-sidebar rounded-3xl p-6 sm:p-8">
                    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                      <FacetedArt kind="rocket" size={84} className="h-20 w-20 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <h2 className="font-heading text-lg font-bold text-foreground">
                          No active cohort enrollment yet
                        </h2>
                        <p className="mt-1.5 text-left text-sm leading-relaxed text-muted-foreground">
                          {openPrograms.length > 0
                            ? `${openPrograms.length} partner scholarship ${openPrograms.length === 1 ? 'program is' : 'programs are'} open now. Submit an application to join a mentored cohort.`
                            : 'Partner scholarship cohorts are announced here as soon as applications open. Meanwhile, get cohort-ready with free tracks and our CV studio below.'}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-2.5">
                          {openPrograms.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setActiveTab('discover')}
                              className="btn-primary rounded-full px-5 py-2 text-xs font-semibold"
                            >
                              View open scholarships ({openPrograms.length})
                            </button>
                          ) : (
                            <Link
                              href="/courses/high-recommended"
                              className="btn-primary rounded-full px-5 py-2 text-xs font-semibold"
                            >
                              Start free prep courses
                            </Link>
                          )}
                          {data.applications.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('applications')}
                              className="liquid-glass-btn rounded-full px-4 py-2 text-xs font-semibold"
                            >
                              Track my applications ({data.applications.length})
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Cohort Readiness Cards (Real AIHubTools Destinations with Bespoke Art) */}
                  <div>
                    <h3 className="mb-3 font-heading text-sm font-bold text-foreground">
                      Prepare for the next cohort
                    </h3>
                    <div className="grid gap-4 sm:grid-cols-3">
                      {PREP_CARDS.map((card) => (
                        <Link
                          key={card.href}
                          href={card.href}
                          className="liquid-glass-card group flex h-full flex-col rounded-2xl p-5 transition-all hover:border-brand-orange/45"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <FacetedArt kind={card.art} size={52} className="h-12 w-12" />
                            <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              {card.tag}
                            </span>
                          </div>
                          <h4 className="mt-3.5 font-heading text-sm font-bold text-foreground transition-colors group-hover:text-brand-orange">
                            {card.title}
                          </h4>
                          <p className="mt-1.5 text-left text-xs leading-relaxed text-muted-foreground">
                            {card.description}
                          </p>
                          <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-semibold text-brand-orange">
                            {card.cta}
                            <FacetedGlyph
                              kind="chevron-right"
                              className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
                            />
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Compact 4-Step Process Bar */}
                  <div className="liquid-glass-card overflow-hidden rounded-2xl">
                    <div className="border-b border-border/60 px-5 py-3">
                      <h3 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        How AIHubTools Scholarships Work
                      </h3>
                    </div>
                    <div className="grid divide-y divide-border/60 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                      {HOW_IT_WORKS.map((step) => (
                        <div key={step.num} className="p-4">
                          <span className="font-mono text-xs font-bold text-brand-orange">
                            {step.num}
                          </span>
                          <p className="mt-1 text-left font-heading text-xs font-bold text-foreground">
                            {step.title}
                          </p>
                          <p className="mt-1 text-left text-[11px] leading-relaxed text-muted-foreground">
                            {step.text}
                          </p>
                        </div>
                      ))}
                    </div>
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
                        {/* Top Cohort Row with Progress Ring */}
                        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
                          <div className="flex min-w-0 items-center gap-4">
                            <ProgressRing value={b.progressPct} />
                            <div className="min-w-0">
                              <p className="truncate text-left text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                                {b.partner?.name || 'Partner Program'}
                                {b.track?.name ? ` · ${b.track.name}` : ''}
                              </p>
                              <h2 className="mt-0.5 truncate font-heading text-lg font-bold text-foreground">
                                {b.program?.title || 'Scholarship Cohort'}
                              </h2>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {b.certificationEarned && <StatusPill status="certified" />}
                            <StatusPill status={b.status} />
                          </div>
                        </div>

                        {/* Hairline Metric Strip */}
                        <div className="grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 text-xs">
                          <div className="px-5 py-3.5">
                            <p className="text-left text-[11px] text-muted-foreground">Course progress</p>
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

                        {/* Assigned Mentor */}
                        {b.mentor && (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-6 py-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <Avatar name={b.mentor.fullName} size={32} />
                              <div className="min-w-0">
                                <p className="text-left text-[11px] text-muted-foreground">Assigned mentor</p>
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

                        {/* Resources */}
                        {resources.length > 0 && (
                          <div className="border-t border-border/60 px-6 py-4">
                            <p className="text-left text-[11px] font-medium text-muted-foreground">
                              Track resources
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

                        {/* Exam Voucher Row */}
                        {b.voucher && (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-foreground/[0.02] px-6 py-4 dark:bg-white/[0.02]">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-left text-[11px] font-medium text-muted-foreground">
                                <FacetedGlyph kind="key" className="h-3.5 w-3.5 text-brand-orange" />
                                Exam voucher · {b.voucher.certificationName}
                              </p>
                              <code className="mt-1 block font-mono text-sm font-bold tracking-wide text-foreground">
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

          {/* TAB 2: APPLICATIONS */}
          {activeTab === 'applications' && (
            <>
              {data.applications.length === 0 ? (
                <div className="liquid-glass-sidebar flex flex-col items-center rounded-3xl px-6 py-12 text-center">
                  <FacetedArt kind="document" size={72} className="h-16 w-16" />
                  <h2 className="mt-3 font-heading text-base font-bold text-foreground">
                    No applications submitted yet
                  </h2>
                  <p className="mt-1 max-w-sm text-center text-xs leading-relaxed text-muted-foreground">
                    Once you apply to an open partner scholarship, your reference code and review
                    milestones will update here automatically.
                  </p>
                  <Link
                    href="/courses"
                    className="btn-primary mt-5 rounded-full px-5 py-2 text-xs font-semibold"
                  >
                    Explore courses
                  </Link>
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
                              {app.program?.title || 'Scholarship Program'}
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

          {/* TAB 3: OPEN SCHOLARSHIPS (Live Published Partner Programs) */}
          {activeTab === 'discover' && openPrograms.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {openPrograms.map((prog) => (
                <article
                  key={prog.id}
                  className="liquid-glass-card flex h-full flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-brand-orange">
                        {prog.partner?.name || 'Official Partner'}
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
                    </div>
                  </div>
                  {prog.partner?.slug && (
                    <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3.5">
                      <span className="text-[11px] text-muted-foreground">
                        {prog.applicationDeadline
                          ? `Closes ${formatShortDate(prog.applicationDeadline)}`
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

        {/* Right Sticky Rail: Personal Profile Snapshot + Unified Schedule/Updates */}
        <aside className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
          {/* Personal Scholar Snapshot */}
          <section className="liquid-glass-sidebar overflow-hidden rounded-3xl">
            <div className="flex items-center gap-3.5 px-5 py-5">
              <Avatar
                name={displayName}
                src={currentUser?.avatarUrl}
                size={46}
                className="shrink-0 ring-2 ring-white/80 dark:ring-white/15"
              />
              <div className="min-w-0">
                <p className="truncate text-left font-heading text-sm font-bold text-foreground">
                  {displayName}
                </p>
                <p className="truncate text-left text-xs text-muted-foreground">
                  @{data.username}
                  {currentUser?.signupNumber != null && (
                    <span className="ml-1.5 font-heading font-bold text-brand-orange">
                      #{currentUser.signupNumber}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 divide-x divide-y divide-border/60 border-t border-border/60 text-xs">
              {[
                { label: 'Cohorts', value: data.beneficiaries.length },
                { label: 'Applications', value: data.applications.length },
                { label: 'Sessions', value: upcomingSessions.length },
                { label: 'Vouchers', value: voucherCount },
              ].map((stat) => (
                <div key={stat.label} className="px-4 py-3">
                  <dt className="text-[11px] text-muted-foreground">{stat.label}</dt>
                  <dd className="mt-0.5 font-heading text-lg font-bold tabular-nums text-foreground">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Unified Schedule & Announcements Card (compact toggle instead of 2 empty stacked boxes) */}
          <section className="liquid-glass-card overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
              <div className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.05] p-0.5 dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setRailTab('sessions')}
                  className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors',
                    railTab === 'sessions'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Sessions ({upcomingSessions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRailTab('updates')}
                  className={cn(
                    'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors',
                    railTab === 'updates'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Updates ({data.announcements.length})
                </button>
              </div>
              <FacetedGlyph
                kind={railTab === 'sessions' ? 'calendar' : 'megaphone'}
                className="h-3.5 w-3.5 text-brand-orange"
              />
            </div>

            {railTab === 'sessions' ? (
              upcomingSessions.length === 0 ? (
                <p className="px-5 py-6 text-left text-xs leading-relaxed text-muted-foreground">
                  No upcoming mentoring sessions yet. Scheduled group and 1-on-1 calls appear here once enrolled.
                </p>
              ) : (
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
              )
            ) : data.announcements.length === 0 ? (
              <p className="px-5 py-6 text-left text-xs leading-relaxed text-muted-foreground">
                No cohort updates yet. Announcements, milestones, and exam reminders appear here.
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
