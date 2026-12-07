import type { Metadata } from 'next'
import { redirect, notFound } from 'next/navigation'
import { findDevToolBySlug } from '@/lib/server/index-dev-tools'
import { DEVTOOL_CATEGORY_LABELS } from '@/types'
import { DevToolDetail } from '@/components/detail/DevToolDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd, jsonLdDescription } from '@/lib/seo'
import { SITE_URL, buildItemOgImage } from '@/lib/site'

export const dynamicParams = true
export const revalidate = false

export async function generateStaticParams() {
  return []
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}): Promise<Metadata> {
  const { category, slug } = await params
  const tool = findDevToolBySlug(slug)
  if (!tool) return { title: 'Dev Tool Not Found', robots: { index: false, follow: false } }

  // Never redirect() inside generateMetadata — it throws during metadata
  // generation. The page component handles the canonical redirect; here we
  // point crawlers at the canonical URL and keep it out of the index to
  // avoid duplicate content under the wrong category.
  if (tool.category !== category) {
    const canonical = `${SITE_URL}/dev-tools/${tool.category}/${tool.slug}`
    return {
      title: `${tool.name} - ${tool.tagline}`,
      robots: { index: false, follow: true },
      alternates: { canonical },
      openGraph: { url: canonical },
    }
  }
  const seoDescriptionText = seoDescriptionWithName(tool.name, tool.description, tool.tagline)
  const title = seoTitle(tool.name, tool.tagline)
  const ogImage = buildItemOgImage('devtool', tool.slug)
  return {
    title,
    description: seoDescriptionText,
    openGraph: {
      title,
      description: seoDescriptionText,
      type: 'article',
      siteName: 'AIHubTools',
      url: `${SITE_URL}/dev-tools/${tool.category}/${tool.slug}`,
      images: [{ url: ogImage.url, width: ogImage.width, height: ogImage.height, type: 'image/png', alt: `${tool.name} - AIHubTools` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.url],
    },
    alternates: {
      canonical: `${SITE_URL}/dev-tools/${tool.category}/${tool.slug}`,
    },
  }
}

export default async function DevToolDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}) {
  const { category, slug } = await params
  const tool = findDevToolBySlug(slug)

  if (!tool) notFound()

  if (tool.category !== category) {
    redirect(`/dev-tools/${tool.category}/${tool.slug}`)
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: tool.name,
    description: jsonLdDescription(tool.description, tool.tagline),
    applicationCategory: 'DeveloperApplication',
    applicationSubCategory: tool.category,
    operatingSystem: 'Cross-platform',
    ...(tool.tags?.length ? { keywords: tool.tags.join(', ') } : {}),
    ...(tool.pricing === 'free' || tool.pricing === 'open-source'
      ? {
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            url: tool.url,
          },
        }
      : {}),
    publisher: { '@id': `${SITE_URL}/#organization` },
    url: `${SITE_URL}/dev-tools/${tool.category}/${tool.slug}`,
    sameAs: tool.url,
    datePublished: tool.createdAt,
    dateModified: tool.updatedAt,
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
              { name: 'Dev Tools', path: '/dev-tools' },
              { name: DEVTOOL_CATEGORY_LABELS[tool.category] ?? tool.category, path: `/dev-tools/${tool.category}` },
              { name: tool.name, path: `/dev-tools/${tool.category}/${tool.slug}` },
            ])
          ),
        }}
      />
      <DevToolDetail slug={slug} initial={tool} />
    </>
  )
}