'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  CATEGORY_SPECS,
  DAY_SHORT_LABELS,
  computeRoadmapStats,
  formatTime12h,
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
  const nextSessions = roadmap.sessions
    .filter((s) => s.status !== 'completed' && s.status !== 'skipped' && s.category !== 'rest')
    .slice(0, 3)

  return (
    <div
      className={cn(
        'liquid-glass-card mt-3 overflow-hidden rounded-3xl p-4 text-foreground transition-all',
        isActive && 'border-brand-orange/50 ring-2 ring-brand-orange/40'
      )}
    >
      {/* Simple Header: Title + One-Line Summary + Open Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="liquid-glass-chip inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-navy/95 text-brand-orange shadow-sm">
            <FacetedGlyph kind="calendar" onAccent className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-heading text-sm font-bold tracking-tight text-foreground">
              {roadmap.title}
            </h3>
            <p className="mt-0.5 truncate text-left text-xs text-muted-foreground">
              {roadmap.weeks.length} weeks · {stats.weeklyHoursAvg}h/week · {stats.studySessions} lessons
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="liquid-glass-chip inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-semibold text-foreground transition-colors hover:text-brand-orange"
              title="Download Calendar PDF"
            >
              <FacetedGlyph kind="download" className="h-3.5 w-3.5" />
              PDF
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            Open Calendar
            <FacetedGlyph kind="arrow" onAccent className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Clear Progress Bar */}
      <div className="mt-3.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-medium text-muted-foreground">Progress</span>
          <span className="font-mono font-semibold text-brand-orange">
            {stats.completionPct}% ({stats.completedSessions}/{stats.studySessions})
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/90 ring-1 ring-inset ring-slate-900/10 dark:bg-white/12 dark:ring-white/15">
          <div
            className="liquid-glass-bar h-full rounded-full bg-brand-orange transition-[width] duration-300"
            style={{ width: `${Math.max(stats.completionPct, stats.completedSessions > 0 ? 6 : 0)}%` }}
          />
        </div>
      </div>

      {/* Clean, Easy-to-Read "Up Next" Preview (3 upcoming sessions) */}
      {nextSessions.length > 0 && (
        <button
          type="button"
          onClick={onOpen}
          className="group mt-3.5 block w-full rounded-2xl border border-white/75 bg-white/50 p-3 text-left transition-colors hover:border-brand-orange/40 dark:border-white/10 dark:bg-white/[0.04]"
          aria-label={`Open ${roadmap.title} full schedule`}
        >
          <div className="mb-2 flex items-center justify-between text-[10.5px]">
            <span className="font-semibold uppercase tracking-wider text-muted-foreground">
              Up Next
            </span>
            <span className="font-semibold text-brand-orange group-hover:underline">
              View full week →
            </span>
          </div>
          <div className="space-y-1.5">
            {nextSessions.map((sess) => {
              const spec = CATEGORY_SPECS[sess.category]
              return (
                <div
                  key={sess.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn('h-2 w-2 shrink-0 rounded-full', spec.accentBar)}
                    />
                    <span className="truncate font-medium text-foreground">
                      {sess.title}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                    {DAY_SHORT_LABELS[sess.dayOfWeek]} · {formatTime12h(sess.startTime)}
                  </span>
                </div>
              )
            })}
          </div>
        </button>
      )}
    </div>
  )
}
