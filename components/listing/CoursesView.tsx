'use client'

import { useEffect } from 'react'
import Image from 'next/image'
import { ListingView, ListingCrawlLinks, type FilterOption, type ListingHeading } from '@/components/listing/ListingView'
import { CourseCard } from '@/components/cards/CourseCard'
import { CourseDetailPanel } from '@/components/detail/CourseDetail'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { COURSE_CATEGORY_LABELS, type Course } from '@/types'
import { courseTrendingScore } from '@/lib/listing-order'
import { cn } from '@/lib/utils'
import { useRouter } from 'next/navigation'

const categoryOptions: FilterOption[] = Object.entries(COURSE_CATEGORY_LABELS).map(
  ([value, label]) => ({ value, label })
)

export function CoursesView({
  initialCategory,
  initialItems = [],
  heading,
}: {
  initialCategory?: string
  initialItems?: Course[]
  heading?: ListingHeading
}) {
  const { courses, detailModalCourseId, closeDetailModalForCourse } = useApp()
  const router = useRouter()
  // `initialItems` comes from the server page so the Suspense fallback ships real
  // cards + links instead of an empty skeleton (see lib/listing-order.ts).
  const items = courses.length ? courses : initialItems
  const selectedCourse = detailModalCourseId
    ? items.find((c) => c.id === detailModalCourseId) ??
      courses.find((c) => c.id === detailModalCourseId) ??
      null
    : null

  useEffect(() => {
    if (!selectedCourse) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDetailModalForCourse()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedCourse, closeDetailModalForCourse])

  return (
    <div className="flex w-full items-stretch">
      {/* Left main pane: shrinks smoothly when the right Course Detail Panel opens,
          using CSS container queries (.courses-split-main) to reflow 3 -> 2 -> 1 cols. */}
      <div className="courses-split-main min-w-0 flex-1">
        {initialCategory !== 'datacamp' && (
          <div className="container-page pt-6 md:pt-8">
            <section
              aria-label="Re:Coded Free Access and Coursera Certification"
              className="liquid-glass-card relative mb-6 overflow-hidden rounded-2xl px-6 py-6 sm:px-8 sm:py-7"
            >
              {/* Minimalist ambient Liquid Glass aura accents */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-blue-500/15 blur-3xl dark:bg-blue-500/20"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-20 -right-16 h-52 w-52 rounded-full bg-sky-400/15 blur-3xl dark:bg-sky-400/15"
              />

              <div className="relative flex flex-col items-start justify-between gap-5 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="mb-3 flex flex-wrap items-center gap-2.5">
                    <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-blue-500/35 bg-blue-500/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-blue-700 dark:text-blue-300">
                      <FacetedGlyph kind="sparkles" className="h-3 w-3" />
                      Free Access &amp; Coursera Certification
                    </span>
                  </div>

                  {/* Minimalist partner lockup: Re:Coded × AIHubTools */}
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="liquid-glass-control inline-flex items-center gap-2 rounded-xl px-3 py-1.5">
                      <svg
                        viewBox="0 0 36 36"
                        fill="none"
                        className="h-6 w-6 shrink-0"
                        aria-hidden="true"
                      >
                        <rect x="1" y="1" width="34" height="34" rx="10" fill="#0B1220" />
                        <rect
                          x="1.75"
                          y="1.75"
                          width="32.5"
                          height="32.5"
                          rx="9.25"
                          stroke="#38BDF8"
                          strokeOpacity="0.45"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M12 12.5 8 18l4 5.5"
                          stroke="#ffffff"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle cx="18" cy="14.5" r="2.2" fill="#38BDF8" />
                        <circle cx="18" cy="21.5" r="2.2" fill="#3B82F6" />
                        <path
                          d="M24 12.5 28 18l-4 5.5"
                          stroke="#ffffff"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="font-heading text-base font-extrabold tracking-tight text-foreground">
                        Re<span className="text-blue-600 dark:text-blue-400">:</span>Coded
                      </span>
                    </div>

                    <span className="text-sm font-light text-muted-foreground/60" aria-hidden="true">
                      ×
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-black/5 dark:bg-white/95">
                        <Image
                          src="/logo.png"
                          alt="AIHubTools"
                          width={22}
                          height={22}
                          className="h-full w-full object-contain"
                        />
                      </span>
                      <span className="font-heading text-sm font-bold tracking-tight text-foreground">
                        AIHubTools
                      </span>
                    </div>
                  </div>

                  <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
                    Unlock free Coursera courses and earn verified certificates through the Re:Coded scholarship form.
                  </p>
                </div>

                <div className="shrink-0">
                  <a
                    href="https://recoded.typeform.com/apricot?typeform-source=l.facebook.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-btn-accent group/recoded inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold active:scale-[0.98]"
                  >
                    Apply for Free Access
                    <FacetedGlyph kind="arrow" className="h-4 w-4 group-hover/recoded:hidden" />
                    <FacetedGlyph kind="arrow" onAccent className="hidden h-4 w-4 group-hover/recoded:block" />
                  </a>
                </div>
              </div>
            </section>
          </div>
        )}
        {/* Server-rendered crawl links: cards open the detail pane on plain click, so
            this invisible nav is what ships real item URLs to non-JS crawlers. */}
        <ListingCrawlLinks
          items={items}
          label="Courses quick links"
          getHref={(c) => `/courses/${c.category}/${c.slug}`}
        />
        <ListingView<Course>
          items={items}
          config={{
            title: heading?.title ?? 'Learning Courses',
            eyebrow: heading?.eyebrow ?? 'Learn',
            description:
              heading?.description ??
              'Structured roadmaps and learning paths for software developers. From full-stack to AI engineering.',
            categoryLabel: 'Category',
            categoryOptions,
            itemLabel: 'courses',
            initialCategory,
            defaultSort: 'new',
            onCategoryChange: (cat) => {
              router.push(cat === 'all' ? '/courses' : `/courses/${cat}`)
            },
            customCategoryFilter: (itemCategory, item, selectedCategory) => {
              if (selectedCategory === 'high-recommended') {
                return Boolean((item as Course).tags?.includes('high-recommended'))
              }
              return itemCategory === selectedCategory
            },
          }}
          renderCard={(c) => <CourseCard course={c} />}
          getCategory={(c) => c.category}
          getUpvotes={(c) => c.upvotes}
          getBookmarks={(c) => c.bookmarks}
          getCreatedAt={(c) => c.createdAt}
          getTrendingScore={courseTrendingScore}
        />
      </div>

      {/* Right docked push spacer + fixed inspector panel on desktop (lg+):
          the spacer pushes the courses grid to the left so zero cards are covered,
          while the fixed aside stays locked in the viewport unaffected by page scroll. */}
      <div
        className={cn(
          'hidden shrink-0 transition-[width,opacity] duration-300 ease-out lg:block',
          selectedCourse
            ? 'w-[416px] opacity-100 xl:w-[456px]'
            : 'pointer-events-none w-0 overflow-hidden opacity-0'
        )}
      >
        {selectedCourse && (
          <aside
            aria-label={`${selectedCourse.name} details`}
            className="fixed right-4 top-[7.5rem] z-30 h-[calc(100dvh-8.5rem)] w-[400px] xl:w-[440px]"
          >
            <CourseDetailPanel course={selectedCourse} onClose={closeDetailModalForCourse} />
          </aside>
        )}
      </div>
    </div>
  )
}
