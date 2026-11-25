'use client'

import { useMemo, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { SessionDetailDrawer } from '@/components/chat/SessionDetailDrawer'
import {
  ACTIVITY_CATEGORIES,
  CATEGORY_SPECS,
  DAYS_OF_WEEK,
  DAY_SHORT_LABELS,
  addDaysIso,
  computeRoadmapStats,
  computeWeekCompletionPct,
  formatDurationCompact,
  formatTime12h,
  parseTimeToMinutes,
  type ActivityCategory,
  type DayOfWeek,
  type LearningSession,
  type RoadmapCalendar,
  type SessionStatus,
} from '@/lib/roadmap/schema'
import {
  parseAndPreviewReschedule,
  rescheduleSingleSession,
  type ReschedulePreview,
} from '@/lib/roadmap/rescheduler'
import {
  downloadPdfResult,
  generateCompleteRoadmapPdf,
  generateWeeklyCalendarPdf,
} from '@/lib/roadmap/pdf-export'
import { cn } from '@/lib/utils'

type CalendarViewMode = 'weekly' | 'daily' | 'monthly'

const HOUR_HEIGHT_PX = 58

function formatHourAxis(hour24: number): string {
  if (hour24 === 0 || hour24 === 24) return '12 AM'
  if (hour24 === 12) return '12 PM'
  return hour24 < 12 ? `${hour24} AM` : `${hour24 - 12} PM`
}

function formatMonthLabel(isoDate: string): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(ms)) return isoDate
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

const RESCHEDULE_PRESETS = [
  "Move today's lessons to tomorrow",
  'I only have 2 hours per day',
  'Remove learning sessions on Sunday',
  'I want to finish this roadmap in 3 months',
  'Add more practical projects',
  'Replace this course with a free alternative',
  'I missed 3 sessions. Update my schedule.',
]

