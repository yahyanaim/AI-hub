import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'

const baseUrl = SITE_URL

// Static metadata for the standalone advisor so shared /chat links show the
// homepage hero on Facebook/WhatsApp/X previews. (page.tsx itself is a client
// component and cannot export metadata.)
export const metadata: Metadata = {
  title: 'AI Career Advisor',
  description:
    'Chat with the free AI Career Advisor on AIHubTools: build your interactive learning roadmap, review your ATS CV, and discover tools and courses for your goals.',
  alternates: {
    canonical: `${baseUrl}/chat`,
  },
  openGraph: {
    title: 'AI Career Advisor | AIHubTools',
    description:
      'Your free AI coach for career roadmaps, ATS CV reviews, portfolio building, and curated courses on AIHubTools.',
    url: `${baseUrl}/chat`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [
      {
        url: SITE_HERO_IMAGE,
        width: 1200,
        height: 630,
        alt: 'AI Career Advisor on AIHubTools',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Career Advisor | AIHubTools',
    description:
      'Your free AI coach for career roadmaps, ATS CV reviews, and curated courses on AIHubTools.',
    images: [SITE_HERO_IMAGE],
  },
}

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="sr-only">AI Career Advisor on AIHubTools</h1>
      <script
        id="schema-webapp-chat"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'AIHubTools AI Career Advisor',
            url: `${baseUrl}/chat`,
            description:
              'Free AI Career Advisor, interactive weekly learning calendar, ATS CV builder, LaTeX CV editor, and developer portfolio studio.',
            applicationCategory: 'EducationalApplication',
            operatingSystem: 'Web browser',
            isAccessibleForFree: true,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          }),
        }}
      />
      <script
        id="schema-breadcrumb-chat"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(baseUrl, [
              { name: 'Home', path: '/' },
              { name: 'AI Career Advisor', path: '/chat' },
            ])
          ),
        }}
      />
      {children}
    </>
  )
}
