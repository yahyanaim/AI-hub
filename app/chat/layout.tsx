import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'

// Static metadata for the standalone advisor so shared /chat links show the
// homepage hero on Facebook/WhatsApp/X previews. (page.tsx itself is a client
// component and cannot export metadata.)
export const metadata: Metadata = {
  title: 'AI Career Advisor',
  description:
    'Chat with the free AI Career Advisor on AIHubTools: build your career roadmap and discover the AI tools, dev tools and courses that fit your goals.',
  alternates: {
    canonical: `${SITE_URL}/chat`,
  },
  openGraph: {
    title: 'AI Career Advisor, AIHubTools',
    description:
      'Your free AI coach for skills, tools and courses, powered by the AIHubTools community.',
    url: `${SITE_URL}/chat`,
    siteName: 'AIHubTools',
    type: 'website',
    images: [
      {
        url: SITE_HERO_IMAGE,
        width: 1200,
        height: 630,
        alt: 'AI Career Advisor, AIHubTools',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AI Career Advisor, AIHubTools',
    description:
      'Your free AI coach for skills, tools and courses, powered by the AIHubTools community.',
    images: [SITE_HERO_IMAGE],
  },
}

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return children
}
