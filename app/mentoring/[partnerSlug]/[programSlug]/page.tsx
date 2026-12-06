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
import { FacetedArt } from '@/components/ui/FacetedArt'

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

  const isEarlyAccess =
    program.id === 'prog_englishcamp_early_access' ||
    program.slug === 'early-access' ||
    partner.slug === 'englishcamp'

  const hasPartnerLogo = Boolean(
    partner.logoUrl &&
      (partner.logoUrl.startsWith('/logos/') || partner.logoUrl.startsWith('https://'))
  )

  return (
    <div className="container-page py-8">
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
              { name: 'Vouchers', path: '/my-mentoring' },
              { name: program.title, path: `/mentoring/${partner.slug}/${program.slug}` },
            ])
          ),
        }}
      />

      {/* Courses-style AIHubTools Hero Banner (exact match to ListingHeader) */}
      <section
        aria-label={program.title}
        className="relative mb-7 overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8 sm:py-7"
      >
        {/* Subtle warm brand-orange ambient highlight on the right behind the vector art */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-brand-orange/15 blur-3xl"
        />

        <div className="relative flex items-center justify-between gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {hasPartnerLogo && (
                <Image
                  src={partner.logoUrl}
                  alt={`${partner.name} logo`}
                  width={32}
                  height={32}
                  unoptimized
                  className="h-8 w-8 shrink-0 rounded-lg object-contain"
                />
              )}
              <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
                {program.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy shadow-sm">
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
                {isEarlyAccess ? 'Early Access' : partner.name}
              </span>
            </div>

            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-[15px]">
              {isEarlyAccess
                ? 'Pre-register to join EnglishCamp as an Early Adopter. Invitations roll out daily in batches of 20 invitations per day.'
                : program.description}
            </p>

            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300 sm:text-sm">
              <span>
                <strong className="font-semibold text-white">
                  {isEarlyAccess
                    ? '20 invitations / day per batch:'
                    : `${program.durationLabel}:`}
                </strong>{' '}
                {isEarlyAccess
                  ? 'Fill the form below and we will email you the EnglishCamp inscription link to get your personal access code.'
                  : `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} available · ${program.status === 'open' ? 'Applications open now' : program.status.replace(/_/g, ' ')}.`}
              </span>
              <Link
                href="/my-mentoring"
                className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-blue-400/50 bg-blue-600/80 px-3.5 py-1 text-xs font-semibold text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] transition-all duration-200 hover:-translate-y-px hover:border-blue-300/70 hover:bg-blue-500/90 hover:shadow-[0_10px_24px_-6px_rgba(59,130,246,0.75)] active:scale-[0.98]"
              >
                All Vouchers
                <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
              </Link>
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

      {/* Main Application / Pre-Inscription Formulaire */}
      <section id="application-form" className="scroll-mt-24">
        <MentoringApplicationForm
          programId={program.id}
          programTitle={program.title}
          tracks={tracks}
          formVersion={formVersion}
          isOpen={openCheck.open}
        />
      </section>

      {/* Compact Details & FAQ placed cleanly BELOW the form so it never blocks signup */}
      {(program.benefits.length > 0 || program.faq.length > 0) && (
        <section
          aria-label="Program details and FAQ"
          className="mt-6 grid gap-4 md:grid-cols-2"
        >
          {program.benefits.length > 0 && (
            <div className="liquid-glass-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
                <FacetedGlyph kind="sparkles" className="h-4 w-4 text-brand-orange" />
                What You Get
              </h2>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
                {program.benefits.map((b, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <FacetedGlyph
                      kind="check-circle"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange"
                    />
                    <span className="text-foreground/90">{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {program.faq.length > 0 && (
            <div className="liquid-glass-card rounded-2xl p-5">
              <h2 className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
                <FacetedGlyph kind="shield-check" className="h-4 w-4 text-brand-orange" />
                Quick Answers
              </h2>
              <dl className="mt-3 space-y-3 text-xs">
                {program.faq.map((item, i) => (
                  <div key={i}>
                    <dt className="font-semibold text-foreground">{item.question}</dt>
                    <dd className="mt-0.5 leading-relaxed text-muted-foreground">{item.answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
