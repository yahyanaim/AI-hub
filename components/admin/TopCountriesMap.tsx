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

type WorldGeoEntry = {
  id: string
  name: string
  d: string
}

// ISO 3166-1 alpha-3 -> [alpha-2, ISO numeric id matching world-map-paths.json]
const ISO3_TO_INFO: Record<string, { a2: string; num: string; name?: string; x?: number; y?: number }> = {
  AFG: { a2: 'AF', num: '004' },
  ALB: { a2: 'AL', num: '008' },
  DZA: { a2: 'DZ', num: '012' },
  AGO: { a2: 'AO', num: '024' },
  ARG: { a2: 'AR', num: '032' },
  ARM: { a2: 'AM', num: '051' },
  AUS: { a2: 'AU', num: '036' },
  AUT: { a2: 'AT', num: '040' },
  AZE: { a2: 'AZ', num: '031' },
  BHS: { a2: 'BS', num: '044' },
  BHR: { a2: 'BH', num: '048', name: 'Bahrain', x: 62.6, y: 35.0 },
  BGD: { a2: 'BD', num: '050' },
  BLR: { a2: 'BY', num: '112' },
  BEL: { a2: 'BE', num: '056' },
  BLZ: { a2: 'BZ', num: '084' },
  BEN: { a2: 'BJ', num: '204' },
  BTN: { a2: 'BT', num: '064' },
  BOL: { a2: 'BO', num: '068' },
  BIH: { a2: 'BA', num: '070' },
  BWA: { a2: 'BW', num: '072' },
  BRA: { a2: 'BR', num: '076' },
  BRN: { a2: 'BN', num: '096' },
  BGR: { a2: 'BG', num: '100' },
  BFA: { a2: 'BF', num: '854' },
  BDI: { a2: 'BI', num: '108' },
  KHM: { a2: 'KH', num: '116' },
  CMR: { a2: 'CM', num: '120' },
  CAN: { a2: 'CA', num: '124' },
  CAF: { a2: 'CF', num: '140' },
  TCD: { a2: 'TD', num: '148' },
  CHL: { a2: 'CL', num: '152' },
  CHN: { a2: 'CN', num: '156' },
  COL: { a2: 'CO', num: '170' },
  COG: { a2: 'CG', num: '178' },
  COD: { a2: 'CD', num: '180' },
  CRI: { a2: 'CR', num: '188' },
  CIV: { a2: 'CI', num: '384', name: "Côte d'Ivoire" },
  HRV: { a2: 'HR', num: '191' },
  CUB: { a2: 'CU', num: '192' },
  CYP: { a2: 'CY', num: '196' },
  CZE: { a2: 'CZ', num: '203', name: 'Czechia' },
  DNK: { a2: 'DK', num: '208' },
  DJI: { a2: 'DJ', num: '262' },
  DOM: { a2: 'DO', num: '214' },
  ECU: { a2: 'EC', num: '218' },
  EGY: { a2: 'EG', num: '818' },
  SLV: { a2: 'SV', num: '222' },
  GNQ: { a2: 'GQ', num: '226' },
  ERI: { a2: 'ER', num: '232' },
  EST: { a2: 'EE', num: '233' },
  SWZ: { a2: 'SZ', num: '748' },
  ETH: { a2: 'ET', num: '231' },
  FLK: { a2: 'FK', num: '238' },
  FJI: { a2: 'FJ', num: '242' },
  FIN: { a2: 'FI', num: '246' },
  FRA: { a2: 'FR', num: '250' },
  ATF: { a2: 'TF', num: '260' },
  GAB: { a2: 'GA', num: '266' },
  GMB: { a2: 'GM', num: '270' },
  GEO: { a2: 'GE', num: '268' },
  DEU: { a2: 'DE', num: '276' },
  GHA: { a2: 'GH', num: '288' },
  GRC: { a2: 'GR', num: '300' },
  GRL: { a2: 'GL', num: '304' },
  GTM: { a2: 'GT', num: '320' },
  GIN: { a2: 'GN', num: '324' },
  GNB: { a2: 'GW', num: '624' },
  GUY: { a2: 'GY', num: '328' },
  HTI: { a2: 'HT', num: '332' },
  HND: { a2: 'HN', num: '340' },
  HKG: { a2: 'HK', num: '344', name: 'Hong Kong', x: 78.2, y: 36.2 },
  HUN: { a2: 'HU', num: '348' },
  ISL: { a2: 'IS', num: '352' },
  IND: { a2: 'IN', num: '356' },
  IDN: { a2: 'ID', num: '360' },
  IRN: { a2: 'IR', num: '364' },
  IRQ: { a2: 'IQ', num: '368' },
  IRL: { a2: 'IE', num: '372' },
  ISR: { a2: 'IL', num: '376' },
  ITA: { a2: 'IT', num: '380' },
  JAM: { a2: 'JM', num: '388' },
  JPN: { a2: 'JP', num: '392' },
  JOR: { a2: 'JO', num: '400' },
  KAZ: { a2: 'KZ', num: '398' },
  KEN: { a2: 'KE', num: '404' },
  PRK: { a2: 'KP', num: '408' },
  KOR: { a2: 'KR', num: '410', name: 'South Korea' },
  KWT: { a2: 'KW', num: '414' },
  KGZ: { a2: 'KG', num: '417' },
  LAO: { a2: 'LA', num: '418' },
  LVA: { a2: 'LV', num: '428' },
  LBN: { a2: 'LB', num: '422' },
  LSO: { a2: 'LS', num: '426' },
  LBR: { a2: 'LR', num: '430' },
  LBY: { a2: 'LY', num: '434' },
  LTU: { a2: 'LT', num: '440' },
  LUX: { a2: 'LU', num: '442' },
  MAC: { a2: 'MO', num: '446', name: 'Macau', x: 77.7, y: 36.4 },
  MKD: { a2: 'MK', num: '807', name: 'North Macedonia' },
  MDG: { a2: 'MG', num: '450' },
  MWI: { a2: 'MW', num: '454' },
  MYS: { a2: 'MY', num: '458' },
  MLI: { a2: 'ML', num: '466' },
  MLT: { a2: 'MT', num: '470', name: 'Malta', x: 53.0, y: 28.8 },
  MRT: { a2: 'MR', num: '478' },
  MUS: { a2: 'MU', num: '480', name: 'Mauritius', x: 64.2, y: 60.8 },
  MEX: { a2: 'MX', num: '484' },
  MDA: { a2: 'MD', num: '498' },
  MNG: { a2: 'MN', num: '496' },
  MNE: { a2: 'ME', num: '499' },
  MAR: { a2: 'MA', num: '504', name: 'Morocco' },
  MOZ: { a2: 'MZ', num: '508' },
  MMR: { a2: 'MM', num: '104' },
  NAM: { a2: 'NA', num: '516' },
  NPL: { a2: 'NP', num: '524' },
  NLD: { a2: 'NL', num: '528' },
  NCL: { a2: 'NC', num: '540' },
  NZL: { a2: 'NZ', num: '554' },
  NIC: { a2: 'NI', num: '558' },
  NER: { a2: 'NE', num: '562' },
  NGA: { a2: 'NG', num: '566' },
  NOR: { a2: 'NO', num: '578' },
  OMN: { a2: 'OM', num: '512' },
  PAK: { a2: 'PK', num: '586' },
  PSE: { a2: 'PS', num: '275' },
  PAN: { a2: 'PA', num: '591' },
  PNG: { a2: 'PG', num: '598' },
  PRY: { a2: 'PY', num: '600' },
  PER: { a2: 'PE', num: '604' },
  PHL: { a2: 'PH', num: '608' },
  POL: { a2: 'PL', num: '616' },
  PRT: { a2: 'PT', num: '620' },
  PRI: { a2: 'PR', num: '630' },
  QAT: { a2: 'QA', num: '634' },
  ROU: { a2: 'RO', num: '642' },
  RUS: { a2: 'RU', num: '643' },
  RWA: { a2: 'RW', num: '646' },
  SAU: { a2: 'SA', num: '682' },
  SEN: { a2: 'SN', num: '686' },
  SRB: { a2: 'RS', num: '688' },
  SLE: { a2: 'SL', num: '694' },
  SGP: { a2: 'SG', num: '702', name: 'Singapore', x: 76.6, y: 48.0 },
  SVK: { a2: 'SK', num: '703' },
  SVN: { a2: 'SI', num: '705' },
  SLB: { a2: 'SB', num: '090' },
  SOM: { a2: 'SO', num: '706' },
  ZAF: { a2: 'ZA', num: '710' },
  SSD: { a2: 'SS', num: '728' },
  ESP: { a2: 'ES', num: '724' },
  LKA: { a2: 'LK', num: '144' },
  SDN: { a2: 'SD', num: '729' },
  SUR: { a2: 'SR', num: '740' },
  SWE: { a2: 'SE', num: '752' },
  CHE: { a2: 'CH', num: '756' },
  SYR: { a2: 'SY', num: '760' },
  TWN: { a2: 'TW', num: '158' },
  TJK: { a2: 'TJ', num: '762' },
  TZA: { a2: 'TZ', num: '834' },
  THA: { a2: 'TH', num: '764' },
  TLS: { a2: 'TL', num: '626' },
  TGO: { a2: 'TG', num: '768' },
  TTO: { a2: 'TT', num: '780' },
  TUN: { a2: 'TN', num: '788' },
  TUR: { a2: 'TR', num: '792' },
  TKM: { a2: 'TM', num: '795' },
  UGA: { a2: 'UG', num: '800' },
  UKR: { a2: 'UA', num: '804' },
  ARE: { a2: 'AE', num: '784', name: 'UAE' },
  GBR: { a2: 'GB', num: '826', name: 'United Kingdom' },
  USA: { a2: 'US', num: '840', name: 'United States' },
  URY: { a2: 'UY', num: '858' },
  UZB: { a2: 'UZ', num: '860' },
  VUT: { a2: 'VU', num: '548' },
  VEN: { a2: 'VE', num: '862' },
  VNM: { a2: 'VN', num: '704' },
  ESH: { a2: 'EH', num: '732' },
  YEM: { a2: 'YE', num: '887' },
  ZMB: { a2: 'ZM', num: '894' },
  ZWE: { a2: 'ZW', num: '716' },
  XKO: { a2: 'XK', num: 'xk', name: 'Kosovo', x: 54.4, y: 24.4 },
}

