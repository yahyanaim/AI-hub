'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'
import type {
  OpenVoucherProgramSummary,
  UpcomingVoucherItem,
  VoucherTicketBeneficiary,
} from '@/components/mentoring/VoucherTicketCard'

export interface DrawerApplicationRecord {
  id: string
  referenceCode: string
  status: string
  submittedAt: string
  partner: { id?: string; name: string; slug: string; logoUrl?: string } | null
  program: { id?: string; title: string; slug: string; durationLabel?: string; status?: string } | null
  track: { id?: string; name: string } | null
}

export type VoucherDrawerSelection =
  | {
      kind: 'beneficiary'
      beneficiary: VoucherTicketBeneficiary
      application?: DrawerApplicationRecord | null
    }
  | {
      kind: 'open_program'
      program: OpenVoucherProgramSummary
      application?: DrawerApplicationRecord | null
    }
  | {
      kind: 'upcoming'
      item: UpcomingVoucherItem
    }
  | {
      kind: 'application'
      application: DrawerApplicationRecord
      beneficiary?: VoucherTicketBeneficiary | null
    }

function formatDate(iso?: string): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function applicationStageIndex(status?: string, hasVoucher?: boolean, isEnrolled?: boolean): number {
  if (hasVoucher) return 3
  if (isEnrolled) return 2
  switch (status) {
    case 'submitted':
      return 0
    case 'under_review':
    case 'shortlisted':
    case 'waitlisted':
      return 1
    case 'accepted':
      return 2
    default:
      return -1
  }
}

function statusBadgeStyle(status: string): string {
  switch (status.toLowerCase()) {
    case 'accepted':
    case 'active':
    case 'open':
    case 'enrolled':
    case 'completed':
    case 'certified':
    case 'ready':
    case 'delivered':
    case 'used':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    case 'upcoming':
    case 'under_review':
    case 'shortlisted':
    case 'assigned':
    case 'in progress':
      return 'bg-brand-orange/15 text-brand-orange'
    case 'submitted':
    case 'waitlisted':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    case 'rejected':
    case 'withdrawn':
    case 'dropped':
    case 'expired':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
    default:
      return 'bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-300'
  }
}

