import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { Plus_Jakarta_Sans, Noto_Kufi_Arabic } from 'next/font/google'
import './globals.css'
import { AppProvider } from '@/lib/store'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { Navbar } from '@/components/layout/Navbar'
import { PromoBanner } from '@/components/layout/PromoBanner'
import { ChatBare } from '@/components/layout/ChatBare'
import { FooterGate } from '@/components/layout/FooterGate'
import { SupportReminder } from '@/components/layout/SupportReminder'
import { GlobalModals } from '@/components/layout/GlobalModals'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { PageviewTracker } from '@/components/analytics/PageviewTracker'
import { ChatBotClient as ChatBot } from '@/components/chat/ChatBotClient'
import { safeJsonLd } from '@/lib/json-ld'
import seedCounts from '@/lib/seed-counts.json'
import { KITS } from '@/lib/kits/catalog'

const roundDownTen = (n: number) => `${(Math.floor(n / 10) * 10).toLocaleString('en-US')}+`
const kitsCount = KITS.length
const totalResourcesLabel = roundDownTen(
  seedCounts.tools +
    seedCounts.devtools +
    seedCounts.repos +
    seedCounts.courses +
    seedCounts.offers +
    kitsCount
)

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
})

// Secondary bilingual font: do not preload so it never competes with above-the-fold
// Latin LCP resources; loads on demand when Arabic glyphs are rendered.
const arabic = Noto_Kufi_Arabic({
  subsets: ['arabic'],
  variable: '--font-arabic',
  display: 'swap',
  preload: false,
})

