import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { getTopTools, TOOLS_COUNT, TOOL_CATEGORY_COUNTS } from '@/lib/server/index-tools'
import { getTopDevTools, DEV_TOOLS_COUNT } from '@/lib/server/index-dev-tools'
import { getTopRepos, REPOS_COUNT } from '@/lib/server/index-repos'
import { COURSES_COUNT } from '@/lib/server/index-courses'
import { OFFERS_COUNT } from '@/lib/server/index-offers'
import { HomeView } from '@/components/home/HomeView'
import { PartnersMarquee } from '@/components/layout/PartnersMarquee'
import { HOME_FAQS } from '@/components/home/FaqSection'
import { safeJsonLd } from '@/lib/json-ld'

export const metadata: Metadata = {
  title: {
    absolute: 'AIHubTools, AI Tools, Dev Tools, Editing Tools & Courses',
  },
  description:
    'AIHubTools (AIHubTools) is a Morocco-first directory to discover 2,700+ AI tools, developer tools, editing tools, coding courses, and developer offers. Free and community-ranked.',
  openGraph: {
    title: 'AIHubTools, AI Tools, Dev Tools, Editing Tools & Courses',
    description:
      'Morocco-first directory of 2,700+ AI tools, dev tools, editing tools, coding courses, and developer offers. Free, ranked by the community.',
    url: SITE_URL,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [
      {
        url: `${SITE_URL}/og-hero.png`,
        width: 1200,
        height: 630,
        alt: 'AIHubTools homepage, discover AI tools, dev tools, courses and developer resources',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AIHubTools, AI Tools, Dev Tools, Editing Tools & Courses',
    description:
      'Morocco-first directory of AI tools, dev tools, editing tools, coding courses and developer offers. Free, ranked by the community.',
    images: [`${SITE_URL}/og-hero.png`],
  },
  alternates: { canonical: SITE_URL },
}

export default function HomePage() {
  // Server-rendered first paint for crawlers: pre-sorted top-ranked items + counts.
  // Sorts mirror HomeView exactly so hydration never reshuffles the grid.
  const initialTools = getTopTools(12)
  const initialDevTools = getTopDevTools(8)
  const initialRepos = getTopRepos(8)
  const initialCounts = {
    tools: TOOLS_COUNT,
    devTools: DEV_TOOLS_COUNT,
    repos: REPOS_COUNT,
    courses: COURSES_COUNT,
    offers: OFFERS_COUNT,
  }
  return (
    <>
      <script
        id="schema-faq-home"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: HOME_FAQS.map((faq) => ({
              '@type': 'Question',
              name: faq.q,
              acceptedAnswer: { '@type': 'Answer', text: faq.a },
            })),
          }),
        }}
      />
      <HomeView
        initialTools={initialTools}
        initialDevTools={initialDevTools}
        initialRepos={initialRepos}
        initialCounts={initialCounts}
        initialCategoryCounts={TOOL_CATEGORY_COUNTS}
      />
      {/* Server-rendered: keeps the 20 crawlable directory links in the home
          HTML with zero client JS. Previously this lived behind MarqueeGate in
          the root layout, which dragged the whole seed catalogue into the
          global client bundle (audit §6.1). */}
      <div className="container-page">
        <PartnersMarquee />
      </div>
    </>
  )
}
