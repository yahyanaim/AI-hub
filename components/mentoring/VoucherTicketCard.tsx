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

function formatDateTimeShort(iso?: string): string {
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
 * Exact Binance-style Horizontal Framed Ticket fused with Apple Liquid Glass:
 * - Warm frosted translucent outer shell with top & bottom semicircular ticket cutouts
 * - Left: crisp bright frosted inner card (Title, Use before date, Category tag pill, hairline divider, bottom-left (i) button)
 * - Right (~120px stub): oversized Value + Unit + compact bold "Use" / "Copy" button
 * - Expandable Liquid Glass drawer cleanly docked underneath (preserves exact horizontal ticket proportions!)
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

  const title = b.voucher?.certificationName || b.program?.title || 'Exam Voucher'
  const subline = b.voucher
    ? b.voucher.expiresAt
      ? `Use before ${formatDateTimeShort(b.voucher.expiresAt)}${exp && !exp.expired ? ` (${exp.label})` : ''}`
      : `Assigned · ${b.program?.title || 'Certification Program'}`
    : `Progress ${Math.round(b.progressPct)}% · Attendance ${Math.round(b.attendancePct)}% · Score ${Math.round(b.assessmentScore)}%`

  const tagLabel = [b.partner?.name, b.track?.name].filter(Boolean).join(' · ') || 'Certification'

  return (
    <div className="space-y-2.5">
      <div className={cn('binance-ticket-wrap', isDimmed && 'opacity-85')}>
        <article className={cn('binance-ticket-shell flex min-h-[144px] items-stretch', shellToneClass)}>
          {/* LEFT FROSTED WHITE CARD (~70%) */}
          <div className="binance-ticket-inner flex min-w-0 flex-1 flex-col justify-between rounded-[10px] px-4 py-3.5">
            <div className="min-w-0">
              <h2 className="truncate font-heading text-[15px] font-bold leading-snug text-foreground">
                {title}
              </h2>
              <p
                className={cn(
                  'mt-0.5 truncate text-left text-[11px]',
                  exp?.urgent ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-muted-foreground'
                )}
              >
                {subline}
              </p>

              {/* Compact Binance-style Product/Track Pill + Inline Revealed Code */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex max-w-full items-center truncate rounded-md bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground/80 dark:bg-white/[0.08]">
                  {tagLabel}
                </span>
                {b.voucher && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-brand-orange/10 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-brand-orange">
                    <FacetedGlyph kind={revealedCode ? 'check-circle' : 'lock'} className="h-3 w-3 shrink-0" />
                    <span className="truncate max-w-[140px]">
                      {revealedCode || b.voucher.maskedCode}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Hairline Divider + Bottom-Left Binance Circular (i) Button */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-foreground/[0.07] pt-2 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setInfoOpen((prev) => !prev)}
                aria-expanded={infoOpen}
                aria-label="Toggle voucher details, mentor and resources"
                title="View details, mentor & program resources"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn(
                    'inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] font-bold leading-none transition-colors',
                    infoOpen
                      ? 'bg-brand-orange text-white'
                      : 'bg-foreground/65 text-background dark:bg-white/75 dark:text-slate-950'
                  )}
                >
                  i
                </span>
                <span className="text-[11px]">
                  {infoOpen ? 'Hide details' : 'Details'}
                </span>
              </button>

              {isUsedOrCertified && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {b.certificationEarned ? 'Certified' : 'Used'}
                </span>
              )}
              {exp?.expired && !isUsedOrCertified && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Expired
                </span>
              )}
            </div>
          </div>

          {/* RIGHT STUB (exact 120px width + 6px shell right padding = 126px matching --stub-w cutouts!) */}
          <div className="flex w-[120px] shrink-0 flex-col items-center justify-center px-2.5 text-center">
            {hasVoucher ? (
              <>
                <span className="font-heading text-[22px] font-extrabold leading-none tracking-tight text-foreground">
                  100%
                </span>
                <span className="mt-1 text-[11px] font-bold uppercase tracking-wide text-foreground/80">
                  Exam
                </span>
                <div className="mt-2.5 w-full max-w-[92px]">
                  {exp?.expired ? (
                    <button
                      type="button"
                      disabled
                      className="h-7 w-full cursor-not-allowed rounded-lg bg-foreground/10 text-[11px] font-bold text-muted-foreground"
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
                      className="h-7 w-full rounded-lg bg-emerald-600 text-[11px] font-bold text-white shadow-sm transition hover:brightness-105"
                    >
                      {revealedCode ? (copied ? 'Copied' : 'Copy') : 'View'}
                    </button>
                  ) : revealedCode ? (
                    <button
                      type="button"
                      onClick={() => onCopy(`v-${b.voucher!.id}`, revealedCode)}
                      className="h-7 w-full rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-105"
                    >
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={revealing}
                      onClick={() => onReveal(b.voucher!.id)}
                      className="h-7 w-full rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
                    >
                      {revealing ? '...' : 'Use'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="font-heading text-[22px] font-extrabold leading-none tabular-nums tracking-tight text-foreground">
                  {Math.round(b.progressPct)}%
                </span>
                <span className="mt-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                  Progress
                </span>
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  className="mt-2.5 h-7 w-full max-w-[92px] rounded-lg bg-foreground/10 text-[11px] font-bold text-foreground transition hover:bg-foreground/15 dark:bg-white/12 dark:hover:bg-white/20"
                >
                  {infoOpen ? 'Close' : 'Track'}
                </button>
              </>
            )}
          </div>
        </article>
      </div>

      {/* Expandable Liquid Glass Details Panel (Cleanly below the ticket so silhouette never distorts) */}
      {infoOpen && (
        <div className="liquid-glass-sidebar space-y-3 rounded-2xl p-4 text-xs">
          {/* Full Code Vault when voucher exists */}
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

          {/* Eligibility / Cohort Progress Bars */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <MiniProgressRow label="Progress" value={b.progressPct} />
            <MiniProgressRow label="Attendance" value={b.attendancePct} />
            <MiniProgressRow label="Assessment" value={b.assessmentScore} />
          </div>

          {/* Assigned Mentor */}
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

          {/* Program Resources */}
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
        <article className="binance-ticket-shell binance-ticket-shell-ready flex min-h-[144px] items-stretch">
          {/* LEFT FROSTED WHITE CARD */}
          <div className="binance-ticket-inner flex min-w-0 flex-1 flex-col justify-between rounded-[10px] px-4 py-3.5">
            <div className="min-w-0">
              <h2 className="truncate font-heading text-[15px] font-bold leading-snug text-foreground">
                {prog.title}
              </h2>
              <p className="mt-0.5 truncate text-left text-[11px] text-muted-foreground">
                {prog.applicationDeadline
                  ? `Apply before ${formatDateTimeShort(prog.applicationDeadline)}`
                  : `${prog.durationLabel} · Rolling review`}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-md bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground/80 dark:bg-white/[0.08]">
                  {prog.partner?.name || 'Partner'} · {prog.trackCount} {prog.trackCount === 1 ? 'track' : 'tracks'}
                </span>
                {prog.totalSeats > 0 && (
                  <span className="inline-flex items-center rounded-md bg-brand-orange/10 px-2 py-0.5 text-[11px] font-semibold text-brand-orange">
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
                      : 'bg-foreground/65 text-background dark:bg-white/75 dark:text-slate-950'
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

          {/* RIGHT STUB (120px) */}
          <div className="flex w-[120px] shrink-0 flex-col items-center justify-center px-2.5 text-center">
            <span className="font-heading text-[20px] font-extrabold leading-none tracking-tight text-foreground">
              {prog.voucherCoverageLabel?.match(/\d+%/)?.[0] || '100%'}
            </span>
            <span className="mt-1 line-clamp-1 text-[10px] font-bold uppercase tracking-wide text-foreground/80">
              Voucher
            </span>
            {prog.partner?.slug && (
              <Link
                href={`/mentoring/${prog.partner.slug}/${prog.slug}`}
                className="mt-2.5 inline-flex h-7 w-full max-w-[92px] items-center justify-center rounded-lg bg-brand-orange text-[11px] font-bold text-white shadow-sm transition hover:brightness-105"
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
