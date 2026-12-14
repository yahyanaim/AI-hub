import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { getTopTools, TOOLS_COUNT, TOOL_CATEGORY_COUNTS } from '@/lib/server/index-tools'
import { getTopDevTools, DEV_TOOLS_COUNT } from '@/lib/server/index-dev-tools'
import { getTopRepos, REPOS_COUNT } from '@/lib/server/index-repos'
import { COURSES_COUNT } from '@/lib/server/index-courses'
import { OFFERS_COUNT } from '@/lib/server/index-offers'
import { KITS } from '@/lib/kits/catalog'
import { HomeView } from '@/components/home/HomeView'
import { PartnersMarquee } from '@/components/layout/PartnersMarquee'
import { HOME_FAQS } from '@/components/home/FaqSection'
import { safeJsonLd } from '@/lib/json-ld'

const kitsCount = KITS.length
const totalResourcesLabel = `${(
  Math.floor(
    (TOOLS_COUNT + DEV_TOOLS_COUNT + REPOS_COUNT + COURSES_COUNT + OFFERS_COUNT + kitsCount) / 10
  ) * 10
).toLocaleString('en-US')}+`

export const metadata: Metadata = {
  title: {
    absolute: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
  },
  description: `Discover ${totalResourcesLabel} curated AI tools, developer tools, ${kitsCount} free browser kits, coding courses, tech offers, and a free AI Career Advisor on AIHubTools.`,
  openGraph: {
    title: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
    description: `Discover ${totalResourcesLabel} curated AI tools, developer tools, ${kitsCount} free browser kits, coding courses, tech offers, and a free AI Career Advisor on AIHubTools.`,
    url: SITE_URL,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [
      {
        url: SITE_HERO_IMAGE,
        width: 1200,
        height: 630,
        alt: 'AIHubTools — Discover AI tools, dev tools, free kits, courses and developer offers',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
    description: `Discover ${totalResourcesLabel} curated AI tools, dev tools, ${kitsCount} free browser kits, coding courses, and developer offers on AIHubTools.`,
    images: [SITE_HERO_IMAGE],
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
    kits: KITS.length,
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
      {/* Server-rendered logo carousel; catalog data stays outside the client bundle. */}
      <div className="container-page">
        <PartnersMarquee />
      </div>
    </>
  )
}
