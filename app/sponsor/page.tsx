import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import {
  SEED_TOOLS,
  SEED_DEV_TOOLS,
  SEED_REPOS,
  SEED_COURSES,
  SEED_OFFERS,
} from '@/lib/seed'
import { safeJsonLd } from '@/lib/json-ld'
import { SponsorPageClient } from '@/components/sponsor/SponsorPageClient'

const baseUrl = SITE_URL

export const metadata: Metadata = {
  title: {
    absolute: 'Partner & Media Kit | AIHubTools',
  },
  description:
    'Sponsor AIHubTools to reach developers, AI builders, and tech students across Morocco, MENA, and global search with native Category #1 Pins, Homepage Bento features, and Newsletter placements.',
  openGraph: {
    title: 'Partner with AIHubTools — Media Kit & Sponsorships',
    description:
      'Put your AI tool, developer platform, or certification track in front of active builders with zero ad networks.',
    url: `${baseUrl}/sponsor`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: `${baseUrl}/og.png`, width: 1200, height: 630, alt: 'AIHubTools Partner & Media Kit' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Partner with AIHubTools — Media Kit & Sponsorships',
    description:
      'Native directory pins, homepage features, and newsletter sponsorships on AIHubTools.',
    images: [`${baseUrl}/og.png`],
  },
  alternates: { canonical: `${baseUrl}/sponsor` },
}

export default function SponsorPage() {
  const totalResources =
    SEED_TOOLS.length +
    SEED_DEV_TOOLS.length +
    SEED_REPOS.length +
    SEED_COURSES.length +
    SEED_OFFERS.length

  return (
    <>
      <script
        id="schema-sponsor"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Partner with AIHubTools — Media Kit',
            description:
              'Official B2B sponsorship packages and media kit for AIHubTools.',
            url: `${baseUrl}/sponsor`,
            isPartOf: {
              '@type': 'WebSite',
              name: 'AIHubTools',
              url: baseUrl,
            },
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
