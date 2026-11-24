import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'My Mentoring Programs - AIHubTools',
  robots: { index: false, follow: false },
}

export default function MyMentoringLayout({ children }: { children: React.ReactNode }) {
  return children
}
