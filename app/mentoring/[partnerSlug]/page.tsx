import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { SITE_URL } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'
import { listPublicProgramsByPartnerSlug } from '@/lib/server/mentoring/store'
import { PartnerMentoringSection } from '@/components/mentoring/PartnerMentoringSection'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: { partnerSlug: string }
}): Promise<Metadata> {
  const { partner, programs } = await listPublicProgramsByPartnerSlug(params.partnerSlug)
  if (!partner || programs.length === 0) {
    return {
      title: 'Mentoring Program Not Available',
      robots: { index: false, follow: false },
    }
  }
  const url = `${SITE_URL}/mentoring/${partner.slug}`
  return {
    title: `${partner.name} Mentoring & Certification Scholarships - AIHubTools`,
    description: `Explore official ${partner.name} mentoring cohorts, learning tracks, and certification scholarship programs on AIHubTools.`,
    alternates: { canonical: url },
    openGraph: {
      title: `${partner.name} Mentoring & Certification Scholarships`,
      description: partner.description,
      url,
    },
  }
}

export default async function PartnerMentoringPage({
  params,
}: {
  params: { partnerSlug: string }
}) {
  const { partner, programs } = await listPublicProgramsByPartnerSlug(params.partnerSlug)
  if (!partner || programs.length === 0) {
    notFound()
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(SITE_URL, [
              { name: 'Home', path: '/' },
              { name: `${partner.name} Mentoring`, path: `/mentoring/${partner.slug}` },
            ])
          ),
        }}
      />
      <div className="mb-4 text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          Home
        </Link>{' '}
        / <span className="text-slate-800 dark:text-slate-200">{partner.name} Mentoring</span>
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {partner.name} Mentoring &amp; Certification Scholarships
      </h1>
      <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
        {partner.description}
      </p>

      <PartnerMentoringSection partnerSlug={partner.slug} initialBundles={programs} />
    </main>
  )
}
