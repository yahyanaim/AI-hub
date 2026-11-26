'use client'

import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  CATEGORY_SPECS,
  formatDurationCompact,
  formatTime12h,
  isSafeHttpUrl,
  type LearningSession,
  type RoadmapCalendar,
  type SessionStatus,
} from '@/lib/roadmap/schema'
import { buildGoogleCalendarEventUrl } from '@/lib/roadmap/ics-export'
import { cn } from '@/lib/utils'

const GLASS_SECTION =
  'rounded-2xl border border-white/75 bg-white/55 p-3.5 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none'

export function SessionDetailDrawer({
  session,
  roadmap,
  timezone,
  saving,
  onClose,
  onUpdateStatus,
  onSaveNotes,
  onReschedule,
  onReplaceFreeCourse,
}: {
  session: LearningSession | null
  roadmap: RoadmapCalendar
  timezone: string
  saving: boolean
  onClose: () => void
  onUpdateStatus: (sessionId: string, status: SessionStatus) => void
  onSaveNotes: (sessionId: string, notes: string) => void
  onReschedule: (sessionId: string, target: { date: string; startTime: string; durationMinutes: number }) => void
  onReplaceFreeCourse?: (sessionId: string) => void
}) {
  const [notesDraft, setNotesDraft] = useState('')
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [dateDraft, setDateDraft] = useState('')
  const [timeDraft, setTimeDraft] = useState('')
  const [durDraft, setDurDraft] = useState(60)
  const [notesSavedToast, setNotesSavedToast] = useState(false)

  useEffect(() => {
    if (!session) return
    setNotesDraft(session.notes || '')
    setDateDraft(session.date)
    setTimeDraft(session.startTime)
    setDurDraft(session.durationMinutes)
    setRescheduleOpen(false)
    setNotesSavedToast(false)
  }, [session])

  if (!session) return null

  const spec = CATEGORY_SPECS[session.category]
  const primaryCourseUrl =
    (session.courseUrl && isSafeHttpUrl(session.courseUrl) && session.courseUrl) ||
    (session.officialUrl && isSafeHttpUrl(session.officialUrl) && session.officialUrl) ||
    session.resources.find((r) => isSafeHttpUrl(r.url))?.url

  const isCompleted = session.status === 'completed'
  const isSkipped = session.status === 'skipped'
  const isInProgress = session.status === 'in_progress'

  const handleSaveNotes = () => {
    onSaveNotes(session.id, notesDraft)
    setNotesSavedToast(true)
    setTimeout(() => setNotesSavedToast(false), 1800)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={session.title}
      className="fixed inset-0 z-50 overflow-hidden bg-slate-950/25 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="liquid-glass-sidebar fixed bottom-3 right-3 top-3 flex w-[calc(100%-1.5rem)] max-w-[450px] flex-col overflow-hidden rounded-3xl text-foreground shadow-2xl sm:bottom-4 sm:right-4 sm:top-4 sm:w-[calc(100%-2rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Apple Liquid Glass Header */}
        <div className="shrink-0 border-b border-white/60 bg-gradient-to-b from-white/55 to-transparent px-5 pb-4 pt-5 dark:border-white/10 dark:from-white/[0.04]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    'liquid-glass-badge inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                    spec.glassBadge
                  )}
                >
                  <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', spec.accentBar)} />
                  <span>{spec.code}</span>
                  <span>·</span>
                  <span>{spec.label}</span>
                </span>
                <span
                  className={cn(
                    'liquid-glass-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize',
                    isCompleted
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : isInProgress
                        ? 'border-brand-orange/35 bg-brand-orange/15 text-orange-700 dark:border-brand-orange/35 dark:bg-brand-orange/20 dark:text-brand-orange'
                        : isSkipped
                          ? 'border-slate-400/35 bg-slate-500/10 text-muted-foreground dark:border-white/15 dark:bg-white/10'
                          : 'border-white/70 bg-white/55 text-muted-foreground dark:border-white/15 dark:bg-white/10'
                  )}
                >
                  {session.status.replace('_', ' ')}
                </span>
              </div>
              <h3 className="mt-2 font-heading text-base font-bold leading-snug tracking-tight text-foreground">
                {session.title}
              </h3>
              {session.subtitle && session.subtitle.toLowerCase() !== session.title.toLowerCase() && (
                <p className="mt-0.5 text-left text-xs font-medium text-foreground/80">
                  {session.subtitle}
                </p>
              )}
              <p className="mt-1 text-left text-xs text-muted-foreground">
                {session.date} · {formatTime12h(session.startTime)} – {formatTime12h(session.endTime)} (
                {formatDurationCompact(session.durationMinutes)}) · {timezone}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close session details"
              className="liquid-glass-control inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground"
            >
              <FacetedGlyph kind="close" className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Action Bar */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {!isCompleted ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, isInProgress ? 'completed' : 'in_progress')}
                className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold disabled:opacity-50"
              >
                <FacetedGlyph kind={isInProgress ? 'check' : 'sparkles'} onAccent className="h-3.5 w-3.5" />
                {isInProgress ? 'Mark Completed' : 'Start Learning'}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'scheduled')}
                className="liquid-glass-badge inline-flex h-8 items-center gap-1.5 rounded-full border-emerald-500/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
              >
                <FacetedGlyph kind="check" className="h-3.5 w-3.5" />
                Completed (Undo)
              </button>
            )}

            {!isCompleted && !isInProgress && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'completed')}
                className="liquid-glass-badge inline-flex h-8 items-center gap-1 rounded-full border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
              >
                <FacetedGlyph kind="check" className="h-3.5 w-3.5" />
                Complete
              </button>
            )}

            {primaryCourseUrl && (
              <a
                href={primaryCourseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="liquid-glass-chip inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                Open Course
                <FacetedGlyph kind="external" className="h-3 w-3" />
              </a>
            )}

            <a
              href={buildGoogleCalendarEventUrl(session, roadmap)}
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-glass-chip inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              title="Add this study session directly to Google Calendar"
            >
              <FacetedGlyph kind="calendar" className="h-3 w-3 text-brand-orange" />
              Google Cal
            </a>

            <button
              type="button"
              onClick={() => setRescheduleOpen((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors',
                rescheduleOpen
                  ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/15 text-orange-700 dark:text-brand-orange'
                  : 'liquid-glass-chip text-foreground hover:text-brand-orange'
              )}
            >
              <FacetedGlyph kind="clock" className="h-3 w-3" />
              Reschedule
            </button>

            {!isSkipped && !isCompleted && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'skipped')}
                className="liquid-glass-chip inline-flex h-8 items-center rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              >
                Skip
              </button>
            )}
          </div>

          {/* Inline Manual Reschedule Form */}
          {rescheduleOpen && (
            <div className="mt-3 rounded-2xl border border-brand-orange/35 bg-brand-orange/[0.08] p-3.5 backdrop-blur-md dark:bg-brand-orange/12">
              <p className="text-left text-[11px] font-semibold text-orange-700 dark:text-brand-orange">
                Reschedule session (auto-avoids conflicts)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-[10px] font-medium text-muted-foreground">
                  Date
                  <input
                    type="date"
                    value={dateDraft}
                    onChange={(e) => setDateDraft(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/75 bg-white/75 px-2 py-1 text-xs text-foreground outline-none focus:border-brand-orange dark:border-white/15 dark:bg-white/[0.06]"
                  />
                </label>
                <label className="text-[10px] font-medium text-muted-foreground">
                  Start time
                  <input
                    type="time"
                    value={timeDraft}
                    onChange={(e) => setTimeDraft(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/75 bg-white/75 px-2 py-1 text-xs text-foreground outline-none focus:border-brand-orange dark:border-white/15 dark:bg-white/[0.06]"
                  />
                </label>
                <label className="text-[10px] font-medium text-muted-foreground">
                  Minutes
                  <input
                    type="number"
                    min={20}
                    max={300}
                    step={15}
                    value={durDraft}
                    onChange={(e) => setDurDraft(Number(e.target.value) || 60)}
                    className="mt-1 w-full rounded-xl border border-white/75 bg-white/75 px-2 py-1 text-xs text-foreground outline-none focus:border-brand-orange dark:border-white/15 dark:bg-white/[0.06]"
                  />
                </label>
              </div>
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleOpen(false)}
                  className="liquid-glass-chip rounded-full px-3 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!dateDraft || !timeDraft}
                  onClick={() => {
                    onReschedule(session.id, {
                      date: dateDraft,
                      startTime: timeDraft,
                      durationMinutes: durDraft,
                    })
                    setRescheduleOpen(false)
                  }}
                  className="btn-primary rounded-full px-3.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                >
                  Apply Move
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 py-4 text-xs">
          {/* Verified Course & Resources */}
          {(session.courseTitle || session.resources.length > 0) && (
            <section className={GLASS_SECTION}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Course &amp; Verified Resources
                </h4>
                {onReplaceFreeCourse && session.category !== 'rest' && (
                  <button
                    type="button"
                    onClick={() => onReplaceFreeCourse(session.id)}
                    className="text-[11px] font-semibold text-brand-orange hover:underline"
                  >
                    Switch to free alt
                  </button>
                )}
              </div>
              {session.courseTitle && (
                <div className="mt-2">
                  <p className="text-left font-semibold text-foreground">{session.courseTitle}</p>
                  <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                    Provider: {session.courseProvider || 'AIHubTools Catalog'}
                  </p>
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {session.resources.map((res, idx) => (
                  <a
                    key={`${res.url}-${idx}`}
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:border-brand-orange/50 hover:text-brand-orange"
                  >
                    <span className="max-w-[230px] truncate">{res.title}</span>
                    {res.isFree && (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                        Free
                      </span>
                    )}
                    <FacetedGlyph kind="external" className="h-3 w-3 shrink-0 opacity-70" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Learning Objectives */}
          {session.objectives.length > 0 && (
            <section className={GLASS_SECTION}>
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Learning Objectives
              </h4>
              <ul className="mt-2 space-y-1.5 text-foreground/90">
                {session.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-left leading-relaxed">
                    <FacetedGlyph kind="target" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Topics to Study */}
          {session.topics.length > 0 && (
            <section className={GLASS_SECTION}>
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Topics to Study
              </h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {session.topics.map((topic) => (
                  <span
                    key={topic}
                    className={cn(
                      'liquid-glass-badge rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                      spec.glassBadge
                    )}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Practical Exercises */}
          {session.exercises.length > 0 && (
            <section className={GLASS_SECTION}>
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Practical Exercises
              </h4>
              <ul className="mt-2 space-y-1.5 text-foreground/90">
                {session.exercises.map((ex, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-left leading-relaxed">
                    <FacetedGlyph kind="checklist" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                    <span>{ex}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Prerequisites & Outcomes */}
          {(session.prerequisites.length > 0 || session.outcomes.length > 0) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {session.prerequisites.length > 0 && (
                <section className={GLASS_SECTION}>
                  <h4 className="font-heading text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                    Prerequisites
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-left text-[11px] text-foreground/85">
                    {session.prerequisites.map((p, idx) => (
                      <li key={idx}>• {p}</li>
                    ))}
                  </ul>
                </section>
              )}
              {session.outcomes.length > 0 && (
                <section className={GLASS_SECTION}>
                  <h4 className="font-heading text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                    Expected Outcomes
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-left text-[11px] text-foreground/85">
                    {session.outcomes.map((o, idx) => (
                      <li key={idx}>• {o}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* Personal Notes */}
          <section className={GLASS_SECTION}>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="session-personal-notes"
                className="font-heading text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
              >
                Personal Notes
              </label>
              {notesSavedToast && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Saved
                </span>
              )}
            </div>
            <textarea
              id="session-personal-notes"
              rows={3}
              maxLength={2000}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Log key takeaways, questions, or links to your code solution..."
              className="mt-2 w-full resize-y rounded-xl border border-white/75 bg-white/70 p-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-brand-orange dark:border-white/12 dark:bg-white/[0.05]"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                disabled={saving || notesDraft === (session.notes || '')}
                onClick={handleSaveNotes}
                className="btn-primary rounded-full px-3.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
              >
                Save Notes
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  )
}
