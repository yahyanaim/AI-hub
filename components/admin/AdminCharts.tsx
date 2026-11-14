'use client'

import { useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export function MiniSparkline({
  values,
  strokeClass = 'stroke-brand-orange',
}: {
  values: number[]
  strokeClass?: string
}) {
  if (values.length < 2) return null
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const span = Math.max(max - min, 1)
  const w = 72
  const h = 24
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w
      const y = h - ((v - min) / span) * (h - 4) - 2
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">
      <polyline
        fill="none"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={strokeClass}
        points={points}
      />
    </svg>
  )
}

export type ChartSeriesDef = {
  key: string
  label: string
  colorClass: string
  dotClass: string
}

export function BarTrendChart({
  title,
  subtitle,
  data,
  series,
  emptyLabel = 'No events recorded in this period yet.',
}: {
  title: string
  subtitle?: string
  data: Array<Record<string, string | number>>
  series: ChartSeriesDef[]
  emptyLabel?: string
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const totals = data.map((row) =>
    series.reduce((sum, s) => sum + (Number(row[s.key]) || 0), 0)
  )
  const maxVal = Math.max(...totals, 0)
  const hasAny = maxVal > 0
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null
  const hoveredTotal = hoveredIdx !== null ? totals[hoveredIdx] ?? 0 : 0
  const yTicks = [maxVal, Math.round(maxVal * 0.66), Math.round(maxVal * 0.33), 0]

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className={cn('h-2.5 w-2.5 rounded-full', s.dotClass)} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {!hasAny ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 text-center text-xs text-slate-400 dark:border-white/10 dark:bg-white/[0.02]">
          {emptyLabel}
        </div>
      ) : (
        <div className="relative">
          {/* Floating Tooltip Card (Nexora style) */}
          {hovered && (
            <div className="pointer-events-none absolute right-2 top-0 z-20 min-w-[210px] rounded-xl border border-slate-200/90 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-sm dark:border-white/15 dark:bg-[#181C26]/95">
              <p className="mb-2 font-semibold text-slate-900 dark:text-white">{String(hovered.date)}</p>
              <div className="space-y-1">
                {series.map((s) => (
                  <div key={s.key} className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <span className={cn('h-2 w-2 rounded-full', s.dotClass)} />
                      {s.label}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatNumber(Number(hovered[s.key]) || 0)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 font-semibold text-slate-900 dark:border-white/10 dark:text-white">
                <span>Total</span>
                <span className="tabular-nums">{formatNumber(hoveredTotal)}</span>
              </div>
            </div>
          )}

          <div className="relative flex h-48 gap-3 pt-5">
            {/* Y-axis scale */}
            <div className="flex h-full flex-col justify-between pb-1 text-right text-[10px] tabular-nums text-slate-400">
              {yTicks.map((t, i) => (
                <span key={i}>{formatCompact(t)}</span>
              ))}
            </div>

            {/* Gridlines + Bars */}
            <div className="relative flex flex-1 items-end gap-1.5">
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                {[0, 1, 2, 3].map((line) => (
                  <div
                    key={line}
                    className="w-full border-b border-dashed border-slate-200/75 dark:border-white/10"
                  />
                ))}
              </div>

              {data.map((row, idx) => {
                const total = totals[idx] ?? 0
                const pct = maxVal > 0 ? Math.max((total / maxVal) * 100, total > 0 ? 5 : 0) : 0
                const showValueLabel = total > 0 && (data.length <= 16 || hoveredIdx === idx)
                return (
                  <div
                    key={String(row.date)}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="group relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                  >
                    {showValueLabel && (
                      <span className="mb-1 text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                        {formatCompact(total)}
                      </span>
                    )}
                    <div
                      style={{ height: `${pct}%` }}
                      className={cn(
                        'flex w-full max-w-[30px] flex-col-reverse overflow-hidden rounded-t-md transition-opacity',
                        hoveredIdx !== null && hoveredIdx !== idx ? 'opacity-40' : 'opacity-100'
                      )}
                    >
                      {series.map((s) => {
                        const v = Number(row[s.key]) || 0
                        if (v <= 0 || total <= 0) return null
                        const segPct = (v / total) * 100
                        return (
                          <div
                            key={s.key}
                            style={{ height: `${segPct}%` }}
                            className={cn('w-full border-t border-white/30 first:border-t-0 dark:border-black/20', s.colorClass)}
                          />
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-400 dark:border-white/10">
            <span>{String(data[0]?.date ?? '')}</span>
            <span>Peak: {formatNumber(maxVal)}</span>
            <span>{String(data[data.length - 1]?.date ?? '')}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export function LineTrendChart({
  title,
  subtitle,
  data,
  valueKey,
  valueLabel,
  emptyLabel = 'No activity recorded in this period yet.',
}: {
  title: string
  subtitle?: string
  data: Array<Record<string, string | number>>
  valueKey: string
  valueLabel: string
  emptyLabel?: string
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const values = data.map((r) => Number(r[valueKey]) || 0)
  const maxVal = Math.max(...values, 0)
  const sumVal = values.reduce((a, b) => a + b, 0)
  const hasAny = maxVal > 0

  let peakIdx = 0
  let lowIdx = 0
  values.forEach((v, i) => {
    if (v >= (values[peakIdx] ?? 0)) peakIdx = i
    if (v <= (values[lowIdx] ?? 0)) lowIdx = i
  })

  const w = 640
  const h = 180
  const padX = 14
  const padY = 16
  const innerW = w - padX * 2
  const innerH = h - padY * 2
  const denom = Math.max(maxVal, 1)

  const coords = values.map((v, i) => {
    const x = values.length <= 1 ? w / 2 : padX + (i / (values.length - 1)) * innerW
    const y = padY + innerH - (v / denom) * innerH
    return { x, y, v, date: String(data[i]?.date ?? '') }
  })

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const areaPoints =
    coords.length > 0
      ? `${coords[0]!.x.toFixed(1)},${h - padY} ${linePoints} ${coords[coords.length - 1]!.x.toFixed(1)},${h - padY}`
      : ''

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="font-heading text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {formatNumber(sumVal)}
            </span>
            {subtitle && <span className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</span>}
          </div>
        </div>
        <span className="rounded-full bg-brand-orange/10 px-2.5 py-1 text-[11px] font-semibold text-brand-orange">
          {data.length}d window
        </span>
      </div>

      {!hasAny ? (
        <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 text-center text-xs text-slate-400 dark:border-white/10 dark:bg-white/[0.02]">
          {emptyLabel}
        </div>
      ) : (
        <div className="relative">
          {hovered && (
            <div className="pointer-events-none absolute right-2 top-0 z-20 min-w-[175px] rounded-xl border border-slate-200/90 bg-white/95 p-3 text-xs shadow-xl backdrop-blur-sm dark:border-white/15 dark:bg-[#181C26]/95">
              <p className="font-semibold text-slate-900 dark:text-white">{hovered.date}</p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {valueLabel}:{' '}
                <strong className="font-semibold text-brand-orange tabular-nums">
                  {formatNumber(hovered.v)}
                </strong>
              </p>
            </div>
          )}

          <div className="flex items-stretch gap-3">
            <div className="flex flex-col justify-between py-3 text-right text-[10px] tabular-nums text-slate-400">
              <span>{formatCompact(maxVal)}</span>
              <span>{formatCompact(Math.round(maxVal / 2))}</span>
              <span>0</span>
            </div>
            <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full overflow-visible">
              <defs>
                <linearGradient id="lineGradOrange" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#FF6B00" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0, 0.5, 1].map((ratio, i) => {
                const gy = padY + innerH * ratio
                return (
                  <line
                    key={i}
                    x1={padX}
                    x2={w - padX}
                    y1={gy}
                    y2={gy}
                    stroke="currentColor"
                    strokeDasharray="4 4"
                    className="text-slate-200 dark:text-white/10"
                  />
                )
              })}
              {hovered && (
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={padY}
                  y2={h - padY}
                  stroke="currentColor"
                  className="text-slate-300 dark:text-white/25"
                />
              )}
              {areaPoints && <polygon points={areaPoints} fill="url(#lineGradOrange)" />}
              <polyline
                fill="none"
                stroke="#FF6B00"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={linePoints}
              />
              {coords.map((c, idx) => (
                <g key={c.date}>
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={hoveredIdx === idx ? 5.5 : 3.2}
                    fill={hoveredIdx === idx ? '#FF6B00' : '#ffffff'}
                    stroke="#FF6B00"
                    strokeWidth="2"
                  />
                  <rect
                    x={c.x - Math.max(innerW / Math.max(coords.length * 2, 2), 6)}
                    y={0}
                    width={Math.max(innerW / Math.max(coords.length, 1), 12)}
                    height={h}
                    fill="transparent"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                </g>
              ))}
            </svg>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>{String(data[0]?.date ?? '')}</span>
            <span>{String(data[data.length - 1]?.date ?? '')}</span>
          </div>

          {/* Reading insight strip (Nexora style) */}
          <div className="mt-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">Reading:</strong>{' '}
            Peak day {String(data[peakIdx]?.date ?? '—')} ({formatNumber(values[peakIdx] ?? 0)}); lowest day{' '}
            {String(data[lowIdx]?.date ?? '—')} ({formatNumber(values[lowIdx] ?? 0)}).
          </div>
        </div>
      )}
    </div>
  )
}

export function HorizontalBreakdown({
  title,
  subtitle,
  items,
}: {
  title: string
  subtitle?: string
  items: Array<{ label: string; value: number; max?: number; colorClass?: string }>
}) {
  const max = Math.max(...items.map((i) => i.max ?? i.value), 1)

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="mb-4">
        <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="space-y-3">
        {items.map((item) => {
          const denom = item.max ?? max
          const pct = denom > 0 ? Math.min(100, Math.round((item.value / denom) * 100)) : 0
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-foreground">{item.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {formatNumber(item.value)}
                  {item.max !== undefined ? ` / ${formatNumber(item.max)}` : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  style={{ width: `${pct}%` }}
                  className={cn('h-full rounded-full transition-all', item.colorClass ?? 'bg-brand-orange')}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
