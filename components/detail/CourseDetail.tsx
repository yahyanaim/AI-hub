'use client'

import { useEffect, useId, useRef, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import Link from 'next/link'
import { useApp } from '@/lib/store'
import { Logo } from '@/components/ui/Logo'
import { Avatar } from '@/components/ui/Avatar'
import { CategoryBadge, PricingBadge, Tag, RecodedBadge, DatacampBadge, isCourseraFreeWithRecoded, isDatacampFreeWithPlan } from '@/components/ui/Badges'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { cn, formatNumber, downloadRoadmapPlan } from '@/lib/utils'
import type { Course } from '@/types'

const TOPIC_COLORS = ['orange', 'blue', 'purple', 'green', 'amber', 'cyan', 'pink', 'violet'] as const

function topicColor(topic: string) {
  let hash = 0
  for (let i = 0; i < topic.length; i++) hash = topic.charCodeAt(i) + ((hash << 5) - hash)
  return TOPIC_COLORS[Math.abs(hash) % TOPIC_COLORS.length]
}

let cachedSupportsDisplayTransition: boolean | undefined
function canTransitionDisplay(): boolean {
  if (cachedSupportsDisplayTransition !== undefined) return cachedSupportsDisplayTransition
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  getComputedStyle(probe).display
  probe.style.display = 'none'
  cachedSupportsDisplayTransition = getComputedStyle(probe).display === 'block'
  probe.remove()
  return cachedSupportsDisplayTransition
}

function supportsTopLayerExit(): boolean {
  return typeof window !== 'undefined' && Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay()
}

function supportsPopoverApi(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover')
}

function isPanelOpen(dialog: HTMLDialogElement): boolean {
  if (supportsPopoverApi()) {
    try {
      return dialog.matches(':popover-open')
    } catch {
      return dialog.open
    }
  }
  return dialog.open
}

export function CourseDetailPanel({
  course,
  titleId,
  onClose,
}: {
  course: Course
  titleId?: string
  onClose: () => void
}) {
  const { getUser } = useApp()
  const bodyScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [course.id])

  const submitter = getUser(course.submittedBy)

  return (
    <div className="liquid-glass-sidebar flex h-full min-h-0 flex-col overflow-hidden rounded-3xl text-foreground">
      {/* Apple Liquid Glass Inspector Header */}
      <div className="relative border-b border-white/60 bg-gradient-to-b from-white/50 to-transparent px-5 pb-4 pt-5 dark:border-white/10 dark:from-white/[0.04]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="liquid-glass-chip shrink-0 rounded-2xl p-1.5">
              <Logo src={course.logoUrl} name={course.name} size={44} />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <h2
                id={titleId}
                className="font-heading text-[17px] font-bold leading-snug tracking-tight text-foreground"
              >
                {course.name}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {course.tagline}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="liquid-glass-control inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            aria-label="Close course details"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>

        {/* Primary 2-button Glass Action Bar */}
        <div className="mt-4 flex items-center gap-2">
          {course.url && (
            <a
              href={course.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary flex-1 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Start course
              <FacetedGlyph onAccent kind="external" className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => downloadRoadmapPlan(course)}
            className="btn-secondary shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <FacetedGlyph kind="download" className="h-3.5 w-3.5 text-brand-orange" />
            PDF Plan
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div ref={bodyScrollRef} className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
        {/* 3-Tile Apple Glass Stat Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Level
            </div>
            <div
              className={cn(
                'mt-0.5 text-xs font-bold capitalize',
                course.difficulty === 'beginner' && 'text-emerald-600 dark:text-emerald-400',
                course.difficulty === 'intermediate' && 'text-amber-600 dark:text-amber-400',
                course.difficulty === 'advanced' && 'text-red-600 dark:text-red-400'
              )}
            >
              {course.difficulty}
            </div>
          </div>

          <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Duration
            </div>
            <div className="mt-0.5 truncate text-xs font-bold text-foreground">
              {course.duration}
            </div>
          </div>

          <div className="liquid-glass-chip rounded-2xl px-3 py-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Roadmap
            </div>
            <div className="mt-0.5 text-xs font-bold text-foreground">
              {course.roadmap.length} steps
            </div>
          </div>
        </div>

        {/* Badges + Curator row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge kind="course" category={course.category} />
            <PricingBadge pricing={course.pricing} />
            {isCourseraFreeWithRecoded(course.url) && <RecodedBadge />}
            {isDatacampFreeWithPlan(course.url) && <DatacampBadge />}
          </div>
          {submitter && (
            <Link
              href={`/profile/${submitter.username}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-brand-orange"
            >
              <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={18} />
              <span className="font-medium text-foreground">@{submitter.username}</span>
            </Link>
          )}
        </div>

        {/* Description */}
        <p className="text-left text-sm leading-relaxed text-foreground/85">
          {course.description}
        </p>

        {/* Glass Study Roadmap Timeline */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
              Study Roadmap
            </h3>
            <span className="text-[11px] font-medium text-muted-foreground">
              {formatNumber(course.upvotes)} upvotes
            </span>
          </div>

          <div className="space-y-2.5">
            {course.roadmap.map((step, i) => {
              const isCapstone = step.title === 'Capstone Project'
              return (
                <div
                  key={i}
                  className="rounded-2xl border border-white/75 bg-white/50 p-3.5 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition-colors hover:border-brand-orange/35 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-orange/15 text-[10px] font-bold text-brand-orange">
                        {i + 1}
                      </span>
                      <h4 className="text-xs font-bold leading-snug text-foreground">
                        {step.title}
                      </h4>
                    </div>
                    <span className="shrink-0 rounded-full bg-muted/80 px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground dark:bg-white/[0.06]">
                      {step.duration}
                    </span>
                  </div>

                  {!isCapstone && (
                    <div className="mt-2 flex flex-wrap gap-1 pl-7">
                      {step.topics.map((topic) => (
                        <Tag key={topic} color={topicColor(topic)}>{topic}</Tag>
                      ))}
                    </div>
                  )}

                  {step.description && (
                    <p
                      className={cn(
                        'pl-7 text-left leading-relaxed',
                        isCapstone
                          ? 'mt-2 text-xs text-foreground/85'
                          : 'mt-1.5 text-[11px] text-muted-foreground'
                      )}
                    >
                      {step.description}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Frosted Bottom Action Bar */}
      <div className="flex items-center justify-between gap-3 border-t border-white/60 bg-white/45 px-5 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2">
          <UpvoteButton itemType="course" itemId={course.id} count={course.upvotes} variant="detail" />
          <BookmarkButton itemType="course" itemId={course.id} variant="detail" />
        </div>
        <Link
          href={`/courses/${course.category}/${course.slug}`}
          onClick={onClose}
          className="liquid-glass-chip inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
        >
          Full page
          <FacetedGlyph kind="external" className="h-3 w-3" />
        </Link>
      </div>
    </div>
  )
}

export function CourseDetailModal() {
  const { detailModalCourseId, closeDetailModalForCourse, courses } = useApp()
  const pathname = usePathname()
  const course = courses.find((c) => c.id === detailModalCourseId) ?? null
  const dialogRef = useRef<HTMLDialogElement>(null)
  const lastCourseRef = useRef<Course | null>(null)
  const prevPathnameRef = useRef<string | null>(pathname)
  const titleId = useId()

  // Always close the course modal/panel whenever the user navigates to another route.
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname
      if (detailModalCourseId) {
        closeDetailModalForCourse()
      }
    }
  }, [pathname, detailModalCourseId, closeDetailModalForCourse])

  if (course) {
    lastCourseRef.current = course
  }
  const renderedCourse = course ?? lastCourseRef.current

  const requestAnimatedClose = useCallback(async (dialog: HTMLDialogElement) => {
    if (!isPanelOpen(dialog)) return
    if (!supportsTopLayerExit()) {
      dialog.setAttribute('data-closing', '')
      const animations = dialog.getAnimations({ subtree: true })
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 350)),
        ])
      }
      if (!dialog.hasAttribute('data-closing')) return
      dialog.removeAttribute('data-closing')
    }
    if (!isPanelOpen(dialog)) return
    if (supportsPopoverApi()) {
      dialog.hidePopover()
    } else {
      dialog.close()
    }
  }, [])

  // On /courses desktop (lg+), CoursesView renders the inline push-split panel
  // directly beside the grid. Only open this floating fallback drawer on mobile/tablet
  // (< 1024px) or when opening a course from another route (e.g., /search).
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const isDesktopCoursesPush =
      typeof window !== 'undefined' &&
      Boolean(pathname?.startsWith('/courses')) &&
      window.matchMedia('(min-width: 1024px)').matches

    if (detailModalCourseId && course && !isDesktopCoursesPush) {
      dialog.removeAttribute('data-closing')
      if (!isPanelOpen(dialog)) {
        if (supportsPopoverApi()) {
          dialog.showPopover()
        } else {
          dialog.show()
        }
      }
      const prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = prevOverflow
      }
    } else if (isPanelOpen(dialog)) {
      void requestAnimatedClose(dialog)
    }
  }, [detailModalCourseId, course, pathname, requestAnimatedClose])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const onToggle = (e: Event) => {
      const te = e as ToggleEvent
      if (te.newState === 'closed') {
        dialog.removeAttribute('data-closing')
        const isDesktopCoursesPush =
          typeof window !== 'undefined' &&
          Boolean(pathname?.startsWith('/courses')) &&
          window.matchMedia('(min-width: 1024px)').matches
        if (!isDesktopCoursesPush) closeDetailModalForCourse()
      }
    }

    const onClose = () => {
      dialog.returnValue = ''
      dialog.removeAttribute('data-closing')
      const isDesktopCoursesPush =
        typeof window !== 'undefined' &&
        Boolean(pathname?.startsWith('/courses')) &&
        window.matchMedia('(min-width: 1024px)').matches
      if (!isDesktopCoursesPush) closeDetailModalForCourse()
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPanelOpen(dialog)) {
        void requestAnimatedClose(dialog)
      }
    }

    dialog.addEventListener('toggle', onToggle)
    dialog.addEventListener('close', onClose)
    window.addEventListener('keydown', onKeyDown)

    return () => {
      dialog.removeEventListener('toggle', onToggle)
      dialog.removeEventListener('close', onClose)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [closeDetailModalForCourse, pathname, requestAnimatedClose])

  const handleCloseClick = () => {
    const dialog = dialogRef.current
    if (dialog && isPanelOpen(dialog)) {
      void requestAnimatedClose(dialog)
    } else {
      closeDetailModalForCourse()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ popover: 'manual' } as Record<string, string>)}
      className="course-side-drawer overflow-hidden rounded-2xl border-0 bg-transparent p-0 text-foreground shadow-2xl"
    >
      {renderedCourse && (
        <CourseDetailPanel course={renderedCourse} titleId={titleId} onClose={handleCloseClick} />
      )}
    </dialog>
  )
}

