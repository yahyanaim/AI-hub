import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitToolFrame } from '@/components/kits/KitToolFrame'
import { getKit, KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd, seoDescription } from '@/lib/seo'

const baseUrl = SITE_URL

export const generateStaticParams = () =>
  KITS.map((kit) => ({ category: kit.category, slug: kit.slug }))

function buildKitDescription(kitName: string, categoryName: string, baseDesc: string): string {
  const raw = `Use ${kitName} free online in the ${categoryName} Kits workspace on AIHubTools. ${baseDesc} Runs locally in your browser with no account required.`
  return seoDescription(raw, baseDesc, 158)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}): Promise<Metadata> {
  const { category, slug } = await params
  const kit = getKit(slug)
  if (!kit || kit.category !== category) return {}
  const cat = KIT_CATEGORIES.find((c) => c.slug === category)
  const categoryName = cat?.name ?? category
  const description = buildKitDescription(kit.name, categoryName, kit.description)
  const url = baseUrl + kitHref(kit)
  return {
    title: `${kit.name} — Free Online Tool`,
    description,
    keywords: kit.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: `${kit.name} — Free ${categoryName} Kit | AIHubTools`,
      description,
      url,
      siteName: 'AIHubTools',
      type: 'website',
      locale: 'en_US',
      images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: `${kit.name} on AIHubTools Kits` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${kit.name} | AIHubTools Kits`,
      description,
      images: [SITE_HERO_IMAGE],
    },
  }
}

export default async function KitPage({ params }: { params: Promise<{ category: string; slug: string }> }) {
  const { category, slug } = await params
  const kit = getKit(slug)
  if (!kit || kit.category !== category) notFound()
  const cat = KIT_CATEGORIES.find((c) => c.slug === category)
  const categoryName = cat?.name ?? category
  const description = buildKitDescription(kit.name, categoryName, kit.description)

  return (
    <>
      <KitToolFrame key={kit.slug} kit={kit} />
      <script
        id={`schema-kit-${kit.slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: kit.name,
            url: baseUrl + kitHref(kit),
            description,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Web browser',
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }),
        }}
      />
      <script
        id={`schema-breadcrumb-kit-${kit.slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(baseUrl, [
              { name: 'Home', path: '/' },
              { name: 'Kits', path: '/kits' },
              { name: categoryName, path: `/kits/${category}` },
              { name: kit.name, path: kitHref(kit) },
            ])
          ),
        }}
      />
    </>
  )
}
