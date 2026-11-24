import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { SITE_URL } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'
import { listPublicProgramsByPartnerSlug } from '@/lib/server/mentoring/store'
import { isProgramOpenForApplications } from '@/lib/server/mentoring/validation'
import { MentoringApplicationForm } from '@/components/mentoring/MentoringApplicationForm'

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
  return {
    title: `${bundle.program.title} (${partner.name}) - AIHubTools`,
    description: bundle.program.description.slice(0, 160),
    alternates: { canonical: url },
    openGraph: {
      title: bundle.program.title,
      description: bundle.program.description.slice(0, 160),
      url,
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
      name: `${partner.name} & AIHubTools (2NCODE SARL)`,
      url: SITE_URL,
    },
    timeToComplete: program.durationLabel,
    url: `${SITE_URL}/mentoring/${partner.slug}/${program.slug}`,
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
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

      <div className="text-xs text-slate-500">
        <Link href="/" className="hover:underline">
          Home
        </Link>{' '}
        /{' '}
        <Link href={`/mentoring/${partner.slug}`} className="hover:underline">
          {partner.name}
        </Link>{' '}
        / <span className="text-slate-800 dark:text-slate-200">{program.title}</span>
      </div>

      <header className="liquid-glass-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-orange-600 dark:text-orange-400">{partner.name}</span>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
            {program.status.replace(/_/g, ' ')}
          </span>
          <span className="text-slate-500">{program.durationLabel}</span>
          {program.confirmedSeats && program.totalSeats > 0 && (
            <span className="text-slate-500">· {program.totalSeats} seats</span>
          )}
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          {program.title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {program.description}
        </p>

        {program.benefits.length > 0 && (
          <div className="mt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Program Benefits
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
              {program.benefits.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        )}
      </header>

      <MentoringApplicationForm
        programId={program.id}
        programTitle={program.title}
        tracks={tracks}
        formVersion={formVersion}
        isOpen={openCheck.open}
      />
    </main>
  )
}
