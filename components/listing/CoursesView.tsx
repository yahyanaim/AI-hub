'use client'

import { useEffect } from 'react'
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
              className="liquid-glass-badge mb-6 flex flex-col items-start justify-between gap-3 rounded-2xl border-blue-400/35 bg-blue-500/10 px-5 py-3.5 text-blue-950 sm:flex-row sm:items-center sm:px-6 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-100"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex shrink-0 items-center font-heading text-sm font-extrabold tracking-tight text-blue-950 dark:text-white">
                  Re<span className="text-blue-600 dark:text-blue-400">:</span>Coded
                </span>
                <span className="hidden h-4 w-px bg-blue-400/35 sm:inline-block" aria-hidden="true" />
                <p className="text-xs text-blue-900/80 sm:text-sm dark:text-blue-100/85">
                  <strong className="font-semibold text-blue-950 dark:text-white">Free access &amp; certification:</strong>{' '}
                  Get free Coursera courses and a verified certificate.
                </p>
              </div>

              <a
                href="https://recoded.typeform.com/apricot?typeform-source=l.facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-glass-badge inline-flex shrink-0 items-center gap-1.5 rounded-full border-blue-500/40 bg-blue-600/85 px-4 py-1.5 text-xs font-semibold text-white transition-all hover:-translate-y-px hover:bg-blue-600 active:scale-[0.98]"
              >
                Apply Free
                <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
              </a>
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
