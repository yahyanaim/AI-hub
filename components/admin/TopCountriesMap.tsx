'use client'

import { useMemo, useState } from 'react'
import { cn, formatNumber } from '@/lib/utils'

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
  lat: number
  lng: number
}

const COUNTRY_META: Record<string, CountryMeta> = {
  MAR: { name: 'Morocco', flag: '🇲🇦', lat: 31.8, lng: -7.1 },
  FRA: { name: 'France', flag: '🇫🇷', lat: 46.2, lng: 2.2 },
  USA: { name: 'United States', flag: '🇺🇸', lat: 38.0, lng: -97.0 },
  CAN: { name: 'Canada', flag: '🇨🇦', lat: 56.1, lng: -106.3 },
  GBR: { name: 'United Kingdom', flag: '🇬🇧', lat: 54.5, lng: -2.5 },
  DEU: { name: 'Germany', flag: '🇩🇪', lat: 51.2, lng: 10.4 },
  ESP: { name: 'Spain', flag: '🇪🇸', lat: 40.4, lng: -3.7 },
  ITA: { name: 'Italy', flag: '🇮🇹', lat: 41.9, lng: 12.6 },
  NLD: { name: 'Netherlands', flag: '🇳🇱', lat: 52.1, lng: 5.3 },
  BEL: { name: 'Belgium', flag: '🇧🇪', lat: 50.5, lng: 4.5 },
  CHE: { name: 'Switzerland', flag: '🇨🇭', lat: 46.8, lng: 8.2 },
  PRT: { name: 'Portugal', flag: '🇵🇹', lat: 39.4, lng: -8.2 },
  POL: { name: 'Poland', flag: '🇵🇱', lat: 51.9, lng: 19.1 },
  SWE: { name: 'Sweden', flag: '🇸🇪', lat: 60.1, lng: 18.6 },
  NOR: { name: 'Norway', flag: '🇳🇴', lat: 60.5, lng: 8.5 },
  DZA: { name: 'Algeria', flag: '🇩🇿', lat: 28.0, lng: 1.7 },
  TUN: { name: 'Tunisia', flag: '🇹🇳', lat: 33.9, lng: 9.5 },
  EGY: { name: 'Egypt', flag: '🇪🇬', lat: 26.8, lng: 30.8 },
  SAU: { name: 'Saudi Arabia', flag: '🇸🇦', lat: 23.9, lng: 45.1 },
  ARE: { name: 'UAE', flag: '🇦🇪', lat: 23.4, lng: 53.8 },
  QAT: { name: 'Qatar', flag: '🇶🇦', lat: 25.3, lng: 51.2 },
  TUR: { name: 'Turkey', flag: '🇹🇷', lat: 39.0, lng: 35.2 },
  IND: { name: 'India', flag: '🇮🇳', lat: 20.6, lng: 79.0 },
  PAK: { name: 'Pakistan', flag: '🇵🇰', lat: 30.4, lng: 69.3 },
  IDN: { name: 'Indonesia', flag: '🇮🇩', lat: -0.8, lng: 113.9 },
  PHL: { name: 'Philippines', flag: '🇵🇭', lat: 12.9, lng: 121.8 },
  VNM: { name: 'Vietnam', flag: '🇻🇳', lat: 14.1, lng: 108.3 },
  JPN: { name: 'Japan', flag: '🇯🇵', lat: 36.2, lng: 138.3 },
  KOR: { name: 'South Korea', flag: '🇰🇷', lat: 35.9, lng: 127.8 },
  CHN: { name: 'China', flag: '🇨🇳', lat: 35.9, lng: 104.2 },
  AUS: { name: 'Australia', flag: '🇦🇺', lat: -25.3, lng: 133.8 },
  BRA: { name: 'Brazil', flag: '🇧🇷', lat: -14.2, lng: -51.9 },
  MEX: { name: 'Mexico', flag: '🇲🇽', lat: 23.6, lng: -102.6 },
  ARG: { name: 'Argentina', flag: '🇦🇷', lat: -38.4, lng: -63.6 },
  COL: { name: 'Colombia', flag: '🇨🇴', lat: 4.6, lng: -74.3 },
  NGA: { name: 'Nigeria', flag: '🇳🇬', lat: 9.1, lng: 8.7 },
  ZAF: { name: 'South Africa', flag: '🇿🇦', lat: -30.6, lng: 22.9 },
  SEN: { name: 'Senegal', flag: '🇸🇳', lat: 14.5, lng: -14.5 },
  CIV: { name: "Côte d'Ivoire", flag: '🇨🇮', lat: 7.5, lng: -5.5 },
  UKR: { name: 'Ukraine', flag: '🇺🇦', lat: 48.4, lng: 31.2 },
  RUS: { name: 'Russia', flag: '🇷🇺', lat: 61.5, lng: 105.3 },
}

