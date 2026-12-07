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
  params: Promise<{ partnerSlug: string; programSlug: string }>
}): Promise<Metadata> {
  const { partnerSlug, programSlug } = await params
  const { partner, programs } = await listPublicProgramsByPartnerSlug(partnerSlug)
  const bundle = programs.find((b) => b.program.slug === programSlug)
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
  params: Promise<{ partnerSlug: string; programSlug: string }>
}) {
  const { partnerSlug, programSlug } = await params
  const { partner, programs } = await listPublicProgramsByPartnerSlug(partnerSlug)
  const bundle = programs.find((b) => b.program.slug === programSlug)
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
    <div className="pb-16">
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

      {/* Coursera / Offer-Detail-style full-width translucent Hero Band (pixel-matched to OfferDetail.tsx) */}
      <section
        aria-label={program.title}
        className="border-b border-border/60 bg-gradient-to-b from-transparent via-white/25 to-white/45 dark:from-transparent dark:via-slate-900/20 dark:to-slate-900/40"
      >
        <div className="container-page pb-16 pt-6 md:pb-20 md:pt-8">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Link href="/my-mentoring" className="transition-colors hover:text-foreground">
              Vouchers
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href={`/mentoring/${partner.slug}`}
              className="transition-colors hover:text-foreground"
            >
              {partner.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-foreground">{program.title}</span>
          </nav>

          <div className="flex items-center justify-between gap-8">
            <div className="min-w-0 max-w-3xl flex-1">
              {/* Provider logo + exact OfferDetail liquid-glass-badge pills */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                {hasPartnerLogo && (
                  <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border/70 bg-white p-1.5 shadow-sm dark:border-white/15 dark:bg-slate-900">
                    <Image
                      src={partner.logoUrl}
                      alt={`${partner.name} logo`}
                      width={44}
                      height={44}
                      unoptimized
                      className="h-11 w-11 object-contain"
                    />
                  </span>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[11px] font-medium text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange">
                    {isEarlyAccess ? 'Early Access' : partner.name}
                  </span>
                  <span className="liquid-glass-badge inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <FacetedGlyph kind="sparkles" className="h-3 w-3 shrink-0" />
                    {isEarlyAccess
                      ? 'Open · 20 Invites / Day'
                      : program.status === 'open'
                        ? 'Open'
                        : program.status.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>

              {/* Title & clean 1-line Tagline (exact OfferDetail typography) */}
              <h1 className="font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                {program.title}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">
                {isEarlyAccess
                  ? 'Early-adopter pre-inscription — 20 invitations sent per day per batch.'
                  : program.description}
              </p>

              {/* Primary CTA row (exact OfferDetail rhythm) */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#application-form"
                  className="btn-primary rounded-full px-6 py-3 active:scale-[0.98]"
                >
                  {isEarlyAccess ? 'Start Pre-Inscription' : 'Apply Now'}
                </a>
                <Link
                  href="/my-mentoring"
                  className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-medium text-foreground"
                >
                  <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
                  All Vouchers
                </Link>
              </div>

              {/* Subtle helper row matching OfferDetail curator line */}
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <span>
                  Partnered with <strong className="font-medium text-foreground">{partner.name}</strong>
                </span>
                {isEarlyAccess && (
                  <span>
                    Inscription link emailed in daily batches · Access code sent by EnglishCamp
                  </span>
                )}
              </div>
            </div>

            {/* Exact OfferDetail right isometric visual (fine-line 240px stacked cards art) */}
            <div
              aria-hidden="true"
              className="relative hidden shrink-0 items-center justify-center md:flex"
            >
              <div className="pointer-events-none absolute inset-0 rounded-full bg-brand-orange/15 blur-3xl dark:bg-brand-orange/20" />
              <Image
                src="/illustrations/overflow/iso-240-cards-light.svg"
                alt=""
                width={196}
                height={196}
                priority
                className="relative h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(15,23,42,0.12)] dark:hidden lg:h-48 lg:w-48"
              />
              <Image
                src="/illustrations/overflow/iso-240-cards-dark.svg"
                alt=""
                width={196}
                height={196}
                priority
                className="relative hidden h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(255,107,0,0.18)] dark:block lg:h-48 lg:w-48"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Offer-Detail-style Floating Key-Facts Strip overlapping the hero (-mt-10) */}
      <div className="container-page relative z-10 -mt-10">
        <div className="liquid-glass-nav rounded-2xl px-3 py-4 sm:flex sm:items-center sm:px-2 sm:py-5">
          <div className="grid grid-cols-2 gap-y-4 sm:contents">
            <a
              href="#application-form"
              className="group px-4 py-1 text-left sm:flex-1 sm:px-6"
            >
              <div className="font-heading text-base font-bold text-foreground transition-colors group-hover:text-brand-orange">
                {isEarlyAccess ? '20 / Day' : `${tracks.length} ${tracks.length === 1 ? 'Track' : 'Tracks'}`}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {isEarlyAccess ? 'Invitations per daily batch' : 'Available learning tracks'}
              </div>
            </a>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {isEarlyAccess ? 'A1–C1 Levels' : program.durationLabel}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {isEarlyAccess ? '3 guided English tracks' : 'Program duration'}
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {isEarlyAccess ? 'Free Access' : program.voucherCoverageLabel || 'Sponsored'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {isEarlyAccess ? 'Early Adopters program' : 'Scholarship coverage'}
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {isEarlyAccess
                  ? 'Link → Code'
                  : program.applicationDeadline
                    ? new Date(program.applicationDeadline).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : 'Rolling'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {isEarlyAccess ? 'Access code by EnglishCamp' : 'Application window'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Application / Pre-Inscription Formulaire */}
      <section id="application-form" className="container-page mt-8 scroll-mt-24">
        <MentoringApplicationForm
          programId={program.id}
          programTitle={program.title}
          tracks={tracks}
          formVersion={formVersion}
          isOpen={openCheck.open}
        />
      </section>

      {/* Compact Details & FAQ placed cleanly BELOW the form */}
      {(program.benefits.length > 0 || program.faq.length > 0) && (
        <section
          aria-label="Program details and FAQ"
          className="container-page mt-8 grid gap-4 md:grid-cols-2"
        >
          {program.benefits.length > 0 && (
            <div className="liquid-glass-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold text-slate-950 dark:text-white">
                <FacetedGlyph kind="sparkles" className="h-4 w-4 text-brand-orange" />
                What You Get
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {program.benefits.map((b, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <FacetedGlyph
                      kind="check-circle"
                      className="mt-1 h-4 w-4 shrink-0 text-brand-orange"
                    />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {program.faq.length > 0 && (
            <div className="liquid-glass-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold text-slate-950 dark:text-white">
                <FacetedGlyph kind="shield-check" className="h-4 w-4 text-brand-orange" />
                Quick Answers
              </h2>
              <dl className="mt-3 space-y-3.5 text-sm">
                {program.faq.map((item, i) => (
                  <div key={i}>
                    <dt className="font-bold text-slate-950 dark:text-white">{item.question}</dt>
                    <dd className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                      {item.answer}
                    </dd>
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
