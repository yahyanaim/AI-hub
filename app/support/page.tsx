import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { SupportPage } from '@/components/layout/SupportPage'

const baseUrl = SITE_URL

export const metadata: Metadata = {
  title: { absolute: 'Support AIHubTools - Buy me a coffee' },
  description: 'Support AIHubTools via PayPal or direct bank transfer (CIH). Keep the platform free, ad-free, and independent.',
  openGraph: {
    title: 'Support AIHubTools - Buy me a coffee',
    description: 'Support AIHubTools via PayPal or direct bank transfer (CIH).',
    url: `${baseUrl}/support`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'Support AIHubTools' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Support AIHubTools - Buy me a coffee',
    description: 'Support AIHubTools via PayPal or direct bank transfer (CIH).',
    images: [SITE_HERO_IMAGE],
  },
  alternates: { canonical: `${baseUrl}/support` },
}

export default function Support() {
  return <SupportPage />
}
