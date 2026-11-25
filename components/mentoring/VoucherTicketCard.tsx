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

function formatShortDate(iso?: string): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

/** Subtle geometric ticket emblem watermark (Binance Rewards Hub signature top-right graphic) */
function TicketWatermark({ kind }: { kind: 'voucher' | 'award' | 'progress' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 120"
      fill="none"
      className="pointer-events-none absolute -bottom-5 -right-3 h-28 w-28 opacity-[0.09] dark:opacity-[0.12]"
    >
      <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="2.5" strokeDasharray="6 6" />
      <circle cx="60" cy="60" r="34" stroke="currentColor" strokeWidth="2" />
      {kind === 'award' ? (
        <path
          d="M60 36l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5L60 69.2 47 76l2.5-14.5L39 51.3l14.5-2.1L60 36Z"
          fill="currentColor"
        />
      ) : kind === 'voucher' ? (
        <path
          d="M36 47h48v10a6 6 0 0 0 0 12v10H36V69a6 6 0 0 0 0-12V47Z"
          stroke="currentColor"
          strokeWidth="3"
          fill="currentColor"
          fillOpacity="0.35"
        />
      ) : (
        <path
          d="M60 32a28 28 0 1 1-19.8 8.2"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

function MiniProgressRow({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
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
  const hasInfo = Boolean(b.mentor) || resources.length > 0
  const [infoOpen, setInfoOpen] = useState(false)

  const hasVoucher = Boolean(b.voucher)
  const isUsedOrCertified =
    b.certificationEarned || b.voucher?.status === 'used' || b.status === 'certified'
  const exp = expiryMeta(b.voucher?.expiresAt)
  const isDimmed = Boolean(exp?.expired || isUsedOrCertified)

  const headClass = isUsedOrCertified
    ? 'binance-ticket-head-used'
    : hasVoucher && !exp?.expired
      ? 'binance-ticket-head-ready'
      : 'binance-ticket-head-locked'

  const ribbonLabel = exp?.expired
    ? 'Expired'
    : isUsedOrCertified
      ? b.certificationEarned
        ? 'Certified'
        : 'Used'
      : hasVoucher
        ? 'Ongoing'
        : 'In Progress'

  const ribbonClass = exp?.expired
    ? 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
    : isUsedOrCertified
      ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
      : hasVoucher
        ? 'bg-brand-orange text-white shadow-sm'
        : 'bg-foreground/10 text-muted-foreground'

  return (
    <div className={cn('binance-ticket-wrap h-full', isDimmed && 'opacity-85')}>
      <article className="binance-ticket-surface flex h-full flex-col">
        {/* TOP TICKET FACE — Exact 136px height so semicircular notches land pixel-perfectly on seam */}
        <div className={cn('relative flex h-[136px] shrink-0 flex-col justify-between px-5 py-4', headClass)}>
          {/* Specular Apple Liquid Glass top highlight streak */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-white/45 to-transparent dark:from-white/10"
          />

          <TicketWatermark
            kind={isUsedOrCertified ? 'award' : hasVoucher ? 'voucher' : 'progress'}
          />

          {/* Top Bar: Voucher Type Tag + Corner Status Ribbon & Binance (i) Info Icon */}
          <div className="relative flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-orange">
              <FacetedGlyph
                kind={isUsedOrCertified ? 'award' : hasVoucher ? 'key' : 'graduation'}
                className="h-3.5 w-3.5 shrink-0"
              />
              {hasVoucher ? 'Exam Voucher' : 'Scholarship Voucher'}
            </span>

            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                  ribbonClass
                )}
              >
                {ribbonLabel}
              </span>
              {hasInfo && (
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  aria-expanded={infoOpen}
                  aria-label="Program mentor and resources"
                  title="Program details, mentor & resources"
                  className={cn(
                    'liquid-glass-chip inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-colors',
                    infoOpen
                      ? 'border-brand-orange bg-brand-orange text-white'
                      : 'text-muted-foreground hover:border-brand-orange/50 hover:text-foreground'
                  )}
                >
                  i
                </button>
              )}
            </div>
          </div>

          {/* Centerpiece Oversized Binance Value Typography */}
          <div className="relative">
            {hasVoucher ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="font-heading text-3xl font-extrabold leading-none tracking-tight text-foreground">
                    100%
                  </span>
                  <span className="font-heading text-sm font-bold text-brand-orange">
                    FREE EXAM
                  </span>
                </div>
                <p className="mt-1.5 truncate text-left text-xs font-semibold text-foreground/85">
                  {b.voucher?.certificationName || b.program?.title}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="font-heading text-3xl font-extrabold leading-none tabular-nums tracking-tight text-foreground">
                    {Math.round(b.progressPct)}%
                  </span>
                  <span className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Cohort Progress
                  </span>
                </div>
                <p className="mt-1.5 truncate text-left text-xs font-semibold text-foreground/85">
                  {b.program?.title || 'Voucher Program'}
                </p>
              </>
            )}
          </div>
        </div>

        {/* HORIZONTAL PERFORATED TEAR-LINE (Aligned right between the left & right punched notches at y=136px) */}
        <div
          aria-hidden="true"
          className="mx-4 border-t-[1.5px] border-dashed border-foreground/15 dark:border-white/15"
        />

        {/* BOTTOM TICKET BODY — Clean Binance Aligned Metadata Table + Action CTA */}
        <div className="flex flex-1 flex-col justify-between gap-4 px-5 py-4">
          <div className="space-y-2.5">
            {/* Key-Value Details (Exact Binance Voucher Body Pattern) */}
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Partner</dt>
                <dd className="truncate text-right font-semibold text-foreground">
                  {b.partner?.name || 'AIHubTools Partner'}
                </dd>
              </div>
              {b.track?.name && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">Track</dt>
                  <dd className="truncate text-right font-semibold text-foreground">
                    {b.track.name}
                  </dd>
                </div>
              )}
              {b.voucher ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="shrink-0 text-muted-foreground">Valid Until</dt>
                    <dd className="flex items-center gap-1.5 text-right font-semibold text-foreground">
                      <span>
                        {b.voucher.expiresAt ? formatShortDate(b.voucher.expiresAt) : 'No expiration'}
                      </span>
                      {exp && !isUsedOrCertified && (
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-bold',
                            exp.urgent
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-brand-orange/15 text-brand-orange'
                          )}
                        >
                          {exp.label}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="shrink-0 text-muted-foreground">Readiness</dt>
                    <dd className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                      {Math.round(b.progressPct)}% · Att {Math.round(b.attendancePct)}% · Score {Math.round(b.assessmentScore)}%
                    </dd>
                  </div>
                </>
              ) : null}
            </dl>

            {/* Encrypted / Revealed Voucher Code Pill Box */}
            {b.voucher ? (
              <div className="liquid-glass-vault mt-3 flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {revealedCode ? 'Exam Voucher Code' : 'Protected Code'}
                  </p>
                  <code className="mt-0.5 block truncate font-mono text-xs font-bold tracking-[0.12em] text-foreground sm:text-[13px]">
                    {revealedCode || b.voucher.maskedCode}
                  </code>
                </div>
                {revealedCode ? (
                  <button
                    type="button"
                    onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                    className="liquid-glass-btn inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                  >
                    <FacetedGlyph kind={copied ? 'check' : 'copy'} className="h-3 w-3" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                ) : (
                  <FacetedGlyph kind="lock" className="h-4 w-4 shrink-0 text-brand-orange/80" />
                )}
              </div>
            ) : (
              /* Unlocking Milestones Progress Bars */
              <div className="space-y-2 pt-1">
                <MiniProgressRow label="Course Progress" value={b.progressPct} />
                <MiniProgressRow label="Attendance" value={b.attendancePct} />
                <MiniProgressRow label="Assessment Score" value={b.assessmentScore} />
              </div>
            )}

            {/* Expandable (i) Info Drawer: Mentor & Program Resources (preserves 100% of content) */}
            {infoOpen && hasInfo && (
              <div className="liquid-glass-vault mt-3 space-y-3 rounded-xl p-3.5 text-xs">
                {b.mentor && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={b.mentor.fullName} size={26} />
                      <div className="min-w-0">
                        <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Mentor
                        </p>
                        <p className="truncate text-left text-xs font-semibold text-foreground">
                          {b.mentor.fullName}
                        </p>
                      </div>
                    </div>
                    {b.mentor.email && (
                      <a
                        href={`mailto:${b.mentor.email}`}
                        className="liquid-glass-btn inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                      >
                        <FacetedGlyph kind="mail" className="h-3 w-3" />
                        Email
                      </a>
                    )}
                  </div>
                )}

                {resources.length > 0 && (
                  <div className={cn(b.mentor && 'border-t border-border/50 pt-2.5')}>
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
                          <span className="max-w-[140px] truncate">{res.title}</span>
                          <FacetedGlyph kind="external" className="h-2.5 w-2.5 shrink-0 opacity-65" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* BOTTOM FULL-WIDTH BINANCE ACTION CTA */}
          <div className="pt-1">
            {b.voucher ? (
              exp?.expired ? (
                <button
                  type="button"
                  disabled
                  className="w-full cursor-not-allowed rounded-xl border border-border/60 bg-foreground/5 py-2.5 text-xs font-semibold text-muted-foreground"
                >
                  Expired
                </button>
              ) : isUsedOrCertified ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled
                    className="flex-1 cursor-default rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    {b.certificationEarned ? 'Certified · Voucher Used' : 'Redeemed'}
                  </button>
                  {!revealedCode && (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(b.voucher!.id)}
                      className="liquid-glass-btn h-10 shrink-0 rounded-xl px-3.5 text-xs font-semibold"
                    >
                      View
                    </button>
                  )}
                </div>
              ) : revealedCode ? (
                <button
                  type="button"
                  onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                  className="btn-primary inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                >
                  <FacetedGlyph kind={copied ? 'check' : 'copy'} onAccent className="h-3.5 w-3.5" />
                  {copied ? 'Code Copied' : 'Copy Voucher Code'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={revealing}
                  onClick={() => onReveal(b.voucher!.id)}
                  className="btn-primary inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                  {revealing ? 'Unlocking Voucher...' : 'Use Voucher'}
                </button>
              )
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-foreground/[0.03] px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                  <FacetedGlyph kind="lock" className="h-3.5 w-3.5 text-brand-orange" />
                  Complete milestones to unlock
                </span>
                {hasInfo && (
                  <button
                    type="button"
                    onClick={() => setInfoOpen((prev) => !prev)}
                    className="shrink-0 text-xs font-semibold text-brand-orange hover:underline"
                  >
                    {infoOpen ? 'Hide' : 'Resources'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  )
}

export function OpenVoucherProgramTicket({
  program: prog,
}: {
  program: OpenVoucherProgramSummary
}) {
  return (
    <div className="binance-ticket-wrap h-full">
      <article className="binance-ticket-surface flex h-full flex-col">
        {/* TOP TICKET FACE — Exact 136px height aligned with CSS cutouts */}
        <div className="binance-ticket-head-ready relative flex h-[136px] shrink-0 flex-col justify-between px-5 py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-white/45 to-transparent dark:from-white/10"
          />
          <TicketWatermark kind="voucher" />

          <div className="relative flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-orange">
              <FacetedGlyph kind="key" className="h-3.5 w-3.5 shrink-0" />
              {prog.partner?.name || 'Partner Program'}
            </span>
            <span
              className={cn(
                'inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                prog.status === 'open'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'bg-brand-orange text-white shadow-sm'
              )}
            >
              {prog.status}
            </span>
          </div>

          <div className="relative">
            <div className="flex items-baseline gap-2">
              <span className="font-heading text-2xl font-extrabold leading-none tracking-tight text-foreground">
                {prog.voucherCoverageLabel || 'Exam Voucher'}
              </span>
            </div>
            <p className="mt-1.5 truncate text-left text-xs font-semibold text-foreground/85">
              {prog.title}
            </p>
          </div>
        </div>

        {/* HORIZONTAL PERFORATED TEAR-LINE */}
        <div
          aria-hidden="true"
          className="mx-4 border-t-[1.5px] border-dashed border-foreground/15 dark:border-white/15"
        />

        {/* BOTTOM TICKET BODY */}
        <div className="flex flex-1 flex-col justify-between gap-4 px-5 py-4">
          <div className="space-y-3">
            <p className="line-clamp-2 text-left text-xs leading-relaxed text-muted-foreground">
              {prog.description}
            </p>

            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Duration &amp; Tracks</dt>
                <dd className="font-semibold text-foreground">
                  {prog.durationLabel} · {prog.trackCount} {prog.trackCount === 1 ? 'track' : 'tracks'}
                </dd>
              </div>
              {prog.totalSeats > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Available Seats</dt>
                  <dd className="font-mono font-semibold text-foreground">{prog.totalSeats} seats</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Deadline</dt>
                <dd className="font-semibold text-foreground">
                  {prog.applicationDeadline ? formatShortDate(prog.applicationDeadline) : 'Rolling review'}
                </dd>
              </div>
            </dl>
          </div>

          {prog.partner?.slug && (
            <Link
              href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
              className="btn-primary inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
            >
              {prog.status === 'open' ? 'Apply for Voucher' : 'View Program Details'}
              <FacetedGlyph kind="chevron-right" onAccent className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </article>
    </div>
  )
}