function projectToPercent(lat: number, lng: number): { leftPct: number; topPct: number } {
  const leftPct = Math.min(94, Math.max(6, ((lng + 180) / 360) * 100))
  const topPct = Math.min(88, Math.max(12, ((90 - lat) / 180) * 100))
  return { leftPct, topPct }
}

function compactClicks(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

// Simplified world continent polygons in 800x400 equirectangular space
const WORLD_CONTINENTS = [
  // North America + Central America
  'M 45,55 L 115,35 L 220,40 L 255,75 L 235,105 L 195,120 L 170,155 L 185,180 L 160,185 L 130,155 L 95,125 L 70,85 Z',
  // Greenland
  'M 250,22 L 310,18 L 325,45 L 285,68 L 255,52 Z',
  // South America
  'M 195,205 L 245,205 L 285,245 L 265,305 L 230,365 L 210,360 L 200,295 L 185,240 Z',
  // Europe
  'M 365,65 L 445,55 L 470,85 L 455,112 L 415,118 L 375,110 L 365,85 Z',
  // UK & Ireland
  'M 355,72 L 366,70 L 368,86 L 355,88 Z',
  // Africa
  'M 365,130 L 440,128 L 485,165 L 495,205 L 465,275 L 430,305 L 405,275 L 395,225 L 355,185 L 350,155 Z',
  // Asia
  'M 465,55 L 595,45 L 705,60 L 735,95 L 690,135 L 665,175 L 625,195 L 585,195 L 555,175 L 515,170 L 480,145 L 465,105 Z',
  // Japan
  'M 702,95 L 716,92 L 714,118 L 698,120 Z',
  // Southeast Asia Islands
  'M 625,212 L 665,215 L 680,235 L 635,235 Z',
  // Australia
  'M 645,260 L 720,255 L 745,295 L 720,332 L 660,325 L 635,290 Z',
  // New Zealand
  'M 762,328 L 774,322 L 772,345 L 758,348 Z',
]

export function TopCountriesMap({ countries }: { countries: CountryMapItem[] }) {
  const mapped = useMemo(() => {
    return countries
      .map((c) => {
        const code = c.country.toUpperCase()
        const meta = COUNTRY_META[code]
        if (!meta) return null
        const pos = projectToPercent(meta.lat, meta.lng)
        return {
          ...c,
          code,
          name: meta.name,
          flag: meta.flag,
          ...pos,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 10)
  }, [countries])

  const [hoveredCode, setHoveredCode] = useState<string | null>(null)
  const activePin =
    mapped.find((m) => m.code === hoveredCode) ?? (mapped.length > 0 ? mapped[0] : null)

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
            Top Countries
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organic search clicks by country
          </p>
        </div>
        {activePin && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white shadow-sm dark:bg-white dark:text-slate-900">
            <span>{activePin.flag}</span>
            <span>{activePin.name}</span>
            <span className="text-brand-orange tabular-nums">
              {formatNumber(activePin.clicks)}
            </span>
          </div>
        )}
      </div>

      {/* Dotted World Map with Circular Flag Pins */}
      <div className="relative mt-4 aspect-[2/1] w-full select-none overflow-hidden rounded-xl bg-slate-50/60 dark:bg-white/[0.02]">
        <svg
          viewBox="0 0 800 400"
          className="h-full w-full"
          role="img"
          aria-label="Top countries world map"
        >
          <defs>
            <pattern
              id="gsc-world-dots"
              width="9"
              height="9"
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx="3.5"
                cy="3.5"
                r="2.1"
                className="fill-slate-300/85 dark:fill-white/15"
              />
            </pattern>
          </defs>
          {WORLD_CONTINENTS.map((d, idx) => (
            <path key={idx} d={d} fill="url(#gsc-world-dots)" />
          ))}
        </svg>

        {mapped.map((pin) => {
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
                isActive ? 'z-20 scale-110' : 'z-10 hover:z-20 hover:scale-110'
              )}
              aria-label={`${pin.name}: ${pin.clicks} clicks`}
            >
              {isActive && (
                <div className="pointer-events-none absolute -top-9 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg dark:bg-white dark:text-slate-900">
                  <span>{pin.flag}</span>
                  <span className="tabular-nums">{compactClicks(pin.clicks)}</span>
                </div>
              )}
              <span
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-white text-sm shadow-md transition-shadow dark:border-slate-900 dark:bg-slate-800',
                  isActive && 'ring-2 ring-brand-orange/70'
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
          {mapped.slice(0, 6).map((c) => (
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
