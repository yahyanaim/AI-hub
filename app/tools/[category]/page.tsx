import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { redirect } from 'next/navigation'
import { SEED_TOOLS } from '@/lib/seed/tools'
import { TOOL_CATEGORY_LABELS } from '@/types'
import { ToolsView } from '@/components/listing/ToolsView'
import { safeJsonLd } from '@/lib/json-ld'
import { toolsFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

// Real category landing pages (Hub → Category → Tool crawl path).
// Legacy one-segment tool URLs (/tools/<slug>) are 308-redirected by
// middleware.ts before reaching this route; the fallbacks below only cover
// direct hits that bypass it.
export function generateStaticParams() {
  return Object.keys(TOOL_CATEGORY_LABELS).map((category) => ({ category }))
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params

  const label = TOOL_CATEGORY_LABELS[category as keyof typeof TOOL_CATEGORY_LABELS]
  if (label) {
    const count = SEED_TOOLS.filter((t) => t.category === category).length
    const title = `${label} AI Tools`
    const description = `Discover ${count} ${label.toLowerCase()} AI tools, ranked by the community. Compare features and pricing, and find top-rated alternatives.`
    return {
      title,
      description,
      ...(count === 0 ? { robots: { index: false, follow: true } } : {}),
      openGraph: {
        title: `${title} - AIHubTools`,
        description,
        url: `${baseUrl}/tools/${category}`,
        siteName: 'AIHubTools',
        type: 'website',
        locale: 'en_US',
        images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: `AIHubTools ${label} Tools` }],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${title} - AIHubTools`,
        description,
        images: [SITE_HERO_IMAGE],
      },
      alternates: { canonical: `${baseUrl}/tools/${category}` },
    }
  }

  // Legacy: old flat /tools/<slug>. Never redirect() inside generateMetadata —
  // point crawlers at the canonical detail URL; the component redirects.
  const legacy = SEED_TOOLS.find((t) => t.slug === category)
  if (legacy) {
    const canonical = `${baseUrl}/tools/${legacy.category}/${legacy.slug}`
    return {
      title: `${legacy.name} - ${legacy.tagline}`,
      robots: { index: false, follow: true },
      alternates: { canonical },
      openGraph: { url: canonical },
    }
  }

  return { title: 'Tools Not Found', robots: { index: false, follow: false } }
}

export default async function ToolCategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params

  const label = TOOL_CATEGORY_LABELS[category as keyof typeof TOOL_CATEGORY_LABELS]
  if (!label) {
    const legacy = SEED_TOOLS.find((t) => t.slug === category)
    if (legacy) redirect(`/tools/${legacy.category}/${legacy.slug}`)
    redirect('/tools')
  }

  const count = SEED_TOOLS.filter((t) => t.category === category).length

  return (
    <>
      <script id={`schema-collection-tools-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `${label} AI Tools`,
          description: `Community-curated collection of the best ${label.toLowerCase()} AI tools.`,
          url: `${baseUrl}/tools/${category}`,
        }),
      }} />
      <script id={`schema-breadcrumb-tools-${category}`} type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'AI Tools', path: '/tools' },
            { name: `${label} AI Tools`, path: `/tools/${category}` },
          ])
        ),
      }} />
      <ToolsView
        initialCategory={category}
        initialItems={toolsFirstPage(category)}
        heading={{
          title: `${label} AI Tools`,
          eyebrow: label,
          description: `Browse ${count} community-ranked ${label.toLowerCase()} AI tools. Compare features and pricing, and discover top-rated alternatives.`,
        }}
      />
    </>
  )
}
