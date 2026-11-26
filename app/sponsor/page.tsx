import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { SEED_TOOLS, SEED_DEV_TOOLS, SEED_REPOS, SEED_COURSES, SEED_OFFERS } from '@/lib/seed'
import { safeJsonLd } from '@/lib/json-ld'
import { SponsorPageClient } from '@/components/sponsor/SponsorPageClient'

const baseUrl = SITE_URL
const totalResources =
  SEED_TOOLS.length + SEED_DEV_TOOLS.length + SEED_REPOS.length + SEED_COURSES.length + SEED_OFFERS.length

export const metadata: Metadata = {
  title: { absolute: 'Partnerships & Media Kit — AIHubTools' },
  description:
    'Partner with AIHubTools through clearly labeled native placements across our AI tools directory, developer catalog, weekly newsletter, and student scholarship tracks.',
  openGraph: {
    title: 'Partnerships & Media Kit — AIHubTools',
    description:
      'Native placements for developer tools, AI platforms, cloud services, and educational programs reaching builders across Morocco, MENA, and globally.',
    url: `${baseUrl}/sponsor`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: `${baseUrl}/og.png`, width: 1200, height: 630, alt: 'Partner with AIHubTools' }],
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
