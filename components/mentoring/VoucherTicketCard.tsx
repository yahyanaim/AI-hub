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

function ProgressRing({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const r = 26
  const circumference = 2 * Math.PI * r
  const offset = circumference - (pct / 100) * circumference
  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          className="text-foreground/10"
        />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="text-brand-orange transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="absolute font-heading text-sm font-bold tabular-nums text-foreground">
        {pct}%
      </span>
    </div>
  )
}

function TicketStatusPill({
  label,
  tone,
}: {
  label: string
  tone: 'orange' | 'emerald' | 'rose' | 'slate'
}) {
  return (
    <span
      className={cn(
        'liquid-glass-chip inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize',
        tone === 'orange' && 'border-brand-orange/35 text-orange-700 dark:text-brand-orange',
        tone === 'emerald' && 'border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
        tone === 'rose' && 'border-rose-500/35 text-rose-700 dark:text-rose-300',
        tone === 'slate' && 'text-muted-foreground'
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          tone === 'orange' && 'bg-brand-orange',
          tone === 'emerald' && 'bg-emerald-500',
          tone === 'rose' && 'bg-rose-500',
          tone === 'slate' && 'bg-slate-400'
        )}
      />
      {label}
    </span>
  )
}

function MetricBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="liquid-glass-vault rounded-xl px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-heading font-bold tabular-nums text-foreground">{pct}%</span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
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
  const hasDetails = Boolean(b.mentor) || resources.length > 0 || Boolean(b.voucher)
  // Keep details expanded by default when voucher isn't unlocked yet; collapsed into clean drawer when ticket is ready
  const [detailsOpen, setDetailsOpen] = useState(!b.voucher)

  const hasVoucher = Boolean(b.voucher)
  const isUsedOrCertified =
    b.certificationEarned || b.voucher?.status === 'used' || b.status === 'certified'
  const exp = expiryMeta(b.voucher?.expiresAt)

  const stubClass = isUsedOrCertified
    ? 'liquid-glass-ticket-stub-used'
    : hasVoucher
      ? 'liquid-glass-ticket-stub-ready'
      : 'liquid-glass-ticket-stub-locked'

  const accentBarClass = isUsedOrCertified
    ? 'bg-emerald-500'
    : hasVoucher
      ? 'bg-brand-orange'
      : 'bg-slate-400/70 dark:bg-slate-500/70'

  const statusTone: 'orange' | 'emerald' | 'rose' | 'slate' = exp?.expired
    ? 'rose'
    : isUsedOrCertified
      ? 'emerald'
      : hasVoucher
        ? 'orange'
        : 'slate'

  const statusLabel = exp?.expired
    ? 'Expired'
    : isUsedOrCertified
      ? b.certificationEarned
        ? 'Certified'
        : 'Redeemed'
      : hasVoucher
        ? b.voucher?.status === 'delivered'
          ? 'Ready to Redeem'
          : 'Voucher Assigned'
        : b.status.replace(/_/g, ' ')

  const last4 = b.voucher?.maskedCode ? b.voucher.maskedCode.slice(-4) : null

  return (
    <article className="liquid-glass-ticket overflow-hidden rounded-[22px]">
      {/* Ticket Main Horizontal Split (Binance Voucher Ticket + Apple Liquid Glass) */}
      <div className="relative flex flex-col sm:flex-row">
        {/* Left Accent Stripe (top bar on mobile, vertical left strip on desktop) */}
        <div
          aria-hidden="true"
          className={cn(
            'h-1.5 w-full shrink-0 sm:h-auto sm:w-1.5',
            accentBarClass
          )}
        />

        {/* LEFT STUB — Binance-style Voucher Value / Status Stub */}
        <div
          className={cn(
            'relative flex shrink-0 flex-row items-center justify-between gap-4 px-5 py-5 sm:w-[215px] sm:flex-col sm:justify-center sm:px-5 sm:py-6 sm:text-center',
            stubClass
          )}
        >
          {/* Subtle Ticket Dot-Matrix Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07] dark:opacity-[0.09]"
            style={{
              backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
              backgroundSize: '14px 14px',
            }}
          />

          <div className="relative flex items-center gap-3.5 sm:flex-col sm:gap-2.5">
            {hasVoucher ? (
              <div
                className={cn(
                  'liquid-glass-badge flex h-14 w-14 items-center justify-center rounded-2xl p-3 shadow-sm',
                  isUsedOrCertified
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'border-brand-orange/45 bg-brand-orange/15 text-brand-orange'
                )}
              >
                <FacetedGlyph
                  kind={isUsedOrCertified ? 'award' : 'key'}
                  className="h-7 w-7"
                />
              </div>
            ) : (
              <ProgressRing value={b.progressPct} />
            )}

            <div className="min-w-0 sm:text-center">
              <p
                className={cn(
                  'text-[10px] font-bold uppercase tracking-[0.14em]',
                  isUsedOrCertified
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : hasVoucher
                      ? 'text-brand-orange'
                      : 'text-muted-foreground'
                )}
              >
                {hasVoucher ? 'Exam Voucher' : 'Unlocking Voucher'}
              </p>
              <p className="mt-0.5 font-heading text-base font-extrabold leading-tight tracking-tight text-foreground">
                {hasVoucher ? '100% Exam' : `${Math.round(b.progressPct)}% Ready`}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                {b.partner?.name || 'Partner Scholarship'}
              </p>
            </div>
          </div>

          {last4 && (
            <span className="liquid-glass-chip relative inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-foreground/80">
              #···· {last4}
            </span>
          )}
        </div>

        {/* PERFORATED TEAR-LINE + CIRCULAR TICKET NOTCHES */}
        <div
          aria-hidden="true"
          className="relative flex shrink-0 items-center justify-center sm:w-0"
        >
          {/* Mobile horizontal perforation */}
          <div className="h-0 w-full border-t-2 border-dashed border-foreground/15 dark:border-white/15 sm:hidden" />
          {/* Desktop vertical perforation */}
          <div className="hidden h-full border-l-2 border-dashed border-foreground/15 dark:border-white/15 sm:block" />

          {/* Desktop Top & Bottom Cutout Notches */}
          <span className="ticket-notch pointer-events-none absolute -top-3.5 left-1/2 z-10 hidden h-7 w-7 -translate-x-1/2 rounded-full sm:block" />
          <span className="ticket-notch pointer-events-none absolute -bottom-3.5 left-1/2 z-10 hidden h-7 w-7 -translate-x-1/2 rounded-full sm:block" />

          {/* Mobile Left & Right Cutout Notches */}
          <span className="ticket-notch pointer-events-none absolute -left-3.5 top-1/2 z-10 h-7 w-7 -translate-y-1/2 rounded-full sm:hidden" />
          <span className="ticket-notch pointer-events-none absolute -right-3.5 top-1/2 z-10 h-7 w-7 -translate-y-1/2 rounded-full sm:hidden" />
        </div>

        {/* RIGHT BODY — Voucher Details, Code Vault & Action CTA */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 px-5 py-5 sm:px-6 sm:py-5">
          {/* Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0">
              <p className="truncate text-left text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                {b.partner?.name || 'Partner Program'}
                {b.track?.name ? ` · ${b.track.name}` : ''}
              </p>
              <h2 className="mt-0.5 font-heading text-lg font-bold leading-snug text-foreground">
                {b.voucher?.certificationName || b.program?.title || 'Certification Voucher'}
              </h2>
              {b.voucher?.certificationName && b.program?.title && (
                <p className="mt-0.5 truncate text-left text-xs text-muted-foreground">
                  {b.program.title}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {exp && !isUsedOrCertified && (
                <span
                  className={cn(
                    'liquid-glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    exp.urgent
                      ? 'border-rose-500/35 text-rose-600 dark:text-rose-400'
                      : 'text-muted-foreground'
                  )}
                >
                  <FacetedGlyph kind="clock" className="h-3 w-3" />
                  {exp.label}
                </span>
              )}
              <TicketStatusPill label={statusLabel} tone={statusTone} />
            </div>
          </div>

          {/* Center Body: Code Vault (if assigned) OR Progress Bars (if unlocking) */}
          {b.voucher ? (
            <div className="space-y-3">
              {/* Liquid Glass Voucher Code Vault */}
              <div className="liquid-glass-vault flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    <FacetedGlyph
                      kind={revealedCode ? 'check-circle' : 'lock'}
                      className={cn(
                        'h-3.5 w-3.5',
                        revealedCode ? 'text-emerald-500' : 'text-brand-orange'
                      )}
                    />
                    {revealedCode ? 'Unlocked Exam Code' : 'Encrypted Voucher Code'}
                  </p>
                  <code className="mt-1 block break-all font-mono text-sm font-bold tracking-[0.12em] text-foreground sm:text-[15px]">
                    {revealedCode || b.voucher.maskedCode}
                  </code>
                </div>

                {revealedCode && (
                  <button
                    type="button"
                    onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                    className="liquid-glass-btn inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                  >
                    <FacetedGlyph
                      kind={copied ? 'check' : 'copy'}
                      className="h-3.5 w-3.5"
                    />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>

              {/* Binance-style Scannable Metadata Strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                <span>
                  Valid until:{' '}
                  <strong className="font-semibold text-foreground">
                    {b.voucher.expiresAt ? formatShortDate(b.voucher.expiresAt) : 'No expiration'}
                  </strong>
                </span>
                <span>
                  Progress:{' '}
                  <strong className="font-semibold tabular-nums text-foreground">
                    {Math.round(b.progressPct)}%
                  </strong>
                </span>
                <span>
                  Attendance:{' '}
                  <strong className="font-semibold tabular-nums text-foreground">
                    {Math.round(b.attendancePct)}%
                  </strong>
                </span>
                <span>
                  Score:{' '}
                  <strong className="font-semibold tabular-nums text-foreground">
                    {Math.round(b.assessmentScore)}%
                  </strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <MetricBar label="Progress" value={b.progressPct} />
              <MetricBar label="Attendance" value={b.attendancePct} />
              <MetricBar label="Assessment" value={b.assessmentScore} />
            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {hasDetails && (
                <button
                  type="button"
                  onClick={() => setDetailsOpen((prev) => !prev)}
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                >
                  <span>
                    {detailsOpen ? 'Hide details' : 'Program details'}
                  </span>
                  <FacetedGlyph
                    kind="chevron-right"
                    className={cn(
                      'h-3 w-3 transition-transform duration-200',
                      detailsOpen && 'rotate-90'
                    )}
                  />
                </button>
              )}
              {!hasVoucher && (
                <span className="text-[11px] text-muted-foreground">
                  Complete cohort milestones to unlock your exam voucher
                </span>
              )}
            </div>

            {/* Primary Binance-style Action CTA */}
            {b.voucher ? (
              revealedCode ? (
                <button
                  type="button"
                  onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                  className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold"
                >
                  <FacetedGlyph
                    kind={copied ? 'check' : 'copy'}
                    onAccent
                    className="h-3.5 w-3.5"
                  />
                  {copied ? 'Code Copied' : 'Copy Voucher Code'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={revealing}
                  onClick={() => onReveal(b.voucher!.id)}
                  className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold disabled:opacity-50"
                >
                  <FacetedGlyph kind="eye" onAccent className="h-3.5 w-3.5" />
                  {revealing ? 'Unlocking...' : 'Reveal & Use Voucher'}
                </button>
              )
            ) : (
              <span className="liquid-glass-chip inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-muted-foreground">
                <FacetedGlyph kind="lock" className="h-3.5 w-3.5 text-brand-orange" />
                Awaiting Voucher
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Cohort Details Drawer (Preserves 100% of Mentor, Metrics & Resources) */}
      {detailsOpen && (b.mentor || resources.length > 0) && (
        <div className="border-t border-border/60 bg-foreground/[0.02] dark:bg-white/[0.02]">
          {b.mentor && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={b.mentor.fullName} size={30} />
                <div className="min-w-0">
                  <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Assigned Mentor
                  </p>
                  <p className="truncate text-left text-xs font-semibold text-foreground">
                    {b.mentor.fullName}
                    {b.mentor.headline && (
                      <span className="font-normal text-muted-foreground">
                        {' '}· {b.mentor.headline}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {b.mentor.email && (
                <a
                  href={`mailto:${b.mentor.email}`}
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                >
                  <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                  Email mentor
                </a>
              )}
            </div>
          )}

          {resources.length > 0 && (
            <div className={cn('px-6 py-3.5', b.mentor && 'border-t border-border/50')}>
              <p className="text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Program Resources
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
        </div>
      )}
    </article>
  )
}

export function OpenVoucherProgramTicket({
  program: prog,
}: {
  program: OpenVoucherProgramSummary
}) {
  return (
    <article className="liquid-glass-ticket flex h-full flex-col overflow-hidden rounded-[22px]">
      {/* Top Accent Bar */}
      <div aria-hidden="true" className="h-1.5 w-full bg-brand-orange" />

      {/* Top Ticket Stub */}
      <div className="liquid-glass-ticket-stub-ready relative flex items-center justify-between gap-3 px-5 py-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07] dark:opacity-[0.09]"
          style={{
            backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
            backgroundSize: '14px 14px',
          }}
        />
        <div className="relative flex min-w-0 items-center gap-3">
          <span className="liquid-glass-badge inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-brand-orange/40 bg-brand-orange/15 text-brand-orange">
            <FacetedGlyph kind="key" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-left text-[10px] font-bold uppercase tracking-[0.14em] text-brand-orange">
              {prog.partner?.name || 'Partner Program'}
            </p>
            <p className="truncate font-heading text-sm font-extrabold text-foreground">
              {prog.voucherCoverageLabel || 'Exam Voucher Scholarship'}
            </p>
          </div>
        </div>
        <TicketStatusPill
          label={prog.status}
          tone={prog.status === 'open' ? 'emerald' : 'orange'}
        />
      </div>

      {/* Horizontal Perforated Tear-Line + Side Notches */}
      <div aria-hidden="true" className="relative flex items-center">
        <div className="h-0 w-full border-t-2 border-dashed border-foreground/15 dark:border-white/15" />
        <span className="ticket-notch pointer-events-none absolute -left-3.5 top-1/2 z-10 h-7 w-7 -translate-y-1/2 rounded-full" />
        <span className="ticket-notch pointer-events-none absolute -right-3.5 top-1/2 z-10 h-7 w-7 -translate-y-1/2 rounded-full" />
      </div>

      {/* Ticket Body */}
      <div className="flex flex-1 flex-col justify-between px-5 py-4">
        <div>
          <h2 className="font-heading text-base font-bold text-foreground">
            {prog.title}
          </h2>
          <p className="mt-1.5 line-clamp-2 text-left text-xs leading-relaxed text-muted-foreground">
            {prog.description}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            <span className="liquid-glass-chip rounded-full px-2.5 py-0.5">{prog.durationLabel}</span>
            <span className="liquid-glass-chip rounded-full px-2.5 py-0.5">
              {prog.trackCount} {prog.trackCount === 1 ? 'track' : 'tracks'}
            </span>
            {prog.totalSeats > 0 && (
              <span className="liquid-glass-chip rounded-full px-2.5 py-0.5 font-semibold text-foreground">
                {prog.totalSeats} seats
              </span>
            )}
          </div>
        </div>

        {prog.partner?.slug && (
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/50 pt-3.5">
            <span className="text-[11px] text-muted-foreground">
              {prog.applicationDeadline
                ? `Closes ${formatShortDate(prog.applicationDeadline)}`
                : 'Rolling review'}
            </span>
            <Link
              href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
              className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
            >
              {prog.status === 'open' ? 'Apply now' : 'View details'}
              <FacetedGlyph kind="chevron-right" onAccent className="h-3 w-3" />
            </Link>
          </div>
        )}
      </div>
    </article>
  )
}
