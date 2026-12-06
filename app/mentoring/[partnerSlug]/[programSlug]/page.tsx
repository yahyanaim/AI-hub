import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'
import { listPublicProgramsByPartnerSlug } from '@/lib/server/mentoring/store'
import { isProgramOpenForApplications } from '@/lib/server/mentoring/validation'
import { MentoringApplicationForm } from '@/components/mentoring/MentoringApplicationForm'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: { partnerSlug: string; programSlug: string }
}): Promise<Metadata> {
  const { partner, programs } = await listPublicProgramsByPartnerSlug(params.partnerSlug)
  const bundle = programs.find((b) => b.program.slug === params.programSlug)
  if (!partner || !bundle) {
    return {
      title: 'Program Not Found',
      robots: { index: false, follow: false },
    }
  }
  const url = `${SITE_URL}/mentoring/${partner.slug}/${bundle.program.slug}`
  const isLocalLogo = partner.logoUrl?.startsWith('/logos/')
  const ogImageUrl = isLocalLogo ? `${SITE_URL}${partner.logoUrl}` : SITE_HERO_IMAGE
  return {
    title: `${bundle.program.title} (${partner.name}) - AIHubTools`,
    description: bundle.program.description.slice(0, 160),
    alternates: { canonical: url },
    openGraph: {
      title: bundle.program.title,
      description: bundle.program.description.slice(0, 160),
      url,
      images: [
        {
          url: SITE_HERO_IMAGE,
          width: 1200,
          height: 630,
          alt: `${bundle.program.title} — ${partner.name}`,
        },
        ...(isLocalLogo ? [{ url: ogImageUrl, width: 256, height: 256, alt: partner.name }] : []),
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: bundle.program.title,
      description: bundle.program.description.slice(0, 160),
      images: [SITE_HERO_IMAGE],
    },
  }
}

export default async function ProgramDetailPage({
  params,
}: {
  params: { partnerSlug: string; programSlug: string }
}) {
  const { partner, programs } = await listPublicProgramsByPartnerSlug(params.partnerSlug)
  const bundle = programs.find((b) => b.program.slug === params.programSlug)
  if (!partner || !bundle) {
    notFound()
  }

  const { program, tracks, formVersion } = bundle
  const openCheck = isProgramOpenForApplications({ ...program, deletedAt: null })

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOccupationalProgram',
    name: program.title,
    description: program.description,
    provider: {
      '@type': 'Organization',
      name: `${partner.name} & AIHubTools`,
      url: SITE_URL,
    },
    timeToComplete: program.durationLabel,
    url: `${SITE_URL}/mentoring/${partner.slug}/${program.slug}`,
  }

  return (
    <div className="container-page space-y-7 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(SITE_URL, [
              { name: 'Home', path: '/' },
              { name: partner.name, path: `/mentoring/${partner.slug}` },
              { name: program.title, path: `/mentoring/${partner.slug}/${program.slug}` },
            ])
          ),
        }}
      />

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link href="/" className="liquid-glass-chip rounded-full px-3 py-1 transition-colors hover:text-foreground">
          Home
        </Link>
        <span>/</span>
        <Link
          href={`/mentoring/${partner.slug}`}
          className="liquid-glass-chip rounded-full px-3 py-1 transition-colors hover:text-foreground"
        >
          {partner.name}
        </Link>
        <span>/</span>
        <span className="liquid-glass-badge truncate rounded-full border-brand-orange/30 bg-brand-orange/12 px-3 py-1 font-semibold text-orange-700 dark:text-brand-orange">
          {program.title}
        </span>
      </nav>

      {/* Spatial Liquid Glass Program Hero */}
      <header className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-60 w-60 rounded-full bg-brand-orange/20 blur-3xl"
        />

        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {partner.logoUrl &&
              (partner.logoUrl.startsWith('/logos/') || partner.logoUrl.startsWith('https://')) && (
                <span className="liquid-glass-chip inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-purple-400/35 bg-[#1B1033]/95 p-1.5 shadow-sm">
                  <Image
                    src={partner.logoUrl}
                    alt={`${partner.name} logo`}
                    width={32}
                    height={32}
                    unoptimized
                    className="h-8 w-8 object-contain"
                  />
                </span>
              )}
            <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/15 px-3 py-1 font-semibold text-orange-700 dark:text-brand-orange">
              <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
              {partner.name}
            </span>
            <span className="liquid-glass-badge rounded-full border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
              {program.status.replace(/_/g, ' ')}
            </span>
            {program.voucherConfirmed && program.voucherCoverageLabel && (
              <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-sky-500/35 bg-sky-500/15 px-3 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                <FacetedGlyph kind="award" className="h-3 w-3" />
                {program.voucherCoverageLabel}
              </span>
            )}
          </div>

          <h1 className="mt-3 font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            {program.title}
          </h1>
          <p className="mt-3 max-w-3xl text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
            {program.description}
          </p>

          {/* Focal Fact Cards */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="liquid-glass-card rounded-2xl p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <FacetedGlyph kind="clock" className="h-3.5 w-3.5 text-brand-orange" />
                Duration
              </p>
              <p className="mt-1 font-heading text-sm font-bold text-foreground">
                {program.durationLabel}
              </p>
            </div>
            <div className="liquid-glass-card rounded-2xl p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                Tracks
              </p>
              <p className="mt-1 font-heading text-sm font-bold text-foreground">
                {tracks.length} {tracks.length === 1 ? 'Track' : 'Tracks'}
              </p>
            </div>
            {program.confirmedSeats && program.totalSeats > 0 && (
              <div className="liquid-glass-card rounded-2xl p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <FacetedGlyph kind="users" className="h-3.5 w-3.5 text-brand-orange" />
                  Capacity
                </p>
                <p className="mt-1 font-heading text-sm font-bold text-foreground">
                  {program.totalSeats} Seats
                </p>
              </div>
            )}
            {program.applicationDeadline && (
              <div className="liquid-glass-card rounded-2xl p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <FacetedGlyph kind="calendar" className="h-3.5 w-3.5 text-brand-orange" />
                  Deadline
                </p>
                <p className="mt-1 font-heading text-sm font-bold text-foreground">
                  {new Date(program.applicationDeadline).toLocaleDateString()}
                </p>
              </div>
            )}
          </div>

          {/* Benefits & Eligibility Split */}
          {(program.benefits.length > 0 || program.eligibilityRequirements.length > 0) && (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {program.benefits.length > 0 && (
                <div className="liquid-glass-chip rounded-2xl p-4">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-orange">
                    <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
                    What You Receive
                  </h2>
                  <ul className="mt-2.5 space-y-2 text-xs text-foreground/90">
                    {program.benefits.map((b, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <FacetedGlyph
                          kind="check-circle"
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {program.eligibilityRequirements.length > 0 && (
                <div className="liquid-glass-chip rounded-2xl p-4">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <FacetedGlyph kind="shield-check" className="h-3.5 w-3.5" />
                    Eligibility Criteria
                  </h2>
                  <ul className="mt-2.5 space-y-2 text-xs text-foreground/90">
                    {program.eligibilityRequirements.map((req, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <FacetedGlyph
                          kind="check-circle"
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500"
                        />
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Tracks Preview Grid */}
      {tracks.length > 0 && (
        <section aria-label="Learning tracks" className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
            <FacetedGlyph kind="book" className="h-4 w-4 text-brand-orange" />
            Choose Your Track in the Application Below
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((tr) => (
              <div key={tr.id} className="liquid-glass-card rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="liquid-glass-badge rounded-full border-brand-orange/30 bg-brand-orange/12 px-2.5 py-0.5 font-semibold capitalize text-orange-700 dark:text-brand-orange">
                    {tr.skillLevel}
                  </span>
                  <span className="text-muted-foreground">{tr.durationLabel}</span>
                </div>
                <h3 className="mt-2 font-heading text-sm font-bold text-foreground">{tr.name}</h3>
                <p className="mt-1 line-clamp-3 text-left text-xs leading-relaxed text-muted-foreground">
                  {tr.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <MentoringApplicationForm
        programId={program.id}
        programTitle={program.title}
        tracks={tracks}
        formVersion={formVersion}
        isOpen={openCheck.open}
      />
    </div>
  )
}
