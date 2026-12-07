import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SEED_OFFERS } from '@/lib/seed/offers'
import { isPaidGuide, GUIDE_PRICE_LABEL, GUIDES_ENABLED } from '@/lib/guides'
import { GuideLanding } from '@/components/guides/GuideLanding'
import { safeJsonLd } from '@/lib/json-ld'
import { SITE_URL, buildItemOgImage } from '@/lib/site'

// Next.js 15 requires a static string literal for `dynamic`.
// Same as app/guides/page.tsx: real 404s while guides are disabled.
export const dynamic = 'force-dynamic'

export function generateStaticParams() {
  if (!GUIDES_ENABLED) return []
  return SEED_OFFERS.filter(isPaidGuide).map((g) => ({ slug: g.slug }))
}

function findGuide(slug: string) {
  const g = SEED_OFFERS.find((o) => o.slug === slug)
  return g && isPaidGuide(g) ? g : undefined
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const guide = findGuide(slug)
  if (!guide) return { title: 'Guide Not Found', robots: { index: false, follow: false } }
  // Guides are not launched yet (GUIDES_ENABLED = false): keep the route out of
  // the index until it ships.
  if (!GUIDES_ENABLED) return { title: 'Guide Not Found', robots: { index: false, follow: false } }
  const price = GUIDE_PRICE_LABEL(guide)
  const title = `${guide.name}, ${price} | AIHubTools Guide`
  const description = `${guide.tagline} Pay by virement, send receipt on WhatsApp, get the ${guide.pages ?? ''} PDF.`.slice(0, 155)
  const ogImage = buildItemOgImage('offer', guide.slug)
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      siteName: 'AIHubTools',
      url: `${SITE_URL}/guides/${guide.slug}`,
      images: [{ ...ogImage, type: 'image/png', alt: `${guide.name} logo` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage.url],
    },
    alternates: { canonical: `${SITE_URL}/guides/${guide.slug}` },
  }
}

export default async function GuideDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!GUIDES_ENABLED) notFound()
  const guide = findGuide(slug)
  if (!guide) notFound()

  const price = GUIDE_PRICE_LABEL(guide)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: guide.name,
    description: guide.tagline,
    image: buildItemOgImage('offer', guide.slug).url,
    url: `${SITE_URL}/guides/${guide.slug}`,
    offers: {
      '@type': 'Offer',
      price: guide.price,
      priceCurrency: guide.currency ?? 'MAD',
      availability: 'https://schema.org/InStock',
    },
    aggregateRating:
      typeof guide.rating === 'number' &&
      typeof guide.reviewsCount === 'number' &&
      guide.reviewsCount > 0
        ? {
            '@type': 'AggregateRating',
            ratingValue: guide.rating,
            reviewCount: guide.reviewsCount,
          }
        : undefined,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <GuideLanding offer={guide} />
      <p className="sr-only">Price: {price}. Pay by virement, send receipt on WhatsApp.</p>
    </>
  )
}
