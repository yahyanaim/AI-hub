'use client'

import { useMemo, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'
import worldCountries from '@/components/admin/world-map-paths.json'

export interface MoroccoRegionStat {
  regionId: string
  regionName: string
  count: number
}

type WorldGeoEntry = {
  id: string
  name: string
  d: string
}

interface RegionPin {
  id: string
  shortName: string
  x: number
  y: number
}

// Natural Earth Morocco coordinates (calibrated to world-map-paths.json 504 + 732)
const MOROCCO_PINS: RegionPin[] = [
  { id: 'tanger', shortName: 'Tanger-Tétouan', x: 388.8, y: 116.8 },
  { id: 'oriental', shortName: 'Oriental', x: 394.8, y: 119.8 },
  { id: 'fes', shortName: 'Fès-Meknès', x: 390.2, y: 120.5 },
  { id: 'rabat', shortName: 'Rabat-Salé', x: 386.6, y: 120.5 },
  { id: 'casablanca', shortName: 'Casablanca', x: 384.6, y: 122.4 },
  { id: 'beni-mellal', shortName: 'Béni Mellal', x: 387.5, y: 124.8 },
  { id: 'marrakech', shortName: 'Marrakech-Safi', x: 383.6, y: 126.4 },
  { id: 'draa', shortName: 'Drâa-Tafilalet', x: 389.6, y: 127.0 },
  { id: 'souss', shortName: 'Souss-Massa', x: 381.4, y: 129.8 },
  { id: 'guelmim', shortName: 'Guelmim', x: 379.0, y: 133.2 },
  { id: 'laayoune', shortName: 'Laâyoune', x: 374.6, y: 138.0 },
  { id: 'dakhla', shortName: 'Dakhla', x: 369.6, y: 145.6 },
]

// Exact Natural Earth silhouette of the Kingdom of Morocco (504 + 732 combined seamlessly)
const MOROCCO_PATHS = (worldCountries as WorldGeoEntry[]).filter(
  (g) => g.id === '504' || g.id === '732'
)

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
      const pin = MOROCCO_PINS.find((g) => g.id === hoveredId)
      const stat = byId.get(hoveredId)
      if (pin) return { id: pin.id, name: stat?.regionName || pin.shortName, count: stat?.count ?? 0 }
    }
    const top = [...regions].sort((a, b) => b.count - a.count)[0]
    if (!top) return null
    return { id: top.regionId, name: top.regionName, count: top.count }
  }, [hoveredId, byId, regions])

  // Tight viewBox around Natural Earth Morocco (x: 366..398, y: 115.7..150.6)
  const vbX = 356
  const vbY = 112.5
  const vbW = 52
  const vbH = 41

  return (
    <div className="liquid-glass-card rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
            Morocco Regional Map
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Natural Earth vector map · 12 Moroccan regions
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

      {/* Medium-sized Real Natural Earth Morocco Vector Map (same style as World Map) */}
      <div className="relative mt-4 h-[250px] w-full select-none overflow-hidden rounded-xl border border-slate-100 bg-slate-50/70 dark:border-white/5 dark:bg-[#0D1017]">
        <svg
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          className="h-full w-full"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Morocco 12 regions applicant map"
        >
          {/* Undivided official silhouette: both Natural Earth geometries share identical fill with zero seam */}
          <g>
            {MOROCCO_PATHS.map((geo) => (
              <path
                key={geo.id}
                d={geo.d}
                className="fill-orange-500/20 stroke-orange-500/20 dark:fill-orange-400/20 dark:stroke-orange-400/20"
                strokeWidth={0.25}
                strokeLinejoin="round"
              />
            ))}
          </g>

          {/* Interactive Regional Heat Nodes */}
          {MOROCCO_PINS.map((pin) => {
            const count = byId.get(pin.id)?.count ?? 0
            const isActive = activeRegion?.id === pin.id
            const radius = count > 0 ? 1.05 + (count / maxCount) * 0.95 : 0.65
            return (
              <g
                key={pin.id}
                onMouseEnter={() => setHoveredId(pin.id)}
                onClick={() => setHoveredId(pin.id)}
                className="cursor-pointer"
              >
                {(count > 0 || isActive) && (
                  <circle
                    cx={pin.x}
                    cy={pin.y}
                    r={radius * 1.9}
                    className={
                      count > 0
                        ? 'fill-brand-orange/25 transition-all'
                        : 'fill-slate-400/20 transition-all'
                    }
                  />
                )}
                <circle
                  cx={pin.x}
                  cy={pin.y}
                  r={isActive ? radius * 1.2 : radius}
                  className={cn(
                    'stroke-white transition-all dark:stroke-[#13161E]',
                    count > 0
                      ? 'fill-brand-orange'
                      : isActive
                      ? 'fill-slate-700 dark:fill-white'
                      : 'fill-slate-400/80 dark:fill-slate-500'
                  )}
                  strokeWidth={0.35}
                />
              </g>
            )
          })}
        </svg>

        {totalApplicants === 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 text-center text-[11px] text-slate-400">
            Hover any city dot or region below to inspect distribution
          </div>
        )}
      </div>

      {/* Compact Region Strip (matching TopCountriesMap) */}
      <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
        {MOROCCO_PINS.map((pin) => {
          const count = byId.get(pin.id)?.count ?? 0
          const isActive = activeRegion?.id === pin.id
          return (
            <button
              key={pin.id}
              type="button"
              onMouseEnter={() => setHoveredId(pin.id)}
              onClick={() => setHoveredId(pin.id)}
              className={cn(
                'inline-flex items-center gap-1 transition-opacity',
                isActive
                  ? 'font-semibold text-slate-900 opacity-100 dark:text-white'
                  : count > 0
                  ? 'text-slate-700 opacity-90 hover:opacity-100 dark:text-slate-200'
                  : 'text-slate-400 opacity-75 hover:opacity-100 dark:text-slate-500'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  count > 0 ? 'bg-brand-orange' : 'bg-slate-300 dark:bg-white/20'
                )}
              />
              <span>{pin.shortName}</span>
              <span className="font-mono tabular-nums text-slate-400">{count}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
