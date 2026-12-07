import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { KitCategoryPage } from '@/components/kits/KitCategoryPage'
import { KIT_CATEGORIES } from '@/lib/kits/catalog'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'

export const generateStaticParams = () => KIT_CATEGORIES.map((c) => ({ category: c.slug }))
export function generateMetadata({ params }: { params: { category: string } }): Metadata {
  const category = KIT_CATEGORIES.find((c) => c.slug === params.category)
  if (!category) return {}
  return {
    title: `${category.name} Kits — Free Browser Tools`,
    description: category.description,
    alternates: { canonical: `${SITE_URL}/kits/${category.slug}` },
    openGraph: { images: [SITE_HERO_IMAGE] },
  }
}
export default function KitsCategory({ params }: { params: { category: string } }) {
  if (!KIT_CATEGORIES.some((c) => c.slug === params.category)) notFound()
  return (
    <Suspense>
      <KitCategoryPage key={params.category} category={params.category} />
    </Suspense>
  )
}
