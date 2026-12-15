import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'My Mentoring Programs',
  description: 'Track your mentoring applications, partner vouchers, sessions, and certification scholarships on AIHubTools.',
  alternates: { canonical: `${SITE_URL}/my-mentoring` },
  robots: { index: false, follow: false },
}

export default function MyMentoringLayout({ children }: { children: React.ReactNode }) {
  return children
}
