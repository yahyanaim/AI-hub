import type { Metadata } from 'next'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { GoalFinder } from '@/components/goal/GoalFinder'
import { FacetedArt } from '@/components/ui/FacetedArt'
import { safeJsonLd } from '@/lib/json-ld'

const baseUrl = SITE_URL

export const metadata: Metadata = {
  title: 'Find AI Tools by Goal - Describe It, Get Matches',
  description:
    'Start with your goal and get matched AI tools from our catalogue. See why each matched, compare pricing, or ask the AI for guidance. Free, no account needed.',
  openGraph: {
    title: 'Find AI Tools by Goal - AIHubTools',
    description:
      'Describe what you want to accomplish and get matched tools with honest match reasons.',
    url: `${baseUrl}/find-by-goal`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'Find AI tools by goal' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Find AI Tools by Goal - AIHubTools',
    description: 'Describe your goal, get matched AI tools with match reasons.',
    images: [SITE_HERO_IMAGE],
  },
  alternates: { canonical: `${baseUrl}/find-by-goal` },
}

export default function FindByGoalPage() {
  return (
    <>
      <script
        id="schema-howto-goal"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: 'Find the right AI tool for your goal',
            description:
              'Describe your goal, review matched catalogue listings, and compare options.',
            step: [
              { '@type': 'HowToStep', position: 1, name: 'Start with the outcome', text: 'Describe the work in your own words.' },
              { '@type': 'HowToStep', position: 2, name: 'Review what matched', text: 'See real catalogue listings and matched terms.' },
              { '@type': 'HowToStep', position: 3, name: 'Explore the tradeoffs', text: 'Compare pricing and open the detail page that fits.' },
            ],
          }),
        }}
      />
      <div className="container-page pb-8 pt-8 md:pt-10">
        <section
          aria-label="Find the best AI tool for your goal"
          className="relative mb-7 overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8 sm:py-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-brand-orange/15 blur-3xl"
          />

          <div className="relative flex items-center justify-between gap-6">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
                  Find the best AI tool for your goal
                </h1>
                <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/50 bg-brand-orange/25 px-3 py-1 text-xs font-semibold leading-none text-amber-100">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    className="h-3.5 w-3.5 shrink-0"
                  >
                    <path d="M8 2 14 5.2 8 8.4 2 5.2 8 2Z" fill="currentColor" />
                    <path
                      d="M2.5 8.2 8 11.1 13.5 8.2M2.5 11 8 13.9 13.5 11"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  The goal-first finder
                </span>
              </div>
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-[15px]">
                Start with the outcome. Explore real directory listings, see why
                they matched, compare available details, and find a path that fits.
              </p>
            </div>

            <div
              aria-hidden="true"
              className="hidden shrink-0 items-center justify-center sm:flex"
            >
              <FacetedArt
                kind="banner-layers"
                size={156}
                className="h-[104px] w-[132px] md:h-[116px] md:w-[148px]"
              />
            </div>
          </div>
        </section>
        <GoalFinder />
      </div>
    </>
  )
}
