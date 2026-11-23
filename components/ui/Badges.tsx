import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import {
  PRICING_LABELS,
  type Pricing,
  type DevToolCategory,
  type ToolCategory,
  type EditToolCategory,
  type CourseCategory,
  type OfferCategory,
  TOOL_CATEGORY_LABELS,
  DEVTOOL_CATEGORY_LABELS,
  REPO_CATEGORY_LABELS,
  COURSE_CATEGORY_LABELS,
  OFFER_CATEGORY_LABELS,
} from '@/types'

export function CategoryBadge({
  kind,
  category,
  className,
}: {
  kind: 'tool' | 'devtool' | 'repo' | 'course' | 'offer'
  category: DevToolCategory | ToolCategory | EditToolCategory | CourseCategory | OfferCategory
  className?: string
}) {
  const label =
    kind === 'tool'
      ? TOOL_CATEGORY_LABELS[category as ToolCategory]
      : kind === 'devtool'
        ? DEVTOOL_CATEGORY_LABELS[category as DevToolCategory]
        : kind === 'course'
          ? COURSE_CATEGORY_LABELS[category as CourseCategory]
          : kind === 'offer'
            ? OFFER_CATEGORY_LABELS[category as OfferCategory]
            : REPO_CATEGORY_LABELS[category as EditToolCategory]
  return (
    <span className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-brand-orange/14 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:text-brand-orange', className)}>
      {label}
    </span>
  )
}

const pricingStyles: Record<Pricing, string> = {
  free: 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-400',
  'open-source': 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-400',
  freemium: 'bg-amber-500/14 text-amber-700 dark:text-amber-400',
  paid: 'bg-red-500/14 text-red-700 dark:text-red-400',
}

export function PricingBadge({
  pricing,
  className,
}: {
  pricing: Pricing
  className?: string
}) {
  return (
    <span className={cn('liquid-glass-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium', pricingStyles[pricing], className)}>
      {PRICING_LABELS[pricing]}
    </span>
  )
}

/** True for Coursera-hosted courses, which learners can take free via ReCoded. */
export function isCourseraFreeWithRecoded(url: string): boolean {
  return url.includes('coursera.org')
}

/** Badge shown on Coursera courses: free access via the ReCoded program. */
export function RecodedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-blue-500/14 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400', className)}
      title="Free with ReCoded"
    >
      <FacetedGlyph kind="graduation" className="h-3 w-3" />
      Free with ReCoded
    </span>
  )
}

/** True for DataCamp skill and career tracks, which include free-tier access. */
export function isDatacampFreeWithPlan(url: string): boolean {
  return (
    url.includes('datacamp.com/learn/skill-tracks/') ||
    url.includes('datacamp.com/learn/career-tracks/')
  )
}

/** Badge shown on DataCamp skill tracks: free tier available in DataCamp. */
export function DatacampBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-teal-500/14 px-2.5 py-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-400', className)}
      title="Free with DataCamp"
    >
      <FacetedGlyph kind="graduation" className="h-3 w-3" />
      Free with DataCamp
    </span>
  )
}

/** Days before the deadline at which an offer counts as ending soon. */
export const OFFER_ENDING_SOON_DAYS = 7

export type OfferUrgency = 'ended' | 'ending-soon' | null

/** Parse an endsAt value to ms; date-only (YYYY-MM-DD) means end of that day. */
export function parseOfferEnd(endsAt: string | undefined): number | null {
  if (!endsAt) return null
  const end = new Date(/^\d{4}-\d{2}-\d{2}$/.test(endsAt.trim()) ? `${endsAt.trim()}T23:59:59` : endsAt).getTime()
  return Number.isNaN(end) ? null : end
}

/** Classify an offer deadline against now (invalid/missing dates → null). */
export function getOfferUrgency(endsAt: string | undefined, now: number = Date.now()): OfferUrgency {
  const end = parseOfferEnd(endsAt)
  if (end === null) return null
  if (end < now) return 'ended'
  if (end - now <= OFFER_ENDING_SOON_DAYS * 86400000) return 'ending-soon'
  return null
}

