import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { findToolByCategorySlug, getRelatedTools } from '@/lib/server/index-tools'
import { TOOL_CATEGORY_LABELS } from '@/types'
import { ToolDetail } from '@/components/detail/ToolDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd, jsonLdDescription, toolApplicationCategory } from '@/lib/seo'
import { SITE_URL, buildItemOgImage } from '@/lib/site'

export const dynamicParams = true
export const revalidate = false

export async function generateStaticParams() {
  return []
}

async function findTool(category: string, slug: string) {
  return findToolByCategorySlug(category, slug)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}): Promise<Metadata> {
  const { category, slug } = await params
  const tool = await findTool(category, slug)
  if (!tool) return { title: 'Tool Not Found', robots: { index: false, follow: false } }
  const title = seoTitle(tool.name, tool.tagline)
  const seoDescriptionText = seoDescriptionWithName(tool.name, tool.description, tool.tagline)
  const ogImage = buildItemOgImage('tool', tool.slug)
  return {
    title,
    description: seoDescriptionText,
    openGraph: {
      title,
      description: seoDescriptionText,
      type: 'article',
      siteName: 'AIHubTools',
      url: `${SITE_URL}/tools/${tool.category}/${tool.slug}`,
      images: [{ url: ogImage.url, width: ogImage.width, height: ogImage.height, type: 'image/png', alt: `${tool.name} - AIHubTools` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.url],
    },
    alternates: {
      canonical: `${SITE_URL}/tools/${tool.category}/${tool.slug}`,
    },
  }
}

export default async function ToolDetailPage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>
}) {
  const { category, slug } = await params
  const tool = await findTool(category, slug)
  // Unknown slugs 404 at the middleware layer; this is the fallback.
  if (!tool) notFound()
  // Same-category neighbours for the Related tools block: real internal links
  // computed on the server via O(1) pre-sorted category index.
  const relatedTools = tool ? getRelatedTools(tool.category, tool.slug, 4) : []

  const jsonLd = tool
    ? {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: tool.name,
        description: jsonLdDescription(tool.description, tool.tagline),
        applicationCategory: toolApplicationCategory(tool.category),
        applicationSubCategory: tool.category,
        operatingSystem: 'Web',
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
        url: `${SITE_URL}/tools/${tool.category}/${tool.slug}`,
        sameAs: tool.url,
        datePublished: tool.createdAt,
        dateModified: tool.updatedAt,
      }
    : null

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
      )}
      {tool && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(
              breadcrumbJsonLd(SITE_URL, [
                { name: 'Home', path: '/' },
                { name: 'AI Tools', path: '/tools' },
                { name: TOOL_CATEGORY_LABELS[tool.category] ?? tool.category, path: `/tools/${tool.category}` },
                { name: tool.name, path: `/tools/${tool.category}/${tool.slug}` },
              ])
            ),
          }}
        />
      )}
      <ToolDetail slug={slug} initial={tool ?? undefined} relatedTools={relatedTools} />
    </>
  )
}
