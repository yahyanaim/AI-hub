import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { DevToolsView } from '@/components/listing/DevToolsView'
import { SEED_DEV_TOOLS } from '@/lib/seed/dev-tools'
import { safeJsonLd } from '@/lib/json-ld'
import { devToolsFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

const topDevTools = [...SEED_DEV_TOOLS].sort((a, b) => b.upvotes - a.upvotes).slice(0, 10)

// Prerendered first page for non-JS crawlers — see lib/listing-static.ts.
const firstPage = devToolsFirstPage()

export const metadata: Metadata = {
  title: 'Dev Tools',
  description: 'Explore 950+ curated developer tools: IDEs, CI/CD, APIs, databases, cloud utilities, and AI coding assistants ranked by engineers.',
  openGraph: {
    title: 'Dev Tools | AIHubTools',
    description: 'Explore 950+ curated developer tools: IDEs, CI/CD, testing, monitoring, databases, APIs, and AI coding assistants.',
    url: `${baseUrl}/dev-tools`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'Developer Tools on AIHubTools' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dev Tools | AIHubTools',
    description: 'Explore 950+ curated developer tools: IDEs, CI/CD, testing, monitoring, APIs, and more.',
    images: [SITE_HERO_IMAGE],
  },
  alternates: { canonical: `${baseUrl}/dev-tools` },
}

export default function DevToolsPage() {
  return (
    <>
      <script id="schema-collection-devtools" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Developer Tools Directory',
          description: 'Community-curated collection of essential developer tools.',
          url: `${baseUrl}/dev-tools`,
          about: { '@type': 'Thing', name: 'Developer Tools' },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: topDevTools.length,
            itemListElement: topDevTools.map((tool, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: tool.name,
              url: `${baseUrl}/dev-tools/${tool.category}/${tool.slug}`,
            })),
          },
        }),
      }} />
      <script id="schema-breadcrumb-dev-tools" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'Dev Tools', path: '/dev-tools' },
          ])
        ),
      }} />
      <DevToolsView initialItems={firstPage} />
    </>
  )
}

