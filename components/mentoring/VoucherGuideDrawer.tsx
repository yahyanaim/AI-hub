'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Avatar } from '@/components/ui/Avatar'
import { Tag } from '@/components/ui/Badges'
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

const TOPIC_COLORS = ['orange', 'blue', 'purple', 'green', 'amber', 'cyan', 'pink', 'violet'] as const

function topicColor(topic: string) {
  let hash = 0
  for (let i = 0; i < topic.length; i++) hash = topic.charCodeAt(i) + ((hash << 5) - hash)
  return TOPIC_COLORS[Math.abs(hash) % TOPIC_COLORS.length]
}

function getHeroArt(partnerName: string, hasVoucher: boolean): { light: string; dark: string } {
  const lower = partnerName.toLowerCase()
  if (lower.includes('cisco')) {
    return {
      light: '/illustrations/overflow/iso-48-network-light.svg',
      dark: '/illustrations/overflow/iso-48-network-dark.svg',
    }
  }
  if (hasVoucher) {
    return {
      light: '/illustrations/overflow/iso-240-cards-light.svg',
      dark: '/illustrations/overflow/iso-240-cards-dark.svg',
    }
  }
  return {
    light: '/illustrations/overflow/iso-48-star-light.svg',
    dark: '/illustrations/overflow/iso-48-star-dark.svg',
  }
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

function liquidStatusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'accepted':
    case 'active':
    case 'open':
    case 'enrolled':
    case 'completed':
    case 'certified':
    case 'voucher ready':
    case 'ready':
    case 'delivered':
    case 'used':
      return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300'
    case 'upcoming':
    case 'under review':
    case 'shortlisted':
    case 'assigned':
    case 'in progress':
      return 'border-brand-orange/35 bg-brand-orange/15 text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange'
    case 'submitted':
    case 'waitlisted':
      return 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-300'
    case 'rejected':
    case 'withdrawn':
    case 'dropped':
    case 'expired':
      return 'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/20 dark:text-rose-300'
    default:
      return 'border-blue-500/35 bg-blue-500/15 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300'
  }
}