const baseUrl = SITE_URL

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  applicationName: 'AIHubTools',
  title: {
    default: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
    template: '%s | AIHubTools',
  },
  description: `Discover ${totalResourcesLabel} curated AI tools, developer tools, ${kitsCount} free browser kits, coding courses, tech offers, and a free AI Career Advisor on AIHubTools.`,
  authors: [{ name: 'Yahia Naim' }],
  creator: 'Yahia Naim',
  publisher: 'AIHubTools',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/favicon-48.png?v=6', sizes: '48x48', type: 'image/png' },
      { url: '/icons/favicon-96.png?v=6', sizes: '96x96', type: 'image/png' },
      { url: '/icons/favicon-192.png?v=6', sizes: '192x192', type: 'image/png' },
      { url: '/icons/favicon-512.png?v=6', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: [{ url: '/favicon.ico' }],
    apple: [{ url: '/icons/icon-180.png?v=6', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
    description: `Discover ${totalResourcesLabel} curated AI tools, developer tools, ${kitsCount} free browser kits, coding courses, tech offers, and a free AI Career Advisor on AIHubTools.`,
    url: baseUrl,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [
      {
        url: SITE_HERO_IMAGE,
        width: 1200,
        height: 630,
        alt: 'AIHubTools — Discover AI Tools, Dev Tools, Free Kits & Courses',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AIHubTools — AI Tools, Dev Tools, Free Kits & Courses',
    description: `Community-driven directory of AI tools, dev tools, ${kitsCount} free browser kits, coding courses, offers, and a free AI Career Advisor.`,
    images: [SITE_HERO_IMAGE],
    creator: '@yahianaim',
  },
  other: {
    'geo.region': 'MA',
    'geo.placename': 'Morocco',
  },
  verification: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION }
    : undefined,
  category: 'technology',
}

export const viewport: Viewport = {
  themeColor: '#FF6B00',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${jakarta.variable} ${arabic.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('ai-hunt-theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';}}catch(e){}})();`,
          }}
        />
        <script
          id="schema-website"
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              '@id': `${baseUrl}/#website`,
              name: 'AIHubTools',
              alternateName: ['AI Hub Tools', 'aihubtools.ma'],
              url: baseUrl,
              description: `AIHubTools is a community-driven directory of ${totalResourcesLabel} AI tools, developer tools, ${kitsCount} free browser kits, editing tools, coding courses, developer offers, and a free AI Career Advisor — built in Morocco for builders worldwide.`,
              inLanguage: 'en',
              publisher: { '@id': `${baseUrl}/#organization` },
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${baseUrl}/search?q={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
              audience: {
                '@type': 'Audience',
                audienceType: ['Developers', 'AI Practitioners', 'Tech Enthusiasts', 'Students in Morocco', 'Freelancers'],
                geographicArea: {
                  '@type': 'Country',
                  name: 'Morocco',
                },
              },
            }),
          }}
        />
        <script
          id="schema-organization"
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              '@id': `${baseUrl}/#organization`,
              name: 'AIHubTools',
              alternateName: ['AI Hub Tools', 'aihubtools.ma'],
              url: baseUrl,
              description: 'Community-curated directory of AI tools, developer tools, free browser kits, editing tools, coding courses, student perks, and an AI Career Advisor. Built in Morocco for learners and builders worldwide.',
              areaServed: ['Morocco', 'Worldwide'],
              knowsAbout: ['Artificial Intelligence Tools', 'Developer Tools', 'Free Online Browser Kits', 'Online Editing Tools', 'Coding Courses', 'Student Tech Perks', 'Career Roadmaps'],
              logo: {
                '@type': 'ImageObject',
                url: `${baseUrl}/icons/favicon-512.png`,
                width: 512,
                height: 512,
              },
              founder: {
                '@type': 'Person',
                name: 'Yahia Naim',
                sameAs: [
                  'https://www.crunchbase.com/person/yahia-naim',
                  'https://github.com/yahyanaim',
                  'https://x.com/yahianaim',
                ],
              },
              sameAs: [
                'https://www.producthunt.com/products/aihubtools',
                'https://www.crunchbase.com/organization/aihubtools',
                'https://www.indiehackers.com/product/aihubtools',
                'https://github.com/yahyanaim/AI-hub',
                'https://x.com/yahianaim',
                'https://www.instagram.com/yahia_naiiiim/',
                'https://www.facebook.com/yaaahya.naim/',
              ],
            }),
          }}
        />
        <script
          id="schema-navigation"
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              '@id': `${baseUrl}/#navigation`,
              name: 'AIHubTools Main Navigation',
              itemListElement: [
                {
                  '@type': 'SiteNavigationElement',
                  position: 1,
                  name: 'AI Tools',
                  description: `Browse ${roundDownTen(seedCounts.tools)} community-ranked AI tools by category and pricing.`,
                  url: `${baseUrl}/tools`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 2,
                  name: 'Dev Tools',
                  description: `Discover ${roundDownTen(seedCounts.devtools)} developer tools, APIs, frameworks, and cloud utilities.`,
                  url: `${baseUrl}/dev-tools`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 3,
                  name: 'Kits',
                  description: `${kitsCount} free browser tools for images, PDFs, code, text, and everyday work.`,
                  url: `${baseUrl}/kits`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 4,
                  name: 'Courses',
                  description: `Learn AI, coding, and data skills with ${roundDownTen(seedCounts.courses)} curated free and certificate courses.`,
                  url: `${baseUrl}/courses`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 5,
                  name: 'Offers',
                  description: 'Student perks, free cloud credits, fellowships, and developer offers.',
                  url: `${baseUrl}/offers`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 6,
                  name: 'AI Career Advisor',
                  description: 'Free AI Career Advisor, ATS CV builder, interactive learning calendar, and portfolio studio.',
                  url: `${baseUrl}/chat`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 7,
                  name: 'Editing Tools',
                  description: `Explore ${roundDownTen(seedCounts.repos)} free online photo, video, PDF, design, and audio editing tools.`,
                  url: `${baseUrl}/edittools`,
                },
                {
                  '@type': 'SiteNavigationElement',
                  position: 8,
                  name: 'About',
                  description: 'Learn how AIHubTools curates tools, courses, kits, and scholarships in Morocco and worldwide.',
                  url: `${baseUrl}/about`,
                },
              ],
            }),
          }}
        />
        {/* BreadcrumbList used to be declared here globally; it is wrong on
            non-listing pages, so per-section trails now live in the hub and
            detail page components instead. See lib/seo.ts breadcrumbJsonLd. */}
      </head>
      <body>
        <AppProvider>
          <div className="relative z-10 flex min-h-screen flex-col">
            <ChatBare>
              <PromoBanner />
            </ChatBare>
            <ChatBare showInKits>
              <Navbar />
            </ChatBare>
            <main className="flex-1">{children}</main>
            <ChatBare>
              <div className="container-page">
                <SupportReminder />
              </div>
            </ChatBare>
            <ChatBare showInKits>
              <FooterGate />
            </ChatBare>
          </div>
          <GlobalModals />
          <Analytics />
          <SpeedInsights />
          <PageviewTracker />
          {process.env.NEXT_PUBLIC_GA_ID && (
            <>
              <Script
                src={`https://www.googletagmanager.com/gtag/js?id=${process.env.NEXT_PUBLIC_GA_ID}`}
                strategy="lazyOnload"
              />
              <Script id="google-analytics" strategy="lazyOnload">
                {`window.dataLayer = window.dataLayer || [];function gtag(){dataLayer.push(arguments);}gtag('js', new Date());gtag('config', '${process.env.NEXT_PUBLIC_GA_ID}');`}
              </Script>
            </>
          )}
          <ChatBare>
            <ChatBot />
          </ChatBare>
        </AppProvider>
      </body>
    </html>
  )
}
