'use client'

import { useEffect, useId, useState } from 'react'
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

const TRACK_COLORS = ['orange', 'blue', 'purple', 'green', 'amber', 'cyan', 'violet'] as const

function trackColor(label: string) {
  let hash = 0
  for (let i = 0; i < label.length; i++) hash = label.charCodeAt(i) + ((hash << 5) - hash)
  return TRACK_COLORS[Math.abs(hash) % TRACK_COLORS.length]
}

function statusBadgeStyle(status: string): string {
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
    case 'under_review':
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
      return 'border-white/70 bg-white/55 text-muted-foreground dark:border-white/15 dark:bg-white/10'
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
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/90 ring-1 ring-inset ring-slate-900/10 dark:bg-white/12 dark:ring-white/15">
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

/**
 * Folded-paper geometric vector-art step badge matching AIHubTools' FacetedGlyph palette.
 * Renders a faceted beveled hexagon with origami shading + geometric numeral or check mark.
 */
function FacetedStepBadge({
  num,
  state,
}: {
  num: string
  state: 'passed' | 'active' | 'upcoming'
}) {
  const uid = useId().replace(/:/g, '')
  const clipId = `step-hex-${uid}`

  // Exact folded-paper polygon palettes matching FacetedGlyph.tsx
  const palette =
    state === 'passed'
      ? ['#6EE7B7', '#34D399', '#10B981', '#059669', '#047857']
      : state === 'active'
        ? ['#FFD17A', '#FFAB32', '#FF7900', '#ED5900', '#BB3700']
        : ['#F8FAFC', '#E2E8F0', '#CBD5E1', '#94A3B8', '#64748B']

  return (
    <span
      className={cn(
        'relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center transition-transform duration-200 group-hover:scale-105',
        state === 'active' && 'drop-shadow-[0_6px_14px_rgba(255,107,0,0.42)]',
        state === 'passed' && 'drop-shadow-[0_4px_12px_rgba(16,185,129,0.38)]',
        state === 'upcoming' && 'drop-shadow-[0_2px_6px_rgba(15,23,42,0.12)]'
      )}
    >
      <svg
        viewBox="0 0 36 36"
        width={36}
        height={36}
        aria-hidden="true"
        className="h-9 w-9"
        fill="none"
      >
        <defs>
          <clipPath id={clipId}>
            {/* Crisp gem-cut beveled hexagon silhouette */}
            <path d="M18 1.5L32.3 9.75V26.25L18 34.5L3.7 26.25V9.75L18 1.5Z" />
          </clipPath>
        </defs>

        {/* Faceted folded-paper polygon fills */}
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="36" height="36" fill={palette[2]} />
          <polygon points="0,0 21,0 14,19 0,14" fill={palette[0]} />
          <polygon points="21,0 36,0 36,16 14,19" fill={palette[1]} />
          <polygon points="14,19 36,16 36,36 18,36" fill={palette[3]} />
          <polygon points="0,14 14,19 18,36 0,36" fill={palette[4]} />
          {/* Subtle inner diagonal fold sheen */}
          <polygon
            points="18,4 29.8,10.8 18,17.5 6.2,10.8"
            fill="#FFFFFF"
            fillOpacity={state === 'upcoming' ? 0.35 : 0.18}
          />
        </g>

        {/* Precision beveled facet rim */}
        <path
          d="M18 1.5L32.3 9.75V26.25L18 34.5L3.7 26.25V9.75L18 1.5Z"
          stroke={state === 'active' ? '#FFF4DF' : state === 'passed' ? '#D1FAE5' : '#FFFFFF'}
          strokeOpacity={state === 'upcoming' ? 0.85 : 0.72}
          strokeWidth={1.25}
        />

        {/* Inner dark geometric core plate for high-contrast active/upcoming legibility */}
        {state === 'active' && (
          <path
            d="M18 6.5L27.8 12.2V23.8L18 29.5L8.2 23.8V12.2L18 6.5Z"
            fill="#0B1221"
            fillOpacity={0.86}
            stroke="#FFD17A"
            strokeOpacity={0.55}
            strokeWidth={0.9}
          />
        )}
        {state === 'upcoming' && (
          <path
            d="M18 6.5L27.8 12.2V23.8L18 29.5L8.2 23.8V12.2L18 6.5Z"
            className="fill-white/90 dark:fill-[#111C33]/92"
            stroke="#FF7900"
            strokeOpacity={0.28}
            strokeWidth={0.9}
          />
        )}
      </svg>

      {/* Center Vector Check or Faceted Step Numeral */}
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {state === 'passed' ? (
          <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
        ) : (
          <span
            className={cn(
              'font-heading text-[11px] font-extrabold tracking-tight',
              state === 'active'
                ? 'text-[#FFD17A]'
                : 'text-brand-navy/85 dark:text-slate-200'
            )}
          >
            {num}
          </span>
        )}
      </span>
    </span>
  )
}

function CiscoBridgeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 22"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Iconic 9-bar Cisco Golden Gate Bridge mark */}
      <rect x="2" y="10" width="2.4" height="6" rx="1.2" fill="currentColor" />
      <rect x="6" y="7" width="2.4" height="9" rx="1.2" fill="currentColor" />
      <rect x="10" y="2.5" width="2.4" height="16.5" rx="1.2" fill="currentColor" />
      <rect x="14" y="7" width="2.4" height="9" rx="1.2" fill="currentColor" />
      <rect x="18" y="10" width="2.4" height="6" rx="1.2" fill="currentColor" />
      <rect x="22" y="7" width="2.4" height="9" rx="1.2" fill="currentColor" />
      <rect x="26" y="2.5" width="2.4" height="16.5" rx="1.2" fill="currentColor" />
      <rect x="30" y="7" width="2.4" height="9" rx="1.2" fill="currentColor" />
      <rect x="33.6" y="10" width="2.4" height="6" rx="1.2" fill="currentColor" />
    </svg>
  )
}

