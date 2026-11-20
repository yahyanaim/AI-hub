import type { Metadata } from 'next'
import { redirect, notFound } from 'next/navigation'
import { findOfferByCategorySlug, findOfferBySlug } from '@/lib/server/index-offers'
import { OFFER_CATEGORY_LABELS } from '@/types'
import { OfferDetail } from '@/components/detail/OfferDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd } from '@/lib/seo'
import { isPaidGuide, GUIDES_ENABLED } from '@/lib/guides'
import { SITE_URL, resolveOgImage } from '@/lib/site'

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
  params: { category: string; slug: string }
}): Promise<Metadata> {
  const offer = await findOffer(params.category, params.slug)
  if (!offer) return { title: 'Offer Not Found', robots: { index: false, follow: false } }
  const title = seoTitle(offer.name, offer.tagline)
  const seoDescriptionText = seoDescriptionWithName(offer.name, offer.description, offer.tagline)
  const ogImage = resolveOgImage(offer.logoUrl)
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
      siteName: 'AI Hunt',
      url: `${SITE_URL}/offers/${offer.category}/${offer.slug}`,
      images: [{ url: ogImage.src, alt: `${offer.name} - AI Hunt` }],
    },
    twitter: {
      card: ogImage.isLogo ? 'summary' : 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.src],
    },
    alternates: {
      canonical: `${SITE_URL}/offers/${offer.category}/${offer.slug}`,
    },
  }
}

export default async function OfferDetailPage({
  params,
}: {
  params: { category: string; slug: string }
}) {
  const { category, slug } = params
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
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: offer.name,
    description: offer.tagline,
    image: resolveOgImage(offer.logoUrl).src,
    author: { '@type': 'Organization', name: 'AI Hunt' },
    url: `${SITE_URL}/offers/${offer.category}/${offer.slug}`,
    datePublished: offer.createdAt,
    dateModified: offer.updatedAt,
    provider: {
      '@type': 'Organization',
      name: 'AI Hunt',
    },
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
