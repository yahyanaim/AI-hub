'use client'

import { useReducedMotion } from 'framer-motion'
import { useState, useEffect } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { HeroIsometricConveyor } from '@/components/home/HeroIsometricConveyor'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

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
    <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-br from-[#FFFDF9] via-card to-[#FFF6EB] px-6 py-10 shadow-sm dark:border-border/80 dark:from-card dark:via-card dark:to-slate-900/90 sm:px-10 md:px-12 md:py-14 lg:py-16">
      {/* Subtle warm ambient corner glows matching the reference aesthetic */}
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-brand-orange/10 blur-3xl dark:bg-brand-orange/15"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-16 -top-20 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl dark:bg-brand-orange/10"
        aria-hidden="true"
      />

      {/* 2-column editorial hero grid: left-aligned copy + animated isometric conveyor on right */}
      <div className="relative z-10 grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
        {/* Left column: LCP-critical H1, subtitle, search bar, and CTAs.
            Plain div (not motion) so first paint is immediate from SSR HTML. */}
        <div className="text-center lg:col-span-6 lg:text-left">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border/80 bg-background/80 px-3.5 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-sm">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
            </span>
            {totalCount}+ curated entries
          </div>

          <h1 className="font-heading text-[min(9.5vw,3.5rem)] font-extrabold leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-[3.5rem]">
            {/* Static keyword-rich H1 for Google + screen readers. The animated
                word is decorative only (aria-hidden) so crawlers always see the
                full phrase even with JS disabled. */}
            <span className="sr-only">Discover the best AI tools, dev tools and courses by AI Hunt Morocco</span>
            <span aria-hidden="true">
              Discover the best
              <span className="mt-1 block bg-gradient-to-r from-brand-orange to-orange-400 bg-clip-text text-transparent">
                {typed}
                <span className="ml-1 inline-block h-[0.88em] w-[3px] translate-y-[0.1em] animate-pulse rounded-full bg-brand-orange motion-reduce:animate-none" />
              </span>
            </span>
          </h1>

          {/* Plain p (not motion.p): LCP subtitle visible on first paint */}
          <p className="mx-auto mt-5 max-w-xl text-center text-base leading-relaxed text-muted-foreground lg:mx-0 lg:text-left">
            Community-driven directory to discover AI tools, n8n automation, dev tools,
            coding courses and freelancing skills. Free resources for developers and students in Morocco and worldwide.
          </p>

          <div className="mx-auto mt-7 max-w-md lg:mx-0">
            <button
              type="button"
              onClick={onSearch}
              className="group flex w-full items-center gap-3 rounded-xl border border-border bg-background/90 px-4 py-3 text-left text-sm text-muted-foreground shadow-sm transition-colors hover:border-foreground/25 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            >
              <FacetedGlyph kind="search" className="h-4 w-4 shrink-0" />
              <span className="flex-1">Search tools, dev tools, repos...</span>
              <kbd className="hidden rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-sans text-xs text-muted-foreground sm:inline-block">
                &#8984;K
              </kbd>
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link href="/tools">
              <Button className="gap-2 rounded-xl bg-brand-orange px-6 py-5 text-sm font-semibold text-white shadow-lg shadow-brand-orange/25 hover:bg-orange-600">
                <FacetedGlyph kind="trending" onAccent className="h-4 w-4" />
                Browse tools
              </Button>
            </Link>
            <Link href="/submit">
              <Button
                variant="outline"
                className="gap-2 rounded-xl border-border/90 bg-background/80 px-6 py-5 text-sm font-semibold hover:bg-background"
              >
                <FacetedGlyph kind="sparkles" className="h-4 w-4" />
                Submit yours
                <FacetedGlyph kind="arrow" className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Right column: Animated isometric conveyor illustration */}
        <div className="lg:col-span-6">
          <HeroIsometricConveyor />
        </div>
      </div>
    </section>
  )
}