const EVALUATION_PILLARS = [
  {
    step: '01',
    title: 'Stage 1 · Track Fit Screening',
    weight: 'TOPSIS',
    description:
      'Ranked per track on readiness, goals, and weekly commitment.',
  },
  {
    step: '02',
    title: 'Stage 2 · Cohort & Mentor Sign-Off',
    weight: '80 · 75 · 70%',
    description:
      'Complete coursework, mentoring sessions, and practice checks.',
  },
  {
    step: '03',
    title: 'Stage 3 · Voucher Allocation',
    weight: 'AES-256',
    description:
      'Eligible scholars unlock encrypted exam vouchers in portal.',
  },
]

const UPCOMING_PROGRAM_DETAILS: Record<
  string,
  {
    overview: string
    duration: string
    tracks: Array<{ code: string; label: string }>
    includes: string[]
  }
> = {
  'englishcamp-early-access': {
    overview:
      'Pre-register now for EnglishCamp Early Access! Invitations are released in daily batches of 20 invitations per day per batch. When your batch opens, we email you the official EnglishCamp inscription link so you can complete signup and receive your personal access code directly from EnglishCamp.',
    duration: '20 Invitations / Day · Daily Batches',
    tracks: [
      { code: 'A1–A2', label: 'Foundations' },
      { code: 'B1–B2', label: 'Fluency & Career' },
      { code: 'C1', label: 'Advanced & IELTS / TOEFL' },
    ],
    includes: [
      'Rolling daily batches: 20 invitations sent per day per batch',
      'Official EnglishCamp inscription link emailed when your batch opens',
      'Personal access code sent directly by EnglishCamp right after inscription',
      'Free early-adopter access to placement test, study plans & interactive drills',
    ],
  },
  'upcoming-cisco': {
    overview:
      'Guided Cisco networking & cybersecurity cohort with mentoring and a 100% covered exam voucher.',
    duration: '8–12 Weeks · Cohort',
    tracks: [
      { code: 'CCNA', label: 'Cisco Certified Network Associate' },
      { code: 'COA', label: 'CyberOps Associate' },
      { code: 'NSD', label: 'Network Security & Defense' },
      { code: 'DNA', label: 'DevNet & Network Automation' },
    ],
    includes: [
      '100% official Cisco exam voucher',
      'Hands-on labs & mock checkpoints',
      'Mentor Q&A & launch email alert',
    ],
  },
}

