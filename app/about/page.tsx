import type { Metadata } from 'next'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { SITE_URL } from '@/lib/site'
import { SEED_TOOLS, SEED_DEV_TOOLS, SEED_REPOS, SEED_COURSES, SEED_OFFERS } from '@/lib/seed'
import { safeJsonLd } from '@/lib/json-ld'

const baseUrl = SITE_URL
const totalEntries =
  SEED_TOOLS.length + SEED_DEV_TOOLS.length + SEED_REPOS.length + SEED_COURSES.length + SEED_OFFERS.length

export const metadata: Metadata = {
  title: { absolute: 'About AIHubTools — Curated AI Directory, Career Advisor & Learning Hub' },
  description:
    'AIHubTools is a Morocco-first global hub for curated AI tools, dev tools, structured courses, student offers, an AI Career Advisor with interactive learning calendars, and mentoring scholarships.',
  openGraph: {
    title: 'About AIHubTools',
    description:
      'Discover curated AI tools, dev tools, courses, interactive learning calendars, ATS CV tools, and mentoring programs built by Yahia Naim.',
    url: `${baseUrl}/about`,
    siteName: 'AIHubTools',
    type: 'website',
    locale: 'en_US',
    images: [{ url: `${baseUrl}/og.png`, width: 1200, height: 630, alt: 'About AIHubTools' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'About AIHubTools',
    description:
      'Curated AI & developer directory, AI Career Advisor, Interactive Learning Calendars, and Mentoring Scholarships.',
    images: [`${baseUrl}/og.png`],
  },
  alternates: { canonical: `${baseUrl}/about` },
}

const PILLARS = [
  {
    icon: 'sparkles' as const,
    title: 'Curated Resource Directory',
    href: '/tools',
    cta: 'Explore directory',
    description: `${totalEntries.toLocaleString()}+ hand-reviewed AI tools, developer stacks, open-source editing tools, structured courses, and verified student offers — zero paid placements.`,
  },
  {
    icon: 'calendar' as const,
    title: 'AI Career Advisor & Learning Calendar',
    href: '/chat',
    cta: 'Open Career Advisor',
    description:
      'Turn any career goal into a lesson-by-lesson interactive weekly calendar grounded in verified courses, complete with progress tracking and Google Calendar / .ics export.',
  },
  {
    icon: 'file' as const,
    title: 'ATS CV Review & Portfolio Studio',
    href: '/chat',
    cta: 'Build CV & Portfolio',
    description:
      'Analyze your resume for ATS compatibility, rewrite bullets with measurable impact, and generate a clean hosted developer portfolio linked to your profile.',
  },
  {
    icon: 'award' as const,
    title: 'Mentoring & Certification Scholarships',
    href: '/courses',
    cta: 'Browse learning tracks',
    description:
      'Guided learning tracks and partner certification scholarship programs (including Cisco Networking Academy & Coursera access pathways) designed for students and career switchers.',
  },
] as const

export default function AboutPage() {
  const stats = [
    { label: 'AI Tools', value: SEED_TOOLS.length.toLocaleString() },
    { label: 'Dev Tools', value: SEED_DEV_TOOLS.length.toLocaleString() },
    { label: 'Editing Tools', value: SEED_REPOS.length.toLocaleString() },
    { label: 'Courses & Offers', value: (SEED_COURSES.length + SEED_OFFERS.length).toLocaleString() },
  ]

  return (
    <>
      <script
        id="schema-about"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'AboutPage',
            name: 'About AIHubTools',
            description:
              'Curated AI tools, developer resources, interactive learning calendars, and mentoring built Morocco-first by Yahia Naim.',
            url: `${baseUrl}/about`,
            about: {
              '@type': 'Organization',
              name: 'AIHubTools',
              url: baseUrl,
              founder: { '@type': 'Person', name: 'Yahia Naim' },
            },
          }),
        }}
      />

      <div className="container-page py-8 sm:py-12">
        <div className="mx-auto max-w-4xl">
          <div className="mb-6">
            <Link
              href="/"
              className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
            >
              <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
              Back to AIHubTools
            </Link>
          </div>

          {/* Hero */}
          <header className="liquid-glass-card rounded-3xl p-6 sm:p-9">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-orange/30 bg-brand-orange/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
              <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
              About AIHubTools
            </div>
            <h1 className="mt-3 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              One unified platform to discover AI tools, learn faster, and launch your tech career.
            </h1>
            <p className="mt-4 max-w-2xl text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
              Built Morocco-first for students, developers, and creators worldwide, AIHubTools brings
              together <strong className="text-foreground">{totalEntries.toLocaleString()}+</strong>{' '}
              curated resources with an AI Career Advisor, lesson-by-lesson Interactive Learning
              Calendars, ATS CV &amp; Portfolio tools, and verified certification pathways.
            </p>

            {/* Live Catalog Stats */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-border/60 bg-background/60 px-4 py-3 backdrop-blur-sm"
                >
                  <p className="text-left font-heading text-xl font-bold text-foreground sm:text-2xl">
                    {s.value}
                  </p>
                  <p className="mt-0.5 text-left text-xs text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>
          </header>

          {/* What We Build */}
          <section className="mt-8">
            <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
              What you can do on AIHubTools
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {PILLARS.map((item) => (
                <article
                  key={item.title}
                  className="liquid-glass-card flex flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-orange/12 text-brand-orange">
                      <FacetedGlyph kind={item.icon} className="h-5 w-5" />
                    </div>
                    <h3 className="mt-3.5 font-heading text-base font-bold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.description}
                    </p>
                  </div>
                  <div className="mt-4 pt-2">
                    <Link
                      href={item.href}
                      className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
                    >
                      {item.cta}
                      <FacetedGlyph kind="arrow" className="h-3 w-3" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* Ranking & Curation + Founder */}
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <section className="liquid-glass-card rounded-2xl p-6">
              <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
                How curation &amp; ranking work
              </h2>
              <p className="mt-2.5 text-left text-sm leading-relaxed text-muted-foreground">
                There is <strong className="text-foreground">no paid placement</strong> on
                AIHubTools. Rankings reflect genuine utility:
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-left text-sm leading-relaxed text-muted-foreground">
                <li>
                  <strong className="text-foreground">Community signal:</strong> Upvotes and
                  bookmarks from verified members elevate the most useful tools and courses.
                </li>
                <li>
                  <strong className="text-foreground">Human review:</strong> Every submission is
                  checked for accuracy, working URLs, and clean categorization.
                </li>
                <li>
                  <strong className="text-foreground">Freshness:</strong> Listings carry verified
                  update timestamps and broken or outdated links are pruned.
                </li>
              </ul>
            </section>

            <section className="liquid-glass-card rounded-2xl p-6">
              <h2 className="font-heading text-lg font-bold tracking-tight text-foreground">
                Who runs AIHubTools
              </h2>
              <p className="mt-2.5 text-left text-sm leading-relaxed text-muted-foreground">
                AIHubTools is founded and curated by{' '}
                <strong className="text-foreground">Yahia Naim</strong>, with a mission to make
                high-quality AI tooling, structured engineering roadmaps, and certification
                opportunities accessible to learners in Morocco and globally.
              </p>
              <p className="mt-3 text-left text-sm leading-relaxed text-muted-foreground">
                Accounts are optional for browsing the directory and unlock cloud-synced profiles,
                interactive learning calendars, ATS CV reviews, and portfolio hosting — with full
                privacy controls and instant self-service account deletion.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href="/submit"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  Submit a Resource
                  <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
                </Link>
                <a
                  href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Support"
                  className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
                >
                  <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                  Contact Support (yahyanaim2001@gmail.com)
                </a>
              </div>
            </section>
          </div>

          {/* Legal & Trust Footer Bar */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/30 px-5 py-4 text-xs text-muted-foreground">
            <span>Transparency &amp; User Control</span>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/privacy"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Privacy Policy
                <FacetedGlyph kind="arrow" className="h-3 w-3" />
              </Link>
              <Link
                href="/terms"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Terms of Service
                <FacetedGlyph kind="arrow" className="h-3 w-3" />
              </Link>
              <Link
                href="/find-by-goal"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Find by Goal
                <FacetedGlyph kind="arrow" className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