function alpha2ToFlag(a2: string): string {
  if (!/^[A-Z]{2}$/.test(a2)) return '🌐'
  return String.fromCodePoint(
    0x1f1e6 + a2.charCodeAt(0) - 65,
    0x1f1e6 + a2.charCodeAt(1) - 65
  )
}

function largestPolygonCenterPct(d: string): { x: number; y: number } {
  const parts = d.split(/M/i).filter(Boolean)
  let bestArea = -1
  let best = { x: 50, y: 50 }
  for (const part of parts) {
    const nums = Array.from(part.matchAll(/[-+]?\d*\.?\d+/g), (m) => Number(m[0]))
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const px = nums[i]!
      const py = nums[i + 1]!
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (py < minY) minY = py
      if (py > maxY) maxY = py
    }
    if (minX <= maxX && minY <= maxY) {
      const area = (maxX - minX) * (maxY - minY)
      if (area > bestArea) {
        bestArea = area
        best = {
          x: Number((((minX + maxX) / 2 / 800) * 100).toFixed(2)),
          y: Number((((minY + maxY) / 2 / 400) * 100).toFixed(2)),
        }
      }
    }
  }
  return best
}

const GEO_BY_NUM = (() => {
  const map = new Map<string, { name: string; x: number; y: number }>()
  for (const g of worldCountries as WorldGeoEntry[]) {
    if (!g.id || g.id === 'undefined') continue
    const c = largestPolygonCenterPct(g.d)
    map.set(g.id, { name: g.name, x: c.x, y: c.y })
  }
  return map
})()

function compactNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export function TopCountriesMap({ countries }: { countries: CountryMapItem[] }) {
  const mapped = useMemo(() => {
    const regionNames =
      typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
        ? new Intl.DisplayNames(['en'], { type: 'region' })
        : null

    return countries.map((c) => {
      const code = c.country.trim().toUpperCase()
      const info = ISO3_TO_INFO[code]
      const geo = info ? GEO_BY_NUM.get(info.num) : undefined
      const fallbackName =
        info?.name ||
        geo?.name ||
        (info?.a2 && regionNames ? regionNames.of(info.a2) : undefined) ||
        (code === 'ZZZ' ? 'Unknown Region' : code)
      const leftPct = info?.x ?? geo?.x ?? null
      const topPct = info?.y ?? geo?.y ?? null
      return {
        ...c,
        code,
        name: fallbackName,
        flag: info ? alpha2ToFlag(info.a2) : '🌐',
        num: info?.num ?? null,
        leftPct,
        topPct,
      }
    })
  }, [countries])

  const totalClicks = useMemo(
    () => mapped.reduce((sum, m) => sum + m.clicks, 0),
    [mapped]
  )
  const maxMetric = useMemo(() => {
    if (totalClicks > 0) return Math.max(1, ...mapped.map((m) => m.clicks))
    return Math.max(1, ...mapped.map((m) => m.impressions))
  }, [mapped, totalClicks])

  const byNumId = useMemo(() => {
    const map = new Map<string, (typeof mapped)[number]>()
    for (const m of mapped) {
      if (m.num) map.set(m.num, m)
    }
    return map
  }, [mapped])

  const [hoveredCode, setHoveredCode] = useState<string | null>(null)
  const activePin =
    mapped.find((m) => m.code === hoveredCode) ?? (mapped.length > 0 ? mapped[0] : null)
  const pins = useMemo(
    () => mapped.filter((m) => m.leftPct !== null && m.topPct !== null).slice(0, 12),
    [mapped]
  )

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
            Top Countries
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organic search clicks &amp; impressions by country ({mapped.length} regions)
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
              {activePin.position > 0 ? ` · #${activePin.position.toFixed(1)}` : ''}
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
          {(worldCountries as WorldGeoEntry[]).map((geo, idx) => {
            const hit = geo.id && geo.id !== 'undefined' ? byNumId.get(geo.id) : undefined
            const isActive = hit && activePin?.code === hit.code
            const val = hit ? (totalClicks > 0 ? hit.clicks : hit.impressions) : 0
            const intensity = hit ? 0.35 + (val / maxMetric) * 0.55 : 0
            return (
              <path
                key={`${geo.id}-${idx}`}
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
        {pins.map((pin) => {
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
              aria-label={`${pin.name}: ${pin.clicks} clicks, ${pin.impressions} impressions`}
            >
              {isActive && (
                <div className="pointer-events-none absolute -top-8 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-lg dark:bg-white dark:text-slate-900">
                  <span>{pin.flag}</span>
                  <span className="tabular-nums">
                    {totalClicks > 0 ? compactNumber(pin.clicks) : `${compactNumber(pin.impressions)} imp`}
                  </span>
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

      {/* Country strip showing clicks & impressions for all returned countries */}
      {mapped.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {mapped.map((c) => (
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
                {formatNumber(c.clicks)} · {compactNumber(c.impressions)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
