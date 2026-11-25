'use client'

import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  CATEGORY_SPECS,
  formatDurationCompact,
  formatTime12h,
  isSafeHttpUrl,
  type LearningSession,
  type SessionStatus,
} from '@/lib/roadmap/schema'
import { cn } from '@/lib/utils'

export function SessionDetailDrawer({
  session,
  timezone,
  saving,
  onClose,
  onUpdateStatus,
  onSaveNotes,
  onReschedule,
  onReplaceFreeCourse,
}: {
  session: LearningSession | null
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
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-[440px] flex-col border-l border-white/10 bg-[#111116] text-neutral-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Colored Header Strip */}
        <div className="shrink-0 border-b border-white/10 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  style={{ backgroundColor: spec.bgHex, color: spec.textHex }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                >
                  <span>{spec.code}</span>
                  <span>·</span>
                  <span>{spec.label}</span>
                </span>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize',
                    isCompleted
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : isInProgress
                        ? 'bg-[#9A78DC]/25 text-[#D1C0F6]'
                        : isSkipped
                          ? 'bg-neutral-500/20 text-neutral-400'
                          : 'bg-white/10 text-neutral-300'
                  )}
                >
                  {session.status.replace('_', ' ')}
                </span>
              </div>
              <h3 className="mt-2 font-heading text-base font-bold leading-snug text-white">
                {session.title}
              </h3>
              <p className="mt-1 text-xs text-neutral-400">
                {session.date} · {formatTime12h(session.startTime)} – {formatTime12h(session.endTime)} (
                {formatDurationCompact(session.durationMinutes)}) · {timezone}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close session details"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <FacetedGlyph kind="close" onAccent className="h-4 w-4" />
            </button>
          </div>

          {/* Primary Action Bar */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {!isCompleted ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, isInProgress ? 'completed' : 'in_progress')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#9A78DC] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#AA8CE6] disabled:opacity-50"
              >
                <FacetedGlyph kind={isInProgress ? 'check' : 'sparkles'} onAccent className="h-3.5 w-3.5" />
                {isInProgress ? 'Mark Completed' : 'Start Learning'}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'scheduled')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                Completed (Undo)
              </button>
            )}

            {!isCompleted && !isInProgress && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'completed')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
              >
                <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
                Complete
              </button>
            )}

            {primaryCourseUrl && (
              <a
                href={primaryCourseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/15"
              >
                Open Course
                <FacetedGlyph kind="external" onAccent className="h-3 w-3" />
              </a>
            )}

            <button
              type="button"
              onClick={() => setRescheduleOpen((v) => !v)}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                rescheduleOpen
                  ? 'border-[#9A78DC] bg-[#9A78DC]/20 text-[#D7C7FA]'
                  : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/10'
              )}
            >
              <FacetedGlyph kind="clock" onAccent className="h-3 w-3" />
              Reschedule
            </button>

            {!isSkipped && !isCompleted && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onUpdateStatus(session.id, 'skipped')}
                className="inline-flex h-8 items-center rounded-lg border border-white/10 px-2.5 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/5 hover:text-neutral-200 disabled:opacity-50"
              >
                Skip
              </button>
            )}
          </div>

          {/* Inline Manual Reschedule Form */}
          {rescheduleOpen && (
            <div className="mt-3 rounded-xl border border-[#9A78DC]/35 bg-[#181822] p-3">
              <p className="text-[11px] font-semibold text-[#D3C4F5]">
                Reschedule session (auto-avoids conflicts)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-[10px] text-neutral-400">
                  Date
                  <input
                    type="date"
                    value={dateDraft}
                    onChange={(e) => setDateDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0D0D12] px-2 py-1 text-xs text-white outline-none focus:border-[#9A78DC]"
                  />
                </label>
                <label className="text-[10px] text-neutral-400">
                  Start time
                  <input
                    type="time"
                    value={timeDraft}
                    onChange={(e) => setTimeDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0D0D12] px-2 py-1 text-xs text-white outline-none focus:border-[#9A78DC]"
                  />
                </label>
                <label className="text-[10px] text-neutral-400">
                  Minutes
                  <input
                    type="number"
                    min={20}
                    max={300}
                    step={15}
                    value={durDraft}
                    onChange={(e) => setDurDraft(Number(e.target.value) || 60)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0D0D12] px-2 py-1 text-xs text-white outline-none focus:border-[#9A78DC]"
                  />
                </label>
              </div>
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleOpen(false)}
                  className="rounded-lg px-2.5 py-1 text-[11px] text-neutral-400 hover:text-white"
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
                  className="rounded-lg bg-[#9A78DC] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#AA8CE6] disabled:opacity-40"
                >
                  Apply Move
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Verified Course & Resources */}
          {(session.courseTitle || session.resources.length > 0) && (
            <section className="rounded-xl border border-white/10 bg-[#17171F] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Course &amp; Verified Resources
                </h4>
                {onReplaceFreeCourse && session.category !== 'rest' && (
                  <button
                    type="button"
                    onClick={() => onReplaceFreeCourse(session.id)}
                    className="text-[11px] font-semibold text-[#B9A4EC] hover:underline"
                  >
                    Switch to free alt
                  </button>
                )}
              </div>
              {session.courseTitle && (
                <div className="mt-2">
                  <p className="font-semibold text-white">{session.courseTitle}</p>
                  <p className="mt-0.5 text-[11px] text-neutral-400">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-[#D5C7F7] transition-colors hover:border-[#9A78DC]/60 hover:bg-[#9A78DC]/15"
                  >
                    <span className="max-w-[240px] truncate">{res.title}</span>
                    {res.isFree && (
                      <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                        Free
                      </span>
                    )}
                    <FacetedGlyph kind="external" onAccent className="h-3 w-3 shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Learning Objectives */}
          {session.objectives.length > 0 && (
            <section className="rounded-xl border border-white/10 bg-[#17171F] p-3.5">
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Learning Objectives
              </h4>
              <ul className="mt-2 space-y-1.5 text-neutral-200">
                {session.objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <FacetedGlyph kind="target" onAccent className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A78DC]" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Topics to Study */}
          {session.topics.length > 0 && (
            <section className="rounded-xl border border-white/10 bg-[#17171F] p-3.5">
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Topics to Study
              </h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {session.topics.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] text-neutral-200"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Practical Exercises */}
          {session.exercises.length > 0 && (
            <section className="rounded-xl border border-white/10 bg-[#17171F] p-3.5">
              <h4 className="font-heading text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Practical Exercises
              </h4>
              <ul className="mt-2 space-y-1.5 text-neutral-200">
                {session.exercises.map((ex, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <FacetedGlyph kind="checklist" onAccent className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ABA2CB]" />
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
                <section className="rounded-xl border border-white/10 bg-[#17171F] p-3">
                  <h4 className="font-heading text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    Prerequisites
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-neutral-300">
                    {session.prerequisites.map((p, idx) => (
                      <li key={idx}>• {p}</li>
                    ))}
                  </ul>
                </section>
              )}
              {session.outcomes.length > 0 && (
                <section className="rounded-xl border border-white/10 bg-[#17171F] p-3">
                  <h4 className="font-heading text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    Expected Outcomes
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-neutral-300">
                    {session.outcomes.map((o, idx) => (
                      <li key={idx}>• {o}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* Personal Notes */}
          <section className="rounded-xl border border-white/10 bg-[#17171F] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="session-personal-notes" className="font-heading text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Personal Notes
              </label>
              {notesSavedToast && (
                <span className="text-[11px] font-medium text-emerald-400">Saved</span>
              )}
            </div>
            <textarea
              id="session-personal-notes"
              rows={3}
              maxLength={2000}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Log key takeaways, questions, or links to your code solution..."
              className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-[#0D0D12] p-2.5 text-xs text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-[#9A78DC]"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                disabled={saving || notesDraft === (session.notes || '')}
                onClick={handleSaveNotes}
                className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#9A78DC] disabled:opacity-40"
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
