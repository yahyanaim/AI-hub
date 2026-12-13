import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitToolFrame } from '@/components/kits/KitToolFrame'
import { getKit, KITS, kitHref } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'

export const generateStaticParams = () =>
  KITS.map((kit) => ({ category: kit.category, slug: kit.slug }))
export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}): Promise<Metadata> {
  const { category, slug } = await params
  const kit = getKit(slug)
  if (!kit || kit.category !== category) return {}
  return {
    title: kit.name + ' — Free Kit',
    description: kit.description,
    keywords: kit.keywords,
    alternates: { canonical: SITE_URL + kitHref(kit) },
    openGraph: { title: kit.name + ' — AIHubTools Kits', images: [SITE_HERO_IMAGE] },
  }
}
export default async function KitPage({ params }: { params: Promise<{ category: string; slug: string }> }) {
  const { category, slug } = await params
  const kit = getKit(slug)
  if (!kit || kit.category !== category) notFound()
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
