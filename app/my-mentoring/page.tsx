'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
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

type PortalTab = 'overview' | 'cohorts' | 'applications' | 'sessions' | 'mentor'

const PIPELINE_STEPS = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'accepted', label: 'Accepted' },
] as const

function pipelineStageIndex(status: string): number {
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

function applicationStatusCopy(status: string): { badgeClass: string; note: string } {
  switch (status) {
    case 'accepted':
      return {
        badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        note: 'Congratulations! Your seat is confirmed. Track your learning milestones in Active Cohorts.',
      }
    case 'shortlisted':
      return {
        badgeClass: 'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300',
        note: 'Your profile has been shortlisted by the selection committee. Watch Announcements for final confirmation.',
      }
    case 'waitlisted':
      return {
        badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300',
        note: 'You are on the priority waitlist and will be notified immediately if a seat opens up.',
      }
    case 'under_review':
      return {
        badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300',
        note: 'Our review committee is evaluating your application against program readiness criteria.',
      }
    case 'rejected':
      return {
        badgeClass: 'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300',
        note: 'This cohort filled up. You are welcome to apply to upcoming tracks and free courses on AIHubTools.',
      }
    default:
      return {
        badgeClass: 'border-brand-orange/35 bg-brand-orange/15 text-orange-700 dark:text-brand-orange',
        note: 'Application received and queued for review. No additional action is needed right now.',
      }
  }
}

function ProgressBar({
  label,
  value,
  tone = 'orange',
}: {
  label: string
  value: number
  tone?: 'orange' | 'sky' | 'emerald'
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const barCls =
    tone === 'emerald'
      ? 'from-emerald-400 to-emerald-600'
      : tone === 'sky'
        ? 'from-sky-400 to-blue-600'
        : 'from-brand-orange to-amber-500'

  return (
    <div className="liquid-glass-chip rounded-2xl p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-heading font-bold tabular-nums text-foreground">{pct}%</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
        <div
          className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barCls}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export default function MyMentoringPage() {
  const { currentUser, setAuthModalOpen } = useApp()
  const [data, setData] = useState<LearnerPayload | null>(null)
  const [mentorData, setMentorData] = useState<MentorPayload | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<PortalTab>('overview')
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [revealingId, setRevealingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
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
      if (meRes.ok) setData((await meRes.json()) as LearnerPayload)
      if (mentorRes.ok) setMentorData((await mentorRes.json()) as MentorPayload)
      else setMentorData(null)
    } catch {
      setActionMsg({ type: 'err', text: 'Could not reach the mentoring portal. Please try again.' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void fetchPortal(false)
  }, [fetchPortal, currentUser?.username])

  const flashMsg = (type: 'ok' | 'err', text: string) => {
    setActionMsg({ type, text })
    setTimeout(() => setActionMsg((cur) => (cur?.text === text ? null : cur)), 4500)
  }

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800)
    } catch {
      flashMsg('err', 'Clipboard access is blocked by your browser.')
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
        flashMsg('ok', 'Certification voucher unlocked. Keep this code private.')
      } else {
        flashMsg('err', json.error || 'Unable to reveal voucher right now.')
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
        flashMsg('err', j.error || 'Could not update beneficiary status.')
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
      flashMsg(
        'ok',
        nextApproved
          ? `Approved ${ben.fullName} for certification voucher.`
          : `Moved ${ben.fullName} back to In Progress.`
      )
    } finally {
      setUpdatingBenId(null)
    }
  }

  const upcomingSessions = useMemo(() => {
    if (!data) return []
    return [...data.sessions].sort(
      (a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)
    )
  }, [data])

  const voucherCount = useMemo(
    () => (data ? data.beneficiaries.filter((b) => Boolean(b.voucher)).length : 0),
    [data]
  )

  const nextAction = useMemo(() => {
    if (!data) return null
    const unclaimedVoucher = data.beneficiaries.find(
      (b) => b.voucher && !revealed[b.voucher.id] && b.voucher.status !== 'used'
    )
    if (unclaimedVoucher?.voucher) {
      return {
        tone: 'emerald' as const,
        icon: 'key' as FacetedGlyphKind,
        title: `Certification voucher ready: ${unclaimedVoucher.voucher.certificationName}`,
        subtitle: `Assigned under ${unclaimedVoucher.program?.title || 'your cohort'}. Reveal and copy your code when ready to schedule your exam.`,
        ctaLabel: 'Open Voucher',
        onClick: () => setActiveTab('cohorts'),
      }
    }
    const nextSess = upcomingSessions.find((s) => Date.parse(s.scheduledAt) >= Date.now() - 3600_000)
    if (nextSess) {
      return {
        tone: 'orange' as const,
        icon: 'calendar' as FacetedGlyphKind,
        title: `Upcoming session: ${nextSess.title}`,
        subtitle: `Scheduled for ${new Date(nextSess.scheduledAt).toLocaleString()}. Join on time to maintain your cohort attendance.`,
        ctaLabel: nextSess.meetingUrl ? 'View Session Link' : 'View Schedule',
        onClick: () => setActiveTab('sessions'),
      }
    }
    const pendingApp = data.applications.find(
      (a) => a.status === 'submitted' || a.status === 'under_review' || a.status === 'shortlisted'
    )
    if (pendingApp) {
      return {
        tone: 'sky' as const,
        icon: 'file' as FacetedGlyphKind,
        title: `Application ${pendingApp.referenceCode} is ${pendingApp.status.replace(/_/g, ' ')}`,
        subtitle: `${pendingApp.program?.title || 'Scholarship Program'} (${pendingApp.track?.name || 'Track'}). Track live status milestones below.`,
        ctaLabel: 'Track Status',
        onClick: () => setActiveTab('applications'),
      }
    }
    return null
  }, [data, revealed, upcomingSessions])

  if (loading) {
    return (
      <main className="container-page max-w-6xl space-y-6 py-10">
        <div className="liquid-glass-sidebar h-40 animate-pulse rounded-3xl" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="liquid-glass-card h-28 animate-pulse rounded-2xl" />
          ))}
        </div>
        <div className="liquid-glass-card h-64 animate-pulse rounded-3xl" />
      </main>
    )
  }

  if (authRequired || !data) {
    return (
      <main className="container-page max-w-4xl py-12">
        <section className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-8 sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-orange/20 blur-3xl"
          />
          <div className="relative mx-auto max-w-2xl text-center">
            <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/15 px-3.5 py-1 text-xs font-semibold text-orange-700 dark:text-brand-orange">
              <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
              AIHubTools Mentoring &amp; Scholarships
            </span>
            <h1 className="mt-4 font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Your Scholarship &amp; Mentoring Hub
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-relaxed text-muted-foreground sm:text-base">
              Sign in with your AIHubTools account to track scholarship applications in real time,
              follow mentored cohort milestones, join live sessions, and unlock encrypted certification vouchers.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold"
              >
                <FacetedGlyph kind="user" onAccent className="h-4 w-4" />
                Sign In to Continue
              </button>
              <Link
                href="/courses"
                className="liquid-glass-btn-accent inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold"
              >
                <FacetedGlyph kind="book" className="h-4 w-4" />
                Explore Free Courses
              </Link>
            </div>
          </div>

          <div className="relative mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: 'file' as FacetedGlyphKind,
                title: 'Live Status Tracker',
                desc: 'Follow every stage from Submitted to Accepted with clear updates.',
              },
              {
                icon: 'trending' as FacetedGlyphKind,
                title: 'Cohort Progress',
                desc: 'Monitor learning milestones, attendance, and assessment scores.',
              },
              {
                icon: 'calendar' as FacetedGlyphKind,
                title: 'Mentor Sessions',
                desc: 'Access scheduled group and 1-on-1 mentoring calls in one place.',
              },
              {
                icon: 'key' as FacetedGlyphKind,
                title: 'Voucher Vault',
                desc: 'Securely reveal and copy your official certification exam vouchers.',
              },
            ].map((item) => (
              <div key={item.title} className="liquid-glass-card rounded-2xl p-4 text-left">
                <span className="liquid-glass-badge inline-flex h-9 w-9 items-center justify-center rounded-xl border-brand-orange/30 bg-brand-orange/12 text-brand-orange">
                  <FacetedGlyph kind={item.icon} className="h-4 w-4" />
                </span>
                <h2 className="mt-3 font-heading text-sm font-bold text-foreground">{item.title}</h2>
                <p className="mt-1 text-left text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    )
  }

  const tabs: Array<{ id: PortalTab; label: string; icon: FacetedGlyphKind; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: 'dashboard' },
    { id: 'cohorts', label: 'Cohorts & Vouchers', icon: 'award', count: data.beneficiaries.length },
    { id: 'applications', label: 'Applications', icon: 'file', count: data.applications.length },
    {
      id: 'sessions',
      label: 'Sessions & Updates',
      icon: 'calendar',
      count: upcomingSessions.length + data.announcements.length,
    },
    ...(mentorData
      ? [
          {
            id: 'mentor' as PortalTab,
            label: 'Mentor Workspace',
            icon: 'users' as FacetedGlyphKind,
            count: mentorData.beneficiaries.length,
          },
        ]
      : []),
  ]

  const roleBadge = mentorData
    ? 'Assigned Mentor'
    : data.beneficiaries.length > 0
      ? 'Active Scholar'
      : 'Candidate Portal'

  return (
    <main className="container-page max-w-6xl space-y-6 py-8 sm:py-10">
      {/* Hero Liquid Glass Header */}
      <section className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-brand-orange/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/15 px-3 py-1 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
                {roleBadge}
              </span>
              <span className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-muted-foreground">
                @{data.username}
              </span>
            </div>
            <h1 className="mt-3 font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              My Mentoring Programs
            </h1>
            <p className="mt-1.5 max-w-2xl text-left text-sm text-muted-foreground">
              Track your scholarship applications, cohort learning milestones, mentor sessions,
              and certification vouchers in one Liquid Glass workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/profile/${data.username}`}
              className="liquid-glass-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              <FacetedGlyph kind="user" className="h-3.5 w-3.5" />
              Profile
            </Link>
            <Link
              href="/courses"
              className="liquid-glass-btn-accent inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              <FacetedGlyph kind="book" className="h-3.5 w-3.5" />
              Browse Courses
            </Link>
            <button
              type="button"
              onClick={() => void fetchPortal(true)}
              disabled={refreshing}
              className="liquid-glass-btn inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
            >
              <FacetedGlyph
                kind="refresh"
                className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')}
              />
              {refreshing ? 'Syncing' : 'Refresh'}
            </button>
          </div>
        </div>
      </section>

      {/* Inline Feedback Toast */}
      {actionMsg && (
        <div
          role="status"
          className={cn(
            'liquid-glass-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-medium',
            actionMsg.type === 'ok'
              ? 'border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/35 text-rose-700 dark:text-rose-300'
          )}
        >
          <span className="flex items-center gap-2">
            <FacetedGlyph
              kind={actionMsg.type === 'ok' ? 'check-circle' : 'alert'}
              className="h-4 w-4 shrink-0"
            />
            {actionMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-xs opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4-Card Bento KPI Strip */}
      <section aria-label="Mentoring summary metrics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          {
            key: 'cohorts',
            label: 'Active Cohorts',
            value: data.beneficiaries.length,
            sub: data.beneficiaries.some((b) => b.certificationEarned)
              ? 'Certification achieved'
              : 'Enrolled scholarships',
            icon: 'award' as FacetedGlyphKind,
            accent: 'text-brand-orange',
          },
          {
            key: 'apps',
            label: 'Applications',
            value: data.applications.length,
            sub: `${data.applications.filter((a) => a.status === 'accepted').length} accepted`,
            icon: 'file' as FacetedGlyphKind,
            accent: 'text-sky-600 dark:text-sky-400',
          },
          {
            key: 'sessions',
            label: 'Mentor Sessions',
            value: upcomingSessions.length,
            sub: upcomingSessions.length > 0 ? 'Scheduled calls' : 'None scheduled yet',
            icon: 'calendar' as FacetedGlyphKind,
            accent: 'text-violet-600 dark:text-violet-400',
          },
          {
            key: 'vouchers',
            label: 'Exam Vouchers',
            value: voucherCount,
            sub: voucherCount > 0 ? 'Encrypted vault ready' : 'Unlocks on eligibility',
            icon: 'key' as FacetedGlyphKind,
            accent: 'text-emerald-600 dark:text-emerald-400',
          },
        ].map((kpi) => (
          <div key={kpi.key} className="liquid-glass-card flex flex-col justify-between rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
              <span className="liquid-glass-badge inline-flex h-8 w-8 items-center justify-center rounded-xl border-brand-orange/25 bg-brand-orange/10 text-brand-orange">
                <FacetedGlyph kind={kpi.icon} className="h-4 w-4" />
              </span>
            </div>
            <p className={cn('mt-2 font-heading text-2xl font-bold tabular-nums sm:text-3xl', kpi.accent)}>
              {kpi.value}
            </p>
            <p className="mt-1 truncate text-left text-[11px] text-muted-foreground">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* What's Next Action-First Priority Bar */}
      {nextAction && (
        <section
          aria-label="Next recommended action"
          className={cn(
            'liquid-glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5',
            nextAction.tone === 'emerald' && 'border-emerald-500/35',
            nextAction.tone === 'orange' && 'border-brand-orange/35',
            nextAction.tone === 'sky' && 'border-sky-500/35'
          )}
        >
          <div className="flex items-start gap-3">
            <span className="liquid-glass-badge mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-brand-orange/30 bg-brand-orange/12 text-brand-orange">
              <FacetedGlyph kind={nextAction.icon} className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                Up Next
              </p>
              <h2 className="font-heading text-sm font-bold text-foreground">{nextAction.title}</h2>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">{nextAction.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={nextAction.onClick}
            className="liquid-glass-btn-accent inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            {nextAction.ctaLabel}
            <FacetedGlyph kind="chevron-right" className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {/* Single-Line Liquid Glass Tab Bar */}
      <nav
        aria-label="Mentoring portal sections"
        className="liquid-glass-nav flex flex-nowrap items-center gap-1 overflow-x-auto rounded-full p-1.5"
      >
        {tabs.map((t) => {
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition-all',
                active
                  ? 'bg-brand-orange text-white shadow-sm shadow-brand-orange/30'
                  : 'text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10'
              )}
            >
              <FacetedGlyph kind={t.icon} onAccent={active} className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              {typeof t.count === 'number' && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                    active ? 'bg-white/20 text-white' : 'bg-slate-900/8 text-foreground dark:bg-white/10'
                  )}
                >
                  {t.count}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* TAB: COHORTS & VOUCHERS (also shown in Overview) */}
      {(activeTab === 'overview' || activeTab === 'cohorts') && (
        <section className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-foreground">
                <FacetedGlyph kind="award" className="h-5 w-5 text-brand-orange" />
                Active Scholarship Enrollments
              </h2>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">
                Your cohort milestones, assigned mentor, learning vault, and certification exam pass.
              </p>
            </div>
          </div>

          {data.beneficiaries.length === 0 ? (
            <div className="liquid-glass-card mt-5 flex flex-col items-center rounded-2xl p-8 text-center">
              <span className="liquid-glass-badge inline-flex h-12 w-12 items-center justify-center rounded-2xl border-brand-orange/30 bg-brand-orange/12 text-brand-orange">
                <FacetedGlyph kind="graduation" className="h-6 w-6" />
              </span>
              <h3 className="mt-3 font-heading text-base font-bold text-foreground">
                No Active Cohort Enrollment Yet
              </h3>
              <p className="mt-1.5 max-w-md text-center text-xs leading-relaxed text-muted-foreground">
                Once your scholarship application is accepted, your cohort dashboard, assigned
                mentor, study roadmap, and certification voucher vault will unlock automatically here.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href="/courses"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold"
                >
                  <FacetedGlyph kind="book" onAccent className="h-3.5 w-3.5" />
                  Explore Courses &amp; Tracks
                </Link>
                <Link
                  href="/offers"
                  className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold"
                >
                  <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
                  View Tech Offers
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              {data.beneficiaries.map((b) => {
                const resources = [
                  ...(b.track?.learningResources ?? []),
                  ...(b.track?.officialExternalLinks ?? []),
                ]
                const voucherCode = b.voucher ? revealed[b.voucher.id] : undefined

                return (
                  <article key={b.id} className="liquid-glass-card rounded-3xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/12 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                            {b.partner?.name || 'Official Partner'}
                          </span>
                          {b.track?.name && (
                            <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {b.track.name}
                            </span>
                          )}
                          {b.certificationEarned && (
                            <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <FacetedGlyph kind="check-circle" className="h-3 w-3" />
                              Certified
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 font-heading text-lg font-bold text-foreground">
                          {b.program?.title || 'Scholarship Cohort'}
                        </h3>
                      </div>

                      <span className="liquid-glass-badge rounded-full border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                        {b.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    {/* Visual Progress Metrics */}
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <ProgressBar label="Course Progress" value={b.progressPct} tone="orange" />
                      <ProgressBar label="Session Attendance" value={b.attendancePct} tone="sky" />
                      <ProgressBar label="Assessment Score" value={b.assessmentScore} tone="emerald" />
                    </div>

                    {/* Mentor + Learning Vault Bento Row */}
                    <div className="mt-4 grid gap-3 lg:grid-cols-2">
                      {b.mentor && (
                        <div className="liquid-glass-chip flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="liquid-glass-badge inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-brand-orange/30 bg-brand-orange/15 text-brand-orange">
                              <FacetedGlyph kind="user" className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Assigned Mentor
                              </p>
                              <p className="truncate text-sm font-bold text-foreground">
                                {b.mentor.fullName}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {b.mentor.headline}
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

                      {resources.length > 0 && (
                        <div className="liquid-glass-chip rounded-2xl p-4">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                            Track Resource Vault
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {resources.slice(0, 6).map((res, idx) => (
                              <a
                                key={`${res.url}-${idx}`}
                                href={res.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
                              >
                                <span className="max-w-[180px] truncate">{res.title}</span>
                                <FacetedGlyph kind="external" className="h-3 w-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Apple-Wallet-Style Certification Voucher Pass */}
                    {b.voucher && (
                      <div className="relative mt-4 overflow-hidden rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 via-white/70 to-brand-orange/10 p-4 shadow-sm backdrop-blur-xl dark:from-emerald-500/20 dark:via-slate-900/75 dark:to-brand-orange/15">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                              <FacetedGlyph kind="key" className="h-5 w-5" />
                            </span>
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                                Official Certification Exam Pass
                              </p>
                              <p className="font-heading text-sm font-bold text-foreground">
                                {b.voucher.certificationName}
                              </p>
                            </div>
                          </div>
                          <span className="liquid-glass-badge rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                            {b.voucher.status}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/70 bg-white/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-slate-950/60">
                          <code className="font-mono text-sm font-bold tracking-wider text-foreground">
                            {voucherCode || b.voucher.maskedCode}
                          </code>
                          <div className="flex items-center gap-2">
                            {voucherCode ? (
                              <button
                                type="button"
                                onClick={() => void copyText(`v-${b.voucher!.id}`, voucherCode)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                              >
                                <FacetedGlyph
                                  kind={copiedId === `v-${b.voucher.id}` ? 'check' : 'copy'}
                                  onAccent
                                  className="h-3.5 w-3.5"
                                />
                                {copiedId === `v-${b.voucher.id}` ? 'Copied!' : 'Copy Code'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={revealingId === b.voucher.id}
                                onClick={() => void revealVoucher(b.voucher!.id)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                              >
                                <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                                {revealingId === b.voucher.id ? 'Unlocking...' : 'Reveal Voucher Code'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB: APPLICATIONS (Anxiety-Reducing Pipeline Tracker) */}
      {(activeTab === 'overview' || activeTab === 'applications') && (
        <section className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-foreground">
                <FacetedGlyph kind="file" className="h-5 w-5 text-brand-orange" />
                My Scholarship Applications
              </h2>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">
                Live milestone tracking for every scholarship application you have submitted.
              </p>
            </div>
          </div>

          {data.applications.length === 0 ? (
            <div className="liquid-glass-card mt-4 rounded-2xl p-6 text-center">
              <p className="text-center text-xs text-muted-foreground">
                You have not submitted any scholarship applications yet. Explore partner tracks on the Courses hub to apply when cohorts open.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {data.applications.map((app) => {
                const stageIdx = pipelineStageIndex(app.status)
                const isClosedNegative = app.status === 'rejected' || app.status === 'withdrawn'
                const meta = applicationStatusCopy(app.status)
                return (
                  <article key={app.id} className="liquid-glass-card rounded-2xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {app.partner?.name && (
                            <span className="text-xs font-semibold text-brand-orange">
                              {app.partner.name}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyText(`ref-${app.id}`, app.referenceCode)}
                            className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                            title="Copy reference code"
                          >
                            {app.referenceCode}
                            <FacetedGlyph
                              kind={copiedId === `ref-${app.id}` ? 'check' : 'copy'}
                              className="h-3 w-3"
                            />
                          </button>
                          <span className="text-[11px] text-muted-foreground">
                            Submitted {new Date(app.submittedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-heading text-base font-bold text-foreground">
                          {app.program?.title || 'Scholarship Program'}
                          {app.track?.name ? ` · ${app.track.name}` : ''}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'liquid-glass-badge rounded-full px-3 py-1 text-xs font-semibold capitalize',
                            meta.badgeClass
                          )}
                        >
                          {app.status.replace(/_/g, ' ')}
                        </span>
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

                    {/* Visual 4-Stage Progress Pipeline */}
                    {!isClosedNegative && (
                      <div className="mt-4">
                        <div className="grid grid-cols-4 gap-2">
                          {PIPELINE_STEPS.map((step, idx) => {
                            const done = idx <= stageIdx
                            const current = idx === stageIdx
                            return (
                              <div key={step.key} className="space-y-1.5">
                                <div
                                  className={cn(
                                    'h-1.5 w-full rounded-full transition-all',
                                    done
                                      ? 'bg-gradient-to-r from-brand-orange to-amber-500 shadow-[0_0_10px_rgba(255,107,0,0.35)]'
                                      : 'bg-slate-900/10 dark:bg-white/10'
                                  )}
                                />
                                <p
                                  className={cn(
                                    'truncate text-left text-[11px] font-medium',
                                    current
                                      ? 'font-bold text-brand-orange'
                                      : done
                                        ? 'text-foreground'
                                        : 'text-muted-foreground'
                                  )}
                                >
                                  {step.label}
                                </p>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    <p className="mt-3 text-left text-xs leading-relaxed text-muted-foreground">
                      {meta.note}
                    </p>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB: SESSIONS & ANNOUNCEMENTS */}
      {(activeTab === 'overview' || activeTab === 'sessions') && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
              <FacetedGlyph kind="calendar" className="h-4 w-4 text-brand-orange" />
              Upcoming Mentoring Sessions
            </h2>
            {upcomingSessions.length === 0 ? (
              <p className="mt-3 text-left text-xs text-muted-foreground">
                No mentoring sessions scheduled yet. Your mentor will post upcoming calls here.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {upcomingSessions.map((s) => {
                  const dt = new Date(s.scheduledAt)
                  return (
                    <div
                      key={s.id}
                      className="liquid-glass-card flex items-start justify-between gap-3 rounded-2xl p-4"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="liquid-glass-badge flex w-12 shrink-0 flex-col items-center justify-center rounded-xl border-brand-orange/30 bg-brand-orange/12 py-1.5 text-center">
                          <span className="text-[10px] font-bold uppercase text-brand-orange">
                            {dt.toLocaleDateString('en', { month: 'short' })}
                          </span>
                          <span className="font-heading text-base font-extrabold leading-tight text-foreground">
                            {dt.getDate()}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">{s.title}</p>
                          <p className="mt-0.5 text-left text-xs text-muted-foreground">
                            {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {s.durationMinutes ? ` · ${s.durationMinutes} min` : ''}
                          </p>
                          {s.description && (
                            <p className="mt-1 line-clamp-2 text-left text-xs text-muted-foreground">
                              {s.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {s.meetingUrl && (
                        <a
                          href={s.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="liquid-glass-btn-accent inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold"
                        >
                          Join
                          <FacetedGlyph kind="external" className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
              <FacetedGlyph kind="megaphone" className="h-4 w-4 text-brand-orange" />
              Cohort Announcements
            </h2>
            {data.announcements.length === 0 ? (
              <p className="mt-3 text-left text-xs text-muted-foreground">
                No announcements yet. Important cohort updates and deadlines will appear here.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {data.announcements.map((ann) => (
                  <article key={ann.id} className="liquid-glass-card rounded-2xl p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">{ann.title}</h3>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {new Date(ann.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-left text-xs leading-relaxed text-muted-foreground">
                      {ann.body}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: MENTOR WORKSPACE (Strictly Scoped to Assigned Mentors) */}
      {mentorData && (activeTab === 'overview' || activeTab === 'mentor') && (
        <section className="liquid-glass-sidebar rounded-3xl border border-brand-orange/30 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                <FacetedGlyph kind="shield-check" className="h-3 w-3" />
                Mentor Scoped Workspace
              </span>
              <h2 className="mt-2 flex items-center gap-2 font-heading text-lg font-bold text-foreground">
                <FacetedGlyph kind="users" className="h-5 w-5 text-brand-orange" />
                {mentorData.mentor.fullName}
              </h2>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">
                {mentorData.mentor.headline} · Scoped strictly to your assigned cohorts and scholars.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {mentorData.programs.map((p) => (
                <span key={p.id} className="liquid-glass-chip rounded-full px-3 py-1 text-xs font-medium text-foreground">
                  {p.title}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {mentorData.beneficiaries.map((b) => (
              <div
                key={b.id}
                className="liquid-glass-card flex flex-col justify-between gap-3 rounded-2xl p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{b.fullName}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.email}</p>
                  </div>
                  <span
                    className={cn(
                      'liquid-glass-badge shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                      b.mentorApprovedForVoucher
                        ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    )}
                  >
                    {b.mentorApprovedForVoucher ? 'Voucher Approved' : 'In Progress'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="liquid-glass-chip rounded-xl p-2">
                    <p className="text-[10px] text-muted-foreground">Progress</p>
                    <p className="font-heading font-bold text-foreground">{b.progressPct}%</p>
                  </div>
                  <div className="liquid-glass-chip rounded-xl p-2">
                    <p className="text-[10px] text-muted-foreground">Attendance</p>
                    <p className="font-heading font-bold text-foreground">{b.attendancePct}%</p>
                  </div>
                  <div className="liquid-glass-chip rounded-xl p-2">
                    <p className="text-[10px] text-muted-foreground">Score</p>
                    <p className="font-heading font-bold text-foreground">{b.assessmentScore}%</p>
                  </div>
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={updatingBenId === b.id}
                    onClick={() =>
                      void handleMentorToggleApprove(b, !b.mentorApprovedForVoucher)
                    }
                    className="liquid-glass-btn-accent inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
                  >
                    <FacetedGlyph kind="check-circle" className="h-3.5 w-3.5" />
                    {updatingBenId === b.id
                      ? 'Saving...'
                      : b.mentorApprovedForVoucher
                        ? 'Revoke Voucher Approval'
                        : 'Approve for Voucher'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
