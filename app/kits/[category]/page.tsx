import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitCategoryPage } from '@/components/kits/KitCategoryPage'
import { KIT_CATEGORIES } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'

export const generateStaticParams = () => KIT_CATEGORIES.map((c) => ({ category: c.slug }))
export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category: slug } = await params
  const category = KIT_CATEGORIES.find((c) => c.slug === slug)
  if (!category) return {}
  return {
    title: slug === 'social-media' ? 'Social Media Tools — YouTube, TikTok & Reddit' : `${category.name} Kits — Free Browser Tools`,
    description: category.description,
    alternates: { canonical: `${SITE_URL}/kits/${category.slug}` },
    openGraph: { images: [SITE_HERO_IMAGE] },
  }
}
export default async function KitsCategory({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params
  if (!KIT_CATEGORIES.some((c) => c.slug === category)) notFound()
  return (
    <Suspense>
      <KitCategoryPage key={category} category={category} />
    </Suspense>
  )
}
