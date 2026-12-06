import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitToolFrame } from '@/components/kits/KitToolFrame'
import { getKit, KITS, kitHref } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'

export const generateStaticParams = () =>
  KITS.map((kit) => ({ category: kit.category, slug: kit.slug }))
export function generateMetadata({
  params,
}: {
  params: { category: string; slug: string }
}): Metadata {
  const kit = getKit(params.slug)
  if (!kit || kit.category !== params.category) return {}
  return {
    title: kit.name + ' — Free Kit',
    description: kit.description,
    alternates: { canonical: SITE_URL + kitHref(kit) },
    openGraph: { title: kit.name + ' — AIHubTools Kits', images: [SITE_HERO_IMAGE] },
  }
}
export default function KitPage({ params }: { params: { category: string; slug: string } }) {
  const kit = getKit(params.slug)
  if (!kit || kit.category !== params.category) notFound()
  return (
    <>
      <KitToolFrame key={kit.slug} kit={kit} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: kit.name,
            url: SITE_URL + kitHref(kit),
            description: kit.description,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Web browser',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }),
        }}
      />
    </>
  )
}
