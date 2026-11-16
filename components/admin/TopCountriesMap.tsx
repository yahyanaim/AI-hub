'use client'

import { useMemo, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'
import worldCountries from '@/components/admin/world-map-paths.json'

export type CountryMapItem = {
  country: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

type CountryMeta = {
  name: string
  flag: string
  num: string
  x: number
  y: number
}

const COUNTRY_META: Record<string, CountryMeta> = {
  MAR: { name: 'Morocco', flag: '🇲🇦', num: '504', x: 48.29, y: 31.27 },
  FRA: { name: 'France', flag: '🇫🇷', num: '250', x: 50.5, y: 22.82 },
  USA: { name: 'United States', flag: '🇺🇸', num: '840', x: 27.1, y: 27.61 },
  CAN: { name: 'Canada', flag: '🇨🇦', num: '124', x: 27.28, y: 17.23 },
  GBR: { name: 'United Kingdom', flag: '🇬🇧', num: '826', x: 49.46, y: 18.12 },
  DEU: { name: 'Germany', flag: '🇩🇪', num: '276', x: 52.3, y: 19.97 },
  ESP: { name: 'Spain', flag: '🇪🇸', num: '724', x: 49.14, y: 26.2 },
  ITA: { name: 'Italy', flag: '🇮🇹', num: '380', x: 52.92, y: 25.32 },
  NLD: { name: 'Netherlands', flag: '🇳🇱', num: '528', x: 51.16, y: 19.46 },
  BEL: { name: 'Belgium', flag: '🇧🇪', num: '056', x: 51.0, y: 20.36 },
  CHE: { name: 'Switzerland', flag: '🇨🇭', num: '756', x: 51.86, y: 22.48 },
  PRT: { name: 'Portugal', flag: '🇵🇹', num: '620', x: 48.08, y: 26.78 },
  POL: { name: 'Poland', flag: '🇵🇱', num: '616', x: 54.2, y: 19.57 },
  SWE: { name: 'Sweden', flag: '🇸🇪', num: '752', x: 53.86, y: 15.06 },
  NOR: { name: 'Norway', flag: '🇳🇴', num: '578', x: 51.76, y: 14.85 },
  DZA: { name: 'Algeria', flag: '🇩🇿', num: '012', x: 50.42, y: 33.51 },
  TUN: { name: 'Tunisia', flag: '🇹🇳', num: '788', x: 52.28, y: 30.02 },
  EGY: { name: 'Egypt', flag: '🇪🇬', num: '818', x: 57.55, y: 34.22 },
  SAU: { name: 'Saudi Arabia', flag: '🇸🇦', num: '682', x: 61.14, y: 35.94 },
  ARE: { name: 'UAE', flag: '🇦🇪', num: '784', x: 63.3, y: 36.23 },
  QAT: { name: 'Qatar', flag: '🇶🇦', num: '634', x: 62.6, y: 35.11 },
  TUR: { name: 'Turkey', flag: '🇹🇷', num: '792', x: 58.27, y: 27.02 },
  IND: { name: 'India', flag: '🇮🇳', num: '356', x: 69.65, y: 37.88 },
  PAK: { name: 'Pakistan', flag: '🇵🇰', num: '586', x: 66.81, y: 32.09 },
  IDN: { name: 'Indonesia', flag: '🇮🇩', num: '360', x: 78.9, y: 50.47 },
  PHL: { name: 'Philippines', flag: '🇵🇭', num: '608', x: 80.67, y: 42.42 },
  VNM: { name: 'Vietnam', flag: '🇻🇳', num: '704', x: 77.23, y: 41.72 },
  JPN: { name: 'Japan', flag: '🇯🇵', num: '392', x: 82.88, y: 28.67 },
  KOR: { name: 'South Korea', flag: '🇰🇷', num: '410', x: 80.42, y: 28.84 },
  CHN: { name: 'China', flag: '🇨🇳', num: '156', x: 74.8, y: 28.84 },
  AUS: { name: 'Australia', flag: '🇦🇺', num: '036', x: 82.93, y: 64.89 },
  BRA: { name: 'Brazil', flag: '🇧🇷', num: '076', x: 36.95, y: 58.34 },
  MEX: { name: 'Mexico', flag: '🇲🇽', num: '484', x: 24.65, y: 36.11 },
  ARG: { name: 'Argentina', flag: '🇦🇷', num: '032', x: 35.01, y: 72.63 },
  COL: { name: 'Colombia', flag: '🇨🇴', num: '170', x: 31.17, y: 47.3 },
  NGA: { name: 'Nigeria', flag: '🇳🇬', num: '566', x: 52.2, y: 44.66 },
  ZAF: { name: 'South Africa', flag: '🇿🇦', num: '710', x: 55.55, y: 68.03 },
  SEN: { name: 'Senegal', flag: '🇸🇳', num: '686', x: 46.36, y: 41.48 },
  CIV: { name: "Côte d'Ivoire", flag: '🇨🇮', num: '384', x: 48.61, y: 45.6 },
  UKR: { name: 'Ukraine', flag: '🇺🇦', num: '804', x: 57.0, y: 21.56 },
  RUS: { name: 'Russia', flag: '🇷🇺', num: '643', x: 71.63, y: 14.32 },
}

function compactNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export function TopCountriesMap({ countries }: { countries: CountryMapItem[] }) {
  const mapped = useMemo(() => {
    return countries
      .map((c) => {
        const code = c.country.toUpperCase()
        const meta = COUNTRY_META[code]
        if (!meta) return null
        return {
          ...c,
          code,
          name: meta.name,
          flag: meta.flag,
          num: meta.num,
          leftPct: meta.x,
          topPct: meta.y,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 12)
  }, [countries])

  const maxClicks = useMemo(
    () => Math.max(1, ...mapped.map((m) => m.clicks)),
    [mapped]
  )

  const byNumId = useMemo(() => {
    const map = new Map<string, (typeof mapped)[number]>()
    for (const m of mapped) {
      map.set(m.num, m)
    }
    return map
  }, [mapped])

  const [hoveredCode, setHoveredCode] = useState<string | null>(null)
  const activePin =
    mapped.find((m) => m.code === hoveredCode) ?? (mapped.length > 0 ? mapped[0] : null)

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
            Top Countries
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organic search clicks &amp; impressions by country
          </p>
        </div>
        {activePin && (
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-900 px-3 py-1 text-xs font-medium text-white shadow-sm dark:border-white/15 dark:bg-white dark:text-slate-900">
            <span>{activePin.flag}</span>
            <span className="font-semibold">{activePin.name}</span>
            <span className="font-semibold text-brand-orange tabular-nums">
              {formatNumber(activePin.clicks)} clicks
            </span>
            <span className="text-[11px] text-slate-300 tabular-nums dark:text-slate-500">
              · {compactNumber(activePin.impressions)} impr
            </span>
          </div>
        )}
      </div>

      {/* Real Natural Earth Interactive Vector World Map */}
      <div className="relative mt-4 aspect-[2/1] w-full select-none overflow-hidden rounded-xl border border-slate-100 bg-slate-50/70 dark:border-white/5 dark:bg-[#0D1017]">
        <svg
          viewBox="0 0 800 400"
          className="h-full w-full"
          role="img"
          aria-label="Top countries world map"
        >
          {(worldCountries as Array<{ id: string; name: string; d: string }>).map((geo) => {
            const hit = byNumId.get(geo.id)
            const isActive = hit && activePin?.code === hit.code
            const intensity = hit ? 0.35 + (hit.clicks / maxClicks) * 0.55 : 0
            return (
              <path
                key={geo.id}
                d={geo.d}
                onMouseEnter={() => {
                  if (hit) setHoveredCode(hit.code)
                }}
                onClick={() => {
                  if (hit) setHoveredCode(hit.code)
                }}
                style={
                  hit
                    ? {
                        fill: isActive
                          ? '#f97316'
                          : `rgba(249, 115, 22, ${intensity.toFixed(2)})`,
                      }
                    : undefined
                }
                className={cn(
                  'transition-colors duration-150',
                  hit
                    ? 'cursor-pointer stroke-white dark:stroke-[#13161E]'
                    : 'fill-slate-200/90 stroke-white/80 dark:fill-white/[0.08] dark:stroke-[#0D1017]'
                )}
                strokeWidth={hit ? 0.9 : 0.55}
              />
            )
          })}
        </svg>

        {/* Circular Flag Pins */}
        {mapped.slice(0, 7).map((pin) => {
          const isActive = activePin?.code === pin.code
          return (
            <button
              key={pin.code}
              type="button"
              onMouseEnter={() => setHoveredCode(pin.code)}
              onFocus={() => setHoveredCode(pin.code)}
              onClick={() => setHoveredCode(pin.code)}
              style={{ left: `${pin.leftPct}%`, top: `${pin.topPct}%` }}
              className={cn(
                'group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform duration-150 focus:outline-none',
                isActive ? 'z-20 scale-115' : 'z-10 hover:z-20 hover:scale-110'
              )}
              aria-label={`${pin.name}: ${pin.clicks} clicks`}
            >
              {isActive && (
                <div className="pointer-events-none absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-lg dark:bg-white dark:text-slate-900">
                  <span>{pin.flag}</span>
                  <span className="tabular-nums">{compactNumber(pin.clicks)}</span>
                </div>
              )}
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-white text-xs shadow-md transition-shadow dark:border-slate-900 dark:bg-slate-800',
                  isActive && 'ring-2 ring-brand-orange/80'
                )}
              >
                {pin.flag}
              </span>
            </button>
          )
        })}

        {mapped.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            No country data recorded in this period.
          </div>
        )}
      </div>

      {/* Borderless compact country strip */}
      {mapped.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {mapped.slice(0, 8).map((c) => (
            <button
              key={c.code}
              type="button"
              onMouseEnter={() => setHoveredCode(c.code)}
              onClick={() => setHoveredCode(c.code)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 transition-opacity',
                activePin?.code === c.code
                  ? 'font-semibold text-slate-900 opacity-100 dark:text-white'
                  : 'text-slate-600 opacity-80 hover:opacity-100 dark:text-slate-300'
              )}
            >
              <span>{c.flag}</span>
              <span>{c.name}</span>
              <span className="tabular-nums text-slate-400 dark:text-slate-500">
                {formatNumber(c.clicks)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
