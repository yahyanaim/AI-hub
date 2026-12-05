import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { CoursesView } from '@/components/listing/CoursesView'
import { SEED_COURSES } from '@/lib/seed/courses'
import { safeJsonLd } from '@/lib/json-ld'
import { coursesFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

const topCourses = [...SEED_COURSES].sort((a, b) => b.upvotes - a.upvotes).slice(0, 10)

// Prerendered first page for non-JS crawlers — see lib/listing-static.ts.
const firstPage = coursesFirstPage()

export const metadata: Metadata = {
  title: 'Coding & AI Courses - Learn Programming Online',
  description: 'Free and paid coding courses and roadmaps: AI engineering, prompt engineering, Python, automation with n8n, web and backend development. Community-ranked learning paths.',
  openGraph: {
    title: 'Coding & AI Courses - AIHubTools',
    description: 'Discover free and paid coding courses: AI engineering, prompt engineering, Python, n8n automation, web and backend roadmaps.',
    url: `${baseUrl}/courses`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools Courses' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Coding Courses & Learning Paths - AIHubTools',
    description: 'Discover the best free and paid coding courses and roadmaps for developers.',
    images: [SITE_HERO_IMAGE],
  },
  alternates: { canonical: `${baseUrl}/courses` },
}

export default function CoursesPage() {
  return (
    <>
      <script id="schema-collection-courses" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Coding Courses & Learning Paths',
          description: 'Community-curated collection of the best coding courses and learning paths.',
          url: `${baseUrl}/courses`,
          about: { '@type': 'Thing', name: 'Programming Courses' },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: topCourses.length,
            itemListElement: topCourses.map((course, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: course.name,
              url: `${baseUrl}/courses/${course.category}/${course.slug}`,
            })),
          },
        }),
      }} />
      <script id="schema-breadcrumb-courses" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'Courses', path: '/courses' },
          ])
        ),
      }} />
      <CoursesView initialItems={firstPage} />
    </>
  )
}
