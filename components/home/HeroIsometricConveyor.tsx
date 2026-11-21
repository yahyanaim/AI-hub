'use client'

import { useState } from 'react'

/**
 * Isometric 3D animated conveyor-belt hero illustration.
 * - Pure SVG + compositor-only CSS transforms (`translate3d` / `opacity`)
 * - Opts in to motion under `@media (prefers-reduced-motion: no-preference)`
 * - Provides a WCAG 2.2.2 Pause / Play toggle button
 * - Decorative SVG hidden from assistive technologies (`aria-hidden="true"`)
 */

// 6 evenly spaced static positions along the S-curve (used as static rest
// positions when prefers-reduced-motion is enabled).
const CRATE_SLOTS = [
  { id: 'ai', label: 'AI', accent: '#FF6B00', delay: '0s', staticX: 162, staticY: 201 },
  { id: 'dev', label: '</>', accent: '#F59E0B', delay: '-2.6s', staticX: 234, staticY: 243 },
  { id: 'ux', label: 'UI', accent: '#FF6B00', delay: '-5.2s', staticX: 336, staticY: 258 },
  { id: 'mcp', label: 'MCP', accent: '#FB923C', delay: '-7.8s', staticX: 418, staticY: 214 },
  { id: 'edu', label: 'EDU', accent: '#F59E0B', delay: '-10.4s', staticX: 492, staticY: 242 },
  { id: 'pro', label: 'PRO', accent: '#FF6B00', delay: '-13s', staticX: 468, staticY: 318 },
] as const

// Support leg anchor positions under the elevated conveyor rail
const SUPPORT_LEGS: Array<{ x: number; yTop: number; yBottom: number }> = [
  { x: 152, yTop: 224, yBottom: 266 },
  { x: 196, yTop: 250, yBottom: 292 },
  { x: 240, yTop: 274, yBottom: 316 },
  { x: 300, yTop: 292, yBottom: 334 },
  { x: 356, yTop: 278, yBottom: 320 },
  { x: 408, yTop: 250, yBottom: 292 },
  { x: 468, yTop: 268, yBottom: 306 },
  { x: 504, yTop: 278, yBottom: 318 },
  { x: 440, yTop: 334, yBottom: 372 },
  { x: 486, yTop: 360, yBottom: 396 },
]

// Isometric crate component centered at (0, 0) so translate3d places it right on the belt
function IsoCrate({ accent = '#FF6B00', badge }: { accent?: string; badge?: string }) {
  return (
    <g>
      {/* Contact shadow on belt */}
      <polygon points="0,12 24,0 0,-12 -24,0" fill="#0F172A" opacity="0.22" transform="translate(0, 7)" />
      {/* Left face (warm medium kraft) */}
      <polygon
        points="-22,-6 0,6 0,24 -22,12"
        fill="url(#crateLeft)"
        stroke="#85582C"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Right face (shaded kraft) */}
      <polygon
        points="0,6 22,-6 22,12 0,24"
        fill="url(#crateRight)"
        stroke="#6B4420"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Top face (sunlit warm kraft) */}
      <polygon
        points="0,-18 22,-6 0,6 -22,-6"
        fill="url(#crateTop)"
        stroke="#9A6836"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Packing tape / brand accent strip across top */}
      <polygon points="-10,-12.5 12,-0.5 7,2.3 -15,-9.7" fill={accent} opacity="0.85" />
      {/* Mini shipping label on left face */}
      <polygon points="-16,2 -7,7 -7,13 -16,8" fill="#FFF7ED" opacity="0.88" />
      <line x1="-14.5" y1="5" x2="-9" y2="8" stroke="#9A6836" strokeWidth="1" strokeLinecap="round" />
      <line x1="-14.5" y1="7.5" x2="-10.5" y2="9.7" stroke="#9A6836" strokeWidth="1" strokeLinecap="round" />
      {/* Subtle top badge dot */}
      {badge && (
        <circle cx="8" cy="-8" r="2.2" fill="#FFF7ED" opacity="0.9" />
      )}
    </g>
  )
}

