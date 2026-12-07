import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { redirect, notFound } from 'next/navigation'
import { SEED_DEV_TOOLS } from '@/lib/seed/dev-tools'
import { DEVTOOL_CATEGORY_LABELS } from '@/types'
import { DevToolsView } from '@/components/listing/DevToolsView'
import { safeJsonLd } from '@/lib/json-ld'
import { devToolsFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

export function generateStaticParams() {
  return Object.keys(DEVTOOL_CATEGORY_LABELS).map((category) => ({ category }))
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params

  const label = DEVTOOL_CATEGORY_LABELS[category as keyof typeof DEVTOOL_CATEGORY_LABELS]
  if (label) {
    return {
      title: `${label} Developer Tools`,
      description: `Compare ${SEED_DEV_TOOLS.filter((t) => t.category === category).length} curated ${label.toLowerCase()} developer tools for software engineers. Community-ranked with free and paid options.`,
      openGraph: {
        title: `${label} Developer Tools - AIHubTools`,
        description: `Curated ${label.toLowerCase()} developer tools for engineers.`,
        url: `${baseUrl}/dev-tools/${category}`,
        images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools Dev Tools' }],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${label} Developer Tools - AIHubTools`,
        description: `Curated ${label.toLowerCase()} developer tools for engineers.`,
        images: [SITE_HERO_IMAGE],
      },
      alternates: { canonical: `${baseUrl}/dev-tools/${category}` },
    }
  }

  // Legacy: old flat /dev-tools/<slug> or /devtool/<slug>, redirect handled in component, return fallback metadata here
  const legacy = SEED_DEV_TOOLS.find((t) => t.slug === category)
  if (legacy) {
    return {
      title: legacy.name,
      description: legacy.tagline,
      alternates: { canonical: `${baseUrl}/dev-tools/${legacy.category}/${legacy.slug}` },
      robots: { index: false, follow: true },
    }
  }

  return { title: 'Dev Tools Not Found', robots: { index: false, follow: false } }
}

export default async function DevToolCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params

  const label = DEVTOOL_CATEGORY_LABELS[category as keyof typeof DEVTOOL_CATEGORY_LABELS]
  if (!label) {
    const legacy = SEED_DEV_TOOLS.find((t) => t.slug === category)
    if (legacy) redirect(`/dev-tools/${legacy.category}/${legacy.slug}`)
    notFound()
  }

  return (
    <>
      <script id={`schema-collection-devtools-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `${label} Developer Tools`,
          description: `Community-curated collection of the best ${label.toLowerCase()} developer tools.`,
          url: `${baseUrl}/dev-tools/${category}`,
        }),
      }} />
      <script id={`schema-breadcrumb-devtools-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'Dev Tools', path: '/dev-tools' },
            { name: `${label} Developer Tools`, path: `/dev-tools/${category}` },
          ])
        ),
      }} />
      <DevToolsView initialCategory={category} initialItems={devToolsFirstPage(category)} />
    </>
  )
}