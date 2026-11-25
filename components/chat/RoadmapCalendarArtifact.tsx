'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  CATEGORY_SPECS,
  DAYS_OF_WEEK,
  DAY_SHORT_LABELS,
  computeRoadmapStats,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'
import { cn } from '@/lib/utils'

export function RoadmapCalendarArtifact({
  roadmap,
  isActive = false,
  onOpen,
  onExportPdf,
}: {
  roadmap: RoadmapCalendar
  isActive?: boolean
  onOpen: () => void
  onExportPdf?: () => void
}) {
  const stats = computeRoadmapStats(roadmap)
  // Pick first week that still has pending sessions for the mini preview
  const previewWeekIdx =
    roadmap.sessions.find((s) => s.status !== 'completed' && s.category !== 'rest')?.weekIndex ?? 0
  const previewSessions = roadmap.sessions.filter((s) => s.weekIndex === previewWeekIdx)

  return (
    <div
      className={cn(
        'mt-3 overflow-hidden rounded-2xl border bg-[#0C0C10] text-white shadow-lg transition-all',
        isActive ? 'border-[#9A78DC]/80 ring-1 ring-[#9A78DC]/40' : 'border-white/10 hover:border-[#9A78DC]/50'
      )}
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#9A78DC]/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#C7B3F2]">
              <FacetedGlyph kind="calendar" onAccent className="h-3 w-3" />
              Interactive Calendar
            </span>
            <span className="text-[11px] text-neutral-400">
              {roadmap.careerObjective}
            </span>
          </div>
          <h3 className="mt-1 truncate font-heading text-[15px] font-bold text-white">
            {roadmap.title}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[11px] font-medium text-neutral-200 transition-colors hover:bg-white/15"
              title="Download Weekly Calendar PDF"
            >
              <FacetedGlyph kind="download" onAccent className="h-3.5 w-3.5" />
              PDF
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#9A78DC] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#AA8CE6]"
          >
            Open Calendar
            <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Key Metrics Strip */}
      <div className="grid grid-cols-2 gap-2 border-y border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-[11px] sm:grid-cols-4">
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-neutral-500">Duration</span>
          <span className="font-semibold text-neutral-100">{roadmap.weeks.length} weeks</span>
        </div>
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-neutral-500">Weekly pace</span>
          <span className="font-semibold text-neutral-100">{stats.weeklyHoursAvg}h / wk</span>
        </div>
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-neutral-500">Activities</span>
          <span className="font-semibold text-neutral-100">{stats.studySessions} sessions</span>
        </div>
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-neutral-500">Progress</span>
          <span className="font-semibold text-[#C7B3F2]">
            {stats.completionPct}% ({stats.completedSessions}/{stats.studySessions})
          </span>
        </div>
      </div>

      {/* Mini 7-Column Dark Calendar Preview (click anywhere to open) */}
      <button
        type="button"
        onClick={onOpen}
        className="group block w-full px-4 py-3 text-left transition-colors hover:bg-white/[0.02]"
        aria-label={`Open ${roadmap.title} interactive calendar`}
      >
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-neutral-500">
          <span>Week {previewWeekIdx + 1} preview · {roadmap.weeks[previewWeekIdx]?.theme || 'Schedule'}</span>
          <span className="text-[#B8A4E8] group-hover:underline">Expand full schedule →</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {DAYS_OF_WEEK.map((day) => {
            const dayItems = previewSessions.filter((s) => s.dayOfWeek === day).slice(0, 3)
            return (
              <div key={day} className="min-w-0">
                <div className="mb-1 text-[9px] font-bold tracking-wider text-neutral-400">
                  {DAY_SHORT_LABELS[day]}
                </div>
                <div className="space-y-1">
                  {dayItems.length === 0 ? (
                    <div className="h-7 rounded-[5px] bg-[#16161B]" />
                  ) : (
                    dayItems.map((sess) => {
                      const spec = CATEGORY_SPECS[sess.category]
                      return (
                        <div
                          key={sess.id}
                          style={{ backgroundColor: spec.bgHex, color: spec.textHex }}
                          className={cn(
                            'truncate rounded-[5px] px-1.5 py-1 text-[9px] font-medium leading-tight',
                            sess.status === 'completed' && 'opacity-70 line-through'
                          )}
                        >
                          {sess.title}
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Thin Progress Bar */}
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#9A78DC] transition-[width] duration-300"
            style={{ width: `${Math.max(stats.completionPct, stats.completedSessions > 0 ? 4 : 0)}%` }}
          />
        </div>
      </button>
    </div>
  )
}
