'use client'

import { useMemo, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'

export interface MoroccoRegionStat {
  regionId: string
  regionName: string
  count: number
}

interface RegionGeo {
  id: string
  shortName: string
  d: string
  pinX: number // % left in viewBox 0..500
  pinY: number // % top in viewBox 0..540
}

/**
 * Complete 12-region vector plan map of the Kingdom of Morocco
 * (Tanger-Tétouan-Al Hoceïma through Laâyoune-Sakia El Hamra & Dakhla-Oued Ed-Dahab),
 * styled to match TopCountriesMap.tsx.
 */
const MOROCCO_GEO: RegionGeo[] = [
  {
    id: 'tanger',
    shortName: 'Tanger-Tétouan',
    d: 'M 332 22 L 368 18 L 398 34 L 386 64 L 348 72 L 324 54 Z',
    pinX: 71,
    pinY: 9,
  },
  {
    id: 'oriental',
    shortName: 'Oriental',
    d: 'M 398 34 L 468 42 L 478 96 L 456 176 L 410 170 L 396 116 L 386 64 Z',
    pinX: 86,
    pinY: 20,
  },
  {
    id: 'fes',
    shortName: 'Fès-Meknès',
    d: 'M 348 72 L 386 64 L 396 116 L 410 170 L 352 162 L 336 114 Z',
    pinX: 74,
    pinY: 23,
  },
  {
    id: 'rabat',
    shortName: 'Rabat-Salé-Kénitra',
    d: 'M 324 54 L 348 72 L 336 114 L 296 122 L 292 84 Z',
    pinX: 64,
    pinY: 17,
  },
  {
    id: 'casablanca',
    shortName: 'Casablanca-Settat',
    d: 'M 292 84 L 296 122 L 314 156 L 266 174 L 246 138 L 268 104 Z',
    pinX: 56,
    pinY: 25,
  },
  {
    id: 'beni-mellal',
    shortName: 'Béni Mellal-Khénifra',
    d: 'M 296 122 L 336 114 L 352 162 L 322 192 L 284 182 L 314 156 Z',
    pinX: 65,
    pinY: 30,
  },
  {
    id: 'marrakech',
    shortName: 'Marrakech-Safi',
    d: 'M 246 138 L 266 174 L 284 182 L 292 222 L 236 228 L 216 184 Z',
    pinX: 52,
    pinY: 36,
  },
  {
    id: 'draa',
    shortName: 'Drâa-Tafilalet',
    d: 'M 352 162 L 410 170 L 424 226 L 358 266 L 292 254 L 292 222 L 322 192 Z',
    pinX: 72,
    pinY: 40,
  },
  {
    id: 'souss',
    shortName: 'Souss-Massa',
    d: 'M 236 228 L 292 222 L 292 254 L 284 294 L 216 286 L 210 250 Z',
    pinX: 51,
    pinY: 49,
  },
  {
    id: 'guelmim',
    shortName: 'Guelmim-Oued Noun',
    d: 'M 216 286 L 284 294 L 274 338 L 194 342 L 178 308 Z',
    pinX: 46,
    pinY: 59,
  },
  {
    id: 'laayoune',
    shortName: 'Laâyoune-Sakia El Hamra',
    d: 'M 178 308 L 194 342 L 246 342 L 222 412 L 116 414 L 136 352 Z',
    pinX: 36,
    pinY: 69,
  },
  {
    id: 'dakhla',
    shortName: 'Dakhla-Oued Ed-Dahab',
    d: 'M 116 414 L 222 412 L 196 488 L 116 520 L 42 522 L 72 454 Z',
    pinX: 26,
    pinY: 86,
  },
]

export function MoroccoRegionsMap({
  regions,
}: {
  regions: MoroccoRegionStat[]
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  const byId = useMemo(() => new Map(regions.map((r) => [r.regionId, r])), [regions])
  const totalApplicants = useMemo(
    () => regions.reduce((sum, r) => sum + r.count, 0),
    [regions]
  )
  const maxCount = useMemo(
    () => Math.max(1, ...regions.map((r) => r.count)),
    [regions]
  )

  const activeRegion = useMemo(() => {
    if (hoveredId) {
      const geo = MOROCCO_GEO.find((g) => g.id === hoveredId)
      const stat = byId.get(hoveredId)
      if (geo) return { id: geo.id, name: stat?.regionName || geo.shortName, count: stat?.count ?? 0 }
    }
    const top = [...regions].sort((a, b) => b.count - a.count)[0]
    if (!top) return null
    return { id: top.regionId, name: top.regionName, count: top.count }
  }, [hoveredId, byId, regions])

  return (
    <div className="liquid-glass-card rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
            Morocco Regional Distribution
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Interactive 12-region plan map of Moroccan scholarship applicants
          </p>
        </div>
        {activeRegion && (
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-xs text-white shadow-sm dark:bg-white dark:text-slate-900">
            <span className="font-medium">{activeRegion.name}</span>
            <span className="font-semibold tabular-nums text-brand-orange">
              {formatNumber(activeRegion.count)} apps
            </span>
          </div>
        )}
      </div>

      {/* Interactive Vector Morocco Plan Map */}
      <div className="relative mt-4 aspect-[10/9] w-full select-none overflow-hidden rounded-2xl border border-slate-200/70 bg-slate-50/70 dark:border-white/10 dark:bg-[#0D1017]">
        <svg
          viewBox="0 0 500 540"
          className="h-full w-full"
          role="img"
          aria-label="Morocco 12 regions applicant distribution map"
        >
          {MOROCCO_GEO.map((geo) => {
            const stat = byId.get(geo.id)
            const count = stat?.count ?? 0
            const hasData = count > 0
            const isActive = activeRegion?.id === geo.id
            const intensity = hasData ? 0.35 + (count / maxCount) * 0.55 : 0
            return (
              <path
                key={geo.id}
                d={geo.d}
                onMouseEnter={() => setHoveredId(geo.id)}
                onClick={() => setHoveredId(geo.id)}
                style={
                  hasData
                    ? {
                        fill: isActive
                          ? '#f97316'
                          : `rgba(249, 115, 22, ${intensity.toFixed(2)})`,
                      }
                    : undefined
                }
                className={cn(
                  'cursor-pointer transition-colors duration-150',
                  hasData
                    ? 'stroke-white dark:stroke-[#13161E]'
                    : isActive
                    ? 'fill-slate-300 stroke-white dark:fill-white/20 dark:stroke-[#0D1017]'
                    : 'fill-slate-200/90 stroke-white/90 hover:fill-slate-300/90 dark:fill-white/[0.08] dark:stroke-[#0D1017] dark:hover:fill-white/[0.15]'
                )}
                strokeWidth={isActive ? 1.8 : 1.1}
              />
            )
          })}
        </svg>

        {/* Active Region Pins */}
        {MOROCCO_GEO.filter((g) => (byId.get(g.id)?.count ?? 0) > 0).map((geo) => {
          const count = byId.get(geo.id)?.count ?? 0
          const isActive = activeRegion?.id === geo.id
          return (
            <button
              key={geo.id}
              type="button"
              onMouseEnter={() => setHoveredId(geo.id)}
              onClick={() => setHoveredId(geo.id)}
              style={{ left: `${geo.pinX}%`, top: `${geo.pinY}%` }}
              className={cn(
                'absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform duration-150',
                isActive ? 'z-20 scale-110' : 'z-10 hover:z-20 hover:scale-105'
              )}
              aria-label={`${geo.shortName}: ${count} applicants`}
            >
              <span
                className={cn(
                  'inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border-2 border-white bg-brand-orange px-1.5 font-mono text-[10px] font-bold text-white shadow-md dark:border-slate-900',
                  isActive && 'ring-2 ring-brand-orange/60'
                )}
              >
                {count}
              </span>
            </button>
          )
        })}

        {totalApplicants === 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[11px] text-slate-400">
            Hover any Moroccan region · Applicant counts appear automatically as submissions arrive
          </div>
        )}
      </div>

      {/* Interactive 12-Region Strip */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
        {MOROCCO_GEO.map((geo) => {
          const count = byId.get(geo.id)?.count ?? 0
          const isActive = activeRegion?.id === geo.id
          return (
            <button
              key={geo.id}
              type="button"
              onMouseEnter={() => setHoveredId(geo.id)}
              onClick={() => setHoveredId(geo.id)}
              className={cn(
                'inline-flex items-center gap-1 transition-opacity',
                isActive
                  ? 'font-semibold text-slate-900 opacity-100 dark:text-white'
                  : count > 0
                  ? 'text-slate-700 opacity-90 hover:opacity-100 dark:text-slate-200'
                  : 'text-slate-400 opacity-70 hover:opacity-100 dark:text-slate-500'
              )}
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  count > 0 ? 'bg-brand-orange' : 'bg-slate-300 dark:bg-white/15'
                )}
              />
              <span>{geo.shortName}</span>
              <span className="font-mono tabular-nums text-slate-400">{count}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
