'use client'

import { useMemo, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'
import worldCountries from '@/components/admin/world-map-paths.json'

export interface MoroccoRegionStat {
  regionId: string
  regionName: string
  count: number
}

export interface GlobalCountryStat {
  country: string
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

// Ray-cast verified strictly inside Natural Earth Morocco (504 + 732)
const MOROCCO_PINS: RegionPin[] = [
  { id: 'tanger', shortName: 'Tanger-Tétouan', x: 389.2, y: 117.2 },
  { id: 'oriental', shortName: 'Oriental', x: 394.8, y: 120.5 },
  { id: 'fes', shortName: 'Fès-Meknès', x: 390.5, y: 121.0 },
  { id: 'rabat', shortName: 'Rabat-Salé', x: 386.6, y: 121.2 },
  { id: 'casablanca', shortName: 'Casablanca', x: 384.4, y: 123.5 },
  { id: 'beni-mellal', shortName: 'Béni Mellal', x: 387.8, y: 125.5 },
  { id: 'marrakech', shortName: 'Marrakech-Safi', x: 383.5, y: 127.0 },
  { id: 'draa', shortName: 'Drâa-Tafilalet', x: 389.2, y: 127.2 },
  { id: 'souss', shortName: 'Souss-Massa', x: 381.4, y: 130.4 },
  { id: 'guelmim', shortName: 'Guelmim', x: 378.8, y: 133.5 },
  { id: 'laayoune', shortName: 'Laâyoune', x: 376.2, y: 137.8 },
  { id: 'dakhla', shortName: 'Dakhla', x: 371.6, y: 145.2 },
]

const ALL_WORLD_PATHS = worldCountries as WorldGeoEntry[]
const MOROCCO_PATHS = ALL_WORLD_PATHS.filter((g) => g.id === '504' || g.id === '732')

const COUNTRY_NAME_TO_NUM: Record<string, string[]> = {
  morocco: ['504', '732'],
  maroc: ['504', '732'],
  france: ['250'],
  spain: ['724'],
  algeria: ['012'],
  tunisia: ['788'],
  egypt: ['818'],
  'united states': ['840'],
  usa: ['840'],
  canada: ['124'],
  'united kingdom': ['826'],
  uk: ['826'],
  germany: ['276'],
  italy: ['380'],
  netherlands: ['528'],
  belgium: ['056'],
  saudi: ['682'],
  uae: ['784'],
  senegal: ['686'],
  nigeria: ['566'],
  india: ['356'],
  brazil: ['076'],
}

export function MoroccoRegionsMap({
  regions,
  countries = [],
}: {
  regions: MoroccoRegionStat[]
  countries?: GlobalCountryStat[]
}) {
  const [viewMode, setViewMode] = useState<'morocco' | 'global'>('morocco')
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null)

  const byId = useMemo(() => new Map(regions.map((r) => [r.regionId, r])), [regions])
  const maxRegionCount = useMemo(() => Math.max(1, ...regions.map((r) => r.count)), [regions])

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

  // Map country stats to Natural Earth ISO numeric ids for the Global white map
  const countryByNum = useMemo(() => {
    const map = new Map<string, { country: string; count: number }>()
    for (const c of countries) {
      const lower = c.country.trim().toLowerCase()
      for (const [key, nums] of Object.entries(COUNTRY_NAME_TO_NUM)) {
        if (lower.includes(key)) {
          for (const num of nums) {
            const prev = map.get(num)
            map.set(num, { country: c.country, count: (prev?.count ?? 0) + c.count })
          }
          break
        }
      }
    }
    return map
  }, [countries])

  const totalCountries = useMemo(
    () => Math.max(1, countries.reduce((s, c) => s + c.count, 0)),
    [countries]
  )

  return (
    <div className="liquid-glass-card rounded-3xl p-5">
      {/* Header + Combined Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
            Geographic Distribution
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Morocco 12-region map &amp; global country breakdown
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/80 p-0.5 dark:border-white/10 dark:bg-white/5">
          <button
            type="button"
            onClick={() => setViewMode('morocco')}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
              viewMode === 'morocco'
                ? 'bg-brand-orange text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Morocco Map
          </button>
          <button
            type="button"
            onClick={() => setViewMode('global')}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
              viewMode === 'global'
                ? 'bg-brand-orange text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Global Map
          </button>
        </div>
      </div>

      {/* Pure White Vector Map Container (Medium Fixed Height, Zero Distortion) */}
      <div className="relative mt-4 h-[250px] w-full select-none overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#13161E]">
        {viewMode === 'morocco' ? (
          <>
            {activeRegion && (
              <div className="pointer-events-none absolute right-3 top-3 z-10 inline-flex items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-[11px] text-white shadow-sm dark:bg-white dark:text-slate-900">
                <span className="font-medium">{activeRegion.name}</span>
                <span className="font-semibold tabular-nums text-brand-orange">
                  {formatNumber(activeRegion.count)} apps
                </span>
              </div>
            )}
            <svg
              viewBox="363.5 113.2 36.8 40.0"
              className="h-full w-full p-2"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Morocco 12 regions white vector map"
            >
              {/* Pass 1: Outer border stroke */}
              <g>
                {MOROCCO_PATHS.map((geo) => (
                  <path
                    key={`stroke-${geo.id}`}
                    d={geo.d}
                    fill="none"
                    className="stroke-slate-300 dark:stroke-slate-600"
                    strokeWidth={0.75}
                    strokeLinejoin="round"
                  />
                ))}
              </g>
              {/* Pass 2: Pure white undivided landmass covering any interior seam */}
              <g>
                {MOROCCO_PATHS.map((geo) => (
                  <path
                    key={`fill-${geo.id}`}
                    d={geo.d}
                    stroke="none"
                    className="fill-white dark:fill-[#1A1F2B]"
                  />
                ))}
              </g>
              {/* Verified strictly-inside region pins */}
              {MOROCCO_PINS.map((pin) => {
                const count = byId.get(pin.id)?.count ?? 0
                const isActive = activeRegion?.id === pin.id
                const radius = count > 0 ? 0.95 + (count / maxRegionCount) * 0.75 : 0.55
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
                        className={count > 0 ? 'fill-brand-orange/20' : 'fill-slate-400/20'}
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
                          ? 'fill-slate-800 dark:fill-white'
                          : 'fill-slate-400 dark:fill-slate-500'
                      )}
                      strokeWidth={0.28}
                    />
                  </g>
                )
              })}
            </svg>
          </>
        ) : (
          <>
            {hoveredCountry && (
              <div className="pointer-events-none absolute right-3 top-3 z-10 inline-flex items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-[11px] text-white shadow-sm dark:bg-white dark:text-slate-900">
                <span className="font-medium">{hoveredCountry}</span>
              </div>
            )}
            <svg
              viewBox="0 0 800 400"
              className="h-full w-full p-2"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label="Global countries white vector map"
            >
              {ALL_WORLD_PATHS.map((geo, idx) => {
                const hit = geo.id && geo.id !== 'undefined' ? countryByNum.get(geo.id) : undefined
                return (
                  <path
                    key={`${geo.id}-${idx}`}
                    d={geo.d}
                    onMouseEnter={() =>
                      setHoveredCountry(hit ? `${hit.country}: ${hit.count} apps` : geo.name)
                    }
                    onMouseLeave={() => setHoveredCountry(null)}
                    className={cn(
                      'transition-colors duration-150',
                      hit
                        ? 'cursor-pointer fill-brand-orange stroke-white dark:stroke-[#13161E]'
                        : 'fill-white stroke-slate-300 hover:fill-slate-100 dark:fill-[#1A1F2B] dark:stroke-slate-700'
                    )}
                    strokeWidth={hit ? 0.9 : 0.6}
                  />
                )
              })}
            </svg>
          </>
        )}
      </div>

      {/* Combined Breakdown Footer: Regions strip (Morocco) + Global Country bars */}
      {viewMode === 'morocco' ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px]">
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
      ) : null}

      {/* Compact Global Country Breakdown inside the same combined card */}
      <div className="mt-4 border-t border-slate-200/70 pt-3.5 dark:border-white/10">
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Global Country Breakdown
          </span>
          <span className="font-mono text-slate-400">{countries.length} countries</span>
        </div>
        {countries.length === 0 ? (
          <p className="text-xs text-slate-400">No applicant countries recorded yet.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {countries.slice(0, 6).map((c) => {
              const pct = Math.round((c.count / totalCountries) * 100)
              return (
                <div key={c.country} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {c.country}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {c.count} ({pct}%)
                    </span>
                  </div>
                  <div className="liquid-glass-track h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-orange to-amber-400"
                      style={{ width: `${Math.max(pct, 6)}%` }}
                    />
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