export function HeroIsometricConveyor() {
  const [paused, setPaused] = useState(false)

  // Centerline of the S-curved conveyor belt
  const beltPath =
    'M 124 180 L 268 263 C 304 284 342 276 376 250 L 424 218 C 462 194 508 216 502 250 C 498 272 470 284 446 298 C 432 306 438 318 456 328 L 532 372'

  return (
    <div
      className="hero-iso-stage relative mx-auto w-full max-w-[620px] select-none"
      data-paused={paused ? 'true' : 'false'}
    >
      {/* Warm ambient radial glow behind the conveyor (mirrors reference warmth) */}
      <div
        className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle_at_55%_48%,rgba(255,107,0,0.16),rgba(251,146,60,0.06)_45%,transparent_72%)] dark:bg-[radial-gradient(circle_at_55%_48%,rgba(255,107,0,0.22),rgba(251,146,60,0.07)_45%,transparent_72%)]"
        aria-hidden="true"
      />

      <svg
        viewBox="0 0 640 460"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-auto w-full drop-shadow-[0_18px_36px_rgba(15,23,42,0.10)] dark:drop-shadow-[0_22px_42px_rgba(0,0,0,0.45)]"
        aria-hidden="true"
      >
        <defs>
          {/* Machine dark slate gradients */}
          <linearGradient id="machineTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5B6778" />
            <stop offset="100%" stopColor="#434E5E" />
          </linearGradient>
          <linearGradient id="machineLeft" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#424D5C" />
            <stop offset="100%" stopColor="#2B3340" />
          </linearGradient>
          <linearGradient id="machineRight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#323B48" />
            <stop offset="100%" stopColor="#1E2530" />
          </linearGradient>

          {/* Kraft / amber crate gradients */}
          <linearGradient id="crateTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F6D7A7" />
            <stop offset="100%" stopColor="#E4B574" />
          </linearGradient>
          <linearGradient id="crateLeft" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D9A35F" />
            <stop offset="100%" stopColor="#BC8341" />
          </linearGradient>
          <linearGradient id="crateRight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#BD8644" />
            <stop offset="100%" stopColor="#9A672D" />
          </linearGradient>

          {/* Beacon glow */}
          <radialGradient id="beaconGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#FF6B00" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#FF6B00" stopOpacity="0" />
          </radialGradient>

          {/* Screen glow */}
          <linearGradient id="consoleScreen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>

          {/* Floor shadow blur */}
          <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        {/* 1. GROUND SHADOWS */}
        <g opacity="0.20" filter="url(#softShadow)">
          <ellipse cx="102" cy="222" rx="52" ry="24" fill="#0F172A" />
          <path
            d={beltPath}
            stroke="#0F172A"
            strokeWidth="36"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0, 44)"
            opacity="0.55"
          />
          <ellipse cx="236" cy="336" rx="28" ry="14" fill="#0F172A" />
          <ellipse cx="556" cy="404" rx="64" ry="26" fill="#0F172A" />
        </g>

        {/* 2. CONVEYOR SUPPORT LEGS */}
        <g>
          {SUPPORT_LEGS.map((leg, i) => (
            <g key={i}>
              <ellipse cx={leg.x} cy={leg.yBottom + 2} rx="7" ry="3.5" fill="#1E2530" opacity="0.7" />
              <line
                x1={leg.x}
                y1={leg.yTop}
                x2={leg.x}
                y2={leg.yBottom}
                stroke="#2C3543"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <line
                x1={leg.x - 1.2}
                y1={leg.yTop}
                x2={leg.x - 1.2}
                y2={leg.yBottom - 1}
                stroke="#4B5668"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </g>
          ))}
        </g>

        {/* 3. CONVEYOR S-CURVE RAIL + ROLLER BED */}
        <g>
          {/* Deep 3D rail extrusion underside */}
          <path
            d={beltPath}
            stroke="#222936"
            strokeWidth="46"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0, 12)"
          />
          {/* Outer metallic rail frame */}
          <path
            d={beltPath}
            stroke="#3B4657"
            strokeWidth="44"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Inner light-gray roller channel */}
          <path
            d={beltPath}
            stroke="#CBD5E1"
            strokeWidth="32"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Animated roller slats (dash pattern glides forward smoothly) */}
          <path
            d={beltPath}
            stroke="#64748B"
            strokeWidth="28"
            strokeDasharray="3.5 7.5"
            strokeLinecap="butt"
            strokeLinejoin="round"
            className="hero-roller-track"
          />
          {/* Subtle top specular highlight along rail edge */}
          <path
            d={beltPath}
            stroke="#F8FAFC"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.45"
            transform="translate(0, -14)"
          />
          {/* Metallic rail rivets along underside */}
          <path
            d={beltPath}
            stroke="#94A3B8"
            strokeWidth="2.5"
            strokeDasharray="1.5 14"
            strokeLinecap="round"
            strokeLinejoin="round"
            transform="translate(0, 17)"
            opacity="0.7"
          />
        </g>

        {/* 4. LEFT INPUT SCANNER HUB (Isometric 3D cabinet) */}
        <g>
          {/* Left face */}
          <polygon
            points="52,118 98,144 98,224 52,198"
            fill="url(#machineLeft)"
            stroke="#232B36"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {/* Right face (with tunnel opening) */}
          <polygon
            points="98,144 150,114 150,194 98,224"
            fill="url(#machineRight)"
            stroke="#1B222C"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {/* Top face */}
          <polygon
            points="104,88 150,114 98,144 52,118"
            fill="url(#machineTop)"
            stroke="#64748B"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          {/* Ventilation louvers on left face */}
          <g stroke="#1E2530" strokeWidth="2.2" strokeLinecap="round" opacity="0.75">
            <line x1="62" y1="176" x2="86" y2="189" />
            <line x1="62" y1="184" x2="86" y2="197" />
            <line x1="62" y1="192" x2="86" y2="205" />
          </g>
          {/* Tunnel dark opening on right face */}
          <polygon points="108,158 142,139 142,192 108,211" fill="#0B111A" />
          {/* Soft orange scan beam inside tunnel */}
          <polygon
            points="110,160 140,143 140,151 110,168"
            fill="#FF6B00"
            className="hero-scan-beam"
          />
          {/* Status LEDs above tunnel */}
          <circle cx="116" cy="147" r="2.6" fill="#22C55E" />
          <circle cx="126" cy="141.5" r="2.6" fill="#F59E0B" />
          <circle cx="136" cy="136" r="2.6" fill="#EF4444" />

          {/* Top rotating/pulsing orange-red beacon */}
          <circle cx="101" cy="108" r="22" fill="url(#beaconGlow)" className="hero-beacon-pulse" />
          <ellipse cx="101" cy="112" rx="7.5" ry="4.2" fill="#1E2530" />
          <path d="M95.5,111 L95.5,103 C95.5,99.5 106.5,99.5 106.5,103 L106.5,111 Z" fill="#FF5A1F" />
          <ellipse cx="101" cy="102.5" rx="5.5" ry="2.8" fill="#FF9248" />
        </g>

        {/* 5. ANIMATED ISOMETRIC CRATES GLIDING ALONG THE S-CURVE */}
        <g>
          {CRATE_SLOTS.map((crate) => (
            <g
              key={crate.id}
              className="hero-crate-runner"
              style={
                {
                  '--crate-delay': crate.delay,
                  '--static-x': `${crate.staticX}px`,
                  '--static-y': `${crate.staticY}px`,
                } as React.CSSProperties
              }
            >
              <IsoCrate accent={crate.accent} badge={crate.label} />
            </g>
          ))}
        </g>

        {/* 6. FOREGROUND CONTROL CONSOLE (mounted beside the first bend) */}
        <g>
          {/* Pedestal left */}
          <polygon points="212,268 242,285 242,334 212,317" fill="url(#machineLeft)" stroke="#1E2530" strokeWidth="0.9" />
          {/* Pedestal right */}
          <polygon points="242,285 262,273 262,322 242,334" fill="url(#machineRight)" stroke="#181F28" strokeWidth="0.9" />
          {/* Slanted control top */}
          <polygon points="222,254 262,273 242,285 212,268" fill="url(#machineTop)" stroke="#64748B" strokeWidth="0.8" />
          {/* Glowing green telemetry screen */}
          <polygon points="224,259 246,270 236,276 218,266" fill="url(#consoleScreen)" />
          {/* Tiny buttons next to screen */}
          <circle cx="248" cy="274" r="1.8" fill="#FF6B00" />
          <circle cx="253" cy="271.5" r="1.8" fill="#F8FAFC" />
          <circle cx="243" cy="277" r="1.8" fill="#38BDF8" />
        </g>

        {/* 7. RIGHT OUTPUT DISPATCH CHUTE + STACKED CURATED CRATES */}
        <g>
          {/* Output chute hood left */}
          <polygon points="502,340 546,365 546,412 502,387" fill="url(#machineLeft)" stroke="#1E2530" strokeWidth="1" />
          {/* Output chute hood right */}
          <polygon points="546,365 588,341 588,388 546,412" fill="url(#machineRight)" stroke="#151B24" strokeWidth="1" />
          {/* Output chute top */}
          <polygon points="544,316 588,341 546,365 502,340" fill="url(#machineTop)" stroke="#64748B" strokeWidth="0.9" />
          {/* Dark chute interior */}
          <polygon points="550,367 584,348 584,385 550,404" fill="#0B111A" />
          {/* Green ready indicator LED */}
          <circle cx="512" cy="364" r="2.6" fill="#22C55E" />

          {/* Stacked curated crates delivered at the exit */}
          <g transform="translate(566, 378)">
            <IsoCrate accent="#FF6B00" />
          </g>
          <g transform="translate(598, 396) scale(0.82)">
            <IsoCrate accent="#F59E0B" />
          </g>
          <g transform="translate(576, 404) scale(0.96)">
            <IsoCrate accent="#FF6B00" />
          </g>
          <g transform="translate(566, 353) scale(0.92)">
            <IsoCrate accent="#FB923C" badge="NEW" />
          </g>
        </g>
      </svg>

      {/* WCAG 2.2.2 Pause / Play control for persistent auto-running animation.
          No aria-pressed since the accessible label toggles cleanly between Pause and Play. */}
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Play hero animation' : 'Pause hero animation'}
        className="absolute bottom-2 right-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/80 bg-card/85 text-muted-foreground backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
      >
        {paused ? (
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
            <path d="M4.5 3.25v9.5L12.5 8 4.5 3.25z" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current" aria-hidden="true">
            <rect x="4" y="3.25" width="2.75" height="9.5" rx="0.75" />
            <rect x="9.25" y="3.25" width="2.75" height="9.5" rx="0.75" />
          </svg>
        )}
      </button>
    </div>
  )
}
