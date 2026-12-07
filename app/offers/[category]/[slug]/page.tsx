import type { Metadata } from 'next'
import { redirect, notFound } from 'next/navigation'
import { findOfferByCategorySlug, findOfferBySlug } from '@/lib/server/index-offers'
import { OFFER_CATEGORY_LABELS } from '@/types'
import { OfferDetail } from '@/components/detail/OfferDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd, jsonLdDescription } from '@/lib/seo'
import { isPaidGuide, GUIDES_ENABLED } from '@/lib/guides'
import { SITE_URL, buildItemOgImage } from '@/lib/site'

export const dynamicParams = true
export const revalidate = false

export async function generateStaticParams() {
  return []
}

async function findOffer(category: string, slug: string) {
  return findOfferByCategorySlug(category, slug)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}): Promise<Metadata> {
  const { category, slug } = await params
  const offer = await findOffer(category, slug)
  if (!offer) return { title: 'Offer Not Found', robots: { index: false, follow: false } }
  const title = seoTitle(offer.name, offer.tagline)
  const seoDescriptionText = seoDescriptionWithName(offer.name, offer.description, offer.tagline)
  const ogImage = buildItemOgImage('offer', offer.slug)
  // Paid guides are not launched yet: keep their detail pages out of the
  // index until GUIDES_ENABLED flips true (auto-reverts on launch).
  const robots = isPaidGuide(offer) && !GUIDES_ENABLED
    ? { index: false, follow: false }
    : undefined
  return {
    title,
    description: seoDescriptionText,
    robots,
    openGraph: {
      title,
      description: seoDescriptionText,
      type: 'article',
      siteName: 'AIHubTools',
      url: `${SITE_URL}/offers/${offer.category}/${offer.slug}`,
      images: [{ url: ogImage.url, width: ogImage.width, height: ogImage.height, type: 'image/png', alt: `${offer.name} - AIHubTools` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.url],
    },
    alternates: {
      canonical: `${SITE_URL}/offers/${offer.category}/${offer.slug}`,
    },
  }
}

export default async function OfferDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}) {
  const { category, slug } = await params
  // Renamed category: competition → forstartups (keep old links working)
  if (category === 'competition') {
    const moved = findOfferBySlug(slug)
    redirect(moved ? `/offers/forstartups/${moved.slug}` : '/offers/forstartups')
  }
  if (!OFFER_CATEGORY_LABELS[category as keyof typeof OFFER_CATEGORY_LABELS]) {
    notFound()
  }
  const offer = await findOffer(category, slug)
  if (!offer) {
    // Same slug under a different category (or legacy link): send to canonical URL.
    const canonical = findOfferBySlug(slug)
    if (canonical) redirect(`/offers/${canonical.category}/${canonical.slug}`)
    notFound()
  }
  const offerDescription = jsonLdDescription(offer.description, offer.tagline)
  const offerUrl = `${SITE_URL}/offers/${offer.category}/${offer.slug}`

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: offer.name,
    description: offerDescription,
    image: buildItemOgImage('offer', offer.slug).url,
    author: { '@id': `${SITE_URL}/#organization` },
    publisher: { '@id': `${SITE_URL}/#organization` },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': offerUrl,
    },
    ...(offer.tags?.length ? { keywords: offer.tags.join(', ') } : {}),
    url: offerUrl,
    datePublished: offer.createdAt,
    dateModified: offer.updatedAt,
  }

  const howToJsonLd =
    offer.steps && offer.steps.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'HowTo',
          name: `How to claim ${offer.name}`,
          description: offerDescription,
          step: offer.steps.map((text, idx) => ({
            '@type': 'HowToStep',
            position: idx + 1,
            name: `Step ${idx + 1}`,
            text,
          })),
        }
      : null

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      {howToJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(howToJsonLd) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(SITE_URL, [
              { name: 'Home', path: '/' },
              { name: 'Offers', path: '/offers' },
              { name: OFFER_CATEGORY_LABELS[offer.category] ?? offer.category, path: `/offers/${offer.category}` },
              { name: offer.name, path: `/offers/${offer.category}/${offer.slug}` },
            ])
          ),
        }}
      />
      <OfferDetail slug={slug} initial={offer} />
    </>
  )
}
