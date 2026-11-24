'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Award, Calendar, Eye, GraduationCap, KeyRound, Megaphone, Users } from 'lucide-react'

interface LearnerPayload {
  username: string
  applications: Array<{
    id: string
    referenceCode: string
    status: string
    submittedAt: string
    partner: { name: string; slug: string } | null
    program: { title: string; slug: string } | null
    track: { name: string } | null
  }>
  beneficiaries: Array<{
    id: string
    status: string
    progressPct: number
    attendancePct: number
    assessmentScore: number
    certificationEarned: boolean
    partner: { name: string } | null
    program: { title: string } | null
    track: { name: string; learningResources: Array<{ title: string; url: string }> } | null
    mentor: { fullName: string; headline: string; email: string } | null
    voucher: { id: string; maskedCode: string; status: string; certificationName: string } | null
  }>
  sessions: Array<{
    id: string
    title: string
    scheduledAt: string
    meetingUrl?: string
  }>
  announcements: Array<{
    id: string
    title: string
    body: string
    createdAt: string
  }>
}

interface MentorPayload {
  mentor: { id: string; fullName: string; headline: string }
  programs: Array<{ id: string; title: string; status: string }>
  beneficiaries: Array<{
    id: string
    fullName: string
    email: string
    progressPct: number
    attendancePct: number
    assessmentScore: number
    mentorApprovedForVoucher: boolean
  }>
  sessions: Array<{ id: string; title: string; scheduledAt: string }>
}

export default function MyMentoringPage() {
  const [data, setData] = useState<LearnerPayload | null>(null)
  const [mentorData, setMentorData] = useState<MentorPayload | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const [loading, setLoading] = useState(true)
  const [revealed, setRevealed] = useState<Record<string, string>>({})

  useEffect(() => {
    Promise.all([
      fetch('/api/mentoring/me', { cache: 'no-store' }),
      fetch('/api/mentoring/mentor', { cache: 'no-store' }),
    ])
      .then(async ([meRes, mentorRes]) => {
        if (meRes.status === 401) {
          setAuthRequired(true)
          return
        }
        if (meRes.ok) setData((await meRes.json()) as LearnerPayload)
        if (mentorRes.ok) setMentorData((await mentorRes.json()) as MentorPayload)
      })
      .finally(() => setLoading(false))
  }, [])

  const revealVoucher = async (voucherId: string) => {
    const res = await fetch('/api/mentoring/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reveal_voucher', voucherId }),
    })
    const json = await res.json()
    if (res.ok && json.code) {
      setRevealed((prev) => ({ ...prev, [voucherId]: json.code }))
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500">
        Loading your Mentoring Dashboard...
      </main>
    )
  }

  if (authRequired || !data) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="liquid-glass-card rounded-3xl p-8">
          <GraduationCap className="mx-auto h-10 w-10 text-orange-500" />
          <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
            My Mentoring &amp; Scholarships
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Sign in with your AIHubTools account to track scholarship applications, mentoring
            sessions, learning progress, and certification vouchers.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex rounded-full bg-orange-500 px-6 py-2.5 text-sm font-semibold text-white hover:bg-orange-600"
          >
            Sign In to Continue
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          My Mentoring Programs
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Signed in as @{data.username}. Track your scholarship applications, enrolled cohorts,
          mentoring sessions, and certification vouchers.
        </p>
      </div>

      {/* Enrolled Programs */}
      <section className="liquid-glass-card rounded-3xl p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <Award className="h-4 w-4 text-orange-500" /> Active Scholarship Enrollments
        </h2>
        {data.beneficiaries.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            You are not currently enrolled in a mentoring cohort.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {data.beneficiaries.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 text-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-orange-600">{b.partner?.name}</span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {b.program?.title} ({b.track?.name})
                    </h3>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-semibold capitalize text-emerald-700 dark:text-emerald-300">
                    {b.status}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div>Progress: <strong>{b.progressPct}%</strong></div>
                  <div>Attendance: <strong>{b.attendancePct}%</strong></div>
                  <div>Assessment: <strong>{b.assessmentScore}%</strong></div>
                </div>
                {b.mentor && (
                  <p className="mt-2 text-slate-600 dark:text-slate-300">
                    Assigned Mentor: <strong>{b.mentor.fullName}</strong> ({b.mentor.headline})
                  </p>
                )}
                {b.voucher && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-emerald-600" />
                      <span>
                        {b.voucher.certificationName}:{' '}
                        <strong className="font-mono">
                          {revealed[b.voucher.id] || b.voucher.maskedCode}
                        </strong>
                      </span>
                    </div>
                    {!revealed[b.voucher.id] && (
                      <button
                        type="button"
                        onClick={() => void revealVoucher(b.voucher!.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        <Eye className="h-3.5 w-3.5" /> Reveal Voucher Code
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Applications */}
      <section className="liquid-glass-card rounded-3xl p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">My Applications</h2>
        {data.applications.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">You have not submitted any scholarship applications yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {data.applications.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 px-4 py-3 text-xs dark:border-white/10"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {a.program?.title || 'Program'} ({a.track?.name || 'Track'})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Ref: {a.referenceCode} · Submitted {new Date(a.submittedAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="rounded-full bg-sky-500/15 px-3 py-1 font-semibold capitalize text-sky-700 dark:text-sky-300">
                  {a.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sessions & Announcements */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="liquid-glass-card rounded-3xl p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Calendar className="h-4 w-4 text-orange-500" /> Upcoming Mentoring Sessions
          </h2>
          {data.sessions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No upcoming sessions scheduled.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {data.sessions.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200/70 p-3 dark:border-white/10">
                  <p className="font-semibold">{s.title}</p>
                  <p className="text-[11px] text-slate-500">{new Date(s.scheduledAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="liquid-glass-card rounded-3xl p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Megaphone className="h-4 w-4 text-orange-500" /> Announcements
          </h2>
          {data.announcements.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No announcements yet.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {data.announcements.map((a) => (
                <div key={a.id} className="rounded-xl border border-slate-200/70 p-3 dark:border-white/10">
                  <p className="font-semibold">{a.title}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Mentor Scoped Portal (shown ONLY if user is an active assigned Mentor) */}
      {mentorData && (
        <section className="liquid-glass-card rounded-3xl border border-orange-500/30 p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Users className="h-4 w-4 text-orange-500" /> Mentor Workspace ({mentorData.mentor.fullName})
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Scoped strictly to your assigned programs and beneficiaries.
          </p>
          <div className="mt-4 space-y-2 text-xs">
            {mentorData.beneficiaries.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 p-3 dark:border-white/10"
              >
                <div>
                  <p className="font-semibold">{b.fullName}</p>
                  <p className="text-[11px] text-slate-500">
                    Progress {b.progressPct}% · Attendance {b.attendancePct}% · Score {b.assessmentScore}%
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] dark:bg-white/10">
                  {b.mentorApprovedForVoucher ? 'Voucher Approved' : 'In Progress'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