function QuotaProgressBar({
  label,
  value,
  target,
}: {
  label: string
  value: number
  target: number
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const met = pct >= target
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
          {pct}%{' '}
          <span className="font-sans text-[10px] font-normal text-slate-500 dark:text-slate-400">
            / {target}% target
          </span>
        </span>
      </div>
      <div className="liquid-glass-track h-2 w-full overflow-hidden rounded-full p-[1px]">
        <div
          className={cn(
            'liquid-glass-bar h-full rounded-full transition-all duration-300',
            met ? 'bg-emerald-500' : 'bg-brand-orange'
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

const EVALUATION_PILLARS = [
  {
    step: '01',
    title: 'Stage 1 · Application & Track Fit Screening',
    weight: 'Weighted Rubric + Track Seat Caps',
    description:
      'Every submission is reviewed on technical readiness, motivation & career goals, weekly commitment, and portfolio/background. When demand exceeds cohort seats, candidates are ranked fairly per track using multi-criteria normalization (TOPSIS) so every seat is earned transparently.',
  },
  {
    step: '02',
    title: 'Stage 2 · Guided Learning & Mentor Tracking',
    weight: 'Progress ≥ 80% · Attendance ≥ 75% · Score ≥ 70%',
    description:
      'Accepted scholars complete structured coursework, attend mentoring sessions, and pass hands-on practice assessments. Your assigned mentor monitors readiness and signs off once you are prepared for the official exam.',
  },
  {
    step: '03',
    title: 'Stage 3 · Fair Optimal Voucher Allocation',
    weight: 'MCDA-TOPSIS + Readiness Verification',
    description:
      'Exam vouchers are allocated to eligible scholars who clear the readiness thresholds and mentor sign-off, prioritizing verified exam readiness. Each voucher code is stored with AES-256-GCM encryption and unlocked directly inside your portal.',
  },
]

const UPCOMING_PROGRAM_DETAILS: Record<
  string,
  {
    overview: string
    duration: string
    tracks: string[]
    includes: string[]
  }
> = {
  'upcoming-cisco': {
    overview:
      'A guided scholarship & certification voucher program designed to prepare committed learners for official industry-recognized Cisco networking and cybersecurity exams, culminating in a 100% covered exam voucher for qualifying scholars.',
    duration: '8–12 Weeks · Guided Cohort',
    tracks: [
      'CCNA · Networking & Infrastructure',
      'CyberOps Associate · Security Operations',
      'Network Security & Defense Fundamentals',
      'DevNet & Network Automation Essentials',
    ],
    includes: [
      '100% official certification exam voucher upon meeting readiness criteria',
      'Structured study roadmap, hands-on labs & mock exam checkpoints',
      'Dedicated mentor feedback and live Q&A guidance sessions',
      'Automatic email alert when the application window opens',
    ],
  },
}

/**
 * Floating Right-Side Detail Drawer matching the exact Admin Users Data Table drawer
 * in AdminDashboardClient.tsx — combines Voucher Overview, Program Explanation,
 * Evaluation Methodology, and the Learner's Application Progress Timeline in one view.
 */
export function VoucherGuideDrawer({
  selection,
  userEmail,
  revealedCode,
  revealing,
  copiedId,
  onClose,
  onReveal,
  onCopy,
}: {
  selection: VoucherDrawerSelection | null
  userEmail?: string | null
  revealedCode?: string
  revealing: boolean
  copiedId: string | null
  onClose: () => void
  onReveal: (voucherId: string) => void
  onCopy: (copyKey: string, value: string) => void
}) {
  const [mounted, setMounted] = useState(false)
  const [rendered, setRendered] = useState<VoucherDrawerSelection | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    let raf1 = 0
    let raf2 = 0
    let closeTimer: ReturnType<typeof setTimeout> | undefined

    if (selection) {
      setRendered(selection)
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setDrawerOpen(true))
      })
    } else {
      setDrawerOpen(false)
      closeTimer = setTimeout(() => setRendered(null), 210)
    }

    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      if (closeTimer) clearTimeout(closeTimer)
    }
  }, [selection])

  useEffect(() => {
    if (!selection) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [selection, onClose])

  if (!mounted || !rendered) return null

  const beneficiary =
    rendered.kind === 'beneficiary'
      ? rendered.beneficiary
      : rendered.kind === 'application'
        ? rendered.beneficiary ?? null
        : null

  const application =
    rendered.kind === 'application'
      ? rendered.application
      : rendered.kind === 'beneficiary' || rendered.kind === 'open_program'
        ? rendered.application ?? null
        : null

  const openProgram = rendered.kind === 'open_program' ? rendered.program : null
  const upcomingItem = rendered.kind === 'upcoming' ? rendered.item : null

  // Derived header metadata
  const title =
    beneficiary?.voucher?.certificationName ||
    beneficiary?.program?.title ||
    openProgram?.title ||
    upcomingItem?.title ||
    application?.program?.title ||
    'Certification Voucher'

  const partnerName =
    beneficiary?.partner?.name ||
    openProgram?.partner?.name ||
    application?.partner?.name ||
    (upcomingItem ? upcomingItem.trackTag.split('·')[0]?.trim() : 'AIHubTools')

  const trackName =
    beneficiary?.track?.name ||
    application?.track?.name ||
    (upcomingItem ? upcomingItem.trackTag.split('·')[1]?.trim() : undefined)

  const codeTag =
    application?.referenceCode ||
    (beneficiary?.voucher ? beneficiary.voucher.maskedCode : undefined) ||
    (upcomingItem ? 'NEXT DROP' : openProgram ? `${openProgram.totalSeats || 'OPEN'} SEATS` : 'PROGRAM')

  const isUsedOrCertified = Boolean(
    beneficiary &&
      (beneficiary.certificationEarned ||
        beneficiary.voucher?.status === 'used' ||
        beneficiary.status === 'certified')
  )

  const statusLabel = isUsedOrCertified
    ? beneficiary?.certificationEarned
      ? 'Certified'
      : 'Used'
    : beneficiary?.voucher
      ? 'Voucher Ready'
      : application
        ? application.status.replace(/_/g, ' ')
        : openProgram
          ? openProgram.status
          : upcomingItem?.badge || 'Upcoming'

  const coverageValue =
    openProgram?.voucherCoverageLabel?.match(/\d+%/)?.[0] || upcomingItem?.value || '100%'

  const programUrl =
    openProgram?.partner?.slug
      ? `/mentoring/${openProgram.partner.slug}/${openProgram.slug}`
      : application?.partner?.slug && application?.program?.slug
        ? `/mentoring/${application.partner.slug}/${application.program.slug}`
        : beneficiary?.partner?.slug && beneficiary?.program?.slug
          ? `/mentoring/${beneficiary.partner.slug}/${beneficiary.program.slug}`
          : null

  const upcomingDetail = upcomingItem ? UPCOMING_PROGRAM_DETAILS[upcomingItem.id] : undefined

  const programOverview =
    openProgram?.description ||
    upcomingDetail?.overview ||
    'Official partner certification scholarship covering structured learning, mentor guidance, readiness verification, and a 100% funded exam voucher for scholars who complete all program milestones.'

  const programDuration =
    beneficiary?.program?.durationLabel ||
    openProgram?.durationLabel ||
    application?.program?.durationLabel ||
    upcomingDetail?.duration ||
    'Structured Cohort'

  const resources = beneficiary
    ? [
        ...(beneficiary.track?.learningResources ?? []),
        ...(beneficiary.track?.officialExternalLinks ?? []),
      ]
    : []

  const closedNegative =
    application?.status === 'rejected' || application?.status === 'withdrawn'

  const currentStageIdx = applicationStageIndex(
    application?.status,
    Boolean(beneficiary?.voucher),
    Boolean(beneficiary)
  )

  const timelineSteps = [
    {
      num: '01',
      label: 'Application Submitted',
      meta: application ? formatDate(application.submittedAt) : upcomingItem ? 'Opens soon' : 'Step 1',
      desc: application
        ? `Reference ${application.referenceCode} logged for admissions screening.`
        : 'Submit your track choice, learning goals, and readiness profile once applications open.',
    },
    {
      num: '02',
      label: 'Admissions Evaluation',
      meta:
        currentStageIdx > 1
          ? 'Passed'
          : currentStageIdx === 1
            ? 'In Review'
            : 'TOPSIS Ranking',
      desc: 'Reviewers score profile fit, motivation & commitment under fair per-track seat allocation.',
    },
    {
      num: '03',
      label: 'Cohort Training & Mentor Sign-Off',
      meta:
        currentStageIdx > 2
          ? 'Completed'
          : beneficiary
            ? `${Math.round(beneficiary.progressPct)}% progress`
            : '80% / 75% / 70%',
      desc: 'Complete required modules, live mentoring attendance, and practice exams with mentor verification.',
    },
    {
      num: '04',
      label: 'Exam Voucher Issued',
      meta: beneficiary?.voucher
        ? isUsedOrCertified
          ? 'Redeemed'
          : 'Ready to use'
        : `${coverageValue} Exam Fee`,
      desc: beneficiary?.voucher
        ? 'Your AES-256 encrypted exam voucher is unlocked and ready to reveal below.'
        : 'Qualifying scholars receive an encrypted certification exam voucher directly inside this vault.',
    },
  ]

  const voucherCopyKey = beneficiary?.voucher ? `v-${beneficiary.voucher.id}` : ''
  const voucherCopied = Boolean(voucherCopyKey && copiedId === voucherCopyKey)

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${title} details`} className="fixed inset-0 z-50 overflow-hidden">
      {/* Subtle Backdrop matching Admin User Detail Drawer */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          'fixed inset-0 bg-black/30 backdrop-blur-[2px] transition-opacity duration-200 ease-out',
          drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      />

      {/* Floating Right-Side Detail Drawer matching AdminDashboardClient.tsx Users Data Table Drawer */}
      <aside
        className={cn(
          'fixed bottom-4 right-4 top-4 z-10 flex w-[calc(100%-2rem)] max-w-[460px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl transition-[transform,opacity] duration-200 ease-out dark:border-white/10 dark:bg-[#13161E]',
          drawerOpen ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
        )}
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/10">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-brand-orange shadow-sm ring-1 ring-brand-orange/30">
              <FacetedGlyph
                kind={isUsedOrCertified ? 'award' : beneficiary?.voucher ? 'key' : 'graduation'}
                onAccent
                className="h-5 w-5"
              />
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-heading text-base font-semibold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="mt-0.5 truncate font-sans text-xs text-slate-500 dark:text-slate-400">
                {partnerName}
                {trackName ? ` · ${trackName}` : ''} ·{' '}
                <span className="font-mono font-semibold text-brand-orange">{codeTag}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            aria-label="Close voucher details"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="space-y-4">
            {/* 1. Status & Exam Coverage Row (Admin Drawer Style) */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
              <div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Voucher Status
                </span>
                <p className="mt-0.5 text-left font-heading text-xs font-bold text-slate-900 dark:text-white">
                  {coverageValue} Exam Coverage · {programDuration}
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize',
                  statusBadgeStyle(statusLabel)
                )}
              >
                {statusLabel}
              </span>
            </div>

            {/* 2. Encrypted Voucher Vault (Only when user owns an assigned voucher) */}
            {beneficiary?.voucher && (
              <div className="rounded-xl border border-brand-orange/30 bg-brand-orange/[0.06] p-4 dark:border-brand-orange/35 dark:bg-brand-orange/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-orange">
                    {revealedCode ? 'Unlocked Exam Voucher Code' : 'Protected Exam Voucher'}
                  </span>
                  {beneficiary.voucher.expiresAt && (
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Valid until {formatDate(beneficiary.voucher.expiresAt)}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#0B1221]">
                  <code className="break-all font-mono text-xs font-bold tracking-[0.12em] text-slate-900 dark:text-white">
                    {revealedCode || beneficiary.voucher.maskedCode}
                  </code>
                  {revealedCode ? (
                    <button
                      type="button"
                      onClick={() => onCopy(voucherCopyKey, revealedCode)}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-brand-orange px-2.5 text-[11px] font-semibold text-white transition hover:brightness-110"
                    >
                      <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3 w-3" />
                      {voucherCopied ? 'Copied' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(beneficiary.voucher!.id)}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-brand-orange px-3 text-[11px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                    >
                      <FacetedGlyph kind="eye" onAccent className="h-3 w-3" />
                      {revealing ? 'Unlocking...' : 'Reveal'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. Live Cohort Readiness Metrics (When enrolled as beneficiary) */}
            {beneficiary && (
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Your Eligibility Progress
                  </h4>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Live Metrics
                  </span>
                </div>
                <QuotaProgressBar label="Course Completion" value={beneficiary.progressPct} target={80} />
                <QuotaProgressBar label="Mentoring Attendance" value={beneficiary.attendancePct} target={75} />
                <QuotaProgressBar label="Assessment Score" value={beneficiary.assessmentScore} target={70} />

                {beneficiary.mentor && (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={beneficiary.mentor.fullName} size={30} />
                      <div className="min-w-0">
                        <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Assigned Mentor
                        </p>
                        <p className="truncate text-left text-xs font-semibold text-slate-900 dark:text-white">
                          {beneficiary.mentor.fullName}
                        </p>
                      </div>
                    </div>
                    {beneficiary.mentor.email && (
                      <a
                        href={`mailto:${beneficiary.mentor.email}`}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                      >
                        <FacetedGlyph kind="mail" className="h-3 w-3" />
                        Email
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 4. COMBINED APPLICATION STATUS & TIMELINE */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    {application ? 'Your Application & Timeline' : 'Application & Voucher Journey'}
                  </h4>
                  <p className="mt-0.5 text-left text-[11px] text-slate-500 dark:text-slate-400">
                    {application
                      ? `Submitted ${formatDate(application.submittedAt)} · Live status tracker`
                      : upcomingItem
                        ? 'How your application will move from signup to voucher delivery'
                        : '4 clear stages from application to exam voucher unlock'}
                  </p>
                </div>
                {application && (
                  <button
                    type="button"
                    onClick={() => onCopy(`ref-${application.id}`, application.referenceCode)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-800 transition hover:border-brand-orange/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                    title="Copy reference code"
                  >
                    {application.referenceCode}
                    <FacetedGlyph
                      kind={copiedId === `ref-${application.id}` ? 'check' : 'copy'}
                      className="h-3 w-3 text-brand-orange"
                    />
                  </button>
                )}
              </div>

              {closedNegative && application ? (
                <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] p-3">
                  <p className="font-heading text-xs font-bold capitalize text-rose-700 dark:text-rose-300">
                    Application {application.status}
                  </p>
                  <p className="mt-1 text-left text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    This application cycle is closed. You remain eligible to apply for upcoming voucher drops and future cohorts.
                  </p>
                </div>
              ) : (
                <ol className="mt-4 space-y-3">
                  {timelineSteps.map((step, idx) => {
                    const isPreview = currentStageIdx === -1
                    const passed = !isPreview && idx < currentStageIdx
                    const current = !isPreview && idx === currentStageIdx
                    const isLast = idx === timelineSteps.length - 1
                    return (
                      <li key={step.num} className="relative flex gap-3">
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute left-[13px] top-7 h-[calc(100%+4px)] w-[2px]',
                              passed
                                ? 'bg-brand-orange'
                                : isPreview && idx === 0
                                  ? 'bg-brand-orange/40'
                                  : 'bg-slate-200 dark:bg-white/10'
                            )}
                          />
                        )}
                        <span
                          className={cn(
                            'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-bold',
                            passed
                              ? 'border-brand-orange bg-brand-orange text-white'
                              : current || (isPreview && idx === 0)
                                ? 'border-brand-orange bg-brand-navy text-brand-orange ring-4 ring-brand-orange/20'
                                : 'border-slate-200 bg-white text-slate-500 dark:border-white/15 dark:bg-[#13161E] dark:text-slate-400'
                          )}
                        >
                          {passed ? (
                            <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                          ) : (
                            step.num
                          )}
                        </span>
                        <div
                          className={cn(
                            'flex-1 rounded-xl border px-3 py-2.5',
                            current
                              ? 'border-brand-orange/40 bg-brand-orange/[0.06]'
                              : 'border-slate-200/70 bg-white dark:border-white/[0.08] dark:bg-white/[0.02]'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-heading text-xs font-bold text-slate-900 dark:text-white">
                              {step.label}
                            </p>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                current
                                  ? 'bg-brand-orange/15 text-brand-orange'
                                  : passed
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                              )}
                            >
                              {step.meta}
                            </span>
                          </div>
                          <p className="mt-1 text-left text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                            {step.desc}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>

            {/* 5. ABOUT THE PROGRAM */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
              <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                About This Program
              </h4>
              <p className="mt-2 text-left text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {programOverview}
              </p>

              {upcomingDetail?.tracks && upcomingDetail.tracks.length > 0 && (
                <div className="mt-3 border-t border-slate-200/70 pt-3 dark:border-white/10">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Planned Certification Tracks
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {upcomingDetail.tracks.map((tr) => (
                      <span
                        key={tr}
                        className="inline-flex items-center rounded-md border border-slate-200/80 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                      >
                        {tr}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {upcomingDetail?.includes && upcomingDetail.includes.length > 0 && (
                <div className="mt-3 border-t border-slate-200/70 pt-3 dark:border-white/10">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    What Scholars Receive
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {upcomingDetail.includes.map((perk) => (
                      <li
                        key={perk}
                        className="flex items-start gap-2 text-left text-[11.5px] leading-snug text-slate-600 dark:text-slate-300"
                      >
                        <FacetedGlyph kind="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {resources.length > 0 && (
                <div className="mt-3 border-t border-slate-200/70 pt-3 dark:border-white/10">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Official Program Resources
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {resources.slice(0, 6).map((res, idx) => (
                      <a
                        key={`${res.url}-${idx}`}
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-brand-orange/50 hover:text-brand-orange dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                      >
                        <span className="max-w-[180px] truncate">{res.title}</span>
                        <FacetedGlyph kind="external" className="h-2.5 w-2.5 shrink-0 opacity-70" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 6. HOW EVALUATION & SELECTION WORKS */}
            <div className="rounded-xl border border-brand-orange/25 bg-brand-orange/[0.04] p-4 dark:border-brand-orange/30 dark:bg-brand-orange/[0.08]">
              <div className="flex items-center gap-2">
                <FacetedGlyph kind="sparkles" className="h-4 w-4 shrink-0 text-brand-orange" />
                <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  How Evaluation &amp; Selection Works
                </h4>
              </div>
              <p className="mt-1.5 text-left text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                Selection is 100% merit-based, transparent, and structured across three verified stages so every exam voucher goes to a committed learner ready to pass:
              </p>

              <div className="mt-3 space-y-2.5">
                {EVALUATION_PILLARS.map((pillar) => (
                  <div
                    key={pillar.step}
                    className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-white/10 dark:bg-[#13161E]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="font-heading text-xs font-bold text-slate-900 dark:text-white">
                        {pillar.title}
                      </p>
                      <span className="rounded-md bg-brand-navy/5 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-brand-orange dark:bg-white/10">
                        {pillar.weight}
                      </span>
                    </div>
                    <p className="mt-1 text-left text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {pillar.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Email Notification Status (for Upcoming Drops) */}
            {upcomingItem && userEmail && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs dark:border-white/10 dark:bg-white/[0.02]">
                <div className="min-w-0">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Launch Alert Email
                  </p>
                  <p className="mt-0.5 truncate text-left font-medium text-slate-900 dark:text-white">
                    {userEmail}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <FacetedGlyph kind="check" className="h-3 w-3" />
                  Verified
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Action Footer matching Admin User Detail Drawer */}
        <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-slate-200/80 bg-slate-50/70 px-5 py-3.5 dark:border-white/10 dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            Close
          </button>

          {beneficiary?.voucher ? (
            revealedCode ? (
              <button
                type="button"
                onClick={() => onCopy(voucherCopyKey, revealedCode)}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
              >
                <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                {voucherCopied ? 'Code Copied' : 'Copy Voucher Code'}
              </button>
            ) : (
              <button
                type="button"
                disabled={revealing}
                onClick={() => onReveal(beneficiary.voucher!.id)}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
              >
                <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                {revealing ? 'Unlocking...' : 'Reveal Voucher Code'}
              </button>
            )
          ) : programUrl ? (
            <Link
              href={programUrl}
              onClick={onClose}
              className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
            >
              {openProgram?.status === 'open' ? 'Apply to Program' : 'Open Program Page'}
              <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <span className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-navy px-4 text-xs font-semibold text-white">
              <FacetedGlyph kind="bell" onAccent className="h-3.5 w-3.5 text-brand-orange" />
              Opening Soon · Alert Active
            </span>
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
