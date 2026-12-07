import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { SITE_URL, SITE_HERO_IMAGE } from '@/lib/site'
import { safeJsonLd } from '@/lib/json-ld'
import { breadcrumbJsonLd } from '@/lib/seo'
import { listPublicProgramsByPartnerSlug } from '@/lib/server/mentoring/store'
import { PartnerMentoringSection } from '@/components/mentoring/PartnerMentoringSection'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ partnerSlug: string }>
}): Promise<Metadata> {
  const { partnerSlug } = await params
  const { partner, programs } = await listPublicProgramsByPartnerSlug(partnerSlug)
  if (!partner || programs.length === 0) {
    return {
      title: 'Mentoring Program Not Available',
      robots: { index: false, follow: false },
    }
  }
  const url = `${SITE_URL}/mentoring/${partner.slug}`
  return {
    title: `${partner.name} Mentoring & Certification Scholarships - AIHubTools`,
    description: `Explore official ${partner.name} mentoring cohorts, learning tracks, and certification scholarship programs on AIHubTools.`,
    alternates: { canonical: url },
    openGraph: {
      title: `${partner.name} Mentoring & Certification Scholarships`,
      description: partner.description,
      url,
      images: [{ url: SITE_HERO_IMAGE, width: 1200, height: 630, alt: 'AIHubTools homepage' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${partner.name} Mentoring & Certification Scholarships`,
      description: partner.description,
      images: [SITE_HERO_IMAGE],
    },
  }
}

export default async function PartnerMentoringPage({
  params,
}: {
  params: Promise<{ partnerSlug: string }>
}) {
  const { partnerSlug } = await params
  const { partner, programs } = await listPublicProgramsByPartnerSlug(partnerSlug)
  if (!partner || programs.length === 0) {
    notFound()
  }

  const totalTracks = programs.reduce((sum, b) => sum + b.tracks.length, 0)
  const openCount = programs.filter((b) => b.program.status === 'open').length

  return (
    <div className="container-page py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            breadcrumbJsonLd(SITE_URL, [
              { name: 'Home', path: '/' },
              { name: `${partner.name} Mentoring`, path: `/mentoring/${partner.slug}` },
            ])
          ),
        }}
      />

      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link href="/" className="liquid-glass-chip rounded-full px-3 py-1 transition-colors hover:text-foreground">
          Home
        </Link>
        <span>/</span>
        <span className="liquid-glass-badge rounded-full border-brand-orange/30 bg-brand-orange/12 px-3 py-1 font-semibold text-orange-700 dark:text-brand-orange">
          {partner.name} Mentoring
        </span>
      </nav>

      {/* Spatial Liquid Glass Partner Hero */}
      <header className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-orange/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/15 px-3 py-1 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                <FacetedGlyph kind="shield-check" className="h-3.5 w-3.5" />
                Verified Partner Hub
              </span>
              {partner.country && (
                <span className="liquid-glass-chip rounded-full px-3 py-1 text-[11px] font-medium text-muted-foreground">
                  {partner.country}
                </span>
              )}
            </div>
            <h1 className="mt-3 font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              {partner.name} Mentoring &amp; Certification Scholarships
            </h1>
            <p className="mt-2.5 text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
              {partner.description}
            </p>
          </div>

          <div className="grid shrink-0 grid-cols-3 gap-2.5 sm:gap-3">
            <div className="liquid-glass-card rounded-2xl px-4 py-3 text-center">
              <p className="font-heading text-xl font-extrabold text-brand-orange">{programs.length}</p>
              <p className="text-[11px] text-muted-foreground">Programs</p>
            </div>
            <div className="liquid-glass-card rounded-2xl px-4 py-3 text-center">
              <p className="font-heading text-xl font-extrabold text-emerald-600 dark:text-emerald-400">{openCount}</p>
              <p className="text-[11px] text-muted-foreground">Open Now</p>
            </div>
            <div className="liquid-glass-card rounded-2xl px-4 py-3 text-center">
              <p className="font-heading text-xl font-extrabold text-foreground">{totalTracks}</p>
              <p className="text-[11px] text-muted-foreground">Tracks</p>
            </div>
          </div>
        </div>
      </header>

      <div className="-mx-4 sm:-mx-6">
        <PartnerMentoringSection partnerSlug={partner.slug} initialBundles={programs} />
      </div>
    </div>
  )
}