export function CourseDetail({ slug, initial }: { slug: string; initial?: Course }) {
  const { courses, getUser } = useApp()
  const course = courses.find((c) => c.slug === slug) ?? initial

  if (!course) return null

  const submitter = getUser(course.submittedBy)

  return (
    <div className="container-page py-8">
      <div className="rounded-xl border border-border bg-muted p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <Logo src={course.logoUrl} name={course.name} size={80} />
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-3xl font-bold tracking-tight">
              {course.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {course.tagline}
            </p>
            <p className="mt-2 w-full text-base leading-relaxed text-muted-foreground">
              {course.description}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CategoryBadge kind="course" category={course.category} />
              <PricingBadge pricing={course.pricing} />
              {isCourseraFreeWithRecoded(course.url) && <RecodedBadge />}
              {isDatacampFreeWithPlan(course.url) && <DatacampBadge />}
              <span className={cn(
                'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium',
                course.difficulty === 'beginner' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                course.difficulty === 'intermediate' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                course.difficulty === 'advanced' && 'bg-red-500/10 text-red-600 dark:text-red-400',
              )}>
                {course.difficulty}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <FacetedGlyph kind="clock" className="h-3 w-3" />
                {course.duration}
              </span>
            </div>
            {submitter && (
              <Link
                href={`/profile/${submitter.username}`}
                className="mt-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-muted-foreground"
              >
                <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={24} />
                Submitted by @{submitter.username}
              </Link>
            )}
          </div>
        </div>

        <div className="mt-8">
          <h2 className="mb-4 flex items-center gap-2 font-heading text-xl font-bold">
            <FacetedGlyph kind="book" className="h-5 w-5 text-brand-orange" />
            Roadmap ({course.roadmap.length} steps)
          </h2>
          <div className="relative">
            <div className="absolute left-[11px] top-2 h-[calc(100%-1.5rem)] w-0.5 bg-border" />
            {course.roadmap.map((step, i) => {
              const isLast = i === course.roadmap.length - 1
              const isCapstone = step.title === 'Capstone Project'
              return (
                <div key={i} className="relative flex gap-4 pb-6 last:pb-0">
                  <div className="relative z-10 flex shrink-0 flex-col items-center">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-brand-orange bg-card text-xs font-bold text-brand-orange">
                      {i + 1}
                    </span>
                    {!isLast && <div className="mt-1 h-full w-0.5 bg-border" />}
                  </div>
                  <div className="min-w-0 flex-1 rounded-lg border border-border bg-card p-4">
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-foreground">{step.title}</h3>
                      <span className="text-xs text-muted-foreground">{step.duration}</span>
                    </div>
                    {!isCapstone && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {step.topics.map((topic) => (
                          <Tag key={topic} color={topicColor(topic)}>{topic}</Tag>
                        ))}
                      </div>
                    )}
                    {step.description && (
                      <p className={cn("leading-relaxed", isCapstone ? "mt-3 text-sm text-foreground/90" : "mt-2 text-xs text-muted-foreground/80")}>
                        {step.description}
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-4">
          <UpvoteButton itemType="course" itemId={course.id} count={course.upvotes} variant="detail" />
          <BookmarkButton itemType="course" itemId={course.id} variant="detail" />
          <button
            onClick={() => downloadRoadmapPlan(course)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-orange px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-600 md:px-4 md:py-2 md:text-sm"
          >
            Download Plan
            <FacetedGlyph onAccent kind="download" className="h-3.5 w-3.5 md:h-4 md:w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
