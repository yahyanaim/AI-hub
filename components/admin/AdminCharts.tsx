'use client'

import { useEffect, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

function formatShortDate(iso: string): string {
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const m = months[Number(parts[1]) - 1]
  const d = Number(parts[2])
  return m && d ? `${m} ${d}` : iso
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0]!.x.toFixed(1)},${points[0]!.y.toFixed(1)}`
  let d = `M ${points[0]!.x.toFixed(1)},${points[0]!.y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]!
    const p1 = points[i + 1]!
    const cx = (p0.x + p1.x) / 2
    d += ` C ${cx.toFixed(1)},${p0.y.toFixed(1)} ${cx.toFixed(1)},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`
  }
  return d
}

export function MiniSparkline({
  values,
  strokeClass = 'stroke-brand-orange',
}: {
  values: number[]
  strokeClass?: string
}) {
  const nonZeroCount = values.filter((v) => v > 0).length
  if (values.length < 2 || nonZeroCount < 2) return null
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
  const firstActiveIdx = data.findIndex((row) =>
    series.some((s) => (Number(row[s.key]) || 0) > 0)
  )
  const activeSpan = firstActiveIdx >= 0 ? data.length - firstActiveIdx : 0
  const preferredWindow: 7 | 14 | 30 =
    activeSpan > 0 && activeSpan <= 7 ? 7 : activeSpan > 0 && activeSpan <= 14 ? 14 : 30
  const [windowDays, setWindowDays] = useState<7 | 14 | 30>(preferredWindow)

  useEffect(() => {
    setWindowDays(preferredWindow)
    setHoveredIdx(null)
  }, [data, preferredWindow])

  const effectiveDays = Math.min(windowDays, data.length)
  const visibleData = data.slice(Math.max(0, data.length - effectiveDays))

  const totals = visibleData.map((row) =>
    series.reduce((sum, s) => sum + (Number(row[s.key]) || 0), 0)
  )
  const maxVal = Math.max(...totals, 0)
  const sumAll = totals.reduce((a, b) => a + b, 0)
  const hasAny = maxVal > 0
  const hovered = hoveredIdx !== null ? visibleData[hoveredIdx] : null
  const hoveredTotal = hoveredIdx !== null ? totals[hoveredIdx] ?? 0 : 0
  const yTicks = [maxVal, Math.round(maxVal * 0.66), Math.round(maxVal * 0.33), 0]
  let peakIdx = 0
  totals.forEach((v, i) => {
    if (v >= (totals[peakIdx] ?? 0)) peakIdx = i
  })
  const activeDays = totals.filter((v) => v > 0).length

  return (
    <div className="liquid-glass-card rounded-2xl p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="liquid-glass-control inline-flex items-center rounded-full p-0.5">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setWindowDays(days)
                  setHoveredIdx(null)
                }}
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all',
                  windowDays === days
                    ? 'liquid-glass-bar bg-brand-orange text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )}
              >
                {days}d
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-4">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span className={cn('liquid-glass-bar h-2.5 w-2.5 rounded-full', s.dotClass)} />
            {s.label}
          </span>
        ))}
      </div>

      {!hasAny ? (
        <div className="liquid-glass-control flex h-48 items-center justify-center rounded-xl border-dashed px-4 text-center text-xs text-slate-400">
          {emptyLabel}
        </div>
      ) : (
        <div className="relative">
          {/* Floating Liquid Glass Tooltip Card */}
          {hovered && (
            <div className="liquid-glass-popover pointer-events-none absolute right-2 top-0 z-20 max-w-[calc(100%-1rem)] min-w-[170px] rounded-xl p-3 text-xs sm:min-w-[210px]">
              <p className="mb-2 font-semibold text-slate-900 dark:text-white">{String(hovered.date)}</p>
              <div className="space-y-1">
                {series.map((s) => (
                  <div key={s.key} className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <span className={cn('liquid-glass-bar h-2 w-2 rounded-full', s.dotClass)} />
                      {s.label}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatNumber(Number(hovered[s.key]) || 0)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200/60 pt-1.5 font-semibold text-slate-900 dark:border-white/10 dark:text-white">
                <span>Total</span>
                <span className="tabular-nums">{formatNumber(hoveredTotal)}</span>
              </div>
            </div>
          )}

          <div className="relative flex h-52 gap-3 pt-5">
            {/* Y-axis scale */}
            <div className="flex h-full flex-col justify-between pb-6 text-right text-[10px] tabular-nums text-slate-400">
              {yTicks.map((t, i) => (
                <span key={i}>{formatCompact(t)}</span>
              ))}
            </div>

            {/* Gridlines + Liquid Glass Bars */}
            <div className="relative flex flex-1 items-end gap-2">
              <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
                {[0, 1, 2, 3].map((line) => (
                  <div
                    key={line}
                    className="w-full border-b border-dashed border-slate-200/75 dark:border-white/10"
                  />
                ))}
              </div>

              {visibleData.map((row, idx) => {
                const total = totals[idx] ?? 0
                const pct = maxVal > 0 ? Math.max((total / maxVal) * 100, total > 0 ? 6 : 0) : 0
                const showValueLabel = total > 0 && (visibleData.length <= 14 || hoveredIdx === idx)
                const showXLabel =
                  visibleData.length <= 14 ||
                  idx === 0 ||
                  idx === visibleData.length - 1 ||
                  idx % 5 === 0
                return (
                  <div
                    key={String(row.date)}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="group relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                  >
                    <div className="flex w-full flex-1 flex-col items-center justify-end">
                      {showValueLabel && (
                        <span className="mb-1 text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                          {formatCompact(total)}
                        </span>
                      )}
                      {total > 0 ? (
                        <div
                          style={{ height: `${pct}%` }}
                          className={cn(
                            'flex w-full max-w-[44px] flex-col-reverse overflow-hidden rounded-t-xl border border-b-0 border-white/50 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.22)] backdrop-blur-md transition-all duration-200 dark:border-white/20',
                            hoveredIdx === idx
                              ? 'scale-[1.03] opacity-100 shadow-[0_10px_22px_-6px_rgba(255,107,0,0.38)]'
                              : hoveredIdx !== null
                                ? 'opacity-40'
                                : 'opacity-95'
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
                                className={cn(
                                  'liquid-glass-bar-v w-full border-t border-white/40 first:border-t-0 dark:border-white/15',
                                  s.colorClass
                                )}
                              />
                            )
                          })}
                        </div>
                      ) : (
                        <div className="liquid-glass-track h-[3px] w-full max-w-[32px] rounded-full" />
                      )}
                    </div>
                    <span className="mt-2 h-4 truncate text-[10px] tabular-nums text-slate-400">
                      {showXLabel ? formatShortDate(String(row.date)) : ''}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="liquid-glass-control mt-3 rounded-xl px-3.5 py-2 text-[11px] text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">Reading:</strong>{' '}
            {formatNumber(sumAll)} total across {activeDays} active {activeDays === 1 ? 'day' : 'days'}; peak{' '}
            {formatShortDate(String(visibleData[peakIdx]?.date ?? ''))} ({formatNumber(maxVal)}).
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
  const firstActiveIdx = data.findIndex((r) => (Number(r[valueKey]) || 0) > 0)
  const activeSpan = firstActiveIdx >= 0 ? data.length - firstActiveIdx : 0
  const preferredWindow: 7 | 14 | 30 =
    activeSpan > 0 && activeSpan <= 7 ? 7 : activeSpan > 0 && activeSpan <= 14 ? 14 : 30
  const [windowDays, setWindowDays] = useState<7 | 14 | 30>(preferredWindow)

  useEffect(() => {
    setWindowDays(preferredWindow)
    setHoveredIdx(null)
  }, [data, preferredWindow])
  const effectiveDays = Math.min(windowDays, data.length)
  const visibleData = data.slice(Math.max(0, data.length - effectiveDays))

  const values = visibleData.map((r) => Number(r[valueKey]) || 0)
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
    return { x, y, v, date: String(visibleData[i]?.date ?? '') }
  })

  // Smooth horizontal-tangent cubic Bezier curve (clamped so it never dips below baseline)
  const smoothLinePath = buildSmoothPath(coords)
  const peakCoord = values[peakIdx] && values[peakIdx]! > 0 ? coords[peakIdx] : undefined
  const peakBandW = Math.min(Math.max(innerW / Math.max(coords.length, 1), 22), 36)

  const smoothAreaPath =
    coords.length > 0
      ? `${smoothLinePath} L ${coords[coords.length - 1]!.x.toFixed(1)},${h - padY} L ${coords[0]!.x.toFixed(1)},${h - padY} Z`
      : ''

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null

  return (
    <div className="liquid-glass-card rounded-2xl p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <span className="font-heading text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {formatNumber(sumVal)}
            </span>
            {sumVal > 0 && (
              <span className="liquid-glass-badge rounded-full border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                +{formatNumber(sumVal)} in {effectiveDays}d
              </span>
            )}
            {subtitle && <span className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</span>}
          </div>
        </div>
        <div className="liquid-glass-control inline-flex items-center rounded-full p-0.5">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setWindowDays(days)
                setHoveredIdx(null)
              }}
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all',
                windowDays === days
                  ? 'liquid-glass-bar bg-brand-orange text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              )}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>

      {!hasAny ? (
        <div className="liquid-glass-control flex h-44 items-center justify-center rounded-xl border-dashed px-4 text-center text-xs text-slate-400">
          {emptyLabel}
        </div>
      ) : (
        <div className="relative">
          {hovered && (
            <div className="liquid-glass-popover pointer-events-none absolute right-2 top-0 z-20 max-w-[calc(100%-1rem)] min-w-[150px] rounded-xl p-3 text-xs sm:min-w-[175px]">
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
                  <stop offset="0%" stopColor="#FF8A2B" stopOpacity="0.34" />
                  <stop offset="50%" stopColor="#FF6B00" stopOpacity="0.12" />
                  <stop offset="100%" stopColor="#FF6B00" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="peakBandOrange" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF943D" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.04" />
                </linearGradient>
                <linearGradient id="lineStrokeGlass" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#FF8A2B" />
                  <stop offset="50%" stopColor="#FF6B00" />
                  <stop offset="100%" stopColor="#F97316" />
                </linearGradient>
                <filter id="lineGlowGlass" x="-10%" y="-20%" width="120%" height="140%">
                  <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#FF6B00" floodOpacity="0.32" />
                </filter>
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
              {peakCoord && (
                <rect
                  x={peakCoord.x - peakBandW / 2}
                  y={peakCoord.y}
                  width={peakBandW}
                  height={Math.max(h - padY - peakCoord.y, 0)}
                  rx={10}
                  fill="url(#peakBandOrange)"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="0.8"
                />
              )}
              {hovered && (
                <line
                  x1={hovered.x}
                  x2={hovered.x}
                  y1={padY}
                  y2={h - padY}
                  stroke="currentColor"
                  strokeDasharray="3 3"
                  className="text-slate-300 dark:text-white/25"
                />
              )}
              {smoothAreaPath && <path d={smoothAreaPath} fill="url(#lineGradOrange)" />}
              {smoothLinePath && (
                <path
                  d={smoothLinePath}
                  fill="none"
                  stroke="url(#lineStrokeGlass)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#lineGlowGlass)"
                />
              )}
              {peakCoord && (
                <g className="pointer-events-none">
                  <rect
                    x={Math.min(Math.max(peakCoord.x - 27, 2), w - 56)}
                    y={Math.max(peakCoord.y - 27, -12)}
                    width={54}
                    height={21}
                    rx={10.5}
                    fill="rgba(255, 107, 0, 0.9)"
                    stroke="rgba(255, 255, 255, 0.55)"
                    strokeWidth="1"
                  />
                  <text
                    x={Math.min(Math.max(peakCoord.x, 29), w - 29)}
                    y={Math.max(peakCoord.y - 13, 2)}
                    textAnchor="middle"
                    className="fill-white text-[10px] font-semibold tabular-nums"
                  >
                    ↑ {formatCompact(peakCoord.v)}
                  </text>
                </g>
              )}
              {coords.map((c, idx) => {
                const isPeak = peakCoord && idx === peakIdx
                const isHovered = hoveredIdx === idx
                return (
                  <g key={c.date}>
                    {(isHovered || isPeak || (c.v > 0 && visibleData.length <= 14)) && (
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r={isHovered ? 5.5 : isPeak ? 4.5 : 3.2}
                        fill={isPeak || isHovered ? '#ffffff' : '#FF6B00'}
                        stroke="#FF6B00"
                        strokeWidth="2.2"
                      />
                    )}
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
                )
              })}
            </svg>
          </div>

          <div className="mt-2 flex items-center justify-between gap-1 pl-6 text-[10px] tabular-nums text-slate-400">
            {visibleData.map((row, idx) => {
              const show =
                visibleData.length <= 14 ||
                idx === 0 ||
                idx === visibleData.length - 1 ||
                idx % 5 === 0
              return (
                <span key={String(row.date)} className="truncate text-center">
                  {show ? formatShortDate(String(row.date)) : ''}
                </span>
              )
            })}
          </div>

          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Reading:</span>{' '}
            Peak day {formatShortDate(String(visibleData[peakIdx]?.date ?? '-'))} ({formatNumber(values[peakIdx] ?? 0)}); lowest day{' '}
            {formatShortDate(String(visibleData[lowIdx]?.date ?? '-'))} ({formatNumber(values[lowIdx] ?? 0)}).
          </p>
        </div>
      )}
    </div>
  )
}

function resolveColorHex(token?: string): string {
  if (!token) return '#FF6B00'
  if (token.includes('brand-orange') || token.includes('orange')) return '#FF6B00'
  if (token.includes('indigo')) return '#6366F1'
  if (token.includes('emerald') || token.includes('green')) return '#10B981'
  if (token.includes('rose') || token.includes('red')) return '#F43F5E'
  if (token.includes('amber') || token.includes('yellow')) return '#F59E0B'
  if (token.includes('sky') || token.includes('blue')) return '#0EA5E9'
  if (token.includes('violet') || token.includes('purple')) return '#8B5CF6'
  if (token.includes('slate-900') || token.includes('zinc-900') || token.includes('black')) return '#1E293B'
  if (token.includes('slate-400') || token.includes('slate-300')) return '#94A3B8'
  if (token.includes('slate')) return '#64748B'
  return '#FF6B00'
}

export function HorizontalBreakdown({
  title,
  subtitle,
  items,
  variant = 'bars',
  showLegend = false,
}: {
  title: string
  subtitle?: string
  items: Array<{ label: string; value: number; max?: number; colorClass?: string }>
  variant?: 'bars' | 'segmented' | 'donut'
  showLegend?: boolean
}) {
  const [hoveredSegIdx, setHoveredSegIdx] = useState<number | null>(null)
  const max = Math.max(...items.map((i) => i.max ?? i.value), 1)
  const totalSum = items.reduce((acc, item) => acc + item.value, 0)

  if (variant === 'donut') {
    const safeSum = Math.max(totalSum, 1)
    const radius = 74
    const strokeWidth = 24
    const circumference = 2 * Math.PI * radius
    const activeItems = items.filter((item) => item.value > 0)
    const gapLen = activeItems.length > 1 ? Math.min(10, (circumference / activeItems.length) * 0.25) : 0
    let cumulativeOffset = 0

    const segments = activeItems.map((item) => {
      const share = item.value / safeSum
      const rawLen = share * circumference
      const dashLen = Math.max(rawLen - gapLen, 1.5)
      const dashOffset = -cumulativeOffset
      cumulativeOffset += rawLen
      return {
        ...item,
        color: resolveColorHex(item.colorClass),
        sharePct: Math.round(share * 100),
        dashLen,
        dashOffset,
      }
    })

    const hoveredSeg = hoveredSegIdx !== null ? segments[hoveredSegIdx] ?? null : null

    return (
      <div className="liquid-glass-card relative rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <span className="liquid-glass-badge rounded-full border-slate-200/80 bg-white/55 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300">
            {formatNumber(totalSum)} total
          </span>
        </div>

        <div className="relative flex flex-col items-center justify-center py-2">
          {hoveredSeg && (
            <div className="liquid-glass-popover pointer-events-none absolute top-0 z-20 flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs">
              <span
                style={{ backgroundColor: hoveredSeg.color }}
                className="liquid-glass-bar h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <span className="max-w-[180px] truncate font-medium text-slate-700 dark:text-slate-200">
                {hoveredSeg.label}
              </span>
              <span className="font-heading font-bold tabular-nums text-slate-900 dark:text-white">
                {formatNumber(hoveredSeg.value)}
              </span>
              <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                {hoveredSeg.sharePct}%
              </span>
            </div>
          )}

          <div className="relative flex h-64 w-64 shrink-0 items-center justify-center">
            <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90 overflow-visible">
              <defs>
                <linearGradient id="donutGlassSheen" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
                  <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity="0.16" />
                </linearGradient>
                <filter id="donutGlassShadow" x="-15%" y="-15%" width="130%" height="130%">
                  <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#0f172a" floodOpacity="0.18" />
                </filter>
              </defs>
              {/* Frosted glass base ring */}
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                className="text-slate-200/70 dark:text-white/10"
              />
              {/* Outer & inner specular glass rim hairlines */}
              <circle
                cx="100"
                cy="100"
                r={radius + strokeWidth / 2}
                fill="none"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1"
              />
              <circle
                cx="100"
                cy="100"
                r={radius - strokeWidth / 2}
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="1"
              />
              {segments.map((seg, idx) => {
                const isHovered = hoveredSegIdx === idx
                const isDimmed = hoveredSegIdx !== null && !isHovered
                const wSeg = isHovered ? strokeWidth + 4 : strokeWidth
                return (
                  <g
                    key={seg.label}
                    style={{ opacity: isDimmed ? 0.35 : 0.94 }}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredSegIdx(idx)}
                    onMouseLeave={() => setHoveredSegIdx(null)}
                    filter={isHovered ? 'url(#donutGlassShadow)' : undefined}
                  >
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={wSeg}
                      strokeLinecap="round"
                      strokeDasharray={`${seg.dashLen} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      className="transition-all duration-200"
                    />
                    {/* Liquid Glass specular highlight overlay on each pie arc */}
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="url(#donutGlassSheen)"
                      strokeWidth={Math.max(wSeg - 3, 1)}
                      strokeLinecap="round"
                      strokeDasharray={`${seg.dashLen} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      className="pointer-events-none transition-all duration-200"
                    />
                  </g>
                )
              })}
            </svg>
            {/* Frosted Liquid Glass center dial */}
            <div className="liquid-glass-control pointer-events-none absolute flex h-32 w-32 flex-col items-center justify-center rounded-full px-3 text-center">
              {hoveredSeg ? (
                <>
                  <span className="font-heading text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {hoveredSeg.sharePct}%
                  </span>
                  <span className="mt-0.5 max-w-[100px] truncate text-xs font-medium text-slate-500 dark:text-slate-300">
                    {hoveredSeg.label}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-heading text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {formatCompact(totalSum)}
                  </span>
                  <span className="text-xs font-medium text-slate-400">Total</span>
                </>
              )}
            </div>
          </div>

          {showLegend && (
            <div className="mt-4 grid w-full grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
              {items.map((item) => {
                const sharePct = totalSum > 0 ? Math.round((item.value / totalSum) * 100) : 0
                return (
                  <div key={item.label} className="flex items-center justify-between gap-2 py-1">
                    <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span
                        style={{ backgroundColor: resolveColorHex(item.colorClass) }}
                        className="liquid-glass-bar h-2.5 w-2.5 shrink-0 rounded-full"
                      />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1">
                      <span className="font-heading text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatNumber(item.value)}
                      </span>
                      <span className="text-[11px] font-medium tabular-nums text-slate-400">
                        {sharePct}%
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (variant === 'segmented') {
    const safeSum = Math.max(totalSum, 1)
    return (
      <div className="liquid-glass-card rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <span className="liquid-glass-badge rounded-full border-slate-200/80 bg-white/55 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300">
            {formatNumber(totalSum)} total
          </span>
        </div>

        <div className="liquid-glass-track flex h-3.5 w-full overflow-hidden rounded-full p-[1px]">
          {items.map((item) => {
            const share = totalSum > 0 ? (item.value / safeSum) * 100 : 0
            if (share <= 0) return null
            return (
              <div
                key={item.label}
                style={{ width: `${share}%` }}
                className={cn(
                  'liquid-glass-bar h-full border-r border-white/45 first:rounded-l-full last:rounded-r-full last:border-r-0 dark:border-white/15',
                  item.colorClass ?? 'bg-brand-orange'
                )}
              />
            )
          })}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {items.map((item) => {
            const sharePct = totalSum > 0 ? Math.round((item.value / totalSum) * 100) : 0
            return (
              <div
                key={item.label}
                className="liquid-glass-control rounded-xl px-4 py-3"
              >
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className={cn('liquid-glass-bar h-2.5 w-2.5 rounded-full', item.colorClass ?? 'bg-brand-orange')} />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="font-heading text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatNumber(item.value)}
                  </span>
                  <span className="text-[11px] font-medium tabular-nums text-slate-400">
                    {sharePct}%
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="liquid-glass-card rounded-2xl p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-heading text-base font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {totalSum > 0 && (
          <span className="liquid-glass-badge rounded-full border-slate-200/80 bg-white/55 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300">
            {formatNumber(totalSum)} total
          </span>
        )}
      </div>
      <div className="space-y-3">
        {items.map((item) => {
          const denom = item.max ?? max
          const pct = denom > 0 ? Math.min(100, Math.round((item.value / denom) * 100)) : 0
          const share = totalSum > 0 && item.max === undefined ? Math.round((item.value / totalSum) * 100) : null
          return (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-foreground">{item.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  <strong className="font-semibold text-foreground">{formatNumber(item.value)}</strong>
                  {item.max !== undefined ? ` / ${formatNumber(item.max)}` : ''}
                  {share !== null && item.value > 0 ? ` (${share}%)` : ''}
                </span>
              </div>
              <div className="liquid-glass-track h-2.5 w-full overflow-hidden rounded-full p-[1px]">
                <div
                  style={{ width: `${pct}%` }}
                  className={cn(
                    'liquid-glass-bar h-full rounded-full transition-all duration-300',
                    item.colorClass ?? 'bg-brand-orange'
                  )}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
