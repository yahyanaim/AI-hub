'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Award, Calendar, CheckCircle2, Clock, GraduationCap, Users } from 'lucide-react'
import type { PublicProgramBundle } from '@/types/mentoring'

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
      <div className="liquid-glass-card rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4 dark:border-white/10">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 px-3 py-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400">
              <GraduationCap className="h-3.5 w-3.5" /> Official Partner Program
            </span>
            <h2
              id="mentoring-scholarships-heading"
              className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl"
            >
              Mentoring &amp; Certification Scholarships
            </h2>
          </div>
        </div>

        <div className="mt-6 space-y-6">
          {bundles.map(({ partner, program, tracks }) => {
            const isOpen = program.status === 'open'
            return (
              <div
                key={program.id}
                className="rounded-2xl border border-slate-200/80 bg-white/70 p-5 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        {partner.name}
                      </span>
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                        {program.status.replace(/_/g, ' ')}
                      </span>
                      {program.voucherConfirmed && program.voucherCoverageLabel && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          <Award className="h-3 w-3" /> {program.voucherCoverageLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                      {program.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {program.description}
                    </p>
                  </div>

                  <Link
                    href={`/mentoring/${partner.slug}/${program.slug}`}
                    className="liquid-glass-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold"
                  >
                    {isOpen ? 'Apply Now' : 'View Program Details'}
                  </Link>
                </div>

                <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-orange-500" /> Duration: {program.durationLabel}
                  </span>
                  {program.confirmedSeats && program.totalSeats > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-orange-500" /> {program.totalSeats} Available Seats
                    </span>
                  )}
                  {program.applicationDeadline && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-orange-500" /> Deadline:{' '}
                      {new Date(program.applicationDeadline).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {tracks.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Available Learning Tracks
                    </p>
                    <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {tracks.map((tr) => (
                        <div
                          key={tr.id}
                          className="rounded-xl border border-slate-200/70 bg-white/80 p-3 text-xs dark:border-white/10 dark:bg-slate-900/50"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">{tr.name}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {tr.description}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                            <span className="capitalize">{tr.skillLevel}</span>
                            <span>{tr.durationLabel}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {program.eligibilityRequirements.length > 0 && (
                  <div className="mt-4 border-t border-slate-200/60 pt-3 dark:border-white/10">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Eligibility Requirements
                    </p>
                    <ul className="mt-1.5 grid gap-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                      {program.eligibilityRequirements.map((req, idx) => (
                        <li key={idx} className="inline-flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{req}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