function GlassProgressBar({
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
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-foreground/85">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-foreground">
          {pct}%{' '}
          <span className="font-sans text-[10px] font-normal text-muted-foreground">
            / {target}%
          </span>
        </span>
      </div>
      <div className="liquid-glass-track h-1.5 w-full overflow-hidden rounded-full p-[1px]">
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

const EVALUATION_STAGES = [
  {
    title: 'Admissions Screening & Track Fit',
    duration: 'Stage 1',
    topics: ['Weighted Rubric', 'MCDA-TOPSIS', 'Track Seat Caps'],
    description:
      'Every application is reviewed on technical readiness, motivation, weekly availability, and background. When applicants exceed seats, candidates are ranked fairly per track via multi-criteria TOPSIS normalization.',
  },
  {
    title: 'Cohort Learning & Mentor Tracking',
    duration: 'Stage 2',
    topics: ['Progress ≥ 80%', 'Attendance ≥ 75%', 'Score ≥ 70%', 'Mentor Sign-Off'],
    description:
      'Accepted scholars complete structured coursework, attend mentoring sessions, and pass hands-on practice checkpoints before receiving mentor exam-readiness approval.',
  },
  {
    title: 'Optimal Voucher Allocation & Vault Delivery',
    duration: 'Stage 3',
    topics: ['Readiness Score', 'AES-256 Vault', '100% Exam Fee'],
    description:
      'Qualifying scholars receive a 100% funded official exam voucher prioritized by verified readiness. Codes are AES-256-GCM encrypted and unlocked directly in your portal.',
  },
]

const UPCOMING_PROGRAM_DETAILS: Record<
  string,
  {
    tagline: string
    overview: string
    duration: string
    tracks: string[]
  }
> = {
  'upcoming-cisco': {
    tagline: 'Official Cisco networking & cybersecurity certification exam scholarship.',
    overview:
      'A guided certification scholarship preparing committed learners for industry-recognized Cisco networking and cybersecurity exams, culminating in a 100% covered exam voucher for qualifying scholars.',
    duration: '8–12 weeks',
    tracks: ['CCNA Networking', 'CyberOps Associate', 'Network Security', 'DevNet Automation'],
  },
}

/**
 * Voucher Details Inspector Modal matching the exact CourseDetailPanel / CourseDetailModal
 * Apple Liquid Glass structure:
 * - Floating right-side inspector below navbar (`top-24 right-4 bottom-4`, `max-w-[440px]`)
 * - Liquid Glass header with 44px Overflow vector art icon, title, tagline, circular close & 2-button action bar
 * - 3-Tile Apple Glass Stat Strip (Coverage, Duration, Journey)
 * - Colored Liquid Glass badges row + overview description
 * - Glass Step Cards for Application & Voucher Journey + Evaluation Stages with colored <Tag> chips
 * - Frosted bottom action bar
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
  const bodyScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    let raf1 = 0
    let raf2 = 0
    let closeTimer: ReturnType<typeof setTimeout> | undefined

    if (selection) {
      setRendered(selection)
      if (bodyScrollRef.current) bodyScrollRef.current.scrollTop = 0
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setDrawerOpen(true))
      })
    } else {
      setDrawerOpen(false)
      closeTimer = setTimeout(() => setRendered(null), 220)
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
    (upcomingItem ? upcomingItem.trackTag.split('·')[0]?.trim() || 'Partner' : 'AIHubTools')

  const trackName =
    beneficiary?.track?.name ||
    application?.track?.name ||
    (upcomingItem ? upcomingItem.trackTag.split('·')[1]?.trim() : undefined)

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

  const tagline =
    upcomingDetail?.tagline ||
    `${partnerName} certification scholarship with structured mentorship & exam voucher.`

  const programOverview =
    openProgram?.description ||
    upcomingDetail?.overview ||
    'Official partner certification scholarship covering structured learning, live mentoring sessions, readiness verification, and a 100% funded exam voucher for scholars who complete all cohort milestones.'

  const programDuration =
    beneficiary?.program?.durationLabel ||
    openProgram?.durationLabel ||
    application?.program?.durationLabel ||
    upcomingDetail?.duration ||
    '8–12 weeks'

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

  const journeySteps = [
    {
      title: 'Application Submitted',
      duration: application ? formatDate(application.submittedAt) : upcomingItem ? 'Opens soon' : 'Step 1',
      topics: application
        ? [application.referenceCode, trackName || partnerName]
        : upcomingDetail?.tracks.slice(0, 3) ?? [partnerName, 'Formulaire'],
      description: application
        ? `Reference ${application.referenceCode} received and queued for merit admissions screening.`
        : 'Submit your preferred certification track, background, learning goals, and weekly study commitment.',
    },
    {
      title: 'Admissions Evaluation',
      duration: currentStageIdx > 1 ? 'Passed' : currentStageIdx === 1 ? 'In Review' : 'TOPSIS',
      topics: ['Rubric Scoring', 'Track Seats', 'Fair Ranking'],
      description:
        'Applications are evaluated objectively on readiness, motivation, and commitment under per-track seat caps.',
    },
    {
      title: 'Cohort Learning & Mentor Sign-Off',
      duration: beneficiary ? `${Math.round(beneficiary.progressPct)}%` : programDuration,
      topics: ['Course Modules', 'Live Mentoring', 'Mock Exams'],
      description:
        'Complete coursework (≥ 80%), attend mentoring sessions (≥ 75%), and pass assessments (≥ 70%) for mentor sign-off.',
    },
    {
      title: 'Exam Voucher Issued',
      duration: beneficiary?.voucher ? (isUsedOrCertified ? 'Redeemed' : 'Ready') : `${coverageValue} Free`,
      topics: ['AES-256 Encrypted', 'Official Exam', 'Vault Delivery'],
      description: beneficiary?.voucher
        ? 'Your encrypted exam voucher is unlocked and ready to reveal and copy for exam registration.'
        : 'Qualifying scholars receive their encrypted 100% exam voucher directly inside this portal.',
    },
  ]

  const art = getHeroArt(partnerName, Boolean(beneficiary?.voucher))
  const voucherCopyKey = beneficiary?.voucher ? `v-${beneficiary.voucher.id}` : ''
  const voucherCopied = Boolean(voucherCopyKey && copiedId === voucherCopyKey)

  const scrollToEval = () => {
    const container = bodyScrollRef.current
    const el = container?.querySelector<HTMLElement>('#voucher-eval-section')
    if (container && el) {
      container.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: 'smooth' })
    }
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${title} details`} className="fixed inset-0 z-50 overflow-hidden">
      {/* Subtle Click-Outside Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          'fixed inset-0 bg-slate-950/20 backdrop-blur-[2px] transition-opacity duration-200 ease-out',
          drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      />

      {/* Exact CourseDetailModal Floating Right-Side Inspector Geometry */}
      <aside
        className={cn(
          'fixed bottom-3 right-3 top-[5.85rem] z-10 flex w-[calc(100vw-1.5rem)] max-w-[440px] flex-col transition-[transform,opacity] duration-200 ease-out sm:bottom-4 sm:right-4 sm:top-24 sm:w-[min(440px,calc(100vw-2rem))]',
          drawerOpen ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
        )}
      >
        <div className="liquid-glass-sidebar flex h-full min-h-0 flex-col overflow-hidden rounded-3xl text-foreground shadow-2xl">
          {/* Apple Liquid Glass Inspector Header (exact CourseDetailPanel.tsx structure) */}
          <div className="relative shrink-0 border-b border-white/60 bg-gradient-to-b from-white/50 to-transparent px-5 pb-4 pt-5 dark:border-white/10 dark:from-white/[0.04]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="liquid-glass-chip flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-2xl p-1.5">
                  <Image
                    src={art.light}
                    alt=""
                    width={44}
                    height={44}
                    className="h-11 w-11 select-none object-contain dark:hidden"
                  />
                  <Image
                    src={art.dark}
                    alt=""
                    width={44}
                    height={44}
                    className="hidden h-11 w-11 select-none object-contain dark:block"
                  />
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <h2 className="font-heading text-[17px] font-bold leading-snug tracking-tight text-foreground">
                    {title}
                  </h2>
                  <p className="mt-1 text-left text-xs leading-relaxed text-muted-foreground">
                    {tagline}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="liquid-glass-control inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                aria-label="Close voucher details"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>

            {/* Primary 2-button Glass Action Bar (exact CourseDetailPanel.tsx) */}
            <div className="mt-4 flex items-center gap-2">
              {beneficiary?.voucher ? (
                revealedCode ? (
                  <button
                    type="button"
                    onClick={() => onCopy(voucherCopyKey, revealedCode)}
                    className="btn-primary flex-1 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                    {voucherCopied ? 'Copied Code' : 'Copy Voucher'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={revealing}
                    onClick={() => onReveal(beneficiary.voucher!.id)}
                    className="btn-primary flex-1 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                    {revealing ? 'Unlocking…' : 'Reveal Voucher'}
                  </button>
                )
              ) : programUrl ? (
                <Link
                  href={programUrl}
                  onClick={onClose}
                  className="btn-primary flex-1 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  {openProgram?.status === 'open' ? 'Apply now' : 'Open program'}
                  <FacetedGlyph onAccent kind="external" className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <div className="btn-primary flex-1 cursor-default rounded-xl px-4 py-2 text-xs font-semibold">
                  <FacetedGlyph kind="bell" onAccent className="h-3.5 w-3.5" />
                  Opening Soon · Alert Ready
                </div>
              )}

              {application ? (
                <button
                  type="button"
                  onClick={() => onCopy(`ref-${application.id}`, application.referenceCode)}
                  className="liquid-glass-btn-accent inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-[11px] font-semibold active:scale-[0.98]"
                >
                  {application.referenceCode}
                  <FacetedGlyph kind={copiedId === `ref-${application.id}` ? 'check' : 'copy'} className="h-3 w-3" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={scrollToEval}
                  className="liquid-glass-btn-accent inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold active:scale-[0.98]"
                >
                  <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
                  Evaluation
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Inspector Body (exact CourseDetailPanel.tsx) */}
          <div ref={bodyScrollRef} className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
            {/* 3-Tile Apple Glass Stat Strip */}
            <div className="grid grid-cols-3 gap-2">
              <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Coverage
                </div>
                <div className="mt-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {coverageValue} Free
                </div>
              </div>

              <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Duration
                </div>
                <div className="mt-0.5 truncate text-xs font-bold text-foreground">
                  {programDuration}
                </div>
              </div>

              <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Journey
                </div>
                <div className="mt-0.5 text-xs font-bold text-foreground">
                  {journeySteps.length} steps
                </div>
              </div>
            </div>

            {/* Colored Liquid Glass Badges Row */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange">
                <FacetedGlyph kind="graduation" className="h-3 w-3" />
                Scholarship
              </span>
              <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300">
                <FacetedGlyph kind="key" className="h-3 w-3" />
                {coverageValue} Exam Fee
              </span>
              <span
                className={cn(
                  'liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize',
                  liquidStatusBadgeClass(statusLabel)
                )}
              >
                {statusLabel}
              </span>
              {trackName && (
                <span className="liquid-glass-badge inline-flex shrink-0 items-center rounded-full border-blue-500/35 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300">
                  {trackName}
                </span>
              )}
            </div>

            {/* Description */}
            <p className="text-left text-sm leading-relaxed text-foreground/85">
              {programOverview}
            </p>

            {/* Encrypted Voucher Vault (when assigned) */}
            {beneficiary?.voucher && (
              <div className="rounded-2xl border border-brand-orange/35 bg-brand-orange/[0.08] p-3.5 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-brand-orange">
                    {revealedCode ? 'Unlocked Exam Code' : 'Encrypted Voucher'}
                  </span>
                  {beneficiary.voucher.expiresAt && (
                    <span className="text-muted-foreground">
                      Until {formatDate(beneficiary.voucher.expiresAt)}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/60 bg-white/75 px-3 py-2 dark:border-white/10 dark:bg-black/30">
                  <code className="break-all font-mono text-xs font-bold tracking-[0.12em] text-foreground">
                    {revealedCode || beneficiary.voucher.maskedCode}
                  </code>
                  {revealedCode ? (
                    <button
                      type="button"
                      onClick={() => onCopy(voucherCopyKey, revealedCode)}
                      className="btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                    >
                      <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3 w-3" />
                      {voucherCopied ? 'Copied' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(beneficiary.voucher!.id)}
                      className="btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-50"
                    >
                      <FacetedGlyph kind="eye" onAccent className="h-3 w-3" />
                      Reveal
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Live Readiness Metrics + Mentor (when enrolled) */}
            {beneficiary && (
              <div className="space-y-2.5 rounded-2xl border border-white/75 bg-white/50 p-3.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <FacetedGlyph kind="target" className="h-3.5 w-3.5 text-brand-orange" />
                  Your Eligibility Progress
                </h3>
                <GlassProgressBar label="Course Completion" value={beneficiary.progressPct} target={80} />
                <GlassProgressBar label="Mentoring Attendance" value={beneficiary.attendancePct} target={75} />
                <GlassProgressBar label="Assessment Score" value={beneficiary.assessmentScore} target={70} />

                {beneficiary.mentor && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar name={beneficiary.mentor.fullName} size={26} />
                      <div className="min-w-0">
                        <p className="truncate text-left text-xs font-semibold text-foreground">
                          {beneficiary.mentor.fullName}
                        </p>
                        <p className="truncate text-left text-[10.5px] text-muted-foreground">
                          Assigned Mentor
                        </p>
                      </div>
                    </div>
                    {beneficiary.mentor.email && (
                      <a
                        href={`mailto:${beneficiary.mentor.email}`}
                        className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-foreground hover:text-brand-orange"
                      >
                        <FacetedGlyph kind="mail" className="h-3 w-3" />
                        Email
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Glass Application & Voucher Journey Roadmap (exact CourseDetailPanel card rhythm) */}
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                  {application ? 'Application & Voucher Journey' : 'Voucher Roadmap'}
                </h3>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {partnerName}
                </span>
              </div>

              {closedNegative && application && (
                <div className="mb-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs">
                  <p className="font-bold capitalize text-rose-700 dark:text-rose-300">
                    Application {application.status}
                  </p>
                  <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                    This cycle is closed. You can apply to upcoming voucher drops when they open.
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                {journeySteps.map((step, i) => {
                  const passed = currentStageIdx >= 0 && i < currentStageIdx
                  const current = currentStageIdx >= 0 && i === currentStageIdx
                  return (
                    <div
                      key={step.title}
                      className={cn(
                        'rounded-2xl border border-white/75 bg-white/50 p-3.5 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition-colors hover:border-brand-orange/35 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none',
                        current && 'border-brand-orange/50 dark:border-brand-orange/45'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                              passed
                                ? 'bg-emerald-500 text-white'
                                : current
                                  ? 'bg-brand-orange text-white'
                                  : 'bg-brand-orange/15 text-brand-orange'
                            )}
                          >
                            {passed ? <FacetedGlyph kind="check" onAccent className="h-3 w-3" /> : i + 1}
                          </span>
                          <h4 className="text-xs font-bold leading-snug text-foreground">
                            {step.title}
                          </h4>
                        </div>
                        <span className="shrink-0 rounded-full bg-muted/80 px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground dark:bg-white/[0.06]">
                          {step.duration}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1 pl-7">
                        {step.topics.map((topic) => (
                          <Tag key={topic} color={topicColor(topic)}>
                            {topic}
                          </Tag>
                        ))}
                      </div>

                      <p className="mt-1.5 pl-7 text-left text-[11px] leading-relaxed text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Glass Evaluation & Selection Cards (same CourseDetailPanel card rhythm) */}
            <div id="voucher-eval-section">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5 text-brand-orange" />
                  How Evaluation Works
                </h3>
                <span className="text-[11px] font-medium text-muted-foreground">
                  Merit-based
                </span>
              </div>

              <div className="space-y-2.5">
                {EVALUATION_STAGES.map((stage, i) => (
                  <div
                    key={stage.title}
                    className="rounded-2xl border border-white/75 bg-white/50 p-3.5 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition-colors hover:border-brand-orange/35 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-orange/15 text-[10px] font-bold text-brand-orange">
                          {i + 1}
                        </span>
                        <h4 className="text-xs font-bold leading-snug text-foreground">
                          {stage.title}
                        </h4>
                      </div>
                      <span className="shrink-0 rounded-full bg-muted/80 px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground dark:bg-white/[0.06]">
                        {stage.duration}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1 pl-7">
                      {stage.topics.map((topic) => (
                        <Tag key={topic} color={topicColor(topic)}>
                          {topic}
                        </Tag>
                      ))}
                    </div>

                    <p className="mt-1.5 pl-7 text-left text-[11px] leading-relaxed text-muted-foreground">
                      {stage.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {resources.length > 0 && (
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <FacetedGlyph kind="link" className="h-3.5 w-3.5 text-brand-orange" />
                  Official Resources
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {resources.slice(0, 6).map((res, idx) => (
                    <a
                      key={`${res.url}-${idx}`}
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
                    >
                      <span className="max-w-[180px] truncate">{res.title}</span>
                      <FacetedGlyph kind="external" className="h-2.5 w-2.5 shrink-0 opacity-70" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Frosted Bottom Action Bar (exact CourseDetailPanel.tsx) */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/60 bg-white/45 px-5 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
            <div className="min-w-0 truncate text-[11px] text-muted-foreground">
              {upcomingItem && userEmail ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <FacetedGlyph kind="check" className="h-3 w-3 shrink-0" />
                  <span className="truncate">Alert ready · {userEmail}</span>
                </span>
              ) : (
                <span>Verified 3-stage merit selection</span>
              )}
            </div>
            {programUrl ? (
              <Link
                href={programUrl}
                onClick={onClose}
                className="liquid-glass-chip inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Full page
                <FacetedGlyph kind="external" className="h-3 w-3" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="liquid-glass-chip inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>,
    document.body
  )
}
