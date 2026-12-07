import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SEED_REPOS } from '@/lib/seed/repos'
import { RepoDetail } from '@/components/detail/RepoDetail'
import { safeJsonLd } from '@/lib/json-ld'
import { seoTitle, seoDescriptionWithName, breadcrumbJsonLd, jsonLdDescription, editToolApplicationCategory } from '@/lib/seo'
import { SITE_URL, buildItemOgImage } from '@/lib/site'

export const dynamicParams = true
export const revalidate = false

export async function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const repo = SEED_REPOS.find((r) => r.slug === slug)
  if (!repo) return { title: 'Editing Tool Not Found', robots: { index: false, follow: false } }
  const title = seoTitle(repo.name, repo.tagline)
  const seoDescriptionText = seoDescriptionWithName(repo.name, repo.description, repo.tagline)
  const ogImage = buildItemOgImage('edittool', repo.slug)
  return {
    title,
    description: seoDescriptionText,
    openGraph: {
      title,
      description: seoDescriptionText,
      type: 'article',
      siteName: 'AIHubTools',
      url: `${SITE_URL}/edittools/${repo.slug}`,
      images: [{ url: ogImage.url, width: ogImage.width, height: ogImage.height, type: 'image/png', alt: `${repo.name} - AIHubTools` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: seoDescriptionText,
      images: [ogImage.url],
    },
    alternates: {
      canonical: `${SITE_URL}/edittools/${repo.slug}`,
    },
  }
}

export default async function EditToolDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const repo = SEED_REPOS.find((r) => r.slug === slug)
  // Unknown slugs 404 at the middleware layer; this is the fallback.
  if (!repo) notFound()

  const jsonLd = repo ? {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: repo.name,
    description: jsonLdDescription(repo.description, repo.tagline),
    applicationCategory: editToolApplicationCategory(repo.category),
    applicationSubCategory: repo.category,
    operatingSystem: 'Web',
    ...(repo.tags?.length ? { keywords: repo.tags.join(', ') } : {}),
    ...(repo.pricing === 'free' || repo.pricing === 'open-source'
      ? {
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            url: repo.url,
          },
        }
      : {}),
    publisher: { '@id': `${SITE_URL}/#organization` },
    url: `${SITE_URL}/edittools/${repo.slug}`,
    sameAs: repo.url,
    datePublished: repo.createdAt,
    dateModified: repo.updatedAt,
  } : null

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
        />
      )}
      {repo && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(
              breadcrumbJsonLd(SITE_URL, [
                { name: 'Home', path: '/' },
                { name: 'Editing Tools', path: '/edittools' },
                { name: repo.name, path: `/edittools/${repo.slug}` },
              ])
            ),
          }}
        />
      )}
      <RepoDetail slug={slug} initial={repo ?? undefined} />
    </>
  )
}