export function RoadmapCalendarWorkspace({
  roadmap,
  fullscreen,
  saving,
  onToggleFullscreen,
  onClose,
  onPatchSession,
  onReplaceRoadmap,
}: {
  roadmap: RoadmapCalendar
  fullscreen: boolean
  saving: boolean
  onToggleFullscreen: () => void
  onClose: () => void
  onPatchSession: (sessionId: string, patch: { status?: SessionStatus; notes?: string }) => Promise<void>
  onReplaceRoadmap: (nextRoadmap: RoadmapCalendar) => Promise<void>
}) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('weekly')
  const [weekIndex, setWeekIndex] = useState<number>(() => {
    const firstPending = roadmap.sessions.find((s) => s.status !== 'completed' && s.category !== 'rest')
    return firstPending ? Math.min(firstPending.weekIndex, Math.max(0, roadmap.weeks.length - 1)) : 0
  })
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('monday')
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [rescheduleBarOpen, setRescheduleBarOpen] = useState(false)
  const [commandInput, setCommandInput] = useState('')
  const [preview, setPreview] = useState<ReschedulePreview | null>(null)
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false)
  const [pdfBusy, setPdfBusy] = useState<'weekly' | 'complete' | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const stats = useMemo(() => computeRoadmapStats(roadmap), [roadmap])
  const safeWeekIdx = Math.max(0, Math.min(Math.max(0, roadmap.weeks.length - 1), weekIndex))
  const currentWeek = roadmap.weeks[safeWeekIdx] ?? {
    weekIndex: 0,
    startDate: roadmap.startDate,
    endDate: addDaysIso(roadmap.startDate, 6),
    phaseId: roadmap.phases[0]?.id ?? 'phase-1',
    theme: roadmap.phases[0]?.title ?? 'Foundations',
    plannedMinutes: 0,
  }
  const weekCompletionPct = useMemo(
    () => computeWeekCompletionPct(roadmap, safeWeekIdx),
    [roadmap, safeWeekIdx]
  )

  const weekSessions = useMemo(
    () => roadmap.sessions.filter((s) => s.weekIndex === safeWeekIdx),
    [roadmap.sessions, safeWeekIdx]
  )

  // Adaptive hourly range matching the reference's crisp vertical rhythm
  const { startHour, endHour } = useMemo(() => {
    if (weekSessions.length === 0) return { startHour: 8, endHour: 19 }
    const starts = weekSessions.map((s) => Math.floor((parseTimeToMinutes(s.startTime) ?? 540) / 60))
    const ends = weekSessions.map((s) => Math.ceil((parseTimeToMinutes(s.endTime) ?? 600) / 60))
    const minH = Math.max(6, Math.min(...starts) - 1)
    let maxH = Math.min(23, Math.max(...ends) + 1)
    if (maxH - minH < 8) maxH = Math.min(23, minH + 8)
    return { startHour: minH, endHour: maxH }
  }, [weekSessions])

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  )

  const activeSession = useMemo(
    () => roadmap.sessions.find((s) => s.id === activeSessionId) ?? null,
    [roadmap.sessions, activeSessionId]
  )

  const activeLegendCategories = useMemo(() => {
    const present = new Set<ActivityCategory>(weekSessions.map((s) => s.category))
    if (present.size === 0) return ACTIVITY_CATEGORIES.slice(0, 6)
    return ACTIVITY_CATEGORIES.filter((c) => present.has(c))
  }, [weekSessions])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200)
  }

  const jumpToDate = (isoDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return
    const startMs = Date.parse(`${roadmap.startDate}T00:00:00Z`)
    const targetMs = Date.parse(`${isoDate}T00:00:00Z`)
    if (Number.isNaN(startMs) || Number.isNaN(targetMs)) return
    const diffDays = Math.floor((targetMs - startMs) / 86_400_000)
    const targetWeek = Math.max(0, Math.min(roadmap.weeks.length - 1, Math.floor(diffDays / 7)))
    setWeekIndex(targetWeek)
    const jsDay = new Date(targetMs).getUTCDay()
    const dayIdx = jsDay === 0 ? 6 : jsDay - 1
    setSelectedDay(DAYS_OF_WEEK[dayIdx] ?? 'monday')
  }

  const jumpToToday = () => {
    const todayIso = new Date().toISOString().slice(0, 10)
    jumpToDate(todayIso)
  }

  const runPreviewCommand = (cmd: string) => {
    const trimmed = cmd.trim()
    if (!trimmed) return
    setCommandInput(trimmed)
    const res = parseAndPreviewReschedule(roadmap, trimmed, {
      activeSessionId: activeSessionId ?? undefined,
    })
    setPreview(res)
  }

  const applyPreview = async () => {
    if (!preview || !preview.matched) return
    await onReplaceRoadmap(preview.updatedRoadmap)
    showToast(preview.summary)
    setPreview(null)
    setCommandInput('')
  }

  const handleManualReschedule = async (
    sessionId: string,
    target: { date: string; startTime: string; durationMinutes: number }
  ) => {
    const res = rescheduleSingleSession(roadmap, sessionId, target)
    if (res.matched) {
      await onReplaceRoadmap(res.updatedRoadmap)
      showToast(res.summary)
    }
  }

  const handleReplaceSessionFreeCourse = async (sessionId: string) => {
    const res = parseAndPreviewReschedule(roadmap, 'Replace this course with a free alternative', {
      activeSessionId: sessionId,
    })
    if (res.matched) {
      await onReplaceRoadmap(res.updatedRoadmap)
      showToast(res.summary)
    }
  }

  const handleExportPdf = async (mode: 'weekly' | 'complete') => {
    setPdfBusy(mode)
    setPdfMenuOpen(false)
    try {
      const result =
        mode === 'weekly'
          ? await generateWeeklyCalendarPdf(roadmap, safeWeekIdx)
          : await generateCompleteRoadmapPdf(roadmap)
      downloadPdfResult(result)
      showToast(
        mode === 'weekly'
          ? `Exported Week ${safeWeekIdx + 1} PDF (${result.linkCount} clickable links).`
          : `Exported Complete Roadmap PDF (${result.pageCount} pages, ${result.linkCount} clickable links).`
      )
    } catch {
      showToast('Could not generate PDF. Please try again.')
    } finally {
      setPdfBusy(null)
    }
  }

  // Monthly overview grouped by 4-week blocks around current week
  const monthWeeks = useMemo(() => {
    const blockStart = Math.floor(safeWeekIdx / 4) * 4
    return roadmap.weeks.slice(blockStart, blockStart + 4)
  }, [roadmap.weeks, safeWeekIdx])

  const totalGridHeight = hours.length * HOUR_HEIGHT_PX

  const renderSessionBlock = (session: LearningSession, compact = false) => {
    const spec = CATEGORY_SPECS[session.category]
    const sMin = parseTimeToMinutes(session.startTime) ?? startHour * 60
    const eMin = parseTimeToMinutes(session.endTime) ?? sMin + session.durationMinutes
    const topPx = Math.max(0, ((sMin - startHour * 60) / 60) * HOUR_HEIGHT_PX) + 2
    const heightPx = Math.max(44, ((Math.max(30, eMin - sMin)) / 60) * HOUR_HEIGHT_PX - 4)
    const isCompleted = session.status === 'completed'
    const isSkipped = session.status === 'skipped'

    return (
      <button
        key={session.id}
        type="button"
        onClick={() => setActiveSessionId(session.id)}
        style={{
          top: `${topPx}px`,
          height: `${heightPx}px`,
          backgroundColor: spec.bgHex,
          color: spec.textHex,
        }}
        className={cn(
          'group absolute inset-x-0.5 z-10 flex flex-col justify-between overflow-hidden rounded-[10px] px-2.5 py-2 text-left transition-transform duration-150 hover:z-20 hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white',
          isCompleted && 'opacity-75',
          isSkipped && 'opacity-45'
        )}
        title={`${session.title} · ${formatTime12h(session.startTime)}–${formatTime12h(session.endTime)} (${spec.label})`}
      >
        <div className="min-h-0">
          <div className="flex items-start justify-between gap-1">
            <span
              className={cn(
                'line-clamp-2 text-[11.5px] font-bold leading-[1.22] tracking-[-0.01em]',
                isCompleted && 'line-through'
              )}
            >
              {session.title}
            </span>
            {isCompleted ? (
              <span
                aria-label="Completed"
                className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-[#0A0A0C]"
              >
                <FacetedGlyph kind="check" className="h-2.5 w-2.5" />
              </span>
            ) : (
              <span
                style={{ color: spec.mutedHex }}
                className="shrink-0 font-mono text-[8.5px] font-bold uppercase tracking-wider opacity-80"
              >
                {spec.code}
              </span>
            )}
          </div>

          <p
            style={{ color: spec.mutedHex }}
            className="mt-0.5 truncate text-[10px] font-medium leading-tight"
          >
            {formatTime12h(session.startTime)}, {formatDurationCompact(session.durationMinutes)}
          </p>

          {!compact && heightPx >= 76 && (
            <p
              style={{ color: spec.mutedHex }}
              className="mt-1 line-clamp-2 text-[9.5px] leading-[1.3] opacity-90"
            >
              {session.courseProvider ? `${session.courseProvider} · ` : ''}
              {session.subtitle || session.topics.slice(0, 2).join(', ')}
            </p>
          )}
        </div>

        {heightPx >= 106 && session.courseUrl && (
          <div
            style={{ color: spec.mutedHex }}
            className="mt-1 flex items-center gap-1 truncate text-[9px] font-semibold opacity-90"
          >
            <span className="truncate">{session.courseTitle || 'Open course'}</span>
          </div>
        )}
      </button>
    )
  }

  return (
    <div className="flex h-full flex-col bg-[#0A0A0C] text-neutral-100">
      {/* ---- TOP BAR: Title, View Switcher, Reschedule, PDF Export, Fullscreen, Close ---- */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0D0D11] px-4 py-2.5"
        style={{ paddingTop: 'max(0.65rem, env(safe-area-inset-top))' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9A78DC]/20 text-[#C7B3F2]">
            <FacetedGlyph kind="calendar" onAccent className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-heading text-sm font-bold text-white">
              {roadmap.title}
            </h2>
            <p className="truncate text-[11px] text-neutral-400">
              {roadmap.careerObjective} · {roadmap.timezone} · v{roadmap.version}
              {saving ? ' · Saving…' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Segmented Control */}
          <div className="inline-flex rounded-lg border border-white/10 bg-[#14141A] p-0.5 text-[11px] font-semibold">
            {(
              [
                { id: 'weekly', label: 'Week' },
                { id: 'daily', label: 'Day' },
                { id: 'monthly', label: 'Month' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 transition-colors',
                  viewMode === m.id
                    ? 'bg-[#9A78DC] text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Smart Reschedule Toggle */}
          <button
            type="button"
            onClick={() => setRescheduleBarOpen((v) => !v)}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors',
              rescheduleBarOpen
                ? 'border-[#9A78DC] bg-[#9A78DC]/20 text-[#D7C7FA]'
                : 'border-white/10 bg-white/[0.04] text-neutral-200 hover:bg-white/10'
            )}
          >
            <FacetedGlyph kind="sliders" onAccent className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Adjust</span>
          </button>

          {/* PDF Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => setPdfMenuOpen((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#9A78DC] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#AA8CE6] disabled:opacity-60"
            >
              <FacetedGlyph
                kind={pdfBusy ? 'spinner' : 'download'}
                onAccent
                className={cn('h-3.5 w-3.5', pdfBusy && 'animate-spin')}
              />
              PDF
            </button>
            {pdfMenuOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-white/15 bg-[#16161E] p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => void handleExportPdf('weekly')}
                  className="flex w-full flex-col rounded-lg px-3 py-2 text-left transition-colors hover:bg-white/10"
                >
                  <span className="text-xs font-semibold text-white">Weekly Calendar PDF</span>
                  <span className="text-[10px] text-neutral-400">
                    Week {safeWeekIdx + 1} · Landscape · Clickable links
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf('complete')}
                  className="flex w-full flex-col rounded-lg px-3 py-2 text-left transition-colors hover:bg-white/10"
                >
                  <span className="text-xs font-semibold text-white">Complete Roadmap PDF</span>
                  <span className="text-[10px] text-neutral-400">
                    Cover + {roadmap.weeks.length} weeks + Course Directory
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Fullscreen Toggle (Desktop) */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? 'Exit full screen' : 'Expand full screen'}
            title={fullscreen ? 'Exit full screen' : 'Expand full screen'}
            className="hidden h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-neutral-300 transition-colors hover:bg-white/10 hover:text-white md:inline-flex"
          >
            <FacetedGlyph kind={fullscreen ? 'panel-close' : 'panel'} onAccent className="h-3.5 w-3.5" />
          </button>

          {/* Close Panel */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <FacetedGlyph kind="close" onAccent className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ---- PROGRESS & NAVIGATION RIBBON ---- */}
      <div className="shrink-0 space-y-2 border-b border-white/[0.07] bg-[#0B0B0F] px-4 py-2.5">
        {/* Progress Metrics Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-neutral-400">
            <span>
              <strong className="font-semibold text-white">{stats.completedSessions}</strong>/{stats.studySessions} sessions
            </span>
            <span>
              <strong className="font-semibold text-white">{stats.completedHours}h</strong>/{stats.totalPlannedHours}h logged
            </span>
            <span>
              Week {safeWeekIdx + 1}: <strong className="font-semibold text-[#C7B3F2]">{weekCompletionPct}%</strong>
            </span>
            <span className="hidden sm:inline">
              Milestones: <strong className="font-semibold text-white">{stats.completedMilestones}/{stats.totalMilestones}</strong>
            </span>
            <span className="hidden lg:inline">
              Est. finish: <strong className="font-semibold text-neutral-200">{stats.estimatedCompletionDate}</strong>
            </span>
          </div>

          {/* Week & Date Navigation Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWeekIndex((w) => Math.max(0, w - 1))}
              disabled={safeWeekIdx === 0}
              aria-label="Previous week"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-neutral-300 hover:bg-white/10 disabled:opacity-30"
            >
              <FacetedGlyph kind="chevron-left" onAccent className="h-3 w-3" />
            </button>
            <span className="min-w-[126px] text-center font-mono text-[10.5px] font-semibold text-neutral-200">
              W{safeWeekIdx + 1}/{roadmap.weeks.length} · {formatMonthLabel(currentWeek.startDate).replace(/, \d{4}$/, '')}
            </span>
            <button
              type="button"
              onClick={() => setWeekIndex((w) => Math.min(roadmap.weeks.length - 1, w + 1))}
              disabled={safeWeekIdx >= roadmap.weeks.length - 1}
              aria-label="Next week"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-neutral-300 hover:bg-white/10 disabled:opacity-30"
            >
              <FacetedGlyph kind="chevron-right" onAccent className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] font-medium text-neutral-300 hover:bg-white/10 hover:text-white"
            >
              Today
            </button>
            <input
              type="date"
              aria-label="Jump to date"
              value={currentWeek.startDate}
              onChange={(e) => jumpToDate(e.target.value)}
              className="hidden h-6 rounded-md border border-white/10 bg-[#14141A] px-1.5 text-[10.5px] text-neutral-300 outline-none focus:border-[#9A78DC] sm:block"
            />
          </div>
        </div>

        {/* Roadmap Phase Quick-Jump Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {roadmap.phases.map((phase) => {
            const isCurrent = safeWeekIdx >= phase.startWeek && safeWeekIdx <= phase.endWeek
            return (
              <button
                key={phase.id}
                type="button"
                onClick={() => setWeekIndex(phase.startWeek)}
                className={cn(
                  'shrink-0 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium transition-colors',
                  isCurrent
                    ? 'border-[#9A78DC]/70 bg-[#9A78DC]/20 text-[#E0D4FA]'
                    : 'border-white/10 bg-white/[0.03] text-neutral-400 hover:text-neutral-200'
                )}
              >
                P{phase.order}: {phase.title} (W{phase.startWeek + 1}–{phase.endWeek + 1})
              </button>
            )
          })}
        </div>

        {/* Collapsible Intelligent Rescheduling Bar (Deterministic, Zero AI Cost) */}
        {rescheduleBarOpen && (
          <div className="rounded-xl border border-[#9A78DC]/35 bg-[#13131A] p-3">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                runPreviewCommand(commandInput)
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder='Type a schedule update (e.g. "I only have 2 hours per day" or "Remove sessions on Sunday")'
                className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-[#0A0A0E] px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 outline-none focus:border-[#9A78DC]"
              />
              <button
                type="submit"
                disabled={!commandInput.trim()}
                className="rounded-lg bg-[#9A78DC] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#AA8CE6] disabled:opacity-40"
              >
                Preview Changes
              </button>
            </form>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {RESCHEDULE_PRESETS.slice(0, 5).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => runPreviewCommand(preset)}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-[10.5px] text-neutral-300 transition-colors hover:border-[#9A78DC]/60 hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>

            {preview && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0D0D12] px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className={cn('font-medium', preview.matched ? 'text-[#D6C7F8]' : 'text-amber-300')}>
                    {preview.summary}
                  </p>
                  {preview.matched && (
                    <p className="mt-0.5 text-[10.5px] text-neutral-400">
                      Moved: {preview.diff.movedSessions} · Added: {preview.diff.addedSessions} · Replaced courses: {preview.diff.replacedCourses} · Completed sessions &amp; notes preserved
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="rounded-md px-2.5 py-1 text-[11px] text-neutral-400 hover:text-white"
                  >
                    Dismiss
                  </button>
                  {preview.matched && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void applyPreview()}
                      className="rounded-md bg-emerald-500 px-3 py-1 text-[11px] font-bold text-[#0A0A0C] hover:bg-emerald-400 disabled:opacity-50"
                    >
                      Apply Schedule
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {toast && (
          <div role="status" className="rounded-lg border border-[#9A78DC]/35 bg-[#9A78DC]/15 px-3 py-1.5 text-[11px] font-medium text-[#E4DAFB]">
            {toast}
          </div>
        )}
      </div>

      {/* ---- MAIN CALENDAR CANVAS ---- */}
      <div className="flex-1 overflow-auto bg-[#0A0A0C] px-3 py-3 sm:px-5 sm:py-4">
        {/* VIEW 1: WEEKLY VIEW (Exact Dark Purple/Lavender Reference Architecture) */}
        {viewMode === 'weekly' && (
          <>
            {/* Mobile Day-by-Day Accessible Switcher (< md) */}
            <div className="mb-3 flex items-center gap-1 overflow-x-auto pb-1 md:hidden">
              {DAYS_OF_WEEK.map((day, idx) => {
                const count = weekSessions.filter((s) => s.dayOfWeek === day).length
                const dayDate = addDaysIso(currentWeek.startDate, idx).slice(8)
                const active = selectedDay === day
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={cn(
                      'flex min-w-[56px] flex-1 flex-col items-center rounded-xl border px-2 py-1.5 text-center transition-colors',
                      active
                        ? 'border-[#9A78DC] bg-[#9A78DC]/20 text-white'
                        : 'border-white/[0.08] bg-[#131318] text-neutral-400'
                    )}
                  >
                    <span className="text-[10px] font-bold tracking-wider">{DAY_SHORT_LABELS[day]}</span>
                    <span className="text-[10px] opacity-75">{dayDate}</span>
                    {count > 0 && <span className="mt-0.5 h-1 w-1 rounded-full bg-[#9A78DC]" />}
                  </button>
                )
              })}
            </div>

            {/* Mobile Single-Day Column (< md) */}
            <div className="md:hidden">
              <div className="mb-2.5 px-1">
                <p className="text-xs font-bold uppercase tracking-wider text-white">
                  {selectedDay} · {addDaysIso(currentWeek.startDate, DAYS_OF_WEEK.indexOf(selectedDay))}
                </p>
                <p className="text-[11px] text-neutral-500">{roadmap.dayThemes[selectedDay]}</p>
              </div>
              <div className="flex gap-2">
                <div className="w-11 shrink-0 select-none">
                  {hours.map((h) => (
                    <div
                      key={h}
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                      className="pr-1.5 text-right text-[10px] font-medium text-neutral-500"
                    >
                      {formatHourAxis(h)}
                    </div>
                  ))}
                </div>
                <div className="relative flex-1" style={{ height: `${totalGridHeight}px` }}>
                  {hours.map((h, i) => (
                    <div
                      key={h}
                      style={{ top: `${i * HOUR_HEIGHT_PX + 2}px`, height: `${HOUR_HEIGHT_PX - 4}px` }}
                      className="absolute inset-x-0.5 rounded-[10px] bg-[#141418]"
                    />
                  ))}
                  {weekSessions
                    .filter((s) => s.dayOfWeek === selectedDay)
                    .map((session) => renderSessionBlock(session))}
                </div>
              </div>
            </div>

            {/* Desktop 7-Column Weekly Grid (md+) — Reference Faithful */}
            <div className="hidden min-w-[680px] md:block">
              {/* 7-Column Day Header Strip (MON..SUN + lowercase dynamic day themes) */}
              <div className="mb-2.5 grid grid-cols-[46px_repeat(7,minmax(0,1fr))] gap-1.5">
                <div />
                {DAYS_OF_WEEK.map((day, idx) => {
                  const dateNum = addDaysIso(currentWeek.startDate, idx).slice(5)
                  return (
                    <div key={day} className="min-w-0 px-1">
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-heading text-[12px] font-bold tracking-wider text-white">
                          {DAY_SHORT_LABELS[day]}
                        </span>
                        <span className="font-mono text-[10px] text-neutral-500">{dateNum}</span>
                      </div>
                      <p className="truncate text-[10.5px] leading-tight text-neutral-500">
                        {roadmap.dayThemes[day]}
                      </p>
                    </div>
                  )
                })}
              </div>

              {/* Vertical Hourly Timeline + 7 Proportional Columns */}
              <div className="grid grid-cols-[46px_repeat(7,minmax(0,1fr))] gap-1.5">
                {/* Left Hour Axis */}
                <div className="select-none">
                  {hours.map((h) => (
                    <div
                      key={h}
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                      className="pr-1.5 text-right text-[10px] font-medium leading-none text-neutral-500"
                    >
                      {formatHourAxis(h)}
                    </div>
                  ))}
                </div>

                {/* 7 Day Columns */}
                {DAYS_OF_WEEK.map((day) => {
                  const colSessions = weekSessions.filter((s) => s.dayOfWeek === day)
                  return (
                    <div key={day} className="relative" style={{ height: `${totalGridHeight}px` }}>
                      {/* Minimalist Dark Charcoal Empty Hour Cells (exact reference aesthetic) */}
                      {hours.map((h, i) => (
                        <div
                          key={h}
                          style={{
                            top: `${i * HOUR_HEIGHT_PX + 2}px`,
                            height: `${HOUR_HEIGHT_PX - 4}px`,
                          }}
                          className="absolute inset-x-0.5 rounded-[10px] bg-[#141418]"
                        />
                      ))}

                      {/* Proportional Purple/Lavender Session Cards */}
                      {colSessions.map((session) => renderSessionBlock(session))}
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}

        {/* VIEW 2: DAILY FOCUSED VIEW */}
        {viewMode === 'daily' && (
          <div className="mx-auto max-w-2xl space-y-3">
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {DAYS_OF_WEEK.map((day, idx) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={cn(
                    'flex-1 rounded-xl border px-3 py-2 text-center transition-colors',
                    selectedDay === day
                      ? 'border-[#9A78DC] bg-[#9A78DC]/20 text-white'
                      : 'border-white/[0.08] bg-[#131318] text-neutral-400 hover:text-white'
                  )}
                >
                  <div className="text-[11px] font-bold">{DAY_SHORT_LABELS[day]}</div>
                  <div className="text-[10px] opacity-70">
                    {addDaysIso(currentWeek.startDate, idx).slice(5)}
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#111116] p-4">
              <div className="mb-3 flex items-baseline justify-between">
                <div>
                  <h3 className="font-heading text-base font-bold capitalize text-white">
                    {selectedDay} · {roadmap.dayThemes[selectedDay]}
                  </h3>
                  <p className="text-xs text-neutral-400">
                    {addDaysIso(currentWeek.startDate, DAYS_OF_WEEK.indexOf(selectedDay))} · Week {safeWeekIdx + 1}
                  </p>
                </div>
              </div>

              {weekSessions.filter((s) => s.dayOfWeek === selectedDay).length === 0 ? (
                <p className="rounded-xl bg-[#16161C] px-4 py-8 text-center text-xs text-neutral-400">
                  No sessions scheduled on this day. Use &ldquo;Adjust&rdquo; to rebalance or take a recovery day.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {weekSessions
                    .filter((s) => s.dayOfWeek === selectedDay)
                    .map((session) => {
                      const spec = CATEGORY_SPECS[session.category]
                      return (
                        <button
                          key={session.id}
                          type="button"
                          onClick={() => setActiveSessionId(session.id)}
                          style={{ backgroundColor: spec.bgHex, color: spec.textHex }}
                          className="flex w-full items-start justify-between gap-3 rounded-xl px-4 py-3 text-left transition-all hover:brightness-105"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10px] font-bold uppercase opacity-80">
                                {spec.code}
                              </span>
                              <span className="text-xs font-semibold opacity-90">
                                {formatTime12h(session.startTime)} – {formatTime12h(session.endTime)} ({formatDurationCompact(session.durationMinutes)})
                              </span>
                            </div>
                            <p className={cn('mt-1 font-heading text-sm font-bold', session.status === 'completed' && 'line-through opacity-80')}>
                              {session.title}
                            </p>
                            <p style={{ color: spec.mutedHex }} className="mt-0.5 text-xs">
                              {session.courseTitle || session.subtitle}
                            </p>
                          </div>
                          {session.status === 'completed' && (
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-[#0A0A0C]">
                              <FacetedGlyph kind="check" className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 3: MONTHLY OVERVIEW (4-Week Grid — Click any day to open that week) */}
        {viewMode === 'monthly' && (
          <div className="space-y-3">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              {DAYS_OF_WEEK.map((d) => (
                <div key={d}>{DAY_SHORT_LABELS[d]}</div>
              ))}
            </div>
            <div className="space-y-2">
              {monthWeeks.map((wk) => (
                <div key={wk.weekIndex} className="space-y-1">
                  <div className="flex items-center justify-between px-1 text-[10.5px] text-neutral-400">
                    <span className="font-semibold text-neutral-200">
                      Week {wk.weekIndex + 1} · {wk.theme}
                    </span>
                    <span>{Math.round((wk.plannedMinutes / 60) * 10) / 10}h</span>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {DAYS_OF_WEEK.map((day, idx) => {
                      const dayDate = addDaysIso(wk.startDate, idx)
                      const items = roadmap.sessions.filter((s) => s.date === dayDate)
                      return (
                        <button
                          key={dayDate}
                          type="button"
                          onClick={() => {
                            setWeekIndex(wk.weekIndex)
                            setSelectedDay(day)
                            setViewMode('weekly')
                          }}
                          className="flex min-h-[78px] flex-col rounded-xl border border-white/[0.07] bg-[#131318] p-2 text-left transition-colors hover:border-[#9A78DC]/60"
                        >
                          <span className="font-mono text-[10px] text-neutral-500">{dayDate.slice(5)}</span>
                          <div className="mt-1.5 space-y-1">
                            {items.slice(0, 3).map((s) => {
                              const spec = CATEGORY_SPECS[s.category]
                              return (
                                <div
                                  key={s.id}
                                  style={{ backgroundColor: spec.bgHex, color: spec.textHex }}
                                  className="truncate rounded px-1.5 py-0.5 text-[9.5px] font-semibold"
                                >
                                  {s.title}
                                </div>
                              )
                            })}
                            {items.length > 3 && (
                              <span className="block text-[9px] text-neutral-400">+{items.length - 3} more</span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ---- BOTTOM MINIMAL LEGEND (Exact Reference Footer Aesthetic) ---- */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0A0A0C] px-4 py-2.5 text-[10.5px] text-neutral-500">
        <span className="hidden truncate sm:inline">
          Click any block for course links, exercises &amp; notes
        </span>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {activeLegendCategories.map((cat) => {
            const spec = CATEGORY_SPECS[cat]
            return (
              <span key={cat} className="inline-flex items-center gap-1.5 text-neutral-400">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: spec.bgHex }}
                  className="h-2.5 w-2.5 rounded-[3px]"
                />
                <span>{spec.shortLabel}</span>
                <span className="font-mono text-[9px] opacity-60">({spec.code})</span>
              </span>
            )
          })}
        </div>

        <span className="font-mono text-[10px] text-neutral-500">AIHubTools</span>
      </footer>

      {/* ---- CLICKABLE SESSION DETAIL DRAWER ---- */}
      <SessionDetailDrawer
        session={activeSession}
        timezone={roadmap.timezone}
        saving={saving}
        onClose={() => setActiveSessionId(null)}
        onUpdateStatus={(sid, status) => void onPatchSession(sid, { status })}
        onSaveNotes={(sid, notes) => void onPatchSession(sid, { notes })}
        onReschedule={(sid, target) => void handleManualReschedule(sid, target)}
        onReplaceFreeCourse={(sid) => void handleReplaceSessionFreeCourse(sid)}
      />
    </div>
  )
}
