'use client'

import { useState, useRef, useCallback } from 'react'
import Image from 'next/image'
import Link from 'next/link'

interface HeroIsometricHubProps {
  toolCount: number
  devCount: number
  editCount: number
  courseCount: number
  offerCount: number
}

interface SatelliteNode {
  id: string
  label: string
  meta: string
  href: string
  icon: string
  /** Edge-anchored horizontal side + inset so cards never clip at any viewport width */
  side: 'left' | 'right'
  insetXPct: number
  yPct: number
  /** Exact SVG isometric circuit path connecting this node to the center hub (310, 210) */
  trace: string
  floatDelay: string
  pulseDelay: string
}

function OverflowIso({
  name,
  size,
  priority = false,
  className = '',
}: {
  name: string
  size: number
  priority?: boolean
  className?: string
}) {
  return (
    <>
      <Image
        src={`/illustrations/overflow/${name}-light.svg`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        priority={priority}
        draggable={false}
        className={`block dark:hidden select-none object-contain ${className}`}
      />
      <Image
        src={`/illustrations/overflow/${name}-dark.svg`}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        priority={priority}
        draggable={false}
        className={`hidden dark:block select-none object-contain ${className}`}
      />
    </>
  )
}

export function HeroIsometricHub({
  toolCount,
  devCount,
  editCount,
  courseCount,
  offerCount,
}: HeroIsometricHubProps) {
  const [paused, setPaused] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const nodes: SatelliteNode[] = [
    {
      id: 'ai',
      label: 'AI Tools',
      meta: `${toolCount}+ ranked`,
      href: '/tools',
      icon: 'iso-48-bolt',
      side: 'left',
      insetXPct: 5,
      yPct: 14,
      trace: 'M 124 68 L 204 126 L 260 168',
      floatDelay: '0s',
      pulseDelay: '0s',
    },
    {
      id: 'dev',
      label: 'Dev Tools',
      meta: `${devCount}+ tools`,
      href: '/dev-tools',
      icon: 'iso-48-code',
      side: 'right',
      insetXPct: 5,
      yPct: 14,
      trace: 'M 496 68 L 416 126 L 360 168',
      floatDelay: '-1.1s',
      pulseDelay: '-0.8s',
    },
    {
      id: 'automation',
      label: 'Find by Goal',
      meta: 'AI & n8n',
      href: '/find-by-goal',
      icon: 'iso-48-network',
      side: 'left',
      insetXPct: 2,
      yPct: 50,
      trace: 'M 110 210 L 184 210 L 244 210',
      floatDelay: '-2.2s',
      pulseDelay: '-1.6s',
    },
    {
      id: 'editing',
      label: 'Editing',
      meta: `${editCount}+ apps`,
      href: '/edittools',
      icon: 'iso-48-image',
      side: 'right',
      insetXPct: 2,
      yPct: 50,
      trace: 'M 510 210 L 436 210 L 376 210',
      floatDelay: '-3.3s',
      pulseDelay: '-2.4s',
    },
    {
      id: 'courses',
      label: 'Courses',
      meta: `${courseCount + offerCount}+ free`,
      href: '/courses',
      icon: 'iso-48-star',
      side: 'left',
      insetXPct: 6,
      yPct: 86,
      trace: 'M 140 352 L 222 304 L 270 256',
      floatDelay: '-4.4s',
      pulseDelay: '-3.1s',
    },
    {
      id: 'chat',
      label: 'AI Advisor',
      meta: 'Chat & CV',
      href: '/chat',
      icon: 'iso-48-chat',
      side: 'right',
      insetXPct: 6,
      yPct: 86,
      trace: 'M 480 352 L 398 304 L 350 256',
      floatDelay: '-5.5s',
      pulseDelay: '-3.9s',
    },
  ]

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (paused || e.pointerType !== 'mouse') return
      const el = stageRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const nx = (e.clientX - rect.left) / rect.width - 0.5
      const ny = (e.clientY - rect.top) / rect.height - 0.5
      el.style.setProperty('--iso-rx', `${(-ny * 7).toFixed(2)}deg`)
      el.style.setProperty('--iso-ry', `${(nx * 9).toFixed(2)}deg`)
    },
    [paused]
  )

  const handlePointerLeave = useCallback(() => {
    const el = stageRef.current
    if (!el) return
    el.style.setProperty('--iso-rx', '0deg')
    el.style.setProperty('--iso-ry', '0deg')
    setActiveId(null)
  }, [])

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      data-paused={paused ? 'true' : 'false'}
      className="hero-iso-stage relative mx-auto aspect-[620/420] w-full max-w-[600px] select-none [perspective:1200px]"
    >
      {/* Seamless warm radial aura that dissolves into page background (no border) */}
      <div
        className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle_at_50%_50%,rgba(255,107,0,0.14),rgba(255,107,0,0.03)_48%,transparent_72%)] dark:bg-[radial-gradient(circle_at_50%_50%,rgba(255,107,0,0.20),rgba(255,107,0,0.05)_48%,transparent_72%)]"
        aria-hidden="true"
      />

      {/* 3D tiltable isometric scene layer */}
      <div className="hero-iso-plane relative h-full w-full">
        {/* Background isometric architectural grid + animated data circuits */}
        <svg
          viewBox="0 0 620 420"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            {/* Radial mask so isometric floor grid dissolves smoothly into bg-background */}
            <radialGradient id="isoGridFade" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="white" stopOpacity="0.95" />
              <stop offset="68%" stopColor="white" stopOpacity="0.45" />
              <stop offset="100%" stopColor="white" stopOpacity="0" />
            </radialGradient>
            <mask id="isoMask">
              <rect width="620" height="420" fill="url(#isoGridFade)" />
            </mask>
            <linearGradient id="isoBeam" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.15" />
              <stop offset="50%" stopColor="#FF6B00" stopOpacity="1" />
              <stop offset="100%" stopColor="#FB923C" stopOpacity="0.2" />
            </linearGradient>
          </defs>

          {/* Subtle true-30deg isometric diamond floor grid */}
          <g mask="url(#isoMask)" className="stroke-foreground/[0.07] dark:stroke-foreground/[0.09]" strokeWidth="1">
            {/* Down-right isometric lines */}
            {[-120, -60, 0, 60, 120, 180, 240, 300, 360, 420].map((offset) => (
              <line key={`dr-${offset}`} x1={offset} y1="0" x2={offset + 420 * 1.732} y2="420" />
            ))}
            {/* Down-left isometric lines */}
            {[80, 140, 200, 260, 320, 380, 440, 500, 560, 620, 680, 740].map((offset) => (
              <line key={`dl-${offset}`} x1={offset} y1="0" x2={offset - 420 * 1.732} y2="420" />
            ))}
          </g>

          {/* Soft concentric isometric diamond rings around the central hub */}
          <g mask="url(#isoMask)">
            <polygon
              points="310,104 494,210 310,316 126,210"
              className="stroke-brand-orange/25 dark:stroke-brand-orange/30"
              strokeWidth="1.2"
              strokeDasharray="4 6"
            />
            <polygon
              points="310,138 435,210 310,282 185,210"
              className="fill-brand-orange/[0.04] stroke-brand-orange/20 dark:fill-brand-orange/[0.07]"
              strokeWidth="1"
            />
          </g>

          {/* Isometric circuit traces + animated flowing orange data pulses */}
          {nodes.map((node) => {
            const isActive = activeId === node.id
            return (
              <g key={node.id}>
                {/* Base architectural circuit line */}
                <path
                  d={node.trace}
                  className={
                    isActive
                      ? 'stroke-brand-orange transition-colors duration-200'
                      : 'stroke-foreground/15 dark:stroke-foreground/20 transition-colors duration-200'
                  }
                  strokeWidth={isActive ? 2.2 : 1.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Animated glowing data packet traveling along the isometric trace */}
                <path
                  d={node.trace}
                  stroke="#FF6B00"
                  strokeWidth={isActive ? 3 : 2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="16 168"
                  className="hero-iso-packet"
                  style={{ '--packet-delay': node.pulseDelay } as React.CSSProperties}
                />
                {/* Junction dot on the isometric elbow */}
                <circle
                  cx={node.trace.split(' ')[4]}
                  cy={node.trace.split(' ')[5]}
                  r={isActive ? 3.5 : 2.5}
                  className={isActive ? 'fill-brand-orange' : 'fill-brand-orange/60'}
                />
              </g>
            )
          })}
        </svg>

        {/* Central Overflow Design Isometric Hub (240px authentic Cards + floating Layers depth) */}
        <div
          className="hero-iso-hub-float pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          {/* Soft pedestal shadow */}
          <div className="absolute left-1/2 top-[78%] h-8 w-36 -translate-x-1/2 rounded-full bg-brand-orange/20 blur-xl dark:bg-brand-orange/25" />
          {/* Authentic Overflow Design 240px isometric Cards illustration */}
          <OverflowIso
            name="iso-240-cards"
            size={215}
            priority
            className="h-[155px] w-[155px] drop-shadow-[0_14px_24px_rgba(15,23,42,0.12)] dark:drop-shadow-[0_18px_28px_rgba(0,0,0,0.45)] sm:h-[205px] sm:w-[205px]"
          />
          {/* Floating mini brand telemetry badge anchored at bottom of central hub */}
          <div className="mx-auto -mt-3 flex w-fit items-center gap-1.5 rounded-full border border-border/80 bg-background/90 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-foreground shadow-sm backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-orange" />
            AIHubTools Index
          </div>
        </div>

        {/* 6 Interactive Floating Overflow Design Isometric Satellite Nodes */}
        {nodes.map((node) => {
          const isActive = activeId === node.id
          return (
            <div
              key={node.id}
              className="hero-iso-node-float absolute z-20 -translate-y-1/2"
              style={
                {
                  left: node.side === 'left' ? `${node.insetXPct}%` : undefined,
                  right: node.side === 'right' ? `${node.insetXPct}%` : undefined,
                  top: `${node.yPct}%`,
                  '--node-delay': node.floatDelay,
                } as React.CSSProperties
              }
            >
              <Link
                href={node.href}
                onMouseEnter={() => setActiveId(node.id)}
                onMouseLeave={() => setActiveId(null)}
                onFocus={() => setActiveId(node.id)}
                onBlur={() => setActiveId(null)}
                className={`group inline-flex w-max items-center gap-2 whitespace-nowrap rounded-xl border py-1.5 pl-2 pr-3 backdrop-blur-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange sm:gap-2.5 sm:rounded-2xl sm:py-2 sm:pl-2.5 sm:pr-4 ${
                  isActive
                    ? '-translate-y-1 border-brand-orange/60 bg-background/95 shadow-lg shadow-brand-orange/15'
                    : 'border-border/60 bg-background/90 shadow-sm hover:-translate-y-1 hover:border-brand-orange/50 hover:bg-background/95 hover:shadow-md'
                }`}
              >
                <div className="shrink-0 overflow-hidden transition-transform duration-200 group-hover:scale-105">
                  <OverflowIso name={node.icon} size={32} className="h-6 w-6 sm:h-8 sm:w-8" />
                </div>
                <div className="shrink-0 text-left leading-tight">
                  <div className="text-[10px] font-bold text-foreground sm:text-xs">{node.label}</div>
                  <div className="text-[9px] font-medium text-muted-foreground sm:text-[10px]">{node.meta}</div>
                </div>
              </Link>
            </div>
          )
        })}
      </div>

      {/* WCAG 2.2.2 Pause / Play control for persistent animations (no aria-pressed
          since the accessible name toggles cleanly between Pause and Play). */}
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Play hero animation' : 'Pause hero animation'}
        className="absolute bottom-1 right-1 z-30 inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground backdrop-blur-sm transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
      >
        {paused ? (
          <svg viewBox="0 0 16 16" className="h-3 w-3 fill-current" aria-hidden="true">
            <path d="M4.5 3.25v9.5L12.5 8 4.5 3.25z" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" className="h-3 w-3 fill-current" aria-hidden="true">
            <rect x="4" y="3.25" width="2.75" height="9.5" rx="0.75" />
            <rect x="9.25" y="3.25" width="2.75" height="9.5" rx="0.75" />
          </svg>
        )}
      </button>
    </div>
  )
}
