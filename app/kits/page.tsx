import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { KitsDirectory } from '@/components/kits/KitsDirectory'
import { SITE_HERO_IMAGE, SITE_URL } from '@/lib/site'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL
const featuredKits = KITS.slice(0, 24)

export const metadata: Metadata = {
  title: 'Kits',
  description: `Use ${KITS.length} free browser and online tools for images, PDFs, data, code, text, design, social media, and everyday calculations on AIHubTools.`,
  alternates: { canonical: `${baseUrl}/kits` },
  openGraph: {
    title: 'Kits — Free Tools | AIHubTools',
    description: `${KITS.length} free browser and online tools for images, PDFs, text, code, design, social media, and everyday work on AIHubTools.`,
    url: `${baseUrl}/kits`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'Free Browser Kits on AIHubTools' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Kits — Free Tools | AIHubTools',
    description: `${KITS.length} free browser and online tools for images, PDFs, code, text, and everyday work.`,
    images: [SITE_HERO_IMAGE],
  },
}

function KitsDirectoryFallback() {
  return (
    <section className="space-y-8 py-4">
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-orange">
          Your everyday toolkit
        </p>
        <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
          Free Browser Kits
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {KITS.length} free browser tools for images, PDFs, data, developer formats, text, design,
          audio, video, and everyday calculations. Everything runs locally on your device.
        </p>
      </div>
      <nav aria-label="Kit collections" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {KIT_CATEGORIES.map((category) => (
          <Link
            key={category.slug}
            href={`/kits/${category.slug}`}
            className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-brand-orange/40"
          >
            <div className="font-semibold text-foreground">{category.name} Kits</div>
            <p className="mt-1 text-xs text-muted-foreground">{category.description}</p>
          </Link>
        ))}
      </nav>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {featuredKits.map((kit) => (
          <Link
            key={kit.slug}
            href={kitHref(kit)}
            className="rounded-xl border border-border/70 px-3 py-2 text-xs font-medium text-foreground hover:text-brand-orange"
          >
            {kit.name}
          </Link>
        ))}
      </div>
    </section>
  )
}

export default function KitsPage() {
  return (
    <>
      <script
        id="schema-collection-kits"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Free Browser Kits',
            description: `${KITS.length} free browser tools for images, PDFs, data, code, text, design, and everyday work.`,
            url: `${baseUrl}/kits`,
            about: { '@type': 'Thing', name: 'Free Online Browser Tools' },
            mainEntity: {
              '@type': 'ItemList',
              numberOfItems: KIT_CATEGORIES.length,
              itemListElement: KIT_CATEGORIES.map((category, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                name: `${category.name} Kits`,
                url: `${baseUrl}/kits/${category.slug}`,
              })),
            },
          }),
        }}
      />
      <script
        id="schema-breadcrumb-kits"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(baseUrl, [
              { name: 'Home', path: '/' },
              { name: 'Kits', path: '/kits' },
            ])
          ),
        }}
      />
      <Suspense fallback={<KitsDirectoryFallback />}>
        <KitsDirectory />
      </Suspense>
    </>
  )
}
