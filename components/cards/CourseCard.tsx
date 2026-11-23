'use client'

import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge, RecodedBadge, DatacampBadge, isCourseraFreeWithRecoded, isDatacampFreeWithPlan } from '@/components/ui/Badges'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { useApp } from '@/lib/store'
import { cn, downloadRoadmapPlan } from '@/lib/utils'
import type { Course } from '@/types'

export function CourseCard({ course, className }: { course: Course; className?: string }) {
  const { getUser, openDetailModalForCourse, detailModalCourseId } = useApp()
  const submitter = getUser(course.submittedBy)
  const isSelected = detailModalCourseId === course.id

  return (
    <article
      className={cn(
        'liquid-glass-card group relative flex h-full flex-col rounded-2xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/40',
        isSelected && '!border-brand-orange/60 ring-2 ring-brand-orange/25',
        className
      )}
    >
      {/* Primary destination as a real link (crawlable href in SSR HTML).
          Plain click opens the detail modal; modifier/middle-click follows
          the link to the detail page. Interactive zones below sit above it
          (z-20) so profile/download/bookmark controls keep working. */}
      <Link
        href={`/courses/${course.category}/${course.slug}`}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return
          e.preventDefault()
          openDetailModalForCourse(course.id)
        }}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none"
        aria-label={`${course.name} - open details`}
      />
      <div className="relative mb-2.5 flex items-start gap-3">
        <Logo src={course.logoUrl} name={course.name} size={48} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-heading text-base font-bold text-foreground transition-colors group-hover:text-brand-orange">
              {course.name}
            </h3>
          </div>
          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
            {course.tagline}
          </p>
          <div className="mt-1 flex h-5 items-center gap-2.5 overflow-hidden whitespace-nowrap text-xs text-muted-foreground">
            <span className="flex shrink-0 items-center gap-1">
              <FacetedGlyph kind="clock" className="h-3.5 w-3.5" />
              {course.duration}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <FacetedGlyph kind="book" className="h-3.5 w-3.5" />
              {course.roadmap.length} steps
            </span>
            <span className={cn(
              'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider',
              course.difficulty === 'beginner' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
              course.difficulty === 'intermediate' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
              course.difficulty === 'advanced' && 'bg-red-500/10 text-red-600 dark:text-red-400',
            )}>
              {course.difficulty}
            </span>
          </div>
        </div>
      </div>

      <div className="mb-2.5 flex h-6 flex-nowrap items-center gap-1.5 overflow-hidden">
        <CategoryBadge kind="course" category={course.category} />
        <PricingBadge pricing={course.pricing} />
        {isCourseraFreeWithRecoded(course.url) && <RecodedBadge />}
        {isDatacampFreeWithPlan(course.url) && <DatacampBadge />}
        {(course as unknown as { tags?: string[] }).tags?.includes('high-recommended') && (
          <span className="liquid-glass-badge inline-flex shrink-0 items-center gap-1 rounded-full border-red-500/35 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
            <FacetedGlyph kind="award" className="h-3 w-3" />
            High Recommended
          </span>
        )}
      </div>

      <p className="mb-3 line-clamp-2 h-[2.5rem] text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
        {course.description}
      </p>

      <div className="relative z-20 mt-auto flex flex-nowrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {submitter && (
            <>
              <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={22} />
              <Link
                href={`/profile/${submitter.username}`}
                className="inline-flex min-h-[24px] items-center truncate text-xs text-muted-foreground transition-colors hover:text-foreground"
                onClick={(e) => e.stopPropagation()}
              >
                @{submitter.username}
              </Link>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); downloadRoadmapPlan(course) }}
            className="liquid-glass-btn-accent group/plan inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
          >
            Download Plan
            <FacetedGlyph kind="download" className="h-3 w-3 group-hover/plan:hidden" />
            <FacetedGlyph kind="download" onAccent className="hidden h-3 w-3 group-hover/plan:block" />
          </button>
          <div className="relative z-20">
            <BookmarkButton itemType="course" itemId={course.id} />
          </div>
        </div>
      </div>
    </article>
  )
}
