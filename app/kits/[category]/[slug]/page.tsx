import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { KitWorkspace } from '@/components/kits/KitWorkspace'
import { getKit, KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export const generateStaticParams = () => KITS.map((k) => ({ category: k.category, slug: k.slug }))
export function generateMetadata({
  params,
}: {
  params: { category: string; slug: string }
}): Metadata {
  const kit = getKit(params.slug)
  if (!kit || kit.category !== params.category) return {}
  return {
    title: `${kit.name} — Free Kit`,
    description: kit.description,
    alternates: { canonical: SITE_URL + kitHref(kit) },
    openGraph: { title: `${kit.name} — AIHubTools Kits`, images: [SITE_HERO_IMAGE] },
  }
}
export default function KitPage({ params }: { params: { category: string; slug: string } }) {
  const kit = getKit(params.slug)
  if (!kit || kit.category !== params.category) notFound()
  const category = KIT_CATEGORIES.find((c) => c.slug === kit.category)!
  return (
    <div>
      <nav
        aria-label="Breadcrumb"
        className="mb-5 flex flex-wrap items-center gap-2 border-b border-border pb-4 text-[11px] text-muted-foreground"
      >
        <Link href="/kits" className="hover:text-brand-orange">
          Kits
        </Link>
        <span>/</span>
        <Link href={`/kits/${kit.category}`} className="hover:text-brand-orange">
          {category.name}
        </Link>
        <span>/</span>
        <span aria-current="page" className="text-foreground">
          {kit.name}
        </span>
      </nav>
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="liquid-glass-control flex h-10 w-10 items-center justify-center rounded-xl text-brand-orange">
            <FacetedGlyph kind={category.icon} size={21} />
          </span>
          <h1 className="font-heading text-xl font-bold tracking-tight sm:text-2xl">{kit.name}</h1>
          <span className="ml-auto flex items-center gap-1.5 rounded-full bg-secondary/60 px-3 py-1.5 text-[10px] text-muted-foreground">
            <FacetedGlyph kind="lock" size={11} />
            Local processing
          </span>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {kit.description}
        </p>
      </header>
      <KitWorkspace key={kit.slug} kit={kit} />
      <section className="mt-10 border-t border-border pt-6">
        <h2 className="mb-4 text-sm font-semibold">More {category.name.toLowerCase()} kits</h2>
        <div className="flex flex-wrap gap-2">
          {KITS.filter((k) => k.category === kit.category && k.slug !== kit.slug)
            .slice(0, 8)
            .map((k) => (
              <Link
                prefetch={false}
                href={kitHref(k)}
                key={k.slug}
                className="liquid-glass-control rounded-full px-4 py-2 text-xs"
              >
                {k.name}
              </Link>
            ))}
        </div>
      </section>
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
    </div>
  )
}
