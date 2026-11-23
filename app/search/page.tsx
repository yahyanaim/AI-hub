import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { Suspense } from 'react'
import { SearchView } from '@/components/search/SearchView'

const baseUrl = SITE_URL

export const metadata: Metadata = {
  title: 'Search AI Tools & Developer Resources',
  description: 'Search across AI tools, developer tools, open-source GitHub repos, and coding courses. Find the best developer resources on AIHubTools.',
  alternates: { canonical: `${baseUrl}/search` },
  robots: { index: false, follow: true },
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="container-page py-16 text-center text-muted-foreground">Loading…</div>}>
      <SearchView />
    </Suspense>
  )
}
