'use client'

import { useEffect, useId, useRef, useCallback } from 'react'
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

export function CourseDetailModal() {
  const { detailModalCourseId, closeDetailModalForCourse, courses, getUser } = useApp()
  const course = courses.find((c) => c.id === detailModalCourseId) ?? null
  const dialogRef = useRef<HTMLDialogElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const lastCourseRef = useRef<Course | null>(null)
  const titleId = useId()

  if (course) {
    lastCourseRef.current = course
  }
  const renderedCourse = course ?? lastCourseRef.current

  // Scroll drawer content back to top when switching between courses while panel stays open
  useEffect(() => {
    if (detailModalCourseId && bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [detailModalCourseId])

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

  // Sync non-modal <dialog popover="manual"> open/close state with app state
  // (page stays 100% interactive with no blocking backdrop)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (detailModalCourseId && course) {
      dialog.removeAttribute('data-closing')
      if (!isPanelOpen(dialog)) {
        if (supportsPopoverApi()) {
          dialog.showPopover()
        } else {
          dialog.show()
        }
      }
    } else if (isPanelOpen(dialog)) {
      void requestAnimatedClose(dialog)
    }
  }, [detailModalCourseId, course, requestAnimatedClose])

  // Sync close events & Esc shortcut for non-modal popover="manual" panel
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const onToggle = (e: Event) => {
      const te = e as ToggleEvent
      if (te.newState === 'closed') {
        dialog.removeAttribute('data-closing')
        closeDetailModalForCourse()
      }
    }

    const onClose = () => {
      dialog.returnValue = ''
      dialog.removeAttribute('data-closing')
      closeDetailModalForCourse()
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
  }, [closeDetailModalForCourse, requestAnimatedClose])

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
      className="course-side-drawer overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-foreground shadow-2xl dark:border-white/10 dark:bg-[#13161E]"
    >
      {renderedCourse && (
        <>
          {/* Header (mirrors Admin Dashboard floating right-side drawer header) */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/10">
            <div className="flex min-w-0 items-start gap-3">
              <Logo src={renderedCourse.logoUrl} name={renderedCourse.name} size={46} />
              <div className="min-w-0 flex-1">
                <h2
                  id={titleId}
                  className="font-heading text-base font-semibold leading-snug text-slate-900 dark:text-white"
                >
                  {renderedCourse.name}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {renderedCourse.tagline}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {renderedCourse.url && (
                    <a
                      href={renderedCourse.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-orange hover:underline"
                    >
                      Visit course <FacetedGlyph kind="external" className="h-3 w-3" />
                    </a>
                  )}
                  <Link
                    href={`/courses/${renderedCourse.category}/${renderedCourse.slug}`}
                    onClick={handleCloseClick}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500 transition-colors hover:text-brand-orange dark:text-slate-400"
                  >
                    View full page
                    <FacetedGlyph kind="external" className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseClick}
              autoFocus
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
              aria-label="Close course details"
            >
              <FacetedGlyph kind="close" className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div ref={bodyScrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {/* Metadata summary card (Admin Drawer card surface language) */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
              <div className="flex flex-wrap items-center gap-1.5">
                <CategoryBadge kind="course" category={renderedCourse.category} />
                <PricingBadge pricing={renderedCourse.pricing} />
                {isCourseraFreeWithRecoded(renderedCourse.url) && <RecodedBadge />}
                {isDatacampFreeWithPlan(renderedCourse.url) && <DatacampBadge />}
                <span
                  className={cn(
                    'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium capitalize',
                    renderedCourse.difficulty === 'beginner' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                    renderedCourse.difficulty === 'intermediate' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                    renderedCourse.difficulty === 'advanced' && 'bg-red-500/10 text-red-600 dark:text-red-400'
                  )}
                >
                  {renderedCourse.difficulty}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <FacetedGlyph kind="clock" className="h-3 w-3" />
                  {renderedCourse.duration}
                </span>
              </div>

              {(() => {
                const submitter = getUser(renderedCourse.submittedBy)
                return (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                    {submitter ? (
                      <div className="flex items-center gap-1.5">
                        <Avatar name={submitter.displayName} src={submitter.avatarUrl} size={18} />
                        <span>by</span>
                        <Link
                          href={`/profile/${submitter.username}`}
                          onClick={handleCloseClick}
                          className="font-medium text-slate-900 hover:text-brand-orange dark:text-white"
                        >
                          @{submitter.username}
                        </Link>
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <FacetedGlyph kind="flame" className="h-3.5 w-3.5 text-brand-orange" />
                        {formatNumber(renderedCourse.upvotes)} upvotes
                      </span>
                      <span>{renderedCourse.roadmap.length} steps</span>
                    </div>
                  </div>
                )
              })()}
            </div>

            {/* Course Description */}
            <p className="text-left text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {renderedCourse.description}
            </p>

            {/* Detailed Study Roadmap Timeline */}
            <div>
              <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                Roadmap ({renderedCourse.roadmap.length} steps)
              </h3>
              <div className="relative">
                <div className="absolute left-[9px] top-2 h-[calc(100%-1rem)] w-0.5 bg-slate-200 dark:bg-white/10" />
                {renderedCourse.roadmap.map((step, i) => {
                  const isLast = i === renderedCourse.roadmap.length - 1
                  const isCapstone = step.title === 'Capstone Project'
                  return (
                    <div key={i} className="relative flex gap-3.5 pb-4 last:pb-0">
                      <div className="relative z-10 flex shrink-0 flex-col items-center">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-brand-orange bg-white text-[9px] font-bold text-brand-orange dark:bg-[#13161E]">
                          {i + 1}
                        </span>
                        {!isLast && <div className="mt-1 h-full w-0.5 bg-slate-200 dark:bg-white/10" />}
                      </div>
                      <div className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 dark:border-white/10 dark:bg-white/[0.02]">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-semibold text-slate-900 dark:text-white">{step.title}</h4>
                          <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {step.duration}
                          </span>
                        </div>
                        {!isCapstone && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {step.topics.map((topic) => (
                              <Tag key={topic} color={topicColor(topic)}>{topic}</Tag>
                            ))}
                          </div>
                        )}
                        {step.description && (
                          <p
                            className={cn(
                              'text-left leading-relaxed',
                              isCapstone
                                ? 'mt-2 text-xs text-slate-700 dark:text-slate-200'
                                : 'mt-1.5 text-[11px] text-slate-500 dark:text-slate-400'
                            )}
                          >
                            {step.description}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/70 px-5 py-3.5 dark:border-white/10 dark:bg-white/[0.02]">
            <div className="flex items-center gap-2">
              <UpvoteButton itemType="course" itemId={renderedCourse.id} count={renderedCourse.upvotes} variant="detail" />
              <BookmarkButton itemType="course" itemId={renderedCourse.id} variant="detail" />
            </div>
            <button
              type="button"
              onClick={() => downloadRoadmapPlan(renderedCourse)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-orange px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              Download Plan
              <FacetedGlyph onAccent kind="download" className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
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
