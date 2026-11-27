'use client'

import { useState, useEffect } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { HeroIsometricHub } from '@/components/home/HeroIsometricHub'
import Link from 'next/link'

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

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

/** Isolated typewriter leaf so 35–75ms ticks never re-render HeroSection or HeroIsometricHub. */
function HeroTypewriter() {
  const reduceMotion = usePrefersReducedMotion()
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
    <span className="block bg-gradient-to-r from-brand-orange to-orange-400 bg-clip-text text-transparent">
      {typed}
      <span className="ml-1 inline-block h-[0.9em] w-[3px] translate-y-[0.12em] animate-pulse rounded-full bg-brand-orange motion-reduce:animate-none" />
    </span>
  )
}

export function HeroSection({ onSearch, toolCount, promptCount, repoCount, courseCount, offerCount }: HeroSectionProps) {
  const totalCount = toolCount + promptCount + repoCount + courseCount + offerCount

  return (
    <section className="relative overflow-x-clip bg-transparent py-10 md:py-16">
      {/* Borderless 2-column split matching original hero footprint:
          left-aligned AIHubTools copy + interactive Overflow Design isometric hub on the right. */}
      <div className="relative z-10 grid items-center gap-10 lg:grid-cols-12 lg:gap-6">
        {/* Left column: LCP-critical H1, subtitle, search bar, and CTAs.
            Plain div (not motion) so first paint is immediate from SSR HTML. */}
        <div className="text-center lg:col-span-6 lg:text-left">
          <div className="liquid-glass-chip mb-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-muted-foreground">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
            </span>
            {totalCount}+ curated entries
          </div>

          <h1 className="font-heading text-[min(9vw,3.75rem)] font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl md:text-6xl">
            {/* Static keyword-rich H1 for Google + screen readers. The animated
                word is decorative only (aria-hidden) so crawlers always see the
                full phrase even with JS disabled. */}
            <span className="sr-only">Discover the best AI tools, dev tools and courses on AIHubTools</span>
            <span aria-hidden="true">
              Discover the best
              <HeroTypewriter />
            </span>
          </h1>

          {/* Plain p (not motion.p): the LCP subtitle must be visible on first
              paint, no initial opacity: 0, no transition delay. */}
          <p className="mx-auto mt-4 max-w-xl text-center text-base text-muted-foreground lg:mx-0 lg:text-left">
            Community-driven directory to discover AI tools, n8n automation, dev tools,
            coding courses and freelancing skills. Free resources for developers and students in Morocco and worldwide.
          </p>

          <div className="mx-auto mt-8 max-w-md lg:mx-0">
            <button
              type="button"
              onClick={onSearch}
              className="liquid-glass-control group flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-sm text-muted-foreground transition-all hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
              <span className="flex-1">Search tools, dev tools, repos...</span>
              <kbd className="hidden rounded-md border border-border/80 bg-background/70 px-1.5 py-0.5 font-sans text-xs text-muted-foreground sm:inline-block">
                &#8984;K
              </kbd>
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link href="/tools" className="btn-primary rounded-full px-6 py-3">
              <FacetedGlyph kind="trending" onAccent className="h-4 w-4" />
              Browse tools
            </Link>
            <Link href="/submit" className="liquid-glass-btn-accent group/hero-submit inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold active:scale-[0.98]">
              <FacetedGlyph kind="sparkles" className="h-4 w-4 group-hover/hero-submit:hidden" />
              <FacetedGlyph kind="sparkles" onAccent className="hidden h-4 w-4 group-hover/hero-submit:block" />
              Submit yours
              <FacetedGlyph kind="arrow" className="h-4 w-4 group-hover/hero-submit:hidden" />
              <FacetedGlyph kind="arrow" onAccent className="hidden h-4 w-4 group-hover/hero-submit:block" />
            </Link>
          </div>
        </div>

        {/* Right column: Interactive Overflow Design isometric AIHubTools ecosystem */}
        <div className="lg:col-span-6">
          <HeroIsometricHub
            toolCount={toolCount}
            devCount={promptCount}
            editCount={repoCount}
            courseCount={courseCount}
            offerCount={offerCount}
          />
        </div>
      </div>
    </section>
  )
}
