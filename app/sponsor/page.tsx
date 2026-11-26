import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { SEED_TOOLS, SEED_DEV_TOOLS, SEED_REPOS, SEED_COURSES, SEED_OFFERS } from '@/lib/seed'
import { safeJsonLd } from '@/lib/json-ld'
import { SponsorPageClient } from '@/components/sponsor/SponsorPageClient'

const baseUrl = SITE_URL
const totalResources =
  SEED_TOOLS.length + SEED_DEV_TOOLS.length + SEED_REPOS.length + SEED_COURSES.length + SEED_OFFERS.length

export const metadata: Metadata = {
  title: { absolute: 'Sponsor & Partner with AIHubTools — Media Kit' },
  description:
    'Reach 5,000+ monthly high-intent AI builders, software developers, and tech learners through native Liquid Glass partner sponsorships on AIHubTools.',
  openGraph: {
    title: 'Sponsor & Partner with AIHubTools',
    description:
      'Native B2B partner placements on AIHubTools — reaching high-intent developers, AI builders, and students in Morocco, MENA & globally.',
    url: `${baseUrl}/sponsor`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: `${baseUrl}/og.png`, width: 1200, height: 630, alt: 'Sponsor AIHubTools' }],
  },
  alternates: { canonical: `${baseUrl}/sponsor` },
}

export default function SponsorPage() {
  return (
    <>
      <script
        id="schema-sponsor"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Sponsor & Partner with AIHubTools',
            url: `${baseUrl}/sponsor`,
            description: 'Media kit and native B2B sponsorship opportunities on AIHubTools.',
          }),
        }}
      />
      <SponsorPageClient
        totalResources={totalResources}
        toolsCount={SEED_TOOLS.length}
        devToolsCount={SEED_DEV_TOOLS.length}
        coursesCount={SEED_COURSES.length}
      />
    </>
  )
}
