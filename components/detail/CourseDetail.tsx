'use client'

import { useEffect, useId, useRef, useCallback, useState } from 'react'
import Image from 'next/image'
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
import { COURSE_CATEGORY_LABELS, PRICING_LABELS, type Course } from '@/types'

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
            className="liquid-glass-btn-accent group/pdf inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold active:scale-[0.98]"
          >
            <FacetedGlyph kind="download" className="h-3.5 w-3.5 group-hover/pdf:hidden" />
            <FacetedGlyph kind="download" onAccent className="hidden h-3.5 w-3.5 group-hover/pdf:block" />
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

                  {(() => {
                    const stepDesc =
                      step.description?.trim() ||
                      (step.topics.length > 0
                        ? `Build practical fluency across ${step.topics.slice(0, 4).join(', ')}.`
                        : `Work through key concepts and hands-on exercises for ${step.title}.`)
                    return (
                      <p
                        className={cn(
                          'mt-1.5 pl-7 text-left leading-relaxed',
                          isCapstone
                            ? 'text-xs text-foreground/85'
                            : 'text-[11.5px] text-muted-foreground'
                        )}
                      >
                        {stepDesc}
                      </p>
                    )
                  })()}

                  {!isCapstone && step.topics.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1 pl-7">
                      {step.topics.map((topic) => (
                        <Tag key={topic} color={topicColor(topic)}>{topic}</Tag>
                      ))}
                    </div>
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

const COURSE_OVERFLOW_ART: Record<string, { light: string; dark: string; alt: string }> = {
  datacamp: {
    light: '/illustrations/overflow/iso-48-network-light.svg',
    dark: '/illustrations/overflow/iso-48-network-dark.svg',
    alt: 'Data & SQL course isometric illustration',
  },
  'ai-engineering': {
    light: '/illustrations/overflow/iso-48-bolt-light.svg',
    dark: '/illustrations/overflow/iso-48-bolt-dark.svg',
    alt: 'AI engineering course isometric illustration',
  },
  'prompt-engineering': {
    light: '/illustrations/overflow/iso-48-chat-light.svg',
    dark: '/illustrations/overflow/iso-48-chat-dark.svg',
    alt: 'Prompt engineering course isometric illustration',
  },
  'high-recommended': {
    light: '/illustrations/overflow/iso-48-star-light.svg',
    dark: '/illustrations/overflow/iso-48-star-dark.svg',
    alt: 'Recommended course isometric illustration',
  },
  fullstack: {
    light: '/illustrations/overflow/iso-48-code-light.svg',
    dark: '/illustrations/overflow/iso-48-code-dark.svg',
    alt: 'Full-stack course isometric illustration',
  },
  backend: {
    light: '/illustrations/overflow/iso-48-code-light.svg',
    dark: '/illustrations/overflow/iso-48-code-dark.svg',
    alt: 'Backend course isometric illustration',
  },
  frontend: {
    light: '/illustrations/overflow/iso-48-code-light.svg',
    dark: '/illustrations/overflow/iso-48-code-dark.svg',
    alt: 'Frontend course isometric illustration',
  },
}

const DEFAULT_COURSE_ART = {
  light: '/illustrations/overflow/iso-240-cards-light.svg',
  dark: '/illustrations/overflow/iso-240-cards-dark.svg',
  alt: 'Course roadmap isometric illustration',
}

export function CourseDetail({ slug, initial }: { slug: string; initial?: Course }) {
  const { courses, getUser } = useApp()
  const course = courses.find((c) => c.slug === slug) ?? initial

  const [openSteps, setOpenSteps] = useState<Set<number>>(() => new Set([0]))
  const [activeTab, setActiveTab] = useState<'about' | 'roadmap' | 'details'>('about')

  if (!course) return null

  const submitter = getUser(course.submittedBy)
  const categoryLabel = COURSE_CATEGORY_LABELS[course.category] ?? course.category
  const pricingLabel = PRICING_LABELS[course.pricing] ?? course.pricing
  const allExpanded = course.roadmap.length > 0 && openSteps.size === course.roadmap.length
  const art = COURSE_OVERFLOW_ART[course.category] ?? DEFAULT_COURSE_ART
  const isRecoded = isCourseraFreeWithRecoded(course.url)
  const isDatacamp = isDatacampFreeWithPlan(course.url)

  // Collect unique topic pills for the "Skills & topics" block
  const allTopics = Array.from(
    new Set([
      ...(course.tags ?? []),
      ...course.roadmap.flatMap((s) => (s.title === 'Capstone Project' ? [] : s.topics ?? [])),
    ])
  ).slice(0, 16)

  const toggleStep = (idx: number) => {
    setOpenSteps((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const toggleAllSteps = () => {
    if (allExpanded) {
      setOpenSteps(new Set())
    } else {
      setOpenSteps(new Set(course.roadmap.map((_, i) => i)))
    }
  }

  const scrollToSection = (id: 'about' | 'roadmap' | 'details') => {
    setActiveTab(id)
    const el = document.getElementById(`course-${id}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="pb-16">
      {/* Coursera-style full-width translucent Hero Band (seamless under Liquid Glass navbar) */}
      <section className="border-b border-border/60 bg-gradient-to-b from-transparent via-white/25 to-white/45 dark:from-transparent dark:via-slate-900/20 dark:to-slate-900/40">
        <div className="container-page pb-16 pt-6 md:pb-20 md:pt-8">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Link href="/courses" className="transition-colors hover:text-foreground">
              Courses
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href={`/courses/${course.category}`}
              className="transition-colors hover:text-foreground"
            >
              {categoryLabel}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-foreground">{course.name}</span>
          </nav>

          <div className="flex items-center justify-between gap-8">
            <div className="min-w-0 max-w-3xl flex-1">
              {/* Provider logo + Liquid Glass badges row */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="liquid-glass-chip shrink-0 rounded-2xl p-2">
                  <Logo src={course.logoUrl} name={course.name} size={48} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge kind="course" category={course.category} />
                  <PricingBadge pricing={course.pricing} />
                  {isRecoded && <RecodedBadge />}
                  {isDatacamp && <DatacampBadge />}
                  <span
                    className={cn(
                      'liquid-glass-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize',
                      course.difficulty === 'beginner' &&
                        'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300',
                      course.difficulty === 'intermediate' &&
                        'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-300',
                      course.difficulty === 'advanced' &&
                        'border-red-500/35 bg-red-500/15 text-red-700 dark:border-red-400/35 dark:bg-red-500/20 dark:text-red-300'
                    )}
                  >
                    {course.difficulty}
                  </span>
                </div>
              </div>

              {/* Title & Tagline */}
              <h1 className="font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                {course.name}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">
                {course.tagline}
              </p>

              {/* Primary CTA row */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                {course.url && (
                  <a
                    href={course.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary rounded-full px-6 py-3"
                  >
                    Start course
                    <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => downloadRoadmapPlan(course)}
                  className="liquid-glass-btn-accent group/pdf inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold active:scale-[0.98]"
                >
                  <FacetedGlyph kind="download" className="h-4 w-4 group-hover/pdf:hidden" />
                  <FacetedGlyph kind="download" onAccent className="hidden h-4 w-4 group-hover/pdf:block" />
                  PDF Plan
                </button>
                <UpvoteButton
                  itemType="course"
                  itemId={course.id}
                  count={course.upvotes}
                  variant="detail"
                />
                <BookmarkButton
                  itemType="course"
                  itemId={course.id}
                  variant="detail"
                />
              </div>

              {/* Submitter */}
              {submitter && (
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  <Link
                    href={`/profile/${submitter.username}`}
                    className="inline-flex items-center gap-2 transition-colors hover:text-foreground"
                  >
                    <Avatar
                      name={submitter.displayName}
                      src={submitter.avatarUrl}
                      size={22}
                    />
                    <span>
                      Curated by <strong className="font-medium text-foreground">@{submitter.username}</strong>
                    </span>
                  </Link>
                </div>
              )}
            </div>

            {/* Coursera-style hero right isometric visual (Overflow Design) */}
            <div
              aria-hidden="true"
              className="relative hidden shrink-0 items-center justify-center md:flex"
            >
              <div className="pointer-events-none absolute inset-0 rounded-full bg-brand-orange/15 blur-3xl dark:bg-brand-orange/20" />
              <Image
                src={art.light}
                alt=""
                width={196}
                height={196}
                priority
                className="relative h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(15,23,42,0.12)] dark:hidden lg:h-48 lg:w-48"
              />
              <Image
                src={art.dark}
                alt=""
                width={196}
                height={196}
                priority
                className="relative hidden h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.45)] dark:block lg:h-48 lg:w-48"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Coursera-style Floating Liquid Glass Key-Facts Card overlapping hero bottom */}
      <div className="container-page relative z-10 -mt-10">
        <div className="liquid-glass-sidebar rounded-2xl px-2 py-5">
          <div className="grid grid-cols-2 gap-y-5 sm:flex sm:items-center sm:gap-y-0">
            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {course.roadmap.length} {course.roadmap.length === 1 ? 'module' : 'modules'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Structured study roadmap
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold capitalize text-foreground">
                {course.difficulty}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Difficulty level
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {course.duration}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Estimated duration
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {pricingLabel}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {isRecoded
                  ? 'Free via ReCoded'
                  : isDatacamp
                    ? 'Free tier on DataCamp'
                    : 'Access & pricing'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Liquid Glass Section Tabs */}
      <div className="sticky top-[4.75rem] z-20 mt-6">
        <div className="container-page">
          <div className="liquid-glass-nav inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full p-1.5">
            {(
              [
                { id: 'about', label: 'About' },
                { id: 'roadmap', label: `Study roadmap (${course.roadmap.length})` },
                { id: 'details', label: 'Quick summary' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollToSection(tab.id)}
                className={cn(
                  'relative shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition-all',
                  activeTab === tab.id
                    ? 'liquid-glass-pill-active text-brand-orange'
                    : 'text-muted-foreground hover:bg-white/40 hover:text-foreground dark:hover:bg-white/10'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Two-Column Coursera Body */}
      <div className="container-page mt-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Main Column: About + Expandable Study Roadmap Syllabus */}
          <div className="space-y-10 lg:col-span-8">
            {/* About this course */}
            <section id="course-about" className="scroll-mt-32">
              <div className="liquid-glass-sidebar rounded-2xl p-6 md:p-7">
                <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                  About this course
                </h2>
                <p className="mt-4 text-[15px] leading-7 text-foreground/90">
                  {course.description}
                </p>

                {allTopics.length > 0 && (
                  <div className="mt-6 border-t border-white/55 pt-5 dark:border-white/10">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Skills &amp; topics you&apos;ll learn
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {allTopics.map((topic) => (
                        <Tag key={topic} color={topicColor(topic)}>
                          {topic}
                        </Tag>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Coursera-style Expandable Study Roadmap Modules */}
            <section id="course-roadmap" className="scroll-mt-32">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="liquid-glass-badge inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-brand-orange/35 bg-brand-orange/15 text-brand-orange"
                    >
                      <FacetedGlyph kind="book" className="h-4 w-4" />
                    </span>
                    <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                      There {course.roadmap.length === 1 ? 'is' : 'are'} {course.roadmap.length}{' '}
                      {course.roadmap.length === 1 ? 'module' : 'modules'} in this course
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Expand each module below to explore topics, lessons, and estimated pace.
                  </p>
                </div>

                {course.roadmap.length > 1 && (
                  <button
                    type="button"
                    onClick={toggleAllSteps}
                    className="text-sm font-semibold text-brand-orange transition-colors hover:underline"
                  >
                    {allExpanded ? 'Collapse all' : 'Expand all'}
                  </button>
                )}
              </div>

              <div className="liquid-glass-sidebar overflow-hidden rounded-2xl">
                {course.roadmap.map((step, i) => {
                  const isOpen = openSteps.has(i)
                  const isCapstone = step.title === 'Capstone Project'
                  return (
                    <div key={i}>
                      {i > 0 && (
                        <div className="mx-6 border-t border-border/80" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleStep(i)}
                        className="group flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-white/35 dark:hover:bg-white/[0.04]"
                      >
                        <div className="min-w-0 flex-1">
                          <h3 className="font-heading text-base font-bold leading-snug text-foreground transition-colors group-hover:text-brand-orange sm:text-[17px]">
                            {step.title}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-muted-foreground/80" />
                              Module {i + 1}
                            </span>
                            {step.duration && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <FacetedGlyph kind="clock" className="h-3.5 w-3.5 text-muted-foreground/80" />
                                  {step.duration}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-brand-orange">
                          <span className="hidden sm:inline">Module details</span>
                          <FacetedGlyph
                            kind="chevron-down"
                            className={cn(
                              'h-4 w-4 transition-transform duration-200',
                              isOpen && 'rotate-180'
                            )}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-6 pb-6 pt-1">
                          <p className="text-sm leading-7 text-foreground/85">
                            {step.description?.trim() ||
                              (step.topics.length > 0
                                ? `Build practical fluency across ${step.topics.slice(0, 4).join(', ')}.`
                                : `Work through key concepts and hands-on exercises for ${step.title}.`)}
                          </p>

                          {!isCapstone && step.topics.length > 0 && (
                            <div className="mt-3.5 flex flex-wrap gap-1.5">
                              {step.topics.map((topic) => (
                                <Tag key={topic} color={topicColor(topic)}>
                                  {topic}
                                </Tag>
                              ))}
                            </div>
                          )}

                          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/55 pt-3.5 text-xs text-muted-foreground dark:border-white/10">
                            <span className="inline-flex items-center gap-1.5">
                              <FacetedGlyph
                                kind="check"
                                className="h-3.5 w-3.5 text-brand-orange"
                              />
                              What&apos;s included: {isCapstone ? 'Hands-on capstone project' : `${step.topics.length} core ${step.topics.length === 1 ? 'topic' : 'topics'}`}
                            </span>
                            {step.duration && (
                              <span className="inline-flex items-center gap-1.5">
                                <span aria-hidden="true">·</span>
                                <FacetedGlyph kind="clock" className="h-3 w-3" />
                                {step.duration}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          {/* Right Sticky Liquid Glass Sidebar (Coursera-style Action & Quick Summary Card) */}
          <aside id="course-details" className="scroll-mt-32 lg:col-span-4">
            <div className="liquid-glass-sidebar rounded-2xl p-6 lg:sticky lg:top-32">
              <div className="flex items-center gap-3 border-b border-white/55 pb-5 dark:border-white/10">
                <div className="liquid-glass-chip shrink-0 rounded-xl p-1">
                  <Logo src={course.logoUrl} name={course.name} size={40} />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-heading text-sm font-bold text-foreground">
                    {course.name}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {categoryLabel} · {pricingLabel}
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-3.5 text-sm">
                <div className="flex items-start gap-3">
                  <FacetedGlyph
                    kind="book"
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange"
                  />
                  <div>
                    <div className="font-medium text-foreground">
                      Structured study roadmap
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {course.roadmap.length}{' '}
                      {course.roadmap.length === 1 ? 'module' : 'modules'} · {course.duration}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <FacetedGlyph
                    kind="shield-check"
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange"
                  />
                  <div>
                    <div className="font-medium capitalize text-foreground">
                      {course.difficulty} level
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {isRecoded
                        ? 'Free certification path via ReCoded'
                        : isDatacamp
                          ? 'Interactive tracks on DataCamp'
                          : 'Self-paced online learning'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-2.5">
                {course.url && (
                  <a
                    href={course.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold"
                  >
                    Start course
                    <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => downloadRoadmapPlan(course)}
                  className="liquid-glass-btn-accent group/pdf flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold active:scale-[0.98]"
                >
                  <FacetedGlyph kind="download" className="h-4 w-4 group-hover/pdf:hidden" />
                  <FacetedGlyph kind="download" onAccent className="hidden h-4 w-4 group-hover/pdf:block" />
                  Download PDF Plan
                </button>

                <div className="flex items-center gap-2 pt-1">
                  <UpvoteButton
                    itemType="course"
                    itemId={course.id}
                    count={course.upvotes}
                    variant="detail"
                  />
                  <BookmarkButton
                    itemType="course"
                    itemId={course.id}
                    variant="detail"
                  />
                </div>
              </div>

              <div className="mt-5 border-t border-white/55 pt-4 dark:border-white/10">
                <Link
                  href={`/courses/${course.category}`}
                  className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-foreground transition-all hover:text-brand-orange active:scale-[0.98]"
                >
                  <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
                  Browse more {categoryLabel} courses
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
