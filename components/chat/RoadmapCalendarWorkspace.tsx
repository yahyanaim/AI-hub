'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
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
import { downloadRoadmapIcs } from '@/lib/roadmap/ics-export'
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
  const [emailBusy, setEmailBusy] = useState(false)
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

  // Adaptive hourly range preserving crisp vertical rhythm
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

  const handleDownloadIcs = () => {
    setPdfMenuOpen(false)
    const res = downloadRoadmapIcs(roadmap)
    showToast(`Downloaded ${res.filename} (${res.eventCount} sessions with 15-min reminders).`)
  }

  const handleSendEmailReminder = async () => {
    if (emailBusy) return
    setEmailBusy(true)
    try {
      const res = await fetch(`/api/roadmaps/${encodeURIComponent(roadmap.id)}/remind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reminderMinutes: 15 }),
      })
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        emailNotification?: {
          sent?: boolean
          status?: string
          recipientEmail?: string
          eventCount?: number
        }
      } | null
      if (!res.ok) {
        showToast(json?.error || 'Could not send email reminder right now.')
        return
      }
      const notif = json?.emailNotification
      if (notif?.sent && notif.recipientEmail) {
        showToast(`Google Calendar reminder email sent to ${notif.recipientEmail} (.ics attached).`)
      } else if (notif?.status === 'no_email') {
        showToast('No email on your account yet — add one in your profile or download the .ics file.')
      } else if (notif?.status === 'queued_no_provider') {
        showToast('Email delivery requires RESEND_API_KEY in Vercel env — download the .ics file to import now.')
      } else {
        showToast('Could not deliver reminder email. You can download the .ics calendar invite instead.')
      }
    } catch {
      showToast('Network error while sending reminder email.')
    } finally {
      setEmailBusy(false)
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
    const heightPx = Math.max(46, ((Math.max(30, eMin - sMin)) / 60) * HOUR_HEIGHT_PX - 4)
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
        }}
        className={cn(
          'group absolute inset-x-0.5 z-10 flex flex-col justify-between overflow-hidden rounded-xl border py-2 pl-3 pr-2.5 text-left backdrop-blur-md transition-all duration-150',
          'shadow-[0_6px_18px_-10px_rgba(15,23,42,0.2),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_8px_20px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22)]',
          'hover:z-20 hover:-translate-y-[1px] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-orange',
          spec.glassCard,
          isCompleted && 'opacity-70',
          isSkipped && 'opacity-45'
        )}
        title={`${session.title} · ${formatTime12h(session.startTime)}–${formatTime12h(session.endTime)} (${spec.label})`}
      >
        {/* Left Colored Glass Accent Strip */}
        <span
          aria-hidden="true"
          className={cn('absolute inset-y-1.5 left-1 w-[3px] rounded-full', spec.accentBar)}
        />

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
                className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm"
              >
                <FacetedGlyph kind="check" onAccent className="h-2.5 w-2.5" />
              </span>
            ) : (
              <span
                className={cn(
                  'shrink-0 font-mono text-[8.5px] font-bold uppercase tracking-wider opacity-85',
                  spec.mutedTextClass
                )}
              >
                {spec.code}
              </span>
            )}
          </div>

          <p className={cn('mt-0.5 truncate text-left text-[10px] font-semibold leading-tight', spec.mutedTextClass)}>
            {formatTime12h(session.startTime)}, {formatDurationCompact(session.durationMinutes)}
          </p>

          {!compact && heightPx >= 76 && (() => {
            const rawSub = (session.subtitle || session.topics.slice(0, 2).join(', ')).trim()
            const provider = (session.courseProvider || '').trim()
            const dedupSub = provider
              ? rawSub.replace(new RegExp(`^${provider.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[·•\\-:]\\s*`, 'i'), '').trim()
              : rawSub
            const lineText =
              session.courseTitle && session.courseTitle.toLowerCase() !== session.title.toLowerCase()
                ? session.courseTitle
                : provider && dedupSub && !dedupSub.toLowerCase().startsWith(provider.toLowerCase())
                  ? `${provider} · ${dedupSub}`
                  : dedupSub || provider
            return lineText ? (
              <p className={cn('mt-1 line-clamp-2 text-left text-[9.5px] leading-[1.3] opacity-90', spec.mutedTextClass)}>
                {lineText}
              </p>
            ) : null
          })()}
        </div>

        {heightPx >= 106 && session.courseUrl && session.subtitle && (
          <div className={cn('mt-1 flex items-center gap-1 truncate text-[9px] font-semibold opacity-85', spec.mutedTextClass)}>
            <span className="truncate">
              {session.courseProvider ? `${session.courseProvider}` : 'Open course'}
            </span>
          </div>
        )}
      </button>
    )
  }

  return (
    <div className="flex h-full flex-col text-foreground">
      {/* ---- APPLE LIQUID GLASS TOP BAR ---- */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/60 bg-gradient-to-b from-white/55 to-white/25 px-4 py-2.5 backdrop-blur-xl dark:border-white/10 dark:from-white/[0.06] dark:to-white/[0.02]"
        style={{ paddingTop: 'max(0.65rem, env(safe-area-inset-top))' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-sm ring-1 ring-brand-orange/30">
            <Image
              src="/icons/favicon-192.png"
              alt="AIHubTools"
              width={36}
              height={36}
              className="h-full w-full object-cover"
            />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-heading text-sm font-bold tracking-tight text-foreground">
              {roadmap.title}
            </h2>
            <p className="truncate text-left text-[11px] text-muted-foreground">
              {roadmap.careerObjective} · {roadmap.timezone} · v{roadmap.version}
              {saving ? ' · Saving…' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Liquid Glass Segmented Control */}
          <div className="liquid-glass-chip inline-flex rounded-full p-0.5 text-[11px] font-semibold">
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
                  'rounded-full px-2.5 py-1 transition-all',
                  viewMode === m.id
                    ? 'bg-brand-orange text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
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
              'inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-semibold transition-all',
              rescheduleBarOpen
                ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/15 text-orange-700 dark:text-brand-orange'
                : 'liquid-glass-chip text-foreground hover:text-brand-orange'
            )}
          >
            <FacetedGlyph kind="sliders" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Adjust</span>
          </button>

          {/* Email Calendar Reminder Button */}
          <button
            type="button"
            disabled={emailBusy}
            onClick={() => void handleSendEmailReminder()}
            title="Send Google Calendar–style reminder email + .ics invite"
            className="liquid-glass-chip inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-semibold text-foreground transition-all hover:text-brand-orange disabled:opacity-50"
          >
            <FacetedGlyph
              kind={emailBusy ? 'spinner' : 'bell'}
              className={cn('h-3.5 w-3.5 text-brand-orange', emailBusy && 'animate-spin')}
            />
            <span className="hidden sm:inline">{emailBusy ? 'Sending…' : 'Remind'}</span>
          </button>

          {/* PDF & ICS Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              disabled={pdfBusy !== null}
              onClick={() => setPdfMenuOpen((v) => !v)}
              className="btn-primary inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-semibold disabled:opacity-60"
            >
              <FacetedGlyph
                kind={pdfBusy ? 'spinner' : 'download'}
                onAccent
                className={cn('h-3.5 w-3.5', pdfBusy && 'animate-spin')}
              />
              Export
            </button>
            {pdfMenuOpen && (
              <div className="liquid-glass-popover absolute right-0 top-full z-40 mt-1.5 w-64 rounded-2xl p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => void handleExportPdf('weekly')}
                  className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-brand-orange/10"
                >
                  <span className="text-xs font-semibold text-foreground">Weekly Calendar PDF</span>
                  <span className="text-[10px] text-muted-foreground">
                    Week {safeWeekIdx + 1} · Landscape · Clickable links
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf('complete')}
                  className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-brand-orange/10"
                >
                  <span className="text-xs font-semibold text-foreground">Complete Roadmap PDF</span>
                  <span className="text-[10px] text-muted-foreground">
                    Cover + {roadmap.weeks.length} weeks + Course Directory
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIcs}
                  className="mt-0.5 flex w-full flex-col rounded-xl border-t border-white/40 px-3 py-2 text-left transition-colors hover:bg-brand-orange/10 dark:border-white/10"
                >
                  <span className="text-xs font-semibold text-foreground">Google / Apple Calendar (.ics)</span>
                  <span className="text-[10px] text-muted-foreground">
                    Import all study sessions with 15-min reminders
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
            className="liquid-glass-control hidden h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground md:inline-flex"
          >
            <FacetedGlyph kind={fullscreen ? 'panel-close' : 'panel'} className="h-3.5 w-3.5" />
          </button>

          {/* Close Panel */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar"
            className="liquid-glass-control inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground"
          >
            <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ---- FROSTED PROGRESS & NAVIGATION RIBBON ---- */}
      <div className="shrink-0 space-y-2 border-b border-white/55 bg-white/35 px-4 py-2.5 backdrop-blur-lg dark:border-white/[0.08] dark:bg-white/[0.02]">
        {/* Progress Metrics Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-muted-foreground">
            <span>
              <strong className="font-semibold text-foreground">{stats.completedSessions}</strong>/{stats.studySessions} sessions
            </span>
            <span>
              <strong className="font-semibold text-foreground">{stats.completedHours}h</strong>/{stats.totalPlannedHours}h logged
            </span>
            <span>
              Week {safeWeekIdx + 1}: <strong className="font-semibold text-brand-orange">{weekCompletionPct}%</strong>
            </span>
            <span className="hidden sm:inline">
              Milestones: <strong className="font-semibold text-foreground">{stats.completedMilestones}/{stats.totalMilestones}</strong>
            </span>
            <span className="hidden lg:inline">
              Est. finish: <strong className="font-semibold text-foreground">{stats.estimatedCompletionDate}</strong>
            </span>
          </div>

          {/* Week & Date Navigation Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWeekIndex((w) => Math.max(0, w - 1))}
              disabled={safeWeekIdx === 0}
              aria-label="Previous week"
              className="liquid-glass-btn inline-flex h-7 w-7 items-center justify-center rounded-full text-foreground transition-all hover:text-brand-orange disabled:pointer-events-none disabled:opacity-35"
            >
              <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[126px] text-center font-mono text-[10.5px] font-semibold text-foreground">
              W{safeWeekIdx + 1}/{roadmap.weeks.length} · {formatMonthLabel(currentWeek.startDate).replace(/, \d{4}$/, '')}
            </span>
            <button
              type="button"
              onClick={() => setWeekIndex((w) => Math.min(roadmap.weeks.length - 1, w + 1))}
              disabled={safeWeekIdx >= roadmap.weeks.length - 1}
              aria-label="Next week"
              className="liquid-glass-btn inline-flex h-7 w-7 items-center justify-center rounded-full text-foreground transition-all hover:text-brand-orange disabled:pointer-events-none disabled:opacity-35"
            >
              <FacetedGlyph kind="chevron-right" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="liquid-glass-chip rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold text-foreground transition-colors hover:text-brand-orange"
            >
              Today
            </button>
            <input
              type="date"
              aria-label="Jump to date"
              value={currentWeek.startDate}
              onChange={(e) => jumpToDate(e.target.value)}
              className="hidden h-6 rounded-full border border-white/75 bg-white/65 px-2 text-[10.5px] text-foreground outline-none focus:border-brand-orange dark:border-white/15 dark:bg-white/[0.06] sm:block"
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
                  'shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all',
                  isCurrent
                    ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/15 text-orange-700 dark:border-brand-orange/45 dark:bg-brand-orange/22 dark:text-brand-orange'
                    : 'liquid-glass-chip text-muted-foreground hover:text-foreground'
                )}
              >
                P{phase.order}: {phase.title} (W{phase.startWeek + 1}–{phase.endWeek + 1})
              </button>
            )
          })}
        </div>

        {/* Collapsible Intelligent Rescheduling Bar (Deterministic, Zero AI Cost) */}
        {rescheduleBarOpen && (
          <div className="rounded-2xl border border-brand-orange/35 bg-white/55 p-3 shadow-[0_6px_18px_-10px_rgba(255,107,0,0.18),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-brand-orange/30 dark:bg-white/[0.05] dark:shadow-none">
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
                className="min-w-[200px] flex-1 rounded-full border border-white/75 bg-white/75 px-3.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-brand-orange dark:border-white/15 dark:bg-white/[0.06]"
              />
              <button
                type="submit"
                disabled={!commandInput.trim()}
                className="btn-primary rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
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
                  className="liquid-glass-chip rounded-full px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-brand-orange/50 hover:text-foreground"
                >
                  {preset}
                </button>
              ))}
            </div>

            {preview && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/70 bg-white/65 px-3 py-2 text-xs backdrop-blur-md dark:border-white/12 dark:bg-white/[0.05]">
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'text-left font-semibold',
                      preview.matched ? 'text-orange-700 dark:text-brand-orange' : 'text-amber-700 dark:text-amber-300'
                    )}
                  >
                    {preview.summary}
                  </p>
                  {preview.matched && (
                    <p className="mt-0.5 text-left text-[10.5px] text-muted-foreground">
                      Moved: {preview.diff.movedSessions} · Added: {preview.diff.addedSessions} · Replaced courses: {preview.diff.replacedCourses} · Completed sessions &amp; notes preserved
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="liquid-glass-chip rounded-full px-3 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                  {preview.matched && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void applyPreview()}
                      className="rounded-full bg-emerald-600 px-3.5 py-1 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:opacity-50"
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
          <div
            role="status"
            className="liquid-glass-badge rounded-xl border-brand-orange/35 bg-brand-orange/15 px-3 py-1.5 text-[11px] font-semibold text-orange-700 dark:border-brand-orange/40 dark:bg-brand-orange/20 dark:text-brand-orange"
          >
            {toast}
          </div>
        )}
      </div>

      {/* ---- MAIN LIQUID GLASS CALENDAR CANVAS ---- */}
      <div className="flex-1 overflow-auto bg-gradient-to-b from-slate-50/40 via-white/25 to-orange-50/25 px-3 py-3 dark:from-[#0B1221]/55 dark:via-[#0F172A]/45 dark:to-[#0B1221]/60 sm:px-5 sm:py-4">
        {/* VIEW 1: WEEKLY VIEW (7-Column Apple Liquid Glass Architecture) */}
        {viewMode === 'weekly' && (
          <>
            {/* Mobile Day-by-Day Accessible Switcher (< md) */}
            <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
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
                      'flex min-w-[56px] flex-1 flex-col items-center rounded-2xl px-2 py-1.5 text-center transition-all',
                      active
                        ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/18 text-orange-700 dark:border-brand-orange/45 dark:bg-brand-orange/22 dark:text-brand-orange'
                        : 'liquid-glass-chip text-muted-foreground'
                    )}
                  >
                    <span className="text-[10px] font-bold tracking-wider">{DAY_SHORT_LABELS[day]}</span>
                    <span className="text-[10px] opacity-80">{dayDate}</span>
                    {count > 0 && <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-brand-orange" />}
                  </button>
                )
              })}
            </div>

            {/* Mobile Single-Day Column (< md) */}
            <div className="md:hidden">
              <div className="mb-2.5 px-1">
                <p className="text-left text-xs font-bold uppercase tracking-wider text-foreground">
                  {selectedDay} · {addDaysIso(currentWeek.startDate, DAYS_OF_WEEK.indexOf(selectedDay))}
                </p>
                <p className="text-left text-[11px] text-muted-foreground">{roadmap.dayThemes[selectedDay]}</p>
              </div>
              <div className="flex gap-2">
                <div className="w-11 shrink-0 select-none">
                  {hours.map((h) => (
                    <div
                      key={h}
                      style={{ height: `${HOUR_HEIGHT_PX}px` }}
                      className="pr-1.5 text-right text-[10px] font-medium text-muted-foreground"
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
                      className="absolute inset-x-0.5 rounded-xl border border-white/65 bg-white/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/[0.07] dark:bg-white/[0.03] dark:shadow-none"
                    />
                  ))}
                  {weekSessions
                    .filter((s) => s.dayOfWeek === selectedDay)
                    .map((session) => renderSessionBlock(session))}
                </div>
              </div>
            </div>

            {/* Desktop 7-Column Weekly Grid (md+) */}
            <div className="hidden min-w-[680px] md:block">
              {/* 7-Column Day Header Strip (MON..SUN + dynamic day themes) */}
              <div className="mb-2.5 grid grid-cols-[46px_repeat(7,minmax(0,1fr))] gap-1.5">
                <div />
                {DAYS_OF_WEEK.map((day, idx) => {
                  const dateNum = addDaysIso(currentWeek.startDate, idx).slice(5)
                  return (
                    <div key={day} className="min-w-0 px-1.5">
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-heading text-[12px] font-bold tracking-wider text-foreground">
                          {DAY_SHORT_LABELS[day]}
                        </span>
                        <span className="font-mono text-[10px] font-medium text-muted-foreground">{dateNum}</span>
                      </div>
                      <p className="truncate text-left text-[10.5px] leading-tight text-muted-foreground">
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
                      className="pr-1.5 text-right text-[10px] font-medium leading-none text-muted-foreground"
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
                      {/* Frosted Glass Empty Hour Cells */}
                      {hours.map((h, i) => (
                        <div
                          key={h}
                          style={{
                            top: `${i * HOUR_HEIGHT_PX + 2}px`,
                            height: `${HOUR_HEIGHT_PX - 4}px`,
                          }}
                          className="absolute inset-x-0.5 rounded-xl border border-white/65 bg-white/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-white/[0.07] dark:bg-white/[0.03] dark:shadow-none"
                        />
                      ))}

                      {/* Proportional Apple Liquid Glass Session Cards */}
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
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {DAYS_OF_WEEK.map((day, idx) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={cn(
                    'flex-1 rounded-2xl px-3 py-2 text-center transition-all',
                    selectedDay === day
                      ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/18 text-orange-700 dark:border-brand-orange/45 dark:bg-brand-orange/22 dark:text-brand-orange'
                      : 'liquid-glass-chip text-muted-foreground hover:text-foreground'
                  )}
                >
                  <div className="text-[11px] font-bold">{DAY_SHORT_LABELS[day]}</div>
                  <div className="text-[10px] opacity-80">
                    {addDaysIso(currentWeek.startDate, idx).slice(5)}
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-3xl border border-white/75 bg-white/55 p-4 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
              <div className="mb-3 flex items-baseline justify-between">
                <div>
                  <h3 className="font-heading text-base font-bold capitalize text-foreground">
                    {selectedDay} · {roadmap.dayThemes[selectedDay]}
                  </h3>
                  <p className="text-left text-xs text-muted-foreground">
                    {addDaysIso(currentWeek.startDate, DAYS_OF_WEEK.indexOf(selectedDay))} · Week {safeWeekIdx + 1}
                  </p>
                </div>
              </div>

              {weekSessions.filter((s) => s.dayOfWeek === selectedDay).length === 0 ? (
                <p className="rounded-2xl border border-white/65 bg-white/50 px-4 py-8 text-center text-xs text-muted-foreground dark:border-white/10 dark:bg-white/[0.03]">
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
                          className={cn(
                            'relative flex w-full items-start justify-between gap-3 overflow-hidden rounded-2xl border py-3 pl-4 pr-4 text-left backdrop-blur-md transition-all',
                            'shadow-[0_6px_18px_-10px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.75)] hover:-translate-y-[1px] hover:shadow-md dark:shadow-none',
                            spec.glassCard
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn('absolute inset-y-2 left-1.5 w-[3px] rounded-full', spec.accentBar)}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={cn('font-mono text-[10px] font-bold uppercase', spec.mutedTextClass)}>
                                {spec.code}
                              </span>
                              <span className={cn('text-xs font-semibold', spec.mutedTextClass)}>
                                {formatTime12h(session.startTime)} – {formatTime12h(session.endTime)} ({formatDurationCompact(session.durationMinutes)})
                              </span>
                            </div>
                            <p className={cn('mt-1 text-left font-heading text-sm font-bold', session.status === 'completed' && 'line-through opacity-75')}>
                              {session.title}
                            </p>
                            <p className={cn('mt-0.5 text-left text-xs', spec.mutedTextClass)}>
                              {session.courseTitle || session.subtitle}
                            </p>
                          </div>
                          {session.status === 'completed' && (
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
                              <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5" />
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

        {/* VIEW 3: MONTHLY OVERVIEW (4-Week Liquid Glass Grid) */}
        {viewMode === 'monthly' && (
          <div className="space-y-3">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {DAYS_OF_WEEK.map((d) => (
                <div key={d}>{DAY_SHORT_LABELS[d]}</div>
              ))}
            </div>
            <div className="space-y-2.5">
              {monthWeeks.map((wk) => (
                <div key={wk.weekIndex} className="space-y-1.5">
                  <div className="flex items-center justify-between px-1 text-[10.5px] text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Week {wk.weekIndex + 1} · {wk.theme}
                    </span>
                    <span className="font-mono font-semibold text-brand-orange">
                      {Math.round((wk.plannedMinutes / 60) * 10) / 10}h
                    </span>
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
                          className="flex min-h-[82px] flex-col rounded-2xl border border-white/75 bg-white/55 p-2 text-left shadow-[0_4px_12px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md transition-all hover:border-brand-orange/45 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none"
                        >
                          <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                            {dayDate.slice(5)}
                          </span>
                          <div className="mt-1.5 space-y-1">
                            {items.slice(0, 3).map((s) => {
                              const spec = CATEGORY_SPECS[s.category]
                              return (
                                <div
                                  key={s.id}
                                  className={cn(
                                    'relative truncate rounded-md border py-0.5 pl-2 pr-1 text-[9.5px] font-semibold backdrop-blur-sm',
                                    spec.glassCard
                                  )}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={cn('absolute inset-y-0.5 left-0.5 w-[2px] rounded-full', spec.accentBar)}
                                  />
                                  {s.title}
                                </div>
                              )
                            })}
                            {items.length > 3 && (
                              <span className="block text-[9px] font-medium text-muted-foreground">
                                +{items.length - 3} more
                              </span>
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

      {/* ---- FROSTED BOTTOM LEGEND BAR ---- */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/60 bg-white/45 px-4 py-2.5 text-[10.5px] text-muted-foreground backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.03]">
        <span className="hidden truncate sm:inline">
          Click any block for course links, exercises &amp; notes
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeLegendCategories.map((cat) => {
            const spec = CATEGORY_SPECS[cat]
            return (
              <span
                key={cat}
                className={cn(
                  'liquid-glass-badge inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                  spec.glassBadge
                )}
              >
                <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', spec.accentBar)} />
                <span>{spec.shortLabel}</span>
                <span className="font-mono text-[9px] opacity-75">({spec.code})</span>
              </span>
            )
          })}
        </div>

        <span className="font-mono text-[10px] font-semibold text-brand-orange">AIHubTools</span>
      </footer>

      {/* ---- CLICKABLE SESSION DETAIL DRAWER ---- */}
      <SessionDetailDrawer
        session={activeSession}
        roadmap={roadmap}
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
