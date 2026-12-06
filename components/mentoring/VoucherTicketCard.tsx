'use client'

import Image from 'next/image'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

export interface VoucherTicketBeneficiary {
  id: string
  status: string
  progressPct: number
  attendancePct: number
  assessmentScore: number
  certificationEarned: boolean
  partner: { id?: string; name: string; slug?: string; logoUrl?: string } | null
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
}

export interface OpenVoucherProgramSummary {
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

function formatDateShort(iso?: string): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function expiryMeta(expiresAt?: string): { label: string; urgent: boolean; expired: boolean } | null {
  if (!expiresAt) return null
  const ms = Date.parse(expiresAt)
  if (Number.isNaN(ms)) return null
  const diffDays = Math.ceil((ms - Date.now()) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return { label: 'Expired', urgent: true, expired: true }
  if (diffDays === 0) return { label: 'Expires today', urgent: true, expired: false }
  if (diffDays <= 7) return { label: `${diffDays}d left`, urgent: true, expired: false }
  return { label: `${diffDays}d left`, urgent: false, expired: false }
}

/**
 * AIHubTools Brand-Navy & Brand-Orange Horizontal Ticket Voucher (Binance ticket silhouette + Apple Liquid Glass):
 * - Outer translucent brand-orange Liquid Glass frame with true top & bottom semicircular cutouts at calc(100% - 116px)
 * - Left: crisp frosted white Liquid Glass card with left brand-orange accent bar, Title, validity, Track pill, inline code, & bottom-left (i) sidebar trigger
 * - Vertical dashed perforation tear-line between left card & right stub
 * - Right (104px + 6px shell padding + 6px gap = 116px): deep Brand-Navy Liquid Glass stub with oversized white value, orange unit & solid Brand-Orange CTA
 */
export function VoucherTicketCard({
  beneficiary: b,
  revealedCode,
  revealing,
  copied,
  isInspected = false,
  onInspect,
  onReveal,
  onCopy,
}: {
  beneficiary: VoucherTicketBeneficiary
  revealedCode?: string
  revealing: boolean
  copied: boolean
  isInspected?: boolean
  onInspect?: () => void
  onReveal: (voucherId: string) => void
  onCopy: (copyKey: string, value: string) => void
}) {
  const hasVoucher = Boolean(b.voucher)
  const isUsedOrCertified =
    b.certificationEarned || b.voucher?.status === 'used' || b.status === 'certified'
  const exp = expiryMeta(b.voucher?.expiresAt)
  const isDimmed = Boolean(exp?.expired || isUsedOrCertified)

  const shellToneClass = isUsedOrCertified
    ? 'binance-ticket-shell-used'
    : hasVoucher && !exp?.expired
      ? 'binance-ticket-shell-ready'
      : 'binance-ticket-shell-locked'

  const stubToneClass = isUsedOrCertified
    ? 'binance-ticket-stub-used'
    : hasVoucher && !exp?.expired
      ? 'binance-ticket-stub-navy'
      : 'binance-ticket-stub-locked'

  const accentBarClass = isUsedOrCertified
    ? 'bg-emerald-500'
    : hasVoucher && !exp?.expired
      ? 'bg-brand-orange'
      : 'bg-slate-400 dark:bg-slate-500'

  const title = b.voucher?.certificationName || b.program?.title || 'Exam Voucher'
  const subline = b.voucher
    ? b.voucher.expiresAt
      ? `Use before ${formatDateShort(b.voucher.expiresAt)}${exp && !exp.expired ? ` · ${exp.label}` : ''}`
      : `Valid · ${b.program?.title || 'Certification Scholarship'}`
    : `Progress ${Math.round(b.progressPct)}% · Attendance ${Math.round(b.attendancePct)}% · Score ${Math.round(b.assessmentScore)}%`

  const tagLabel = [b.partner?.name, b.track?.name].filter(Boolean).join(' · ') || 'Certification'

  return (
    <div className={cn('binance-ticket-wrap w-full min-w-0 max-w-full', isDimmed && 'opacity-85')}>
      <article className={cn('binance-ticket-shell flex min-h-[126px] w-full min-w-0 max-w-full items-stretch gap-1 sm:min-h-[148px] sm:gap-1.5', shellToneClass)}>
        {/* LEFT FROSTED WHITE LIQUID GLASS CARD */}
        <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[10px] py-2.5 pl-3 pr-2 sm:rounded-[11px] sm:py-3 sm:pl-3.5 sm:pr-3">
          {/* Subtle Left Brand Accent Bar */}
          <span aria-hidden="true" className={cn('absolute inset-y-2.5 left-0 w-[3px] rounded-r-full sm:inset-y-3', accentBarClass)} />

          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <FacetedGlyph
                kind={isUsedOrCertified ? 'award' : hasVoucher ? 'key' : 'graduation'}
                className="h-3.5 w-3.5 shrink-0"
              />
              <h2 className="min-w-0 truncate font-heading text-[13px] font-bold leading-snug text-foreground sm:text-[14px]">
                {title}
              </h2>
            </div>

            <p
              className={cn(
                'mt-0.5 truncate text-left text-[10.5px] sm:text-[11px]',
                exp?.urgent ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
              )}
            >
              {subline}
            </p>

            {/* Tag Pill + Inline Protected/Revealed Code */}
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1 sm:mt-2">
              <span className="inline-flex max-w-full min-w-0 items-center truncate rounded-md bg-brand-navy/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-foreground/85 dark:bg-white/[0.08] sm:px-2 sm:text-[10.5px]">
                <span className="truncate">{tagLabel}</span>
              </span>
              {b.voucher && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-brand-orange/12 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-brand-orange sm:text-[10.5px]">
                  <FacetedGlyph kind={revealedCode ? 'check-circle' : 'lock'} className="h-2.5 w-2.5 shrink-0" />
                  <span className="max-w-[92px] truncate sm:max-w-[110px]">
                    {revealedCode || b.voucher.maskedCode}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Bottom Hairline + Circular (i) Sidebar Trigger */}
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-1.5 dark:border-white/[0.08] sm:mt-2.5 sm:pt-2">
            <button
              type="button"
              onClick={onInspect}
              aria-expanded={isInspected}
              aria-label="Open voucher program details, evaluation guide, and timeline"
              className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-[11px]"
            >
              <span
                className={cn(
                  'inline-flex h-[16px] w-[16px] items-center justify-center rounded-full text-[9.5px] font-bold leading-none transition-colors sm:h-[17px] sm:w-[17px] sm:text-[10px]',
                  isInspected
                    ? 'bg-brand-orange text-white'
                    : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                )}
              >
                i
              </span>
              <span>Details</span>
            </button>

            {isUsedOrCertified ? (
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 sm:text-[10px]">
                {b.certificationEarned ? 'Certified' : 'Used'}
              </span>
            ) : exp?.expired ? (
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 sm:text-[10px]">
                Expired
              </span>
            ) : hasVoucher ? (
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-brand-orange sm:text-[10px]">
                Ready
              </span>
            ) : null}
          </div>
        </div>

        {/* VERTICAL DASHED PERFORATION LINE */}
        <div
          aria-hidden="true"
          className="my-2 w-0 shrink-0 border-l-[1.5px] border-dashed border-brand-orange/35 dark:border-white/20"
        />

        {/* RIGHT BRAND-NAVY STUB (84px on mobile -> 94px --stub-w; 104px on sm+ -> 116px --stub-w) */}
        <div
          className={cn(
            'relative flex w-[84px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[10px] px-1.5 py-2 text-center text-white sm:w-[104px] sm:rounded-[11px] sm:px-2 sm:py-2.5',
            stubToneClass
          )}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
          />

          {hasVoucher ? (
            <>
              <span className="relative font-heading text-[17px] font-extrabold leading-none tracking-tight text-white sm:text-[21px]">
                100%
              </span>
              <span className="relative mt-1 text-[8.5px] font-bold uppercase tracking-[0.12em] text-brand-orange sm:text-[9.5px] sm:tracking-[0.14em]">
                Exam
              </span>
              <div className="relative mt-2 w-full max-w-[68px] sm:mt-2.5 sm:max-w-[82px]">
                {exp?.expired ? (
                  <button
                    type="button"
                    disabled
                    className="h-6 w-full cursor-not-allowed rounded-lg bg-white/10 text-[10px] font-bold text-slate-400 sm:h-7 sm:text-[11px]"
                  >
                    Expired
                  </button>
                ) : isUsedOrCertified ? (
                  <button
                    type="button"
                    disabled={revealing}
                    onClick={() =>
                      revealedCode
                        ? onCopy(`v-${b.voucher!.id}`, revealedCode)
                        : onReveal(b.voucher!.id)
                    }
                    className="h-6 w-full rounded-lg bg-emerald-500 text-[10px] font-bold text-brand-navy shadow-sm transition hover:brightness-110 sm:h-7 sm:text-[11px]"
                  >
                    {revealedCode ? (copied ? 'Copied' : 'Copy') : 'View'}
                  </button>
                ) : revealedCode ? (
                  <button
                    type="button"
                    onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                    className="h-6 w-full rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 sm:h-7 sm:text-[11px]"
                  >
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={revealing}
                    onClick={() => onReveal(b.voucher!.id)}
                    className="h-6 w-full rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50 sm:h-7 sm:text-[11px]"
                  >
                    {revealing ? '...' : 'Use'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="relative font-heading text-[17px] font-extrabold leading-none tabular-nums tracking-tight text-white sm:text-[21px]">
                {Math.round(b.progressPct)}%
              </span>
              <span className="relative mt-1 text-[8.5px] font-bold uppercase tracking-[0.12em] text-brand-orange sm:text-[9.5px]">
                Ready
              </span>
              <button
                type="button"
                onClick={onInspect}
                className="relative mt-2 h-6 w-full max-w-[68px] rounded-lg border border-white/15 bg-white/10 text-[10px] font-bold text-white transition hover:bg-white/20 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
              >
                Track
              </button>
            </>
          )}
        </div>
      </article>
    </div>
  )
}

export function OpenVoucherProgramTicket({
  program: prog,
  isInspected = false,
  onInspect,
}: {
  program: OpenVoucherProgramSummary
  isInspected?: boolean
  onInspect?: () => void
}) {
  return (
    <div className="binance-ticket-wrap h-full w-full min-w-0 max-w-full">
      <article className="binance-ticket-shell binance-ticket-shell-ready flex h-full min-h-[124px] w-full min-w-0 max-w-full items-stretch gap-1 sm:min-h-[140px] sm:gap-1.5">
        {/* LEFT FROSTED WHITE CARD */}
        <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[10px] py-2.5 pl-3 pr-2 sm:rounded-[11px] sm:py-3 sm:pl-3.5 sm:pr-3">
          <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-brand-orange sm:inset-y-3" />

          <div className="min-w-0">
            <div className="flex h-5 min-w-0 items-center gap-1.5">
              {prog.partner?.logoUrl &&
              (prog.partner.logoUrl.startsWith('/logos/') || prog.partner.logoUrl.startsWith('https://')) ? (
                <Image
                  src={prog.partner.logoUrl}
                  alt={prog.partner.name}
                  width={16}
                  height={16}
                  unoptimized
                  className="h-4 w-4 shrink-0 rounded object-contain"
                />
              ) : (
                <FacetedGlyph kind="key" className="h-3.5 w-3.5 shrink-0" />
              )}
              <h2 className="min-w-0 truncate font-heading text-[13px] font-bold leading-snug text-foreground sm:text-[14px]">
                {prog.title}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-left text-[10.5px] text-muted-foreground sm:text-[11px]">
              {prog.applicationDeadline
                ? `Apply before ${formatDateShort(prog.applicationDeadline)}`
                : `${prog.durationLabel} · Rolling review`}
            </p>

            <div className="mt-1.5 flex min-w-0 flex-nowrap items-center gap-1 sm:mt-2">
              <span className="inline-flex min-w-0 shrink items-center truncate rounded-md bg-brand-navy/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-foreground/85 dark:bg-white/[0.08] sm:px-2 sm:text-[10.5px]">
                <span className="truncate">
                  {prog.partner?.name || 'Partner'} · {prog.trackCount} {prog.trackCount === 1 ? 'track' : 'tracks'}
                </span>
              </span>
              {prog.totalSeats > 0 && (
                <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-md bg-brand-orange/12 px-1.5 py-0.5 text-[10px] font-semibold text-brand-orange sm:text-[10.5px]">
                  {prog.totalSeats} seats
                </span>
              )}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-1.5 dark:border-white/[0.08] sm:mt-2.5 sm:pt-2">
            <button
              type="button"
              onClick={onInspect}
              aria-expanded={isInspected}
              className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-[11px]"
            >
              <span
                className={cn(
                  'inline-flex h-[16px] w-[16px] items-center justify-center rounded-full text-[9.5px] font-bold leading-none transition-colors sm:h-[17px] sm:w-[17px] sm:text-[10px]',
                  isInspected
                    ? 'bg-brand-orange text-white'
                    : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                )}
              >
                i
              </span>
              <span>Details</span>
            </button>
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 sm:text-[10px]">
              {prog.status}
            </span>
          </div>
        </div>

        {/* VERTICAL DASHED PERFORATION LINE */}
        <div
          aria-hidden="true"
          className="my-2 w-0 shrink-0 border-l-[1.5px] border-dashed border-brand-orange/35 dark:border-white/20"
        />

        {/* RIGHT BRAND-NAVY STUB */}
        <div className="binance-ticket-stub-navy relative flex w-[84px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[10px] px-1.5 py-2 text-center text-white sm:w-[104px] sm:rounded-[11px] sm:px-2 sm:py-2.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
          />
          <span className="relative font-heading text-[17px] font-extrabold leading-none tracking-tight text-white sm:text-[21px]">
            {prog.voucherCoverageLabel?.match(/\d+%/)?.[0] ||
              (prog.voucherCoverageLabel?.toLowerCase().includes('20') ? '20/Day' : '100%')}
          </span>
          <span className="relative mt-1 text-[8.5px] font-bold uppercase tracking-[0.12em] text-brand-orange sm:text-[9.5px] sm:tracking-[0.14em]">
            {prog.voucherCoverageLabel?.toLowerCase().includes('early access') ? 'Batch' : 'Voucher'}
          </span>
          {prog.partner?.slug && (
            <Link
              href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
              className="relative mt-2 inline-flex h-6 w-full max-w-[68px] items-center justify-center rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
            >
              {prog.status === 'open' ? 'Apply' : 'View'}
            </Link>
          )}
        </div>
      </article>
    </div>
  )
}

export interface UpcomingVoucherItem {
  id: string
  title: string
  subtitle: string
  trackTag: string
  value: string
  unit: string
  badge: string
  featured?: boolean
  state?: 'disabled' | 'preview' | 'live'
  applyUrl?: string
  logoUrl?: string
}

export const UPCOMING_VOUCHER_TICKETS: UpcomingVoucherItem[] = [
  {
    id: 'englishcamp-early-access',
    title: 'EnglishCamp Early Access',
    subtitle: 'Pre-inscription open · 20 invitations sent per day per batch',
    trackTag: 'EnglishCamp · A1–C1',
    value: '20/Day',
    unit: 'Batch',
    badge: 'Live · Open',
    featured: true,
    state: 'live',
    applyUrl: '/mentoring/englishcamp/early-access',
    logoUrl: '/logos/englishcamp.png',
  },
  {
    id: 'upcoming-cisco',
    title: 'Cisco Voucher',
    subtitle: 'Upcoming certification exam scholarship · Opening soon',
    trackTag: 'Cisco · Networking & Cyber',
    value: '100%',
    unit: 'Exam',
    badge: 'Upcoming',
    featured: true,
  },
  {
    id: 'upcoming-azure',
    title: 'Microsoft Azure Voucher',
    subtitle: 'Cloud & AI Fundamentals · Opening soon',
    trackTag: 'Microsoft · Cloud & AI',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
  },
  {
    id: 'upcoming-aws',
    title: 'AWS Cloud Voucher',
    subtitle: 'Cloud Practitioner & Solutions · Opening soon',
    trackTag: 'AWS · Cloud Architecture',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
  },
  {
    id: 'upcoming-gcp',
    title: 'Google Cloud Voucher',
    subtitle: 'Data & Generative AI Track · Opening soon',
    trackTag: 'Google Cloud · AI & Data',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
  },
  {
    id: 'upcoming-comptia',
    title: 'CompTIA Security+ Voucher',
    subtitle: 'Cybersecurity Specialist · Opening soon',
    trackTag: 'CompTIA · Security',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
  },
  {
    id: 'upcoming-linux',
    title: 'Linux & DevOps Voucher',
    subtitle: 'Kubernetes & Linux Admin · Opening soon',
    trackTag: 'CNCF · DevOps & Linux',
    value: '100%',
    unit: 'Exam',
    badge: 'Coming Soon',
  },
]

/** Upcoming Voucher Ticket — featured Cisco ticket stays vibrant & interactive (opens detail sidebar); other 5 tickets are visually disabled/locked */
export function UpcomingVoucherTicket({
  item,
  isInspected = false,
  onInspect,
}: {
  item: UpcomingVoucherItem
  isInspected?: boolean
  onInspect?: () => void
}) {
  const isLive = item.state === 'live'
  const isActivePreview = isLive || item.state === 'preview' || (item.state === undefined && Boolean(item.featured))

  return (
    <div
      aria-disabled={!isActivePreview || undefined}
      className={cn(
        'h-full w-full min-w-0 max-w-full',
        isActivePreview
          ? 'binance-ticket-wrap'
          : 'select-none opacity-55 grayscale-[45%] transition-none'
      )}
    >
      <article
        onClick={isActivePreview ? onInspect : undefined}
        className={cn(
          'binance-ticket-shell flex h-full min-h-[124px] w-full min-w-0 max-w-full items-stretch gap-1 sm:min-h-[140px] sm:gap-1.5',
          isActivePreview
            ? 'binance-ticket-shell-ready cursor-pointer'
            : 'binance-ticket-shell-locked cursor-not-allowed'
        )}
      >
        {/* LEFT FROSTED CARD */}
        <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[10px] py-2.5 pl-3 pr-2 sm:rounded-[11px] sm:py-3 sm:pl-3.5 sm:pr-2.5">
          <span
            aria-hidden="true"
            className={cn(
              'absolute inset-y-2.5 left-0 w-[3px] rounded-r-full sm:inset-y-3',
              isActivePreview ? 'bg-brand-orange' : 'bg-slate-400/60 dark:bg-slate-600'
            )}
          />

          <div className="min-w-0">
            <div className="flex h-5 min-w-0 items-center gap-1.5">
              {item.logoUrl &&
              (item.logoUrl.startsWith('/logos/') || item.logoUrl.startsWith('https://')) ? (
                <Image
                  src={item.logoUrl}
                  alt={item.title}
                  width={16}
                  height={16}
                  unoptimized
                  className="h-4 w-4 shrink-0 rounded object-contain"
                />
              ) : (
                <FacetedGlyph
                  kind={isActivePreview ? 'key' : 'lock'}
                  className={cn('h-3.5 w-3.5 shrink-0', !isActivePreview && 'opacity-65')}
                />
              )}
              <h3
                className={cn(
                  'min-w-0 truncate font-heading text-[13px] font-bold leading-snug sm:text-[14px]',
                  isActivePreview ? 'text-foreground' : 'text-foreground/80'
                )}
              >
                {item.title}
              </h3>
            </div>
            <p className="mt-0.5 truncate text-left text-[10.5px] text-muted-foreground sm:text-[11px]">
              {item.subtitle}
            </p>
            <div className="mt-1.5 flex min-w-0 flex-nowrap items-center gap-1 sm:mt-2">
              <span className="inline-flex min-w-0 shrink items-center truncate rounded-md bg-brand-navy/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-foreground/80 dark:bg-white/[0.07] sm:px-2 sm:text-[10.5px]">
                <span className="truncate">{item.trackTag}</span>
              </span>
              <span
                className={cn(
                  'inline-flex shrink-0 whitespace-nowrap items-center rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider sm:text-[9.5px]',
                  isLive
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : isActivePreview
                      ? 'bg-brand-orange/15 text-brand-orange'
                      : 'bg-foreground/[0.07] text-muted-foreground'
                )}
              >
                {item.badge}
              </span>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-1.5 text-[10.5px] text-muted-foreground dark:border-white/[0.08] sm:mt-2.5 sm:pt-2 sm:text-[11px]">
            {isActivePreview ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onInspect?.()
                }}
                aria-expanded={isInspected}
                className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn(
                    'inline-flex h-[16px] w-[16px] items-center justify-center rounded-full text-[9.5px] font-bold leading-none transition-colors sm:h-[17px] sm:w-[17px] sm:text-[10px]',
                    isInspected
                      ? 'bg-brand-orange text-white'
                      : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                  )}
                >
                  i
                </span>
                <span>Details</span>
              </button>
            ) : (
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                <span className="inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full bg-foreground/25 text-[9.5px] font-bold text-background dark:bg-white/25 dark:text-slate-950 sm:h-[17px] sm:w-[17px] sm:text-[10px]">
                  i
                </span>
                <span className="truncate">Not open yet</span>
              </span>
            )}
            <span
              className={cn(
                'shrink-0 font-mono text-[9.5px] font-bold uppercase tracking-wider sm:text-[10px]',
                isLive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : isActivePreview
                    ? 'text-brand-orange'
                    : 'opacity-70'
              )}
            >
              {isLive ? 'Live Now' : isActivePreview ? 'Next Drop' : 'Locked'}
            </span>
          </div>
        </div>

        {/* VERTICAL DASHED PERFORATION */}
        <div
          aria-hidden="true"
          className={cn(
            'my-2 w-0 shrink-0 border-l-[1.5px] border-dashed',
            isActivePreview
              ? 'border-brand-orange/35 dark:border-white/20'
              : 'border-foreground/20 dark:border-white/15'
          )}
        />

        {/* RIGHT STUB (84px on mobile -> 94px --stub-w; 104px on sm+ -> 116px --stub-w) */}
        <div
          className={cn(
            'relative flex w-[84px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[10px] px-1.5 py-2 text-center text-white sm:w-[104px] sm:rounded-[11px] sm:px-2 sm:py-2.5',
            isActivePreview ? 'binance-ticket-stub-navy' : 'binance-ticket-stub-locked'
          )}
        >
          {isActivePreview && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
            />
          )}
          <span
            className={cn(
              'relative whitespace-nowrap font-heading font-extrabold leading-none tracking-tight',
              item.value.length > 4
                ? 'text-[15px] sm:text-[18px]'
                : 'text-[17px] sm:text-[21px]',
              isActivePreview ? 'text-white' : 'text-white/75'
            )}
          >
            {item.value}
          </span>
          <span
            className={cn(
              'relative mt-1 text-[8.5px] font-bold uppercase tracking-[0.12em] sm:text-[9.5px] sm:tracking-[0.14em]',
              isActivePreview ? 'text-brand-orange' : 'text-slate-400'
            )}
          >
            {item.unit}
          </span>
          {isLive && item.applyUrl ? (
            item.applyUrl.startsWith('http') ? (
              <a
                href={item.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="relative mt-2 inline-flex h-6 w-full max-w-[68px] items-center justify-center rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
              >
                Join Now
              </a>
            ) : (
              <Link
                href={item.applyUrl}
                onClick={(e) => e.stopPropagation()}
                className="relative mt-2 inline-flex h-6 w-full max-w-[68px] items-center justify-center rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
              >
                Join Now
              </Link>
            )
          ) : isActivePreview ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onInspect?.()
              }}
              className="relative mt-2 h-6 w-full max-w-[68px] rounded-lg bg-brand-orange text-[10px] font-bold text-white shadow-sm transition hover:brightness-110 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
            >
              Upcoming
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="relative mt-2 h-6 w-full max-w-[68px] cursor-not-allowed rounded-lg border border-white/10 bg-white/10 text-[10px] font-semibold text-slate-300 sm:mt-2.5 sm:h-7 sm:max-w-[82px] sm:text-[11px]"
            >
              Locked
            </button>
          )}
        </div>
      </article>
    </div>
  )
}
