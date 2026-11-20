import type { Metadata } from 'next'
import { SITE_URL, resolveOgImage } from '@/lib/site'
import { redirect, notFound } from 'next/navigation'
import { findCourseByCategorySlug, findCourseBySlug } from '@/lib/server/index-courses'
import { findSeedUserById } from '@/lib/server/index-users'
import { COURSE_CATEGORY_LABELS } from '@/types'
import { CourseDetail } from '@/components/detail/CourseDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

export const dynamicParams = true
export const revalidate = false

export function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: { category: string; slug: string } }): Promise<Metadata> {
  const { category, slug } = params
  const course = findCourseByCategorySlug(category, slug)

  if (!course) return { title: 'Course Not Found', robots: { index: false, follow: false } }

  const seoDescriptionText = seoDescriptionWithName(course.name, course.description, course.tagline)
  const title = seoTitle(course.name, course.tagline)
  const ogImage = resolveOgImage(course.logoUrl)
  return {
    title,
    description: seoDescriptionText,
    openGraph: {
      title,
      description: seoDescriptionText,
      type: 'article',
      siteName: 'AI Hunt',
      url: `${baseUrl}/courses/${course.category}/${course.slug}`,
      images: [{ url: ogImage.src, alt: `${course.name} - AI Hunt` }],
    },
    twitter: {
      card: ogImage.isLogo ? 'summary' : 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.src],
    },
    alternates: {
      canonical: `${baseUrl}/courses/${course.category}/${course.slug}`,
    },
  }
}

export default async function CourseDetailPage({ params }: { params: { category: string; slug: string } }) {
  const { category, slug } = params
  const course = findCourseByCategorySlug(category, slug)

  if (!course) {
    // If only the category segment is wrong but the slug exists elsewhere,
    // redirect to the canonical category instead of 404.
    const canonical = findCourseBySlug(slug)
    if (canonical && canonical.category !== category) {
      redirect(`/courses/${canonical.category}/${canonical.slug}`)
    }
    notFound()
  }

  const user = findSeedUserById(course.submittedBy)

  // Provider must be a real organization, not words sliced from the course
  // title. Derive it from the course URL host (e.g. udemy.com -> Udemy).
  let providerName = 'AI Hunt'
  try {
    const host = new URL(course.url).hostname.replace(/^www\./, '')
    if (host) providerName = host
  } catch {
    // keep fallback
  }

  const isFree = course.pricing === 'free' || course.pricing === 'open-source'

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.name,
    description: course.tagline,
    provider: {
      '@type': 'Organization',
      name: providerName,
    },
    educationalCredentialAwarded: course.difficulty === 'beginner' ? 'Beginner' : course.difficulty === 'intermediate' ? 'Intermediate' : 'Advanced',
    timeRequired: course.duration,
    // Only emit offers when the price is known: free courses get price 0,
    // paid courses with unknown price omit offers entirely (price: undefined
    // + priceCurrency fails rich-result validation).
    ...(isFree
      ? {
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            url: course.url,
          },
        }
      : {}),
    author: user ? {
      '@type': 'Person',
      name: user.displayName,
    } : undefined,
    url: `${baseUrl}/courses/${course.category}/${course.slug}`,
    datePublished: course.createdAt,
    dateModified: course.updatedAt,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(baseUrl, [
              { name: 'Home', path: '/' },
              { name: 'Courses', path: '/courses' },
              { name: COURSE_CATEGORY_LABELS[course.category] ?? course.category, path: `/courses/${course.category}` },
              { name: course.name, path: `/courses/${course.category}/${course.slug}` },
            ])
          ),
        }}
      />
      <CourseDetail slug={slug} initial={course} />
    </>
  )
}