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

  const isEarlyAccess =
    program.id === 'prog_englishcamp_early_access' ||
    program.slug === 'early-access' ||
    partner.slug === 'englishcamp'

  const hasPartnerLogo = Boolean(
    partner.logoUrl &&
      (partner.logoUrl.startsWith('/logos/') || partner.logoUrl.startsWith('https://'))
  )

  const howItWorksSteps = isEarlyAccess
    ? [
        {
          num: '1',
          title: 'Pre-Register Below',
          desc: 'Fill out the quick form in under 1 minute — no account needed.',
        },
        {
          num: '2',
          title: 'Daily Batch (20 / Day)',
          desc: 'We send 20 invitations per day in every batch, first-come first-served.',
        },
        {
          num: '3',
          title: 'Link → Access Code',
          desc: 'Complete signup via our email link and EnglishCamp sends your access code.',
        },
      ]
    : [
        {
          num: '1',
          title: 'Submit Application',
          desc: 'Pick your track and complete the application form below.',
        },
        {
          num: '2',
          title: 'Cohort & Mentoring',
          desc: 'Selected learners join guided workshops, labs, and practice exams.',
        },
        {
          num: '3',
          title: 'Certification Voucher',
          desc: 'Unlock your sponsored exam voucher once readiness milestones are met.',
        },
      ]

  return (
    <div className="container-page space-y-5 py-6 sm:space-y-6 sm:py-8">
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

      {/* Quiet Breadcrumb matching AIHubTools detail pages */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="transition-colors hover:text-foreground">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/my-mentoring" className="transition-colors hover:text-foreground">
          Vouchers
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate font-medium text-foreground">{partner.name}</span>
      </nav>

      {/* Signature AIHubTools Navy Hero Banner (consistent with /my-mentoring, /courses, /offers) */}
      <header className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-brand-navy px-6 py-6 text-white shadow-sm dark:border-white/10 sm:px-8 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-brand-orange/15 blur-3xl"
        />

        <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              {hasPartnerLogo && (
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/10 p-1 sm:hidden">
                  <Image
                    src={partner.logoUrl}
                    alt={`${partner.name} logo`}
                    width={28}
                    height={28}
                    unoptimized
                    className="h-7 w-7 object-contain"
                  />
                </span>
              )}
              <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
                {program.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-orange px-2.5 py-1 text-xs font-semibold leading-none text-brand-navy">
                {program.status === 'open' ? 'Open Now' : program.status.replace(/_/g, ' ')}
              </span>
            </div>

            <p className="mt-2.5 max-w-2xl text-left text-sm leading-relaxed text-slate-300">
              {isEarlyAccess
                ? 'Pre-register as an EnglishCamp Early Adopter. We send 20 invitations per day in every batch — when your turn comes, we email you the signup link so you can get your personal access code from EnglishCamp.'
                : program.description}
            </p>

            {/* Scannable Inline Highlights */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-white">
                <FacetedGlyph kind="clock" onAccent className="h-3.5 w-3.5 text-brand-orange" />
                {isEarlyAccess ? '20 Invitations / Day' : program.durationLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-slate-200">
                <FacetedGlyph kind="sparkles" onAccent className="h-3.5 w-3.5 text-brand-orange" />
                {isEarlyAccess ? 'Free Early Access · ~1 min' : `${tracks.length} ${tracks.length === 1 ? 'Track' : 'Tracks'}`}
              </span>
              {!isEarlyAccess && program.voucherConfirmed && program.voucherCoverageLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-slate-200">
                  <FacetedGlyph kind="award" onAccent className="h-3.5 w-3.5 text-brand-orange" />
                  {program.voucherCoverageLabel}
                </span>
              )}
              {program.applicationDeadline && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-slate-200">
                  <FacetedGlyph kind="calendar" onAccent className="h-3.5 w-3.5 text-brand-orange" />
                  Deadline: {new Date(program.applicationDeadline).toLocaleDateString()}
                </span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href="#application-form"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-orange px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
              >
                {isEarlyAccess ? 'Start Pre-Inscription' : 'Apply Below'}
                <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5 rotate-90" />
              </a>
              <Link
                href="/my-mentoring"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <FacetedGlyph kind="chevron-left" onAccent className="h-3 w-3" />
                All Vouchers
              </Link>
            </div>
          </div>

          {/* Right Brand Logo Mark (Desktop) */}
          {hasPartnerLogo && (
            <div className="hidden shrink-0 sm:flex">
              <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-white/15 bg-white/10 p-3 shadow-inner backdrop-blur-md">
                <Image
                  src={partner.logoUrl}
                  alt={`${partner.name} logo`}
                  width={76}
                  height={76}
                  unoptimized
                  className="h-[76px] w-[76px] object-contain"
                />
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Simple 3-Step Visual Guide (1 clean row, effortless to scan) */}
      <section aria-label="How it works" className="grid gap-3 sm:grid-cols-3">
        {howItWorksSteps.map((step) => (
          <div
            key={step.num}
            className="liquid-glass-card flex items-start gap-3 rounded-2xl px-4 py-3.5"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange text-xs font-extrabold text-white shadow-sm">
              {step.num}
            </span>
            <div className="min-w-0">
              <h2 className="font-heading text-sm font-bold text-foreground">{step.title}</h2>
              <p className="mt-0.5 text-left text-xs leading-relaxed text-muted-foreground">
                {step.desc}
              </p>
            </div>
          </div>
        ))}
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
          className="grid gap-4 pt-2 md:grid-cols-2"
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
