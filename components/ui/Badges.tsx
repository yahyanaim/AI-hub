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
    <span className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange', className)}>
      {label}
    </span>
  )
}

const pricingStyles: Record<Pricing, string> = {
  free: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
  'open-source': 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
  freemium: 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-300',
  paid: 'border-red-500/35 bg-red-500/15 text-red-700 dark:border-red-400/35 dark:bg-red-500/20 dark:text-red-300',
}

/** Editorial recommendation, enabled by the catalog's high-recommended tag. */
export function HighRecommendedBadge({ className }: { className?: string }) {
  return (
    <span className={cn('liquid-glass-badge inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border-red-500/35 bg-red-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-red-600 dark:border-red-400/35 dark:bg-red-500/20 dark:text-red-400', className)}>
      <FacetedGlyph kind="award" className="h-3 w-3 shrink-0" />
      High Recommended
    </span>
  )
}

export function PricingBadge({
  pricing,
  className,
}: {
  pricing: Pricing
  className?: string
}) {
  return (
    <span className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium', pricingStyles[pricing], className)}>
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
      className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-blue-500/35 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300', className)}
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
      className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-teal-500/35 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-medium text-teal-700 dark:border-teal-400/35 dark:bg-teal-500/20 dark:text-teal-300', className)}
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
        className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300', className)}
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
        className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-red-500/35 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-medium text-red-700 dark:border-red-400/35 dark:bg-red-500/20 dark:text-red-300', className)}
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
      className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-300', className)}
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
      className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-white/70 bg-white/55 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground dark:border-white/15 dark:bg-white/10', className)}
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
      className={cn('liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-red-500/40 bg-red-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:border-red-400/35 dark:bg-red-500/25 dark:text-red-300', className)}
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
    orange: 'border-orange-500/35 bg-orange-500/15 text-orange-700 dark:border-orange-400/35 dark:bg-orange-500/20 dark:text-orange-300',
    blue: 'border-blue-500/35 bg-blue-500/15 text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-300',
    purple: 'border-purple-500/35 bg-purple-500/15 text-purple-700 dark:border-purple-400/35 dark:bg-purple-500/20 dark:text-purple-300',
    green: 'border-green-500/35 bg-green-500/15 text-green-700 dark:border-green-400/35 dark:bg-green-500/20 dark:text-green-300',
    amber: 'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-300',
    red: 'border-red-500/35 bg-red-500/15 text-red-700 dark:border-red-400/35 dark:bg-red-500/20 dark:text-red-300',
    cyan: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-500/20 dark:text-cyan-300',
    pink: 'border-pink-500/35 bg-pink-500/15 text-pink-700 dark:border-pink-400/35 dark:bg-pink-500/20 dark:text-pink-300',
    emerald: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
    violet: 'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:border-violet-400/35 dark:bg-violet-500/20 dark:text-violet-300',
  }

  return (
    <span className={cn('liquid-glass-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium', color ? colorStyles[color] : 'border-white/70 bg-white/50 text-muted-foreground dark:border-white/15 dark:bg-white/10', className)}>
      #{children}
    </span>
  )
}
