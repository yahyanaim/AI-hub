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

const TAG_COLORS = ['orange', 'blue', 'purple', 'green', 'amber', 'cyan', 'pink', 'violet'] as const

function tagColor(label: string) {
  let hash = 0
  for (let i = 0; i < label.length; i++) hash = label.charCodeAt(i) + ((hash << 5) - hash)
  return TAG_COLORS[Math.abs(hash) % TAG_COLORS.length]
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground/85">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
          {pct}%{' '}
          <span className="font-sans text-[10.5px] font-normal text-muted-foreground">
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

const EVALUATION_STAGES = [
  {
    id: 'stage-1',
    title: 'Admissions Screening & Track Seat Matching',
    duration: 'Stage 1 · Formulaire Review',
    badge: 'MCDA-TOPSIS Ranking',
    badgeClass:
      'border-purple-500/35 bg-purple-500/15 text-purple-700 dark:border-purple-400/35 dark:bg-purple-500/20 dark:text-purple-300',
    description:
      'Every application is scored across technical readiness, career motivation, weekly availability, and portfolio/background. When applicants exceed cohort capacity, scores are normalized fairly per track using multi-criteria TOPSIS ranking under strict per-track seat caps.',
    included: 'Weighted rubric + transparent per-track seat allocation',
  },
  {
    id: 'stage-2',
    title: 'Cohort Training, Attendance & Practice Checkpoints',
    duration: 'Stage 2 · Active Learning',
    badge: '80% / 75% / 70% Targets',
    badgeClass:
      'border-blue-500/35 bg-blue-500/15 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300',
    description:
      'Accepted scholars complete structured course modules (≥ 80% completion), attend live mentoring sessions (≥ 75% attendance), and clear hands-on practice assessments (≥ 70% score). Your assigned mentor tracks your progress and approves your exam readiness.',
    included: 'Course progress + live mentoring + mentor readiness sign-off',
  },
  {
    id: 'stage-3',
    title: 'Fair Optimal Exam Voucher Allocation & Vault Delivery',
    duration: 'Stage 3 · Voucher Issuance',
    badge: 'AES-256 Encrypted',
    badgeClass:
      'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
    description:
      'Scholars who satisfy all eligibility criteria and mentor approval are ranked objectively by combined performance and exam pass-readiness so every funded voucher goes to a prepared candidate. Vouchers are stored with AES-256-GCM encryption and unlocked directly in your portal.',
    included: '100% official certification exam voucher unlocked in your vault',
  },
]

const UPCOMING_PROGRAM_DETAILS: Record<
  string,
  {
    tagline: string
    overview: string
    duration: string
    tags: string[]
    includes: string[]
  }
> = {
  'upcoming-cisco': {
    tagline:
      'Upcoming official certification scholarship covering Networking, Cybersecurity, and Automation with 100% funded exam vouchers.',
    overview:
      'A guided scholarship & certification voucher program designed to prepare committed learners for official industry-recognized Cisco networking and cybersecurity certifications. Qualifying scholars receive structured coursework, mentor guidance, mock exam checkpoints, and a 100% covered exam voucher.',
    duration: '8–12 weeks · Guided cohort',
    tags: [
      'CCNA Networking',
      'CyberOps Associate',
      'Network Security',
      'DevNet Automation',
      '100% Exam Voucher',
      'Mentor Guided',
    ],
    includes: [
      '100% official certification exam voucher upon clearing readiness targets',
      'Structured study roadmap, hands-on labs & mock exam checkpoints',
      'Dedicated mentor feedback and live Q&A guidance sessions',
      'Automatic email alert when the application window opens',
    ],
  },
}

type DrawerTab = 'about' | 'steps' | 'evaluation' | 'summary'

/**
 * Offer-style Voucher Guide Panel content (Hero Band + Overflow Vector Art +
 * Floating Key-Facts Strip + Sticky Liquid Glass Section Tabs + Expandable
 * Application Journey & Evaluation Syllabi + Colored Liquid Glass Badges & Summary)
 * wrapped in the exact Courses-style `liquid-glass-sidebar rounded-3xl` shell.
 */
export function VoucherGuidePanel({
  selection: rendered,
  userEmail,
  revealedCode,
  revealing,
  copiedId,
  onClose,
  onReveal,
  onCopy,
}: {
  selection: VoucherDrawerSelection
  userEmail?: string | null
  revealedCode?: string
  revealing: boolean
  copiedId: string | null
  onClose: () => void
  onReveal: (voucherId: string) => void
  onCopy: (copyKey: string, value: string) => void
}) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('about')
  const [openJourneySteps, setOpenJourneySteps] = useState<Set<number>>(() => new Set([0]))
  const [openEvalStages, setOpenEvalStages] = useState<Set<number>>(() => new Set([0]))
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setActiveTab('about')
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0
    const ben =
      rendered.kind === 'beneficiary'
        ? rendered.beneficiary
        : rendered.kind === 'application'
          ? rendered.beneficiary ?? null
          : null
    const app =
      rendered.kind === 'application'
        ? rendered.application
        : rendered.kind === 'beneficiary' || rendered.kind === 'open_program'
          ? rendered.application ?? null
          : null
    const idx = applicationStageIndex(app?.status, Boolean(ben?.voucher), Boolean(ben))
    setOpenJourneySteps(new Set([idx >= 0 ? idx : 0]))
    setOpenEvalStages(new Set([0]))
  }, [rendered])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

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
    openProgram?.description ||
    `Merit-based ${partnerName} certification scholarship with structured mentorship and a ${coverageValue} covered exam voucher.`

  const programOverview =
    openProgram?.description ||
    upcomingDetail?.overview ||
    'Official partner certification scholarship covering structured learning, live mentoring sessions, readiness checkpoints, and a 100% funded exam voucher for scholars who complete all cohort milestones.'

  const programDuration =
    beneficiary?.program?.durationLabel ||
    openProgram?.durationLabel ||
    application?.program?.durationLabel ||
    upcomingDetail?.duration ||
    'Guided cohort'

  const heroTags = upcomingDetail?.tags ?? [
    partnerName,
    ...(trackName ? [trackName] : []),
    `${coverageValue} Exam Voucher`,
    'Mentor Guided',
    'TOPSIS Fair Selection',
    'Verified Scholarship',
  ]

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
      title: 'Application & Formulaire Submission',
      duration: application ? formatDate(application.submittedAt) : upcomingItem ? 'Opens soon' : '5–10 min',
      description: application
        ? `Your application (${application.referenceCode}) was submitted on ${formatDate(application.submittedAt)} and logged into the admissions review queue.`
        : 'Complete the scholarship formulaire with your preferred certification track, current background, learning goals, and weekly study commitment.',
      included: application ? `Reference ${application.referenceCode}` : 'Profile & track selection',
    },
    {
      title: 'Admissions Screening & Fair TOPSIS Ranking',
      duration: currentStageIdx > 1 ? 'Completed' : currentStageIdx === 1 ? 'In review' : 'Screening phase',
      description:
        'Applications are reviewed using a weighted multi-criteria rubric (technical readiness, motivation, commitment, and background) normalized fairly per track with strict seat limits.',
      included: 'Transparent merit-based cohort selection',
    },
    {
      title: 'Guided Cohort Learning & Mentor Verification',
      duration: beneficiary ? `${Math.round(beneficiary.progressPct)}% complete` : programDuration,
      description:
        'Selected scholars complete the official learning modules (≥ 80%), attend live mentoring sessions (≥ 75%), and pass mock assessments (≥ 70%) before mentor readiness sign-off.',
      included: 'Structured coursework + mentor review',
    },
    {
      title: 'Official Exam Voucher Unlocked in Vault',
      duration: beneficiary?.voucher
        ? isUsedOrCertified
          ? 'Redeemed'
          : 'Ready now'
        : `${coverageValue} covered`,
      description: beneficiary?.voucher
        ? 'Your AES-256 encrypted exam voucher is unlocked. Reveal and copy your code to register for your official certification exam before expiry.'
        : 'Once eligibility thresholds and mentor approval are verified, your 100% funded exam voucher is encrypted and delivered directly to your Voucher Hub.',
      included: 'Encrypted exam voucher code + exam booking',
    },
  ]

  const allJourneyExpanded = openJourneySteps.size >= journeySteps.length
  const allEvalExpanded = openEvalStages.size >= EVALUATION_STAGES.length

  const toggleJourneyStep = (index: number) => {
    setOpenJourneySteps((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const toggleEvalStage = (index: number) => {
    setOpenEvalStages((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const scrollToSection = (id: DrawerTab) => {
    setActiveTab(id)
    const container = scrollContainerRef.current
    const target = container?.querySelector<HTMLElement>(`#voucher-drawer-${id}`)
    if (container && target) {
      const top = target.offsetTop - 76
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    }
  }

  const art = getHeroArt(partnerName, Boolean(beneficiary?.voucher))
  const voucherCopyKey = beneficiary?.voucher ? `v-${beneficiary.voucher.id}` : ''
  const voucherCopied = Boolean(voucherCopyKey && copiedId === voucherCopyKey)

  return (
    <div className="liquid-glass-sidebar flex h-full min-h-0 flex-col overflow-hidden rounded-3xl text-foreground">
      {/* Scrollable Offer-Detail Body */}
      <div ref={scrollContainerRef} className="relative flex-1 overflow-y-auto overscroll-contain">
          {/* 1. OFFER-STYLE HERO BAND (Colored Liquid Glass Badges + Overflow Isometric Vector Art) */}
          <section className="relative border-b border-border/60 bg-gradient-to-b from-white/35 via-white/25 to-white/50 px-5 pb-12 pt-5 dark:from-slate-900/35 dark:via-slate-900/20 dark:to-slate-900/45 sm:px-6">
            {/* Top Breadcrumb + Close Button */}
            <div className="mb-4 flex items-center justify-between gap-3">
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="shrink-0">Voucher Programs</span>
                <span aria-hidden="true">/</span>
                <span className="shrink-0">{partnerName}</span>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-foreground">{title}</span>
              </nav>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close voucher guide"
                className="liquid-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-start justify-between gap-5">
              <div className="min-w-0 flex-1">
                {/* Colored Liquid Glass Badges Row (matching OfferDetail.tsx) */}
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange">
                    <FacetedGlyph kind="graduation" className="h-3 w-3" />
                    Scholarship
                  </span>
                  <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <FacetedGlyph kind="key" className="h-3 w-3" />
                    {coverageValue} Free Exam
                  </span>
                  <span
                    className={cn(
                      'liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize',
                      liquidStatusBadgeClass(statusLabel)
                    )}
                  >
                    <FacetedGlyph kind="clock" className="h-3 w-3" />
                    {statusLabel}
                  </span>
                  {trackName && (
                    <span className="liquid-glass-badge inline-flex shrink-0 items-center rounded-full border-blue-500/35 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300">
                      {trackName}
                    </span>
                  )}
                </div>

                {/* Title & Tagline */}
                <h2 className="font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-[26px]">
                  {title}
                </h2>
                <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {tagline}
                </p>

                {/* Primary Hero CTA Row */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {beneficiary?.voucher ? (
                    revealedCode ? (
                      <button
                        type="button"
                        onClick={() => onCopy(voucherCopyKey, revealedCode)}
                        className="btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold active:scale-[0.98]"
                      >
                        <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                        {voucherCopied ? 'Voucher Copied' : 'Copy Voucher Code'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={revealing}
                        onClick={() => onReveal(beneficiary.voucher!.id)}
                        className="btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold active:scale-[0.98] disabled:opacity-50"
                      >
                        <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                        {revealing ? 'Unlocking…' : 'Reveal Exam Voucher'}
                      </button>
                    )
                  ) : programUrl ? (
                    <Link
                      href={programUrl}
                      onClick={onClose}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold active:scale-[0.98]"
                    >
                      {openProgram?.status === 'open' ? 'Apply now' : 'View program'}
                      <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/40 bg-brand-orange/15 px-3.5 py-1.5 text-xs font-semibold text-orange-700 dark:text-brand-orange">
                      <FacetedGlyph kind="bell" className="h-3.5 w-3.5" />
                      Opening soon · Email alert ready
                    </span>
                  )}

                  {application && (
                    <button
                      type="button"
                      onClick={() => onCopy(`ref-${application.id}`, application.referenceCode)}
                      className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11px] font-semibold text-foreground"
                      title="Copy application reference code"
                    >
                      <span>{application.referenceCode}</span>
                      <FacetedGlyph
                        kind={copiedId === `ref-${application.id}` ? 'check' : 'copy'}
                        className="h-3 w-3 text-brand-orange"
                      />
                    </button>
                  )}
                </div>
              </div>

              {/* Exact Overflow Isometric Vector Art (from OfferDetail.tsx) */}
              <div
                aria-hidden="true"
                className="relative hidden shrink-0 items-center justify-center sm:flex"
              >
                <div className="pointer-events-none absolute inset-0 rounded-full bg-brand-orange/15 blur-2xl dark:bg-brand-orange/25" />
                <Image
                  src={art.light}
                  alt=""
                  width={128}
                  height={128}
                  className="relative h-28 w-28 select-none object-contain drop-shadow-[0_10px_22px_rgba(15,23,42,0.12)] dark:hidden"
                />
                <Image
                  src={art.dark}
                  alt=""
                  width={128}
                  height={128}
                  className="relative hidden h-28 w-28 select-none object-contain drop-shadow-[0_10px_22px_rgba(255,107,0,0.2)] dark:block"
                />
              </div>
            </div>
          </section>

          {/* 2. FLOATING KEY-FACTS STRIP (exact OfferDetail.tsx Coursera-style floating strip) */}
          <div className="relative z-10 -mt-7 px-5 sm:px-6">
            <div className="liquid-glass-nav rounded-2xl px-2 py-3.5">
              <div className="grid grid-cols-2 gap-y-3 sm:grid-cols-4 sm:divide-x sm:divide-border/80">
                <button
                  type="button"
                  onClick={() => scrollToSection('steps')}
                  className="group px-3 py-0.5 text-left"
                >
                  <div className="font-heading text-sm font-bold text-foreground underline decoration-border underline-offset-4 transition-colors group-hover:text-brand-orange group-hover:decoration-brand-orange">
                    4 stages
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    Step-by-step path
                  </div>
                </button>

                <div className="px-3 py-0.5">
                  <div className="truncate font-heading text-sm font-bold text-foreground">
                    {partnerName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    Program partner
                  </div>
                </div>

                <div className="px-3 py-0.5">
                  <div className="font-heading text-sm font-bold text-foreground">
                    {coverageValue} Free
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    Exam fee coverage
                  </div>
                </div>

                <div className="px-3 py-0.5">
                  <div className="truncate font-heading text-sm font-bold capitalize text-foreground">
                    {application ? statusLabel : upcomingItem ? 'Opening soon' : programDuration}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {application ? 'Application status' : 'Cohort schedule'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. STICKY FLOATING LIQUID GLASS SECTION TABS (exact OfferDetail.tsx) */}
          <div className="sticky top-0 z-20 px-5 pt-4 sm:px-6">
            <div className="liquid-glass-nav inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full p-1">
              {(
                [
                  { id: 'about', label: 'About' },
                  { id: 'steps', label: 'Journey (4)' },
                  { id: 'evaluation', label: 'Evaluation (3)' },
                  { id: 'summary', label: 'Summary' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => scrollToSection(tab.id)}
                  className={cn(
                    'relative shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-all',
                    activeTab === tab.id
                      ? 'liquid-glass-pill-active text-brand-orange'
                      : 'text-muted-foreground hover:bg-white/40 hover:text-foreground dark:hover:bg-white/10'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. MAIN SECTIONS */}
          <div className="space-y-6 px-5 pb-8 pt-5 sm:px-6">
            {/* Encrypted Voucher Vault Card (when user owns a voucher) */}
            {beneficiary?.voucher && (
              <div className="liquid-glass-vault rounded-2xl border-brand-orange/35 bg-brand-orange/[0.06] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                    <FacetedGlyph kind={revealedCode ? 'check-circle' : 'lock'} className="h-3 w-3" />
                    {revealedCode ? 'Unlocked Exam Voucher' : 'AES-256 Encrypted Voucher'}
                  </span>
                  {beneficiary.voucher.expiresAt && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Valid until {formatDate(beneficiary.voucher.expiresAt)}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/80 px-3.5 py-2.5">
                  <code className="break-all font-mono text-xs font-bold tracking-[0.14em] text-foreground">
                    {revealedCode || beneficiary.voucher.maskedCode}
                  </code>
                  {revealedCode ? (
                    <button
                      type="button"
                      onClick={() => onCopy(voucherCopyKey, revealedCode)}
                      className="btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold"
                    >
                      <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3 w-3" />
                      {voucherCopied ? 'Copied' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(beneficiary.voucher!.id)}
                      className="btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold disabled:opacity-50"
                    >
                      <FacetedGlyph kind="eye" onAccent className="h-3 w-3" />
                      {revealing ? 'Unlocking…' : 'Reveal'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* SECTION A: ABOUT THIS PROGRAM (exact OfferDetail.tsx #offer-about card) */}
            <section id="voucher-drawer-about">
              <div className="liquid-glass-sidebar rounded-2xl p-5">
                <h3 className="font-heading text-lg font-bold tracking-tight text-foreground">
                  About this voucher program
                </h3>
                <p className="mt-2.5 text-left text-sm leading-6 text-foreground/85">
                  {programOverview}
                </p>

                {/* Live Beneficiary Metrics + Assigned Mentor (if enrolled) */}
                {beneficiary && (
                  <div className="mt-4 space-y-3 border-t border-white/55 pt-4 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Your Live Readiness Metrics
                      </h4>
                      <span className="liquid-glass-badge inline-flex items-center rounded-full border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Active Scholar
                      </span>
                    </div>
                    <GlassProgressBar label="Course Completion" value={beneficiary.progressPct} target={80} />
                    <GlassProgressBar label="Mentoring Attendance" value={beneficiary.attendancePct} target={75} />
                    <GlassProgressBar label="Assessment Score" value={beneficiary.assessmentScore} target={70} />

                    {beneficiary.mentor && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/50 px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={beneficiary.mentor.fullName} size={30} />
                          <div className="min-w-0">
                            <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Assigned Mentor
                            </p>
                            <p className="truncate text-left text-xs font-semibold text-foreground">
                              {beneficiary.mentor.fullName}
                            </p>
                          </div>
                        </div>
                        {beneficiary.mentor.email && (
                          <a
                            href={`mailto:${beneficiary.mentor.email}`}
                            className="liquid-glass-btn inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold"
                          >
                            <FacetedGlyph kind="mail" className="h-3 w-3" />
                            Email
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Colored Liquid Glass Tags (exact OfferDetail.tsx <Tag color={...} />) */}
                <div className="mt-4 border-t border-white/55 pt-4 dark:border-white/10">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Tracks &amp; perks included
                  </h4>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {heroTags.map((tag) => (
                      <Tag key={tag} color={tagColor(tag)}>
                        {tag}
                      </Tag>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION B: APPLICATION & VOUCHER JOURNEY SYLLABUS (exact OfferDetail.tsx #offer-steps accordion) */}
            <section id="voucher-drawer-steps">
              <div className="mb-3.5 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-orange/15 text-brand-orange"
                    >
                      <FacetedGlyph kind="checklist" className="h-4 w-4" />
                    </span>
                    <h3 className="font-heading text-lg font-bold tracking-tight text-foreground">
                      {application
                        ? 'Your application progress (4 steps)'
                        : 'There are 4 steps to earn this voucher'}
                    </h3>
                  </div>
                  <p className="mt-1 text-left text-xs text-muted-foreground">
                    {application
                      ? `Live tracker for application ${application.referenceCode} · expand any step below.`
                      : 'Expand each step below to see how your application moves from signup to exam voucher.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setOpenJourneySteps(
                      allJourneyExpanded ? new Set() : new Set(journeySteps.map((_, idx) => idx))
                    )
                  }
                  className="text-xs font-semibold text-brand-orange transition-colors hover:underline"
                >
                  {allJourneyExpanded ? 'Collapse all' : 'Expand all'}
                </button>
              </div>

              {closedNegative && application && (
                <div className="mb-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs">
                  <p className="font-heading font-bold capitalize text-rose-700 dark:text-rose-300">
                    Application {application.status}
                  </p>
                  <p className="mt-1 text-left leading-relaxed text-foreground/80">
                    This cycle is closed, but you can apply to upcoming voucher drops and future cohorts.
                  </p>
                </div>
              )}

              <div className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                {journeySteps.map((step, i) => {
                  const isOpen = openJourneySteps.has(i)
                  const passed = currentStageIdx >= 0 && i < currentStageIdx
                  const current = currentStageIdx >= 0 && i === currentStageIdx
                  const badgeLabel = passed
                    ? 'Completed'
                    : current
                      ? 'Current'
                      : currentStageIdx === -1 && i === 0
                        ? 'Next step'
                        : 'Upcoming'
                  const badgeTone = passed
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : current
                      ? 'border-brand-orange/35 bg-brand-orange/15 text-orange-700 dark:text-brand-orange'
                      : currentStageIdx === -1 && i === 0
                        ? 'border-blue-500/35 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'border-white/60 bg-white/45 text-muted-foreground dark:border-white/15 dark:bg-white/10'

                  return (
                    <div key={step.title}>
                      {i > 0 && <div className="mx-5 border-t border-border/80" aria-hidden="true" />}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleJourneyStep(i)}
                        className="group flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-muted/30"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-heading text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-brand-orange">
                              {step.title}
                            </h4>
                            <span
                              className={cn(
                                'liquid-glass-badge inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                badgeTone
                              )}
                            >
                              {badgeLabel}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <FacetedGlyph kind="book" className="h-3 w-3 text-muted-foreground/80" />
                              Step {i + 1}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <FacetedGlyph kind="clock" className="h-3 w-3 text-muted-foreground/80" />
                              {step.duration}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-brand-orange">
                          <span className="hidden sm:inline">Step details</span>
                          <FacetedGlyph
                            kind="chevron-down"
                            className={cn(
                              'h-3.5 w-3.5 transition-transform duration-200',
                              isOpen && 'rotate-180'
                            )}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-4 pt-0.5">
                          <p className="text-left text-xs leading-6 text-foreground/85">
                            {step.description}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <FacetedGlyph kind="check" className="h-3 w-3 text-brand-orange" />
                              What&apos;s included: {step.included}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>

            {/* SECTION C: HOW EVALUATION & SELECTION WORKS (Offer-style expandable rubric) */}
            <section id="voucher-drawer-evaluation">
              <div className="mb-3.5 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-300"
                    >
                      <FacetedGlyph kind="sparkles" className="h-4 w-4" />
                    </span>
                    <h3 className="font-heading text-lg font-bold tracking-tight text-foreground">
                      How evaluation &amp; selection work
                    </h3>
                  </div>
                  <p className="mt-1 text-left text-xs text-muted-foreground">
                    100% merit-based, transparent 3-stage evaluation so every exam voucher goes to a prepared scholar.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setOpenEvalStages(
                      allEvalExpanded ? new Set() : new Set(EVALUATION_STAGES.map((_, idx) => idx))
                    )
                  }
                  className="text-xs font-semibold text-brand-orange transition-colors hover:underline"
                >
                  {allEvalExpanded ? 'Collapse all' : 'Expand all'}
                </button>
              </div>

              <div className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                {EVALUATION_STAGES.map((stage, i) => {
                  const isOpen = openEvalStages.has(i)
                  return (
                    <div key={stage.id}>
                      {i > 0 && <div className="mx-5 border-t border-border/80" aria-hidden="true" />}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleEvalStage(i)}
                        className="group flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-muted/30"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-heading text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-brand-orange">
                              {stage.title}
                            </h4>
                            <span
                              className={cn(
                                'liquid-glass-badge inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                stage.badgeClass
                              )}
                            >
                              {stage.badge}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <FacetedGlyph kind="shield-check" className="h-3 w-3 text-muted-foreground/80" />
                              {stage.duration}
                            </span>
                          </div>
                        </div>

                        <FacetedGlyph
                          kind="chevron-down"
                          className={cn(
                            'h-3.5 w-3.5 shrink-0 text-brand-orange transition-transform duration-200',
                            isOpen && 'rotate-180'
                          )}
                        />
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-4 pt-0.5">
                          <p className="text-left text-xs leading-6 text-foreground/85">
                            {stage.description}
                          </p>
                          <div className="mt-3 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <FacetedGlyph kind="check" className="h-3 w-3 text-brand-orange" />
                              Verified standard: {stage.included}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>

            {/* SECTION D: QUICK SUMMARY CARD (exact OfferDetail.tsx #offer-details card) */}
            <section id="voucher-drawer-summary">
              <div className="liquid-glass-sidebar rounded-2xl p-5">
                <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-orange/12 p-1.5">
                      <Image src={art.light} alt="" width={36} height={36} className="h-8 w-8 object-contain dark:hidden" />
                      <Image src={art.dark} alt="" width={36} height={36} className="hidden h-8 w-8 object-contain dark:block" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-heading text-sm font-bold text-foreground">
                        {title}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {partnerName} · {coverageValue} Free Exam Voucher
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'liquid-glass-badge inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize',
                      liquidStatusBadgeClass(statusLabel)
                    )}
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  <div className="flex items-start gap-3">
                    <FacetedGlyph kind="shield-check" className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange" />
                    <div>
                      <div className="font-semibold text-foreground">
                        Fair 3-stage merit evaluation
                      </div>
                      <div className="text-muted-foreground">
                        TOPSIS track screening, cohort milestones, and readiness verification
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <FacetedGlyph kind="checklist" className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange" />
                    <div>
                      <div className="font-semibold text-foreground">
                        {upcomingItem && userEmail ? `Launch alert active for ${userEmail}` : `${coverageValue} covered certification exam`}
                      </div>
                      <div className="text-muted-foreground">
                        {upcomingItem
                          ? 'Your verified email will be notified automatically the moment applications open'
                          : `${programDuration} · AES-256 encrypted voucher vault`}
                      </div>
                    </div>
                  </div>
                </div>

                {resources.length > 0 && (
                  <div className="mt-4 border-t border-border/70 pt-3.5">
                    <p className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Official Resources
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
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

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {beneficiary?.voucher ? (
                    revealedCode ? (
                      <button
                        type="button"
                        onClick={() => onCopy(voucherCopyKey, revealedCode)}
                        className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold active:scale-[0.98]"
                      >
                        <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                        {voucherCopied ? 'Voucher Code Copied' : 'Copy Voucher Code'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={revealing}
                        onClick={() => onReveal(beneficiary.voucher!.id)}
                        className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold active:scale-[0.98] disabled:opacity-50"
                      >
                        <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                        {revealing ? 'Unlocking…' : 'Reveal Exam Voucher'}
                      </button>
                    )
                  ) : programUrl ? (
                    <Link
                      href={programUrl}
                      onClick={onClose}
                      className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold active:scale-[0.98]"
                    >
                      {openProgram?.status === 'open' ? 'Get this voucher program' : 'Open program page'}
                      <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold active:scale-[0.98]"
                    >
                      Got it
                    </button>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
    </div>
  )
}

/**
 * Mobile / Tablet (< lg) floating right-side drawer matching CourseDetailModal
 * positioning below the navbar. On desktop (lg+), app/my-mentoring/page.tsx
 * renders VoucherGuidePanel directly in the exact CoursesView push-split layout.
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
      closeTimer = setTimeout(() => setRendered(null), 220)
    }

    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      if (closeTimer) clearTimeout(closeTimer)
    }
  }, [selection])

  if (!mounted || !rendered) return null

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Voucher details" className="fixed inset-0 z-50 overflow-hidden lg:hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          'fixed inset-0 bg-slate-950/20 backdrop-blur-[2px] transition-opacity duration-200 ease-out',
          drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      />
      <aside
        className={cn(
          'fixed bottom-3 right-3 top-[5.85rem] z-10 flex w-[calc(100vw-1.5rem)] max-w-[520px] flex-col shadow-2xl transition-[transform,opacity] duration-200 ease-out sm:bottom-4 sm:right-4 sm:top-24',
          drawerOpen ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
        )}
      >
        <VoucherGuidePanel
          selection={rendered}
          userEmail={userEmail}
          revealedCode={revealedCode}
          revealing={revealing}
          copiedId={copiedId}
          onClose={onClose}
          onReveal={onReveal}
          onCopy={onCopy}
        />
      </aside>
    </div>,
    document.body
  )
}
