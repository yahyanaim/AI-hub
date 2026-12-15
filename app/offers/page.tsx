import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { OffersView } from '@/components/listing/OffersView'
import { SEED_OFFERS } from '@/lib/seed/offers'
import { safeJsonLd } from '@/lib/json-ld'
import { offersFirstPage } from '@/lib/listing-static'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

const topOffers = [...SEED_OFFERS].sort((a, b) => b.upvotes - a.upvotes).slice(0, 10)

// Prerendered first page for non-JS crawlers — see lib/listing-static.ts.
const firstPage = offersFirstPage()

export const metadata: Metadata = {
  title: 'Offers & Deals',
  description: 'Discover 340+ student perks, free cloud credits, fellowships, scholarships, and developer deals with step-by-step claim guides.',
  openGraph: {
    title: 'Offers & Deals | AIHubTools',
    description: 'Curated student perks, free cloud credits, fellowships, and developer deals with step-by-step claim guides.',
    url: `${baseUrl}/offers`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'Developer Offers & Perks on AIHubTools' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Offers & Deals | AIHubTools',
    description: 'Curated student perks, fellowships, and free developer offers with claim guides.',
    images: [SITE_HERO_IMAGE],
  },
  alternates: { canonical: `${baseUrl}/offers` },
}

export default function OffersPage() {
  return (
    <>
      <script id="schema-collection-offers" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Offers & Deals for Developers',
          description: 'Community-curated offers, free programs, and developer deals with step-by-step guides.',
          url: `${baseUrl}/offers`,
          about: { '@type': 'Thing', name: 'Developer Offers and Deals' },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: topOffers.length,
            itemListElement: topOffers.map((offer, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: offer.name,
              url: `${baseUrl}/offers/${offer.category}/${offer.slug}`,
            })),
          },
        }),
      }} />
      <script id="schema-breadcrumb-offers" type="application/ld+json" dangerouslySetInnerHTML={{
        __html: safeJsonLd(
          breadcrumbJsonLd(baseUrl, [
            { name: 'Home', path: '/' },
            { name: 'Offers', path: '/offers' },
          ])
        ),
      }} />
      <OffersView initialItems={firstPage} />
    </>
  )
}
