import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { KitToolFrame } from '@/components/kits/KitToolFrame'
import { getKit, KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { FLAGSHIP_KIT_SEO, kitSchemaCategory } from '@/lib/kits/seo-profiles'
import { SITE_URL, buildItemOgImage } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd, seoDescription } from '@/lib/seo'

const baseUrl = SITE_URL

export const generateStaticParams = () =>
  KITS.map((kit) => ({ category: kit.category, slug: kit.slug }))

function buildKitDescription(kitName: string, categoryName: string, baseDesc: string): string {
  const raw = `Use ${kitName} free online in the ${categoryName} Kits workspace on AIHubTools. ${baseDesc} Runs locally in your browser with no account required.`
  return seoDescription(raw, baseDesc, 158)
}

function buildKitFaqs(kitName: string, categoryName: string) {
  return [
    {
      q: `Is ${kitName} free to use on AIHubTools?`,
      a: `Yes. ${kitName} is completely free to use in the ${categoryName} Kits suite on AIHubTools with no paid subscription or watermarks.`,
    },
    {
      q: `Are my files private when using ${kitName}?`,
      a: `Yes. ${kitName} runs directly inside your browser so your files and text stay on your own device and are never uploaded to an external server.`,
    },
    {
      q: `Do I need to install software or create an account to use ${kitName}?`,
      a: `No installation is needed. ${kitName} works directly in modern desktop and mobile browsers on Windows, macOS, Linux, iOS, and Android.`,
    },
  ]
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
  const flagship = FLAGSHIP_KIT_SEO[kit.slug]
  const title = flagship?.title ?? `${kit.name} — Free Online Tool`
  const description = flagship
    ? seoDescription(flagship.description, kit.description, 158)
    : buildKitDescription(kit.name, categoryName, kit.description)
  const keywords = flagship ? [...new Set([...flagship.keywords, ...(kit.keywords ?? [])])] : kit.keywords
  const ogImage = buildItemOgImage('kit', kit.slug)
  const url = baseUrl + kitHref(kit)
  return {
    title,
    description,
    keywords,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} | AIHubTools`,
      description,
      url,
      siteName: 'AIHubTools',
      type: 'website',
      locale: 'en_US',
      images: [{ url: ogImage.url, width: ogImage.width, height: ogImage.height, type: 'image/png', alt: `${kit.name} on AIHubTools Kits` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${kit.name} | AIHubTools Kits`,
      description,
      images: [ogImage.url],
    },
  }
}

export default async function KitPage({ params }: { params: Promise<{ category: string; slug: string }> }) {
  const { category, slug } = await params
  const kit = getKit(slug)
  if (!kit || kit.category !== category) notFound()
  const cat = KIT_CATEGORIES.find((c) => c.slug === category)
  const categoryName = cat?.name ?? category
  const flagship = FLAGSHIP_KIT_SEO[kit.slug]
  const description = flagship
    ? seoDescription(flagship.description, kit.description, 158)
    : buildKitDescription(kit.name, categoryName, kit.description)
  const faqs = flagship?.faqs ?? buildKitFaqs(kit.name, categoryName)
  const steps = flagship?.steps ?? [
    `Select or drop your files/text into the ${kit.name} workspace above.`,
    'Adjust any available options or settings to match your output needs.',
    'Preview the result immediately and copy or download the output — free on AIHubTools.',
  ]
  const ogImage = buildItemOgImage('kit', kit.slug)
  const siblings = KITS.filter((item) => item.category === category && item.slug !== kit.slug)
  const startIdx = Math.max(0, KITS.findIndex((item) => item.slug === kit.slug)) % Math.max(1, siblings.length)
  const relatedKits = [...siblings.slice(startIdx), ...siblings.slice(0, startIdx)].slice(0, 6)

  return (
    <>
      <KitToolFrame key={kit.slug} kit={kit} />
      <aside className="mx-auto mt-6 w-full max-w-5xl px-1 pb-4">
        <details className="group rounded-2xl border border-border/70 bg-card/60 px-5 py-3.5 backdrop-blur-md transition-colors open:bg-card/85">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
            <span>About {kit.name}, How to Use &amp; FAQ</span>
            <span className="text-[11px] font-medium text-brand-orange group-open:hidden">
              Show guide
            </span>
            <span className="hidden text-[11px] font-medium text-muted-foreground group-open:inline">
              Hide guide
            </span>
          </summary>
          <div className="mt-4 space-y-5 border-t border-border/60 pt-4 text-sm text-muted-foreground">
            {flagship?.highlights && flagship.highlights.length > 0 && (
              <div>
                <h2 className="font-heading text-sm font-semibold text-foreground">
                  Why use {kit.name} on AIHubTools
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
                  {flagship.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h2 className="font-heading text-sm font-semibold text-foreground">
                How to use {kit.name}
              </h2>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed">
                {steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div>
              <h2 className="font-heading text-sm font-semibold text-foreground">
                Frequently Asked Questions
              </h2>
              <dl className="mt-2 space-y-2.5 text-xs leading-relaxed">
                {faqs.map((faq) => (
                  <div key={faq.q}>
                    <dt className="font-semibold text-foreground">{faq.q}</dt>
                    <dd className="mt-0.5 text-muted-foreground">{faq.a}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {relatedKits.length > 0 && (
              <div>
                <h2 className="font-heading text-sm font-semibold text-foreground">
                  Related {categoryName} Kits
                </h2>
                <nav aria-label={`Related ${categoryName} Kits`} className="mt-2 flex flex-wrap gap-2">
                  {relatedKits.map((related) => (
                    <Link
                      key={related.slug}
                      href={kitHref(related)}
                      className="rounded-full border border-border/80 bg-background/70 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-brand-orange/50 hover:text-brand-orange"
                    >
                      {related.name}
                    </Link>
                  ))}
                  <Link
                    href={`/kits/${category}`}
                    className="rounded-full border border-brand-orange/40 bg-brand-orange/10 px-3 py-1 text-xs font-semibold text-brand-orange hover:bg-brand-orange/20"
                  >
                    All {categoryName} Kits →
                  </Link>
                </nav>
              </div>
            )}
          </div>
        </details>
      </aside>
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
            applicationCategory: kitSchemaCategory(category),
            operatingSystem: 'Web browser',
            browserRequirements: 'Requires JavaScript and a modern web browser',
            isAccessibleForFree: true,
            screenshot: ogImage.url,
            publisher: { '@id': `${baseUrl}/#organization` },
            ...(flagship?.highlights?.length ? { featureList: flagship.highlights } : {}),
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }),
        }}
      />
      <script
        id={`schema-faq-kit-${kit.slug}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.q,
              acceptedAnswer: { '@type': 'Answer', text: faq.a },
            })),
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