export interface VoucherGuidePanelProps {
  selection: VoucherDrawerSelection
  userEmail?: string | null
  revealedCode?: string
  revealing: boolean
  copiedId: string | null
  onClose: () => void
  onReveal: (voucherId: string) => void
  onCopy: (copyKey: string, value: string) => void
}

/**
 * Reusable Apple Liquid Glass Voucher Inspector Panel (matching CourseDetailPanel)
 * rendered inside the desktop docked push-split aside (lg+) AND the mobile/tablet
 * non-blocking course-side-drawer (< lg).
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
}: VoucherGuidePanelProps) {
  const [alertSaved, setAlertSaved] = useState(false)

  useEffect(() => {
    setAlertSaved(false)
  }, [rendered])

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
    (upcomingItem
      ? upcomingItem.state === 'live'
        ? 'LIVE BATCH'
        : 'NEXT DROP'
      : openProgram
        ? `${openProgram.totalSeats || 'OPEN'} SEATS`
        : 'PROGRAM')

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
    'Guided partner scholarship with mentoring, readiness tracking, and a 100% covered exam voucher.'

  const isCisco =
    upcomingItem?.id === 'upcoming-cisco' ||
    Boolean(partnerName?.toLowerCase().includes('cisco')) ||
    title.toLowerCase().includes('cisco')

  const isEnglishCamp =
    upcomingItem?.id === 'englishcamp-early-access' ||
    Boolean(partnerName?.toLowerCase().includes('englishcamp')) ||
    title.toLowerCase().includes('englishcamp')

  const partnerLogoUrl =
    beneficiary?.partner?.logoUrl ||
    openProgram?.partner?.logoUrl ||
    application?.partner?.logoUrl ||
    upcomingItem?.logoUrl ||
    (isEnglishCamp ? '/logos/englishcamp.png' : undefined)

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

  const timelineSteps = isEnglishCamp
    ? [
        {
          num: '01',
          label: 'Pre-Inscription Submitted',
          meta: application ? formatDate(application.submittedAt) : 'Open Now',
          desc: application
            ? `Ref ${application.referenceCode} queued for daily batch.`
            : 'Fill the 1-minute Early Adopters form.',
        },
        {
          num: '02',
          label: 'Daily Batch Queue (20 / Day)',
          meta: currentStageIdx > 1 ? 'Selected' : '20 / Day',
          desc: 'We release 20 early-access invitations every day in each batch.',
        },
        {
          num: '03',
          label: 'Inscription Link Sent by Email',
          meta: currentStageIdx >= 2 ? 'Sent' : 'Email Link',
          desc: 'Receive the official EnglishCamp inscription link to create your account.',
        },
        {
          num: '04',
          label: 'Access Code from EnglishCamp',
          meta: 'Direct Code',
          desc: 'Complete signup on EnglishCamp to receive your personal access code.',
        },
      ]
    : [
        {
          num: '01',
          label: 'Application Submitted',
          meta: application ? formatDate(application.submittedAt) : upcomingItem ? 'Opens soon' : 'Step 1',
          desc: application
            ? `Ref ${application.referenceCode} logged for review.`
            : 'Pick your track and submit your profile.',
        },
        {
          num: '02',
          label: 'Admissions Evaluation',
          meta:
            currentStageIdx > 1
              ? 'Passed'
              : currentStageIdx === 1
                ? 'In Review'
                : 'TOPSIS',
          desc: 'Scored on fit, motivation & weekly commitment.',
        },
        {
          num: '03',
          label: 'Cohort & Mentor Sign-Off',
          meta:
            currentStageIdx > 2
              ? 'Completed'
              : beneficiary
                ? `${Math.round(beneficiary.progressPct)}%`
                : '80/75/70%',
          desc: 'Finish labs, sessions & practice exams.',
        },
        {
          num: '04',
          label: 'Exam Voucher Issued',
          meta: beneficiary?.voucher
            ? isUsedOrCertified
              ? 'Redeemed'
              : 'Ready'
            : `${coverageValue} Exam`,
          desc: beneficiary?.voucher
            ? 'Encrypted voucher unlocked in your vault.'
            : 'AES-256 exam voucher unlocked upon sign-off.',
        },
      ]

  const timelineProgressPct =
    currentStageIdx < 0 ? 25 : Math.min(100, Math.round(((currentStageIdx + 1) / timelineSteps.length) * 100))

  const voucherCopyKey = beneficiary?.voucher ? `v-${beneficiary.voucher.id}` : ''
  const voucherCopied = Boolean(voucherCopyKey && copiedId === voucherCopyKey)

  return (
    <div
      role="region"
      aria-label={`${title} details`}
      className="liquid-glass-sidebar flex h-full w-full flex-col overflow-hidden rounded-3xl text-foreground shadow-2xl"
    >
      {/* Apple Liquid Glass Inspector Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/60 bg-gradient-to-b from-white/50 to-transparent px-5 pb-4 pt-5 dark:border-white/10 dark:from-white/[0.04]">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className={cn(
                'liquid-glass-chip inline-flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-sm',
                isEnglishCamp
                  ? 'border-purple-400/40 bg-[#1B1033] p-1.5'
                  : isCisco
                    ? 'border-sky-400/35 bg-[#041E3A] text-[#00BCEB]'
                    : 'bg-brand-navy/95 text-brand-orange'
              )}
              title={isEnglishCamp ? 'EnglishCamp' : isCisco ? 'Cisco' : partnerName}
            >
              {isEnglishCamp && partnerLogoUrl ? (
                <Image
                  src={partnerLogoUrl}
                  alt="EnglishCamp"
                  width={36}
                  height={36}
                  unoptimized
                  className="h-9 w-9 object-contain"
                />
              ) : isCisco ? (
                <CiscoBridgeIcon className="h-6 w-8" />
              ) : (
                <FacetedGlyph
                  kind={isUsedOrCertified ? 'award' : beneficiary?.voucher ? 'key' : 'graduation'}
                  onAccent
                  className="h-5 w-5"
                />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-heading text-[17px] font-bold leading-snug tracking-tight text-foreground">
                {title}
              </h3>
              <p className="mt-0.5 truncate font-sans text-xs text-muted-foreground">
                {partnerName}
                {trackName ? ` · ${trackName}` : ''} ·{' '}
                <span className="font-mono font-semibold text-brand-orange">{codeTag}</span>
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

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          <div className="space-y-4">
            {/* 1. Status & Exam Coverage Row */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/75 bg-white/50 px-4 py-3 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <div>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {isEnglishCamp ? 'Early Access Rollout' : 'Voucher Status'}
                </span>
                <p className="mt-0.5 text-left font-heading text-xs font-bold text-foreground">
                  {isEnglishCamp
                    ? '20 Invitations / Day · Per Batch'
                    : `${coverageValue} Exam Coverage · ${programDuration}`}
                </p>
              </div>
              <span
                className={cn(
                  'liquid-glass-badge inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize',
                  statusBadgeStyle(statusLabel)
                )}
              >
                {statusLabel}
              </span>
            </div>

            {/* 2. Encrypted Voucher Vault (Only when user owns an assigned voucher) */}
            {beneficiary?.voucher && (
              <div className="rounded-2xl border border-brand-orange/35 bg-brand-orange/[0.08] p-4 backdrop-blur-md dark:border-brand-orange/35 dark:bg-brand-orange/12">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-orange">
                    {revealedCode ? 'Unlocked Exam Voucher Code' : 'Protected Exam Voucher'}
                  </span>
                  {beneficiary.voucher.expiresAt && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Valid until {formatDate(beneficiary.voucher.expiresAt)}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/75 px-3 py-2 backdrop-blur-md dark:border-white/10 dark:bg-[#0B1221]/80">
                  <code className="break-all font-mono text-xs font-bold tracking-[0.12em] text-foreground">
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
                      {revealing ? 'Unlocking...' : 'Reveal'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. Live Cohort Readiness Metrics (When enrolled as beneficiary) */}
            {beneficiary && (
              <div className="space-y-3 rounded-2xl border border-white/75 bg-white/50 p-4 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                <div className="flex items-center justify-between">
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Your Eligibility Progress
                  </h4>
                  <span className="liquid-glass-badge inline-flex items-center rounded-full border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Live Metrics
                  </span>
                </div>
                <QuotaProgressBar label="Course Completion" value={beneficiary.progressPct} target={80} />
                <QuotaProgressBar label="Mentoring Attendance" value={beneficiary.attendancePct} target={75} />
                <QuotaProgressBar label="Assessment Score" value={beneficiary.assessmentScore} target={70} />

                {beneficiary.mentor && (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/60 pt-3 dark:border-white/10">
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
                        className="liquid-glass-chip inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold text-foreground transition-colors hover:text-brand-orange"
                      >
                        <FacetedGlyph kind="mail" className="h-3 w-3" />
                        Email
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 4. ADVANCED APPLICATION & VOUCHER TIMELINE */}
            <div className="rounded-2xl border border-white/75 bg-white/50 p-4 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-wider text-foreground">
                    <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                    {application ? 'Application Timeline' : 'Voucher Journey'}
                  </h4>
                  <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                    {application
                      ? `Submitted ${formatDate(application.submittedAt)} · Live tracker`
                      : '4 stages from signup to exam voucher'}
                  </p>
                </div>
                {application ? (
                  <button
                    type="button"
                    onClick={() => onCopy(`ref-${application.id}`, application.referenceCode)}
                    className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-semibold text-foreground transition hover:border-brand-orange/50"
                    title="Copy reference code"
                  >
                    {application.referenceCode}
                    <FacetedGlyph
                      kind={copiedId === `ref-${application.id}` ? 'check' : 'copy'}
                      className="h-3 w-3 text-brand-orange"
                    />
                  </button>
                ) : (
                  <span className="font-mono text-[10.5px] font-semibold text-brand-orange">
                    {currentStageIdx < 0 ? '4 Stages' : `${Math.min(currentStageIdx + 1, 4)} / 4`}
                  </span>
                )}
              </div>

              {!closedNegative && (
                <div className="mt-3 flex items-center gap-2.5">
                  <div
                    role="progressbar"
                    aria-valuenow={timelineProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Voucher journey progress"
                    className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200/90 ring-1 ring-inset ring-slate-900/10 dark:bg-white/12 dark:ring-white/15"
                  >
                    <div
                      className="liquid-glass-bar h-full rounded-full bg-brand-orange shadow-[0_0_10px_rgba(255,107,0,0.45)] transition-[width] duration-300"
                      style={{ width: `${timelineProgressPct}%` }}
                    />
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] font-bold tabular-nums text-brand-orange">
                    {timelineProgressPct}%
                  </span>
                </div>
              )}

              {closedNegative && application ? (
                <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 backdrop-blur-md">
                  <p className="font-heading text-xs font-bold capitalize text-rose-700 dark:text-rose-300">
                    Application {application.status}
                  </p>
                  <p className="mt-1 text-left text-[11px] leading-relaxed text-muted-foreground">
                    This cycle is closed. You can apply for upcoming drops.
                  </p>
                </div>
              ) : (
                <ol className="mt-4 space-y-2.5">
                  {timelineSteps.map((step, idx) => {
                    const isPreview = currentStageIdx === -1
                    const passed = !isPreview && idx < currentStageIdx
                    const current = !isPreview && idx === currentStageIdx
                    const activePreview = isPreview && idx === 0
                    const isLast = idx === timelineSteps.length - 1
                    return (
                      <li key={step.num} className="group relative flex gap-3">
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute left-[17px] top-9 h-[calc(100%+2px)] w-[2px] rounded-full',
                              passed
                                ? 'bg-gradient-to-b from-emerald-500 to-brand-orange'
                                : current || activePreview
                                  ? 'bg-gradient-to-b from-brand-orange/80 via-brand-orange/30 to-foreground/10 dark:to-white/15'
                                  : 'bg-foreground/10 dark:bg-white/12'
                            )}
                          />
                        )}
                        <FacetedStepBadge
                          num={step.num}
                          state={passed ? 'passed' : current || activePreview ? 'active' : 'upcoming'}
                        />
                        <div
                          className={cn(
                            'relative flex-1 overflow-hidden rounded-2xl border py-2.5 pl-3.5 pr-3 backdrop-blur-md transition-all',
                            current || activePreview
                              ? 'border-brand-orange/45 bg-gradient-to-br from-brand-orange/[0.11] via-white/65 to-white/45 shadow-[0_6px_18px_-10px_rgba(255,107,0,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] dark:from-brand-orange/[0.16] dark:via-white/[0.06] dark:to-white/[0.03] dark:shadow-none'
                              : passed
                                ? 'border-emerald-500/30 bg-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-emerald-400/25 dark:bg-white/[0.05] dark:shadow-none'
                                : 'border-white/75 bg-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] group-hover:border-brand-orange/35 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none'
                          )}
                        >
                          {(current || activePreview || passed) && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute inset-y-2 left-1 w-[2.5px] rounded-full',
                                passed ? 'bg-emerald-500' : 'bg-brand-orange'
                              )}
                            />
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-heading text-xs font-bold text-foreground">
                              {step.label}
                            </p>
                            <span
                              className={cn(
                                'shrink-0 font-mono text-[10px] font-semibold',
                                current || activePreview
                                  ? 'text-brand-orange'
                                  : passed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-muted-foreground'
                              )}
                            >
                              {step.meta}
                            </span>
                          </div>
                          <p className="mt-0.5 text-left text-[11px] leading-snug text-muted-foreground">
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
            <div className="rounded-2xl border border-white/75 bg-white/50 p-4 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-muted-foreground">
                About Program
              </h4>
              <p className="mt-1.5 text-left text-xs leading-relaxed text-foreground/85">
                {programOverview}
              </p>

              {upcomingDetail?.tracks && upcomingDetail.tracks.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/60 pt-3 dark:border-white/10">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Tracks
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {upcomingDetail.tracks.map((tr) => (
                      <span key={tr.code} title={tr.label}>
                        <Tag color={trackColor(tr.code)}>{tr.code}</Tag>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {upcomingDetail?.includes && upcomingDetail.includes.length > 0 && (
                <div className="mt-3 border-t border-white/60 pt-3 dark:border-white/10">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Included
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {upcomingDetail.includes.map((perk) => (
                      <li
                        key={perk}
                        className="flex items-start gap-2 text-left text-[11.5px] leading-snug text-foreground/85"
                      >
                        <FacetedGlyph kind="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {resources.length > 0 && (
                <div className="mt-3 border-t border-white/60 pt-3 dark:border-white/10">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Official Resources
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {resources.slice(0, 6).map((res, idx) => (
                      <a
                        key={`${res.url}-${idx}`}
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-foreground transition hover:border-brand-orange/50 hover:text-brand-orange"
                      >
                        <span className="max-w-[180px] truncate">{res.title}</span>
                        <FacetedGlyph kind="external" className="h-2.5 w-2.5 shrink-0 opacity-70" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 6. HOW EVALUATION & SELECTION WORKS (or Early Access Daily Batch Process for EnglishCamp — no TOPSIS) */}
            {isEnglishCamp ? (
              <div className="rounded-2xl border border-purple-500/30 bg-purple-500/[0.06] p-4 shadow-[0_4px_14px_-8px_rgba(126,34,206,0.12),inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-md dark:border-purple-400/30 dark:bg-purple-500/[0.08] dark:shadow-none">
                <div className="flex items-center gap-2">
                  <FacetedGlyph kind="sparkles" className="h-4 w-4 shrink-0 text-purple-600 dark:text-purple-300" />
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-foreground">
                    How Early Access Works
                  </h4>
                </div>
                <p className="mt-1 text-left text-[11px] text-muted-foreground">
                  Simple first-come, first-served daily batches — no exam or selection score required:
                </p>

                <div className="mt-2.5 space-y-2">
                  {[
                    {
                      step: '01',
                      title: 'Step 1 · Pre-Inscription',
                      tag: 'Direct',
                      description:
                        'Submit the 1-minute form to reserve your spot in the EnglishCamp Early Adopters queue.',
                    },
                    {
                      step: '02',
                      title: 'Step 2 · Daily Batch Release',
                      tag: '20 / Day',
                      description:
                        'We release 20 invitations every day per batch in order of registration.',
                    },
                    {
                      step: '03',
                      title: 'Step 3 · Inscription Link → Access Code',
                      tag: 'EnglishCamp',
                      description:
                        'You receive the EnglishCamp inscription link by email. Complete signup there to receive your access code directly from EnglishCamp.',
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="rounded-2xl border border-white/75 bg-white/60 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.05] dark:shadow-none"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-heading text-xs font-bold text-foreground">
                          {item.title}
                        </p>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-purple-600 dark:text-purple-300">
                          {item.tag}
                        </span>
                      </div>
                      <p className="mt-0.5 text-left text-[11px] leading-snug text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-brand-orange/30 bg-brand-orange/[0.06] p-4 shadow-[0_4px_14px_-8px_rgba(255,107,0,0.12),inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-md dark:border-brand-orange/30 dark:bg-brand-orange/[0.08] dark:shadow-none">
                <div className="flex items-center gap-2">
                  <FacetedGlyph kind="sparkles" className="h-4 w-4 shrink-0 text-brand-orange" />
                  <h4 className="font-heading text-xs font-bold uppercase tracking-wider text-foreground">
                    Evaluation &amp; Selection
                  </h4>
                </div>
                <p className="mt-1 text-left text-[11px] text-muted-foreground">
                  Merit-based 3-stage selection for verified exam readiness:
                </p>

                <div className="mt-2.5 space-y-2">
                  {EVALUATION_PILLARS.map((pillar) => (
                    <div
                      key={pillar.step}
                      className="rounded-2xl border border-white/75 bg-white/60 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.05] dark:shadow-none"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-heading text-xs font-bold text-foreground">
                          {pillar.title}
                        </p>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-brand-orange">
                          {pillar.weight}
                        </span>
                      </div>
                      <p className="mt-0.5 text-left text-[11px] leading-snug text-muted-foreground">
                        {pillar.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Email Notification Status (for Upcoming Drops) */}
            {upcomingItem && userEmail && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/75 bg-white/50 px-4 py-3 text-xs shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                <div className="min-w-0">
                  <p className="text-left text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Launch Alert Email
                  </p>
                  <p className="mt-0.5 truncate text-left font-medium text-foreground">
                    {userEmail}
                  </p>
                </div>
                <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <FacetedGlyph kind="check" className="h-3 w-3" />
                  Verified
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Frosted Apple Liquid Glass Bottom Action Bar (matching CourseDetailPanel.tsx) */}
        <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-white/60 bg-white/45 px-5 py-3.5 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
          <button
            type="button"
            onClick={onClose}
            className="liquid-glass-chip inline-flex h-9 items-center justify-center rounded-full px-4 text-xs font-semibold text-foreground transition hover:text-brand-orange"
          >
            Close
          </button>

          {beneficiary?.voucher ? (
            revealedCode ? (
              <button
                type="button"
                onClick={() => onCopy(voucherCopyKey, revealedCode)}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <FacetedGlyph kind={voucherCopied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                {voucherCopied ? 'Code Copied' : 'Copy Voucher Code'}
              </button>
            ) : (
              <button
                type="button"
                disabled={revealing}
                onClick={() => onReveal(beneficiary.voucher!.id)}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-50"
              >
                <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                {revealing ? 'Unlocking...' : 'Reveal Voucher Code'}
              </button>
            )
          ) : programUrl ? (
            <Link
              href={programUrl}
              onClick={onClose}
              className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              {openProgram?.status === 'open' ? 'Apply to Program' : 'Open Program Page'}
              <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
            </Link>
          ) : upcomingItem?.state === 'live' && upcomingItem.applyUrl ? (
            upcomingItem.applyUrl.startsWith('http') ? (
              <a
                href={upcomingItem.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm"
              >
                Apply Now
                <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
              </a>
            ) : (
              <Link
                href={upcomingItem.applyUrl}
                onClick={onClose}
                className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm"
              >
                Apply Now
                <FacetedGlyph kind="external" onAccent className="h-3.5 w-3.5" />
              </Link>
            )
          ) : upcomingItem?.state === 'live' ? (
            <span className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm">
              <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
              Program Live · Open for Applications
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setAlertSaved(true)}
              title={userEmail ? `We will notify ${userEmail} when applications open` : 'Email alert when applications open'}
              className="btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm transition-all"
            >
              <FacetedGlyph kind={alertSaved ? 'check' : 'bell'} onAccent className="h-3.5 w-3.5" />
              {alertSaved ? "Saved · We'll email you" : 'Email me with the opening'}
            </button>
          )}
        </div>
      </div>
  )
}

/**
 * Mobile / Tablet Non-Blocking Slide Drawer (< lg) matching Courses' exact
 * `course-side-drawer` opening (no dark backdrop, no scroll lock, crisp spring slide).
 * Desktop (lg+) renders `VoucherGuidePanel` directly in the docked push-split column.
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
  const [topOffsetPx, setTopOffsetPx] = useState(104)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Keep the floating drawer cleanly positioned under the sticky navbar (even when PromoBanner is visible)
  useEffect(() => {
    if (!selection) return
    const syncTop = () => {
      const header = document.querySelector('header')
      if (!header) return
      const bottom = Math.round(header.getBoundingClientRect().bottom)
      setTopOffsetPx(Math.max(92, Math.min(180, bottom + 10)))
    }
    syncTop()
    window.addEventListener('scroll', syncTop, { passive: true })
    window.addEventListener('resize', syncTop)
    return () => {
      window.removeEventListener('scroll', syncTop)
      window.removeEventListener('resize', syncTop)
    }
  }, [selection])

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

  useEffect(() => {
    if (!selection) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selection, onClose])

  if (!mounted || !rendered) return null

  return createPortal(
    <aside
      aria-label="Voucher details drawer"
      style={{ top: `${topOffsetPx}px` }}
      className={cn(
        'fixed bottom-3 right-3 z-30 w-[min(440px,calc(100vw-1.5rem))] transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden',
        drawerOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-6 opacity-0'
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
    </aside>,
    document.body
  )
}
