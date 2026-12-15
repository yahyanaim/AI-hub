import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { KitCategoryPage } from '@/components/kits/KitCategoryPage'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

export const generateStaticParams = () => KIT_CATEGORIES.map((c) => ({ category: c.slug }))

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category: slug } = await params
  const category = KIT_CATEGORIES.find((c) => c.slug === slug)
  if (!category) return {}
  const count = KITS.filter((k) => k.category === slug).length
  const title = slug === 'social-media' ? 'Social Media Tools — YouTube, TikTok & Reddit' : `${category.name} Kits`
  const description =
    slug === 'social-media'
      ? `${count} free social media kits for YouTube, TikTok, and Reddit on AIHubTools: ${category.description}`
      : `${count} free browser ${category.name.toLowerCase()} kits on AIHubTools: ${category.description} Runs privately on your device with no account required.`
  const monidOnline =
    process.env.MONID_ENABLED === 'true' && !!process.env.MONID_API_KEY?.trim()
  return {
    title,
    description,
    ...(slug === 'social-media' && !monidOnline
      ? { robots: { index: false, follow: true } }
      : {}),
    alternates: { canonical: `${baseUrl}/kits/${category.slug}` },
    openGraph: {
      title: `${title} | AIHubTools`,
      description,
      url: `${baseUrl}/kits/${category.slug}`,
      siteName: 'AIHubTools',
      type: 'website',
      locale: 'en_US',
      images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: `${title} on AIHubTools` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | AIHubTools`,
      description,
      images: [SITE_HERO_IMAGE],
    },
  }
}

export default async function KitsCategory({ params }: { params: Promise<{ category: string }> }) {
  const { category: slug } = await params
  const category = KIT_CATEGORIES.find((c) => c.slug === slug)
  if (!category) notFound()
  const categoryKits = KITS.filter((k) => k.category === slug)

  return (
    <>
      <script
        id={`schema-collection-kits-${category.slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `${category.name} Kits`,
            description: category.description,
            url: `${baseUrl}/kits/${category.slug}`,
            about: { '@type': 'Thing', name: `${category.name} Browser Tools` },
            mainEntity: {
              '@type': 'ItemList',
              numberOfItems: categoryKits.length,
              itemListElement: categoryKits.slice(0, 20).map((kit, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                name: kit.name,
                url: `${baseUrl}${kitHref(kit)}`,
              })),
            },
          }),
        }}
      />
      <script
        id={`schema-breadcrumb-kits-${category.slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(baseUrl, [
              { name: 'Home', path: '/' },
              { name: 'Kits', path: '/kits' },
              { name: category.name, path: `/kits/${category.slug}` },
            ])
          ),
        }}
      />
      <Suspense
        fallback={
          <section className="space-y-6 py-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-orange">
                Kits Collection
              </p>
              <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
                {category.name} Kits
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {categoryKits.length} free browser tools: {category.description}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categoryKits.map((kit) => (
                <Link
                  key={kit.slug}
                  href={kitHref(kit)}
                  className="rounded-xl border border-border bg-card p-3 text-sm font-medium text-foreground hover:text-brand-orange"
                >
                  {kit.name}
                </Link>
              ))}
            </div>
          </section>
        }
      >
        <KitCategoryPage key={slug} category={slug} />
      </Suspense>
    </>
  )
}
