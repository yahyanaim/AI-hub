'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { PublicProgramBundle } from '@/types/mentoring'

const JOURNEY_STEPS = [
  { num: '01', label: 'Apply Online', sub: 'Pick your track & goals' },
  { num: '02', label: 'Committee Review', sub: 'Readiness & fit check' },
  { num: '03', label: 'Mentored Cohort', sub: 'Guided study & live calls' },
  { num: '04', label: 'Certification', sub: 'Verified exam voucher' },
] as const

export function PartnerMentoringSection({
  partnerSlug,
  initialBundles,
}: {
  partnerSlug: string
  initialBundles?: PublicProgramBundle[]
}) {
  const [bundles, setBundles] = useState<PublicProgramBundle[]>(initialBundles ?? [])
  const [loaded, setLoaded] = useState(Boolean(initialBundles))

  useEffect(() => {
    if (initialBundles !== undefined) return
    let cancelled = false
    fetch(`/api/mentoring/partners/${encodeURIComponent(partnerSlug)}/programs`)
      .then((r) => (r.ok ? r.json() : { programs: [] }))
      .then((data: { programs?: PublicProgramBundle[] }) => {
        if (!cancelled) {
          setBundles(Array.isArray(data.programs) ? data.programs : [])
          setLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [partnerSlug, initialBundles])

  // Hide section completely if company has no published programs
  if (!loaded || bundles.length === 0) return null

  return (
    <section
      aria-labelledby="mentoring-scholarships-heading"
      className="mx-auto my-8 max-w-6xl px-4 sm:px-6"
    >
      <div className="liquid-glass-sidebar relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-60 w-60 rounded-full bg-brand-orange/20 blur-3xl"
        />

        {/* Header */}
        <div className="relative flex flex-wrap items-end justify-between gap-4 border-b border-white/60 pb-5 dark:border-white/10">
          <div>
            <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full border-brand-orange/35 bg-brand-orange/15 px-3 py-1 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
              <FacetedGlyph kind="graduation" className="h-3.5 w-3.5" />
              Official Partner Scholarship
            </span>
            <h2
              id="mentoring-scholarships-heading"
              className="mt-2.5 font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl"
            >
              Mentoring &amp; Certification Scholarships
            </h2>
            <p className="mt-1 max-w-2xl text-left text-sm text-muted-foreground">
              Structured mentored cohorts with hands-on tracks, live advisor guidance, and official certification paths.
            </p>
          </div>
          <Link
            href="/my-mentoring"
            className="liquid-glass-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            <FacetedGlyph kind="user" className="h-3.5 w-3.5" />
            My Mentoring Portal
          </Link>
        </div>

        {/* 4-Step Scholarship Journey Strip */}
        <div className="relative mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {JOURNEY_STEPS.map((st) => (
            <div key={st.num} className="liquid-glass-chip flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5">
              <span className="font-heading text-xs font-extrabold text-brand-orange">{st.num}</span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-foreground">{st.label}</p>
                <p className="truncate text-[11px] text-muted-foreground">{st.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Program Cards */}
        <div className="relative mt-6 space-y-6">
          {bundles.map(({ partner, program, tracks }) => {
            const isOpen = program.status === 'open'
            return (
              <article key={program.id} className="liquid-glass-sidebar rounded-3xl p-5 sm:p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="liquid-glass-badge rounded-full border-brand-orange/35 bg-brand-orange/12 px-2.5 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                        {partner.name}
                      </span>
                      <span className="liquid-glass-badge rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                        {program.status.replace(/_/g, ' ')}
                      </span>
                      {program.voucherConfirmed && program.voucherCoverageLabel && (
                        <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          <FacetedGlyph kind="award" className="h-3 w-3" />
                          {program.voucherCoverageLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2.5 font-heading text-xl font-extrabold text-foreground">
                      {program.title}
                    </h3>
                    <p className="mt-2 text-left text-sm leading-relaxed text-muted-foreground">
                      {program.description}
                    </p>
                  </div>

                  <Link
                    href={`/mentoring/${partner.slug}/${program.slug}`}
                    className={
                      isOpen
                        ? 'btn-primary inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-6 text-xs font-semibold'
                        : 'liquid-glass-btn-accent inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold'
                    }
                  >
                    {isOpen ? 'Apply Now' : 'View Program Details'}
                    <FacetedGlyph kind="arrow" onAccent={isOpen} className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {/* High-Contrast Key Facts Pills */}
                <div className="mt-4 flex flex-wrap gap-2 text-xs">
                  <span className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-foreground">
                    <FacetedGlyph kind="clock" className="h-3.5 w-3.5 text-brand-orange" />
                    {program.durationLabel}
                  </span>
                  {program.confirmedSeats && program.totalSeats > 0 && (
                    <span className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-foreground">
                      <FacetedGlyph kind="users" className="h-3.5 w-3.5 text-brand-orange" />
                      {program.totalSeats} Seats Available
                    </span>
                  )}
                  {program.applicationDeadline && (
                    <span className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-foreground">
                      <FacetedGlyph kind="calendar" className="h-3.5 w-3.5 text-brand-orange" />
                      Deadline: {new Date(program.applicationDeadline).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {/* Track Explorer Grid */}
                {tracks.length > 0 && (
                  <div className="mt-5">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-brand-orange" />
                      Available Learning Tracks ({tracks.length})
                    </p>
                    <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {tracks.map((tr) => (
                        <div
                          key={tr.id}
                          className="liquid-glass-chip flex flex-col justify-between rounded-2xl p-4 text-xs transition-all hover:border-brand-orange/45"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 text-[10px] font-semibold capitalize text-orange-700 dark:text-brand-orange">
                                {tr.skillLevel}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {tr.durationLabel}
                              </span>
                            </div>
                            <p className="mt-2 font-heading text-sm font-bold text-foreground">
                              {tr.name}
                            </p>
                            <p className="mt-1 line-clamp-2 text-left text-xs leading-relaxed text-muted-foreground">
                              {tr.description}
                            </p>
                          </div>
                          {tr.availableSeats > 0 && (
                            <p className="mt-3 text-left text-[11px] font-semibold text-foreground/80">
                              {tr.availableSeats} cohort seats
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Eligibility Checklist */}
                {program.eligibilityRequirements.length > 0 && (
                  <div className="mt-5 border-t border-white/60 pt-4 dark:border-white/10">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Eligibility Requirements
                    </p>
                    <ul className="mt-2 grid gap-2 text-xs text-foreground/90 sm:grid-cols-2">
                      {program.eligibilityRequirements.map((req, idx) => (
                        <li key={idx} className="inline-flex items-start gap-2">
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
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
