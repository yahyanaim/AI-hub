import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { redirect, notFound } from 'next/navigation'
import { SEED_COURSES } from '@/lib/seed/courses'
import { COURSE_CATEGORY_LABELS } from '@/types'
import { CoursesView } from '@/components/listing/CoursesView'
import { PartnerMentoringSection } from '@/components/mentoring/PartnerMentoringSection'
import { safeJsonLd } from '@/lib/json-ld'
import { coursesFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

export function generateStaticParams() {
  return Object.keys(COURSE_CATEGORY_LABELS).map((category) => ({ category }))
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params

  const label = COURSE_CATEGORY_LABELS[category as keyof typeof COURSE_CATEGORY_LABELS]
  if (label) {
    const count = SEED_COURSES.filter((c) =>
      category === 'high-recommended' ? c.tags?.includes('high-recommended') : c.category === category
    ).length
    return {
      title: `${label} Courses - Learn ${label}`,
      description: `Follow ${count} curated ${label.toLowerCase()} courses and learning paths, from beginner fundamentals to advanced practice.`,
      openGraph: {
        title: `${label} Courses - AIHubTools`,
        description: `Curated ${label.toLowerCase()} courses and roadmaps for developers.`,
        url: `${baseUrl}/courses/${category}`,
        images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools Courses' }],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${label} Courses - AIHubTools`,
        description: `Curated ${label.toLowerCase()} courses and roadmaps for developers.`,
        images: [SITE_HERO_IMAGE],
      },
      alternates: { canonical: `${baseUrl}/courses/${category}` },
    }
  }

  const legacy = SEED_COURSES.find((c) => c.slug === category)
  if (legacy) {
    // Never redirect() inside generateMetadata. Point crawlers at the
    // canonical detail URL instead; the page component performs the redirect.
    const canonical = `${baseUrl}/courses/${legacy.category}/${legacy.slug}`
    return {
      title: `${legacy.name} - ${legacy.tagline}`,
      robots: { index: false, follow: true },
      alternates: { canonical },
      openGraph: { url: canonical },
    }
  }

  return { title: 'Courses Not Found', robots: { index: false, follow: false } }
}

export default async function CourseCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params

  const label = COURSE_CATEGORY_LABELS[category as keyof typeof COURSE_CATEGORY_LABELS]
  if (!label) {
    const legacy = SEED_COURSES.find((c) => c.slug === category)
    if (legacy) redirect(`/courses/${legacy.category}/${legacy.slug}`)
    notFound()
  }

  const count = SEED_COURSES.filter((c) =>
    category === 'high-recommended' ? c.tags?.includes('high-recommended') : c.category === category
  ).length

  return (
    <>
      <script id={`schema-collection-courses-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `${label} Courses`,
          description: `Community-curated collection of the best ${label.toLowerCase()} courses and learning paths.`,
          url: `${baseUrl}/courses/${category}`,
        }),
      }} />
      <script id={`schema-breadcrumb-courses-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'Courses', path: '/courses' },
            { name: `${label} Courses`, path: `/courses/${category}` },
          ])
        ),
      }} />
      <CoursesView
        initialCategory={category}
        initialItems={coursesFirstPage(category)}
        heading={{
          title: `${label} Courses`,
          eyebrow: label,
          description:
            category === 'datacamp'
              ? `DataCamp is an official partner of AIHubTools. Follow ${count} curated DataCamp courses and learning paths, from beginner fundamentals to advanced practice.`
              : `Follow ${count} curated ${label.toLowerCase()} courses and learning paths, from beginner fundamentals to advanced practice.`,
        }}
      />
      <PartnerMentoringSection partnerSlug={category} />
    </>
  )
}