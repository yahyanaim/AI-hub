import { Suspense } from 'react'
import type { Metadata } from 'next'
import { KitsDirectory } from '@/components/kits/KitsDirectory'
import { Footer } from '@/components/layout/Footer'
import { SITE_HERO_IMAGE, SITE_URL } from '@/lib/site'
import { KITS } from '@/lib/kits/catalog'

export const metadata: Metadata = {
  title: 'Kits — Free Tools for Images, PDF, Code & Everyday Work',
  description: `${KITS.length} free browser tools for images, PDFs, text, code, design and everyday calculations. Work locally on AIHubTools, without an account.`,
  alternates: { canonical: `${SITE_URL}/kits` },
  openGraph: { title: 'Kits — AIHubTools', url: `${SITE_URL}/kits`, images: [SITE_HERO_IMAGE] },
  twitter: { card: 'summary_large_image', images: [SITE_HERO_IMAGE] },
}
export default function KitsPage() {
  return (
    <>
      <Suspense>
        <KitsDirectory />
      </Suspense>
      <Footer />
    </>
  )
}
