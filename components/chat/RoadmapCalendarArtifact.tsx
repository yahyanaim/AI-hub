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
        'liquid-glass-card mt-3 overflow-hidden rounded-3xl text-foreground transition-all',
        isActive && 'ring-2 ring-brand-orange/45 border-brand-orange/50'
      )}
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-orange-700 dark:border-brand-orange/40 dark:bg-brand-orange/20 dark:text-brand-orange">
              <FacetedGlyph kind="calendar" className="h-3 w-3" />
              Interactive Calendar
            </span>
            <span className="truncate text-[11px] font-medium text-muted-foreground">
              {roadmap.careerObjective}
            </span>
          </div>
          <h3 className="mt-1.5 truncate font-heading text-[15px] font-bold tracking-tight text-foreground">
            {roadmap.title}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="liquid-glass-chip inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold text-foreground transition-colors hover:text-brand-orange"
              title="Download Weekly Calendar PDF"
            >
              <FacetedGlyph kind="download" className="h-3.5 w-3.5" />
              PDF
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
          >
            Open Calendar
            <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Key Metrics Strip */}
      <div className="grid grid-cols-2 gap-2 border-y border-white/60 bg-white/45 px-4 py-2.5 text-[11px] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03] sm:grid-cols-4">
        <div>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Duration
          </span>
          <span className="font-semibold text-foreground">{roadmap.weeks.length} weeks</span>
        </div>
        <div>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Weekly pace
          </span>
          <span className="font-semibold text-foreground">{stats.weeklyHoursAvg}h / wk</span>
        </div>
        <div>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Activities
          </span>
          <span className="font-semibold text-foreground">{stats.studySessions} sessions</span>
        </div>
        <div>
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Progress
          </span>
          <span className="font-semibold text-brand-orange">
            {stats.completionPct}% ({stats.completedSessions}/{stats.studySessions})
          </span>
        </div>
      </div>

      {/* Mini 7-Column Liquid Glass Calendar Preview (click anywhere to open) */}
      <button
        type="button"
        onClick={onOpen}
        className="group block w-full px-4 py-3 text-left transition-colors hover:bg-white/30 dark:hover:bg-white/[0.02]"
        aria-label={`Open ${roadmap.title} interactive calendar`}
      >
        <div className="mb-2 flex items-center justify-between text-[10.5px] text-muted-foreground">
          <span className="truncate font-medium">
            Week {previewWeekIdx + 1} preview · {roadmap.weeks[previewWeekIdx]?.theme || 'Schedule'}
          </span>
          <span className="shrink-0 font-semibold text-brand-orange group-hover:underline">
            Expand full schedule →
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS_OF_WEEK.map((day) => {
            const dayItems = previewSessions.filter((s) => s.dayOfWeek === day).slice(0, 3)
            return (
              <div key={day} className="min-w-0">
                <div className="mb-1 text-[9px] font-bold tracking-wider text-muted-foreground">
                  {DAY_SHORT_LABELS[day]}
                </div>
                <div className="space-y-1">
                  {dayItems.length === 0 ? (
                    <div className="h-7 rounded-lg border border-white/60 bg-white/40 dark:border-white/[0.07] dark:bg-white/[0.03]" />
                  ) : (
                    dayItems.map((sess) => {
                      const spec = CATEGORY_SPECS[sess.category]
                      return (
                        <div
                          key={sess.id}
                          className={cn(
                            'relative truncate rounded-lg border px-1.5 py-1 pl-2 text-[9px] font-semibold leading-tight backdrop-blur-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]',
                            spec.glassCard,
                            sess.status === 'completed' && 'opacity-65 line-through'
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn('absolute inset-y-1 left-0.5 w-[2px] rounded-full', spec.accentBar)}
                          />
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

        {/* Liquid Glass Progress Track */}
        <div className="liquid-glass-track mt-3 h-1.5 w-full overflow-hidden rounded-full p-[1px]">
          <div
            className="liquid-glass-bar h-full rounded-full bg-brand-orange transition-[width] duration-300"
            style={{ width: `${Math.max(stats.completionPct, stats.completedSessions > 0 ? 4 : 0)}%` }}
          />
        </div>
      </button>
    </div>
  )
}
