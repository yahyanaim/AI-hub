'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/utils'

export interface VoucherTicketBeneficiary {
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

function MiniProgressRow({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-foreground">{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500',
            pct >= 80 ? 'bg-emerald-500' : 'bg-brand-orange'
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

/**
 * AIHubTools Brand-Navy & Brand-Orange Horizontal Ticket Voucher (Binance ticket silhouette + Apple Liquid Glass):
 * - Outer translucent brand-orange Liquid Glass frame with true top & bottom semicircular cutouts at calc(100% - 136px)
 * - Left: crisp frosted white Liquid Glass card with left brand-orange accent bar, Title, validity, Track pill, inline code, & bottom-left (i) button
 * - Vertical dashed perforation tear-line between left card & right stub
 * - Right (124px + 6px shell padding + 6px gap = 136px): deep Brand-Navy Liquid Glass stub with oversized white value, orange unit & solid Brand-Orange "Use" CTA
 */
export function VoucherTicketCard({
  beneficiary: b,
  revealedCode,
  revealing,
  copied,
  onReveal,
  onCopy,
}: {
  beneficiary: VoucherTicketBeneficiary
  revealedCode?: string
  revealing: boolean
  copied: boolean
  onReveal: (voucherId: string) => void
  onCopy: (copyKey: string, value: string) => void
}) {
  const resources = [
    ...(b.track?.learningResources ?? []),
    ...(b.track?.officialExternalLinks ?? []),
  ]
  const [infoOpen, setInfoOpen] = useState(false)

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
    <div className="space-y-2.5">
      <div className={cn('binance-ticket-wrap', isDimmed && 'opacity-85')}>
        <article className={cn('binance-ticket-shell flex min-h-[148px] items-stretch gap-1.5', shellToneClass)}>
          {/* LEFT FROSTED WHITE LIQUID GLASS CARD */}
          <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[11px] py-3 pl-3.5 pr-3">
            {/* Subtle Left Brand Accent Bar */}
            <span aria-hidden="true" className={cn('absolute inset-y-3 left-0 w-[3px] rounded-r-full', accentBarClass)} />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <FacetedGlyph
                  kind={isUsedOrCertified ? 'award' : hasVoucher ? 'key' : 'graduation'}
                  className="h-3.5 w-3.5 shrink-0"
                />
                <h2 className="truncate font-heading text-[14px] font-bold leading-snug text-foreground">
                  {title}
                </h2>
              </div>

              <p
                className={cn(
                  'mt-0.5 truncate text-left text-[11px]',
                  exp?.urgent ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
                )}
              >
                {subline}
              </p>

              {/* Tag Pill + Inline Protected/Revealed Code */}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="inline-flex max-w-full items-center truncate rounded-md bg-brand-navy/[0.06] px-2 py-0.5 text-[10.5px] font-medium text-foreground/85 dark:bg-white/[0.08]">
                  {tagLabel}
                </span>
                {b.voucher && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-brand-orange/12 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-wider text-brand-orange">
                    <FacetedGlyph kind={revealedCode ? 'check-circle' : 'lock'} className="h-2.5 w-2.5 shrink-0" />
                    <span className="max-w-[110px] truncate">
                      {revealedCode || b.voucher.maskedCode}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Hairline + Circular (i) Info Toggle */}
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-2 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setInfoOpen((prev) => !prev)}
                aria-expanded={infoOpen}
                aria-label="Toggle voucher details, mentor and resources"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn(
                    'inline-flex h-[17px] w-[17px] items-center justify-center rounded-full text-[10px] font-bold leading-none transition-colors',
                    infoOpen
                      ? 'bg-brand-orange text-white'
                      : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                  )}
                >
                  i
                </span>
                <span>{infoOpen ? 'Hide' : 'Details'}</span>
              </button>

              {isUsedOrCertified ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {b.certificationEarned ? 'Certified' : 'Used'}
                </span>
              ) : exp?.expired ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Expired
                </span>
              ) : hasVoucher ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-orange">
                  Ready
                </span>
              ) : null}
            </div>
          </div>

          {/* VERTICAL DASHED PERFORATION LINE (Aligned right between the top & bottom circular cutouts) */}
          <div
            aria-hidden="true"
            className="my-2 w-0 shrink-0 border-l-[1.5px] border-dashed border-brand-orange/35 dark:border-white/20"
          />

          {/* RIGHT BRAND-NAVY STUB (w-[104px] + 6px gap/seam + 6px outer padding = 116px --stub-w) */}
          <div
            className={cn(
              'relative flex w-[104px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] px-2 py-2.5 text-center text-white',
              stubToneClass
            )}
          >
            {/* Subtle Brand-Orange ambient top glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
            />

            {hasVoucher ? (
              <>
                <span className="relative font-heading text-[21px] font-extrabold leading-none tracking-tight text-white">
                  100%
                </span>
                <span className="relative mt-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-brand-orange">
                  Exam
                </span>
                <div className="relative mt-2.5 w-full max-w-[82px]">
                  {exp?.expired ? (
                    <button
                      type="button"
                      disabled
                      className="h-7 w-full cursor-not-allowed rounded-lg bg-white/10 text-[11px] font-bold text-slate-400"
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
                      className="h-7 w-full rounded-lg bg-emerald-500 text-[11px] font-bold text-brand-navy shadow-sm transition hover:brightness-110"
                    >
                      {revealedCode ? (copied ? 'Copied' : 'Copy') : 'View'}
                    </button>
                  ) : revealedCode ? (
                    <button
                      type="button"
                      onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                      className="h-7 w-full rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-110"
                    >
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(b.voucher!.id)}
                      className="h-7 w-full rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50"
                    >
                      {revealing ? '...' : 'Use'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="relative font-heading text-[24px] font-extrabold leading-none tabular-nums tracking-tight text-white">
                  {Math.round(b.progressPct)}%
                </span>
                <span className="relative mt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-brand-orange">
                  Ready
                </span>
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  className="relative mt-3 h-7 w-full max-w-[94px] rounded-lg border border-white/15 bg-white/10 text-[11px] font-bold text-white transition hover:bg-white/20"
                >
                  {infoOpen ? 'Close' : 'Track'}
                </button>
              </>
            )}
          </div>
        </article>
      </div>

      {/* Expandable Liquid Glass Details Panel */}
      {infoOpen && (
        <div className="liquid-glass-sidebar space-y-3 rounded-2xl p-4 text-xs">
          {b.voucher && (
            <div className="liquid-glass-vault flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {revealedCode ? 'Unlocked Exam Code' : 'Encrypted Voucher Code'}
                </p>
                <code className="mt-0.5 block break-all font-mono text-xs font-bold tracking-[0.12em] text-foreground">
                  {revealedCode || b.voucher.maskedCode}
                </code>
              </div>
              {revealedCode ? (
                <button
                  type="button"
                  onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                  className="liquid-glass-btn inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                >
                  <FacetedGlyph kind={copied ? 'check' : 'copy'} className="h-3 w-3" />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={revealing}
                  onClick={() => onReveal(b.voucher!.id)}
                  className="btn-primary inline-flex h-7 items-center gap-1 rounded-lg px-3 text-[11px] font-semibold disabled:opacity-50"
                >
                  <FacetedGlyph kind="eye" onAccent className="h-3 w-3" />
                  Reveal
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <MiniProgressRow label="Progress" value={b.progressPct} />
            <MiniProgressRow label="Attendance" value={b.attendancePct} />
            <MiniProgressRow label="Assessment" value={b.assessmentScore} />
          </div>

          {b.mentor && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar name={b.mentor.fullName} size={28} />
                <div className="min-w-0">
                  <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Assigned Mentor
                  </p>
                  <p className="truncate text-left text-xs font-semibold text-foreground">
                    {b.mentor.fullName}
                    {b.mentor.headline && (
                      <span className="font-normal text-muted-foreground"> · {b.mentor.headline}</span>
                    )}
                  </p>
                </div>
              </div>
              {b.mentor.email && (
                <a
                  href={`mailto:${b.mentor.email}`}
                  className="liquid-glass-btn inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-3 text-[11px] font-semibold"
                >
                  <FacetedGlyph kind="mail" className="h-3 w-3" />
                  Email
                </a>
              )}
            </div>
          )}

          {resources.length > 0 && (
            <div className="border-t border-border/50 pt-3">
              <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Program Resources
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {resources.slice(0, 6).map((res, idx) => (
                  <a
                    key={`${res.url}-${idx}`}
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-brand-orange/45 hover:text-brand-orange"
                  >
                    <span className="max-w-[160px] truncate">{res.title}</span>
                    <FacetedGlyph kind="external" className="h-2.5 w-2.5 shrink-0 opacity-65" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function OpenVoucherProgramTicket({
  program: prog,
}: {
  program: OpenVoucherProgramSummary
}) {
  const [infoOpen, setInfoOpen] = useState(false)

  return (
    <div className="space-y-2.5">
      <div className="binance-ticket-wrap">
        <article className="binance-ticket-shell binance-ticket-shell-ready flex min-h-[148px] items-stretch gap-1.5">
          {/* LEFT FROSTED WHITE CARD */}
          <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[11px] py-3.5 pl-4 pr-3.5">
            <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-brand-orange" />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <FacetedGlyph kind="key" className="h-3.5 w-3.5 shrink-0" />
                <h2 className="truncate font-heading text-[15px] font-bold leading-snug text-foreground">
                  {prog.title}
                </h2>
              </div>
              <p className="mt-1 truncate text-left text-[11px] text-muted-foreground">
                {prog.applicationDeadline
                  ? `Apply before ${formatDateShort(prog.applicationDeadline)}`
                  : `${prog.durationLabel} · Rolling review`}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-md bg-brand-navy/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground/85 dark:bg-white/[0.08]">
                  {prog.partner?.name || 'Partner'} · {prog.trackCount} {prog.trackCount === 1 ? 'track' : 'tracks'}
                </span>
                {prog.totalSeats > 0 && (
                  <span className="inline-flex items-center rounded-md bg-brand-orange/12 px-2 py-0.5 text-[11px] font-semibold text-brand-orange">
                    {prog.totalSeats} seats
                  </span>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-2 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setInfoOpen((prev) => !prev)}
                aria-expanded={infoOpen}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn(
                    'inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold leading-none transition-colors',
                    infoOpen
                      ? 'bg-brand-orange text-white'
                      : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                  )}
                >
                  i
                </span>
                <span>{infoOpen ? 'Hide overview' : 'Overview'}</span>
              </button>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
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
          <div className="binance-ticket-stub-navy relative flex w-[104px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] px-2 py-2.5 text-center text-white">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-6 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full bg-brand-orange/25 blur-xl"
            />
            <span className="relative font-heading text-[21px] font-extrabold leading-none tracking-tight text-white">
              {prog.voucherCoverageLabel?.match(/\d+%/)?.[0] || '100%'}
            </span>
            <span className="relative mt-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-brand-orange">
              Voucher
            </span>
            {prog.partner?.slug && (
              <Link
                href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
                className="relative mt-2.5 inline-flex h-7 w-full max-w-[82px] items-center justify-center rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-110"
              >
                {prog.status === 'open' ? 'Apply' : 'View'}
              </Link>
            )}
          </div>
        </article>
      </div>

      {infoOpen && (
        <div className="liquid-glass-sidebar rounded-2xl p-4 text-xs leading-relaxed text-muted-foreground">
          <p className="text-left">{prog.description}</p>
          {prog.voucherCoverageLabel && (
            <p className="mt-2 text-left font-semibold text-foreground">
              Reward: <span className="text-brand-orange">{prog.voucherCoverageLabel}</span> · {prog.durationLabel}
            </p>
          )}
        </div>
      )}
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
}

export const UPCOMING_VOUCHER_TICKETS: UpcomingVoucherItem[] = [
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

/** Upcoming Voucher Ticket — featured Cisco ticket stays vibrant & interactive (NOT disabled); other 5 tickets are visually disabled/locked */
export function UpcomingVoucherTicket({ item }: { item: UpcomingVoucherItem }) {
  const [infoOpen, setInfoOpen] = useState(false)
  const isActivePreview = Boolean(item.featured)

  return (
    <div className="space-y-2">
      <div
        aria-disabled={!isActivePreview || undefined}
        className={cn(
          isActivePreview
            ? 'binance-ticket-wrap'
            : 'select-none opacity-55 grayscale-[45%] transition-none'
        )}
      >
        <article
          className={cn(
            'binance-ticket-shell flex min-h-[140px] items-stretch gap-1.5',
            isActivePreview
              ? 'binance-ticket-shell-ready'
              : 'binance-ticket-shell-locked cursor-not-allowed'
          )}
        >
          {/* LEFT FROSTED CARD */}
          <div className="binance-ticket-inner relative flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[11px] py-3 pl-3.5 pr-2.5">
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-y-3 left-0 w-[3px] rounded-r-full',
                isActivePreview ? 'bg-brand-orange' : 'bg-slate-400/60 dark:bg-slate-600'
              )}
            />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <FacetedGlyph
                  kind={isActivePreview ? 'key' : 'lock'}
                  className={cn('h-3.5 w-3.5 shrink-0', !isActivePreview && 'opacity-65')}
                />
                <h3
                  className={cn(
                    'truncate font-heading text-[14px] font-bold leading-snug',
                    isActivePreview ? 'text-foreground' : 'text-foreground/80'
                  )}
                >
                  {item.title}
                </h3>
              </div>
              <p className="mt-0.5 truncate text-left text-[11px] text-muted-foreground">
                {item.subtitle}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <span className="inline-flex max-w-full items-center truncate rounded-md bg-brand-navy/[0.06] px-2 py-0.5 text-[10.5px] font-medium text-foreground/80 dark:bg-white/[0.07]">
                  {item.trackTag}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
                    isActivePreview
                      ? 'bg-brand-orange/15 text-brand-orange'
                      : 'bg-foreground/[0.07] text-muted-foreground'
                  )}
                >
                  {item.badge}
                </span>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-2 text-[11px] text-muted-foreground dark:border-white/[0.08]">
              {isActivePreview ? (
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  aria-expanded={infoOpen}
                  className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span
                    className={cn(
                      'inline-flex h-[17px] w-[17px] items-center justify-center rounded-full text-[10px] font-bold leading-none transition-colors',
                      infoOpen
                        ? 'bg-brand-orange text-white'
                        : 'bg-brand-navy text-white dark:bg-white/80 dark:text-brand-navy'
                    )}
                  >
                    i
                  </span>
                  <span>{infoOpen ? 'Hide' : 'Details'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-[17px] w-[17px] items-center justify-center rounded-full bg-foreground/25 text-[10px] font-bold text-background dark:bg-white/25 dark:text-slate-950">
                    i
                  </span>
                  <span>Not open yet</span>
                </span>
              )}
              <span
                className={cn(
                  'font-mono text-[10px] font-bold uppercase tracking-wider',
                  isActivePreview ? 'text-brand-orange' : 'opacity-70'
                )}
              >
                {isActivePreview ? 'Next Drop' : 'Locked'}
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

          {/* RIGHT STUB (w-[104px]) */}
          <div
            className={cn(
              'relative flex w-[104px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[11px] px-2 py-2.5 text-center text-white',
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
                'relative font-heading text-[21px] font-extrabold leading-none tracking-tight',
                isActivePreview ? 'text-white' : 'text-white/75'
              )}
            >
              {item.value}
            </span>
            <span
              className={cn(
                'relative mt-1 text-[9.5px] font-bold uppercase tracking-[0.14em]',
                isActivePreview ? 'text-brand-orange' : 'text-slate-400'
              )}
            >
              {item.unit}
            </span>
            {isActivePreview ? (
              <button
                type="button"
                onClick={() => setInfoOpen((prev) => !prev)}
                className="relative mt-2.5 h-7 w-full max-w-[82px] rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-110"
              >
                Upcoming
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="relative mt-2.5 h-7 w-full max-w-[82px] cursor-not-allowed rounded-lg border border-white/10 bg-white/10 text-[11px] font-semibold text-slate-300"
              >
                Locked
              </button>
            )}
          </div>
        </article>
      </div>

      {isActivePreview && infoOpen && (
        <div className="liquid-glass-sidebar rounded-2xl p-3.5 text-xs leading-relaxed text-muted-foreground">
          <p className="font-heading text-xs font-bold text-foreground">
            Cisco Certification Scholarship · Upcoming
          </p>
          <p className="mt-1 text-left">
            Upcoming certification exam voucher drop covering Networking &amp; Cybersecurity tracks. Your verified account email will be notified as soon as applications open.
          </p>
        </div>
      )}
    </div>
  )
}
