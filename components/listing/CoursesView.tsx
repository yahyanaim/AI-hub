'use client'

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import { ListingView, ListingCrawlLinks, type FilterOption, type ListingHeading } from '@/components/listing/ListingView'
import { CourseCard } from '@/components/cards/CourseCard'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { COURSE_CATEGORY_LABELS, type Course } from '@/types'
import { courseTrendingScore } from '@/lib/listing-order'
import { cn } from '@/lib/utils'
import { useRouter } from 'next/navigation'

const CourseDetailPanel = dynamic(
  () => import('@/components/detail/CourseDetail').then((m) => m.CourseDetailPanel),
  { ssr: false, loading: () => null }
)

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
            descriptionExtra:
              initialCategory !== 'datacamp' ? (
                <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300 sm:text-sm">
                  <span>
                    <strong className="font-semibold text-white">Free Coursera access &amp; certification:</strong>{' '}
                    Apply via Re:Coded to unlock free courses and a verified certificate.
                  </span>
                  <a
                    href="https://recoded.typeform.com/apricot?typeform-source=l.facebook.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-blue-400/50 bg-blue-600/80 px-3.5 py-1 text-xs font-semibold text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] transition-all duration-200 hover:-translate-y-px hover:border-blue-300/70 hover:bg-blue-500/90 hover:shadow-[0_10px_24px_-6px_rgba(59,130,246,0.75)] active:scale-[0.98]"
                  >
                    Apply Free
                    <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
                  </a>
                </p>
              ) : undefined,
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