/** Red "Ended" / amber countdown / emerald "Ongoing" badge for offers.
 *  Dateless (perpetual) offers always show Ongoing, so every offer gets
 *  exactly one status badge automatically. */
export function OfferUrgencyBadge({
  endsAt,
  now,
  className,
}: {
  endsAt?: string
  now?: number
  className?: string
}) {
  if (!endsAt) {
    return (
      <span
        className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-emerald-500/14 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400', className)}
        title="This offer is ongoing"
      >
        <FacetedGlyph kind="infinity" className="h-3 w-3" />
        Ongoing
      </span>
    )
  }
  const urgency = getOfferUrgency(endsAt, now)
  const end = parseOfferEnd(endsAt)
  if (!urgency || end === null) return null
  if (urgency === 'ended') {
    return (
      <span
        className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-red-500/14 px-2.5 py-0.5 text-[11px] font-medium text-red-700 dark:text-red-400', className)}
        title="This offer has ended"
      >
        <FacetedGlyph kind="calendar" className="h-3 w-3" />
        Ended
      </span>
    )
  }
  const current = now ?? Date.now()
  const atMidnight = (t: number) => {
    const d = new Date(t)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  }
  const calendarDays = Math.round((atMidnight(end) - atMidnight(current)) / 86400000)
  const label = calendarDays <= 0 ? 'Ends today' : calendarDays === 1 ? 'Ends tomorrow' : `Ends in ${calendarDays} days`
  return (
    <span
      className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-amber-500/14 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400', className)}
      title={label}
    >
      <FacetedGlyph kind="clock" className="h-3 w-3" />
      {label}
    </span>
  )
}

/** An offer is HOT when it's featured and ending within the urgency window. */
export function isHotOffer(offer: { featured?: boolean; endsAt?: string }, now: number = Date.now()): boolean {
  return !!offer.featured && getOfferUrgency(offer.endsAt, now) === 'ending-soon'
}

/** Plain date badge: shows the offer's end date itself (e.g. "Until Nov 30").
 *  Unlike the urgency badge it never depends on how close the date is. */
export function OfferDateBadge({ endsAt, className }: { endsAt?: string; className?: string }) {
  const end = parseOfferEnd(endsAt)
  if (end === null) return null
  const d = new Date(end)
  const label = `Until ${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`
  return (
    <span
      className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-white/55 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground dark:bg-white/10', className)}
      title={`Offer valid until ${d.toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}`}
    >
      <FacetedGlyph kind="calendar" className="h-3 w-3" />
      {label}
    </span>
  )
}

/** Fiery HOT badge for featured time-limited offers. */
export function HotBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn('liquid-glass-badge inline-flex items-center gap-1 rounded-full bg-red-500/18 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400', className)}
      title="Hot offer - ending soon"
    >
      <FacetedGlyph kind="flame" className="h-3 w-3" />
      Hot
    </span>
  )
}

export function Tag({
  children,
  className,
  color,
}: {
  children: React.ReactNode
  className?: string
  color?: 'orange' | 'blue' | 'purple' | 'green' | 'amber' | 'red' | 'cyan' | 'pink' | 'emerald' | 'violet'
}) {
  const colorStyles: Record<string, string> = {
    orange: 'bg-orange-500/14 text-orange-700 dark:text-orange-400',
    blue: 'bg-blue-500/14 text-blue-700 dark:text-blue-400',
    purple: 'bg-purple-500/14 text-purple-700 dark:text-purple-400',
    green: 'bg-green-500/14 text-green-700 dark:text-green-400',
    amber: 'bg-amber-500/14 text-amber-700 dark:text-amber-400',
    red: 'bg-red-500/14 text-red-700 dark:text-red-400',
    cyan: 'bg-cyan-500/14 text-cyan-700 dark:text-cyan-400',
    pink: 'bg-pink-500/14 text-pink-700 dark:text-pink-400',
    emerald: 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-400',
    violet: 'bg-violet-500/14 text-violet-700 dark:text-violet-400',
  }

  return (
    <span className={cn('liquid-glass-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium', color ? colorStyles[color] : 'bg-white/50 text-muted-foreground dark:bg-white/10', className)}>
      #{children}
    </span>
  )
}
