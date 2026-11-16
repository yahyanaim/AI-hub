'use client'

import { useReducedMotion } from 'framer-motion'
import { useState, useEffect } from 'react'
import { FacetedArt, type FacetedArtKind } from '@/components/ui/FacetedArt'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

interface FloatingArt {
  kind: FacetedArtKind
  x: string
  y: string
  size: number
  delay: number
  duration: number
  opacity: number
  desktopOnly?: boolean
}

const FLOATING_ART: FloatingArt[] = [
  { kind: 'brain', x: '3%', y: '8%', size: 36, delay: 0, duration: 6, opacity: 0.20 },
  { kind: 'code', x: '85%', y: '12%', size: 34, delay: 0.5, duration: 7, opacity: 0.18 },
  { kind: 'globe', x: '46%', y: '0%', size: 26, delay: 0.8, duration: 8, opacity: 0.14 },
  { kind: 'bolt', x: '92%', y: '48%', size: 26, delay: 1.2, duration: 5, opacity: 0.14 },
  { kind: 'terminal', x: '68%', y: '86%', size: 30, delay: 0.9, duration: 6, opacity: 0.14 },
  { kind: 'rocket', x: '1%', y: '54%', size: 34, delay: 0.7, duration: 5.5, opacity: 0.18 },
  { kind: 'layers', x: '81%', y: '35%', size: 28, delay: 0.2, duration: 6, opacity: 0.12, desktopOnly: true },
  { kind: 'database', x: '40%', y: '88%', size: 26, delay: 0.2, duration: 6.5, opacity: 0.12, desktopOnly: true },
]

interface HeroSectionProps {
  onSearch: () => void
  toolCount: number
  promptCount: number
  repoCount: number
  courseCount: number
  offerCount: number
}

const PHRASES = ['AI tools', 'dev tools', 'courses']
const phraseAt = (i: number) => PHRASES[i % PHRASES.length] ?? 'AI tools'

export function HeroSection({ onSearch, toolCount, promptCount, repoCount, courseCount, offerCount }: HeroSectionProps) {
  const totalCount = toolCount + promptCount + repoCount + courseCount + offerCount
  const reduceMotion = useReducedMotion()

  // Typewriter for the headline keyword
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [charCount, setCharCount] = useState(phraseAt(0).length)
  const [deleting, setDeleting] = useState(true)

  useEffect(() => {
    if (reduceMotion) {
      setCharCount(phraseAt(0).length)
      return
    }
    const current = phraseAt(phraseIdx)
    let delay = deleting ? 35 : 75
    if (!deleting && charCount === current.length) delay = 1600
    else if (deleting && charCount === 0) delay = 350
    const t = setTimeout(() => {
      if (!deleting && charCount === current.length) {
        setDeleting(true)
      } else if (deleting && charCount === 0) {
        setDeleting(false)
        setPhraseIdx((i) => (i + 1) % PHRASES.length)
      } else {
        setCharCount((c) => c + (deleting ? -1 : 1))
      }
    }, delay)
    return () => clearTimeout(t)
  }, [charCount, deleting, phraseIdx, reduceMotion])

  const typed = reduceMotion
    ? phraseAt(0)
    : phraseAt(phraseIdx).slice(0, charCount)

  return (
    <section className="relative overflow-hidden bg-background py-16 md:py-24">
      <div className="brand-facet-pattern pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
      {/* Floating background icons: pure CSS float loop (compositor-only),
          no JS rAF loop. Opacity stays at its base value; bob via transform.
          Honors reduced-motion via Tailwind's motion-reduce variant. */}
      <div className="pointer-events-none absolute inset-0 select-none" aria-hidden="true">
        {FLOATING_ART.map(({ kind, x, y, size, delay, duration, opacity, desktopOnly }, i) => (
          <div
            key={i}
            className={`absolute animate-float-soft motion-reduce:animate-none ${desktopOnly ? 'hidden sm:block' : ''}`}
            style={{
              left: x,
              top: y,
              width: size,
              height: size,
              opacity,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
            }}
          >
            <FacetedArt kind={kind} size={size} className="h-6 w-6 sm:h-full sm:w-full" />
          </div>
        ))}
      </div>

      {/* Plain div (not motion): this block holds the LCP-critical H1 +
          subtitle and must paint immediately from SSR HTML instead of
          starting at opacity: 0 and waiting for hydration + animation. */}
      <div
        className="relative z-10 mx-auto max-w-3xl text-center"
      >
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-4 py-1.5 text-xs text-muted-foreground">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
          </span>
          {totalCount}+ curated entries
        </div>

        <h1 className="font-heading text-[min(9vw,3.75rem)] font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl md:text-6xl">
          {/* Static keyword-rich H1 for Google + screen readers. The animated
              word is decorative only (aria-hidden) so crawlers always see the
              full phrase even with JS disabled. */}
          <span className="sr-only">Discover the best AI tools, dev tools and courses by AI Hunt Morocco</span>
          <span aria-hidden="true">
            Discover the best
            <span className="block bg-gradient-to-r from-brand-orange to-orange-400 bg-clip-text text-transparent">
              {typed}
              <span className="ml-1 inline-block h-[0.9em] w-[3px] translate-y-[0.12em] animate-pulse rounded-full bg-brand-orange" />
            </span>
          </span>
        </h1>

        {/* Plain p (not motion.p): the LCP subtitle must be visible on first
            paint — no initial opacity: 0, no transition delay. */}
        <p
          className="mx-auto mt-4 max-w-xl text-center text-base text-muted-foreground"
        >
          Community-driven directory to discover AI tools, n8n automation, dev tools,
          coding courses and freelancing skills. Free resources for developers and students in Morocco and worldwide.
        </p>

        <div className="mx-auto mt-8 max-w-md">
          <button
            onClick={onSearch}
            className="group flex w-full items-center gap-3 rounded-xl border border-border bg-muted/50 px-4 py-3 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
            <span className="flex-1">Search tools, dev tools, repos...</span>
            <kbd className="hidden rounded-md border border-border bg-background px-1.5 py-0.5 font-sans text-xs text-muted-foreground sm:inline-block">
              &#8984;K
            </kbd>
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-3">
          <Link href="/tools">
            <Button className="gap-2 bg-brand-orange px-6 py-5 text-sm font-semibold text-white shadow-lg shadow-brand-orange/25 hover:bg-orange-600">
              <FacetedGlyph kind="trending" onAccent className="h-4 w-4" />
              Browse tools
            </Button>
          </Link>
          <Link href="/submit">
            <Button
              variant="outline"
              className="gap-2 px-6 py-5 text-sm font-semibold"
            >
              <FacetedGlyph kind="sparkles" className="h-4 w-4" />
              Submit yours
              <FacetedGlyph kind="arrow" className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  )
}
