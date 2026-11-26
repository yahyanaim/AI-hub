'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

type PackageId = 'featured_pin' | 'homepage_spotlight' | 'launch_bundle' | 'custom_partner'
type PreviewSurface = 'category_pin' | 'homepage_bar' | 'newsletter_drop'

interface RateRow {
  id: PackageId
  name: string
  shortLabel: string
  price: string
  cadence: string
  duration: string
  summary: string
  deliverables: string[]
}

const RATE_CARD: RateRow[] = [
  {
    id: 'featured_pin',
    name: 'Category Pin',
    shortLabel: 'Category Pin · $129/mo',
    price: '$129',
    cadence: '/ month',
    duration: '30 days · 1 slot per category',
    summary: 'Pinned partner placement at the top of a single high-intent category across /tools, /dev-tools, or /courses.',
    deliverables: [
      'Position #1 with clear Partner label',
      'First-party render (ad-blocker safe)',
      'Direct UTM link + optional discount code',
    ],
  },
  {
    id: 'homepage_spotlight',
    name: 'Homepage Partner',
    shortLabel: 'Homepage · $99/wk',
    price: '$99',
    cadence: '/ week',
    duration: '7 days · 1-of-1 exclusive',
    summary: 'Exclusive partner feature on the AIHubTools homepage seen by both regional Morocco/MENA and global visitors.',
    deliverables: [
      'Only 1 active partner across the homepage',
      'Custom product summary + direct CTA',
      'Live preview mockup before publishing',
    ],
  },
  {
    id: 'launch_bundle',
    name: 'Launch Bundle',
    shortLabel: 'Launch Bundle · $199/mo',
    price: '$199',
    cadence: '/ month',
    duration: '30 days + 1 newsletter issue',
    summary: 'Built for product launches and major releases: combines a 30-day Category Pin, Homepage launch week, and a dedicated Newsletter feature.',
    deliverables: [
      '30-day Category Pin + 7-day Homepage slot',
      'Primary feature in the AIHubTools Newsletter',
      'End-of-campaign click & UTM report',
    ],
  },
  {
    id: 'custom_partner',
    name: 'Custom & Scholarships',
    shortLabel: 'Custom / Annual',
    price: 'Custom',
    cadence: 'quarterly',
    duration: 'Multi-month · Co-branded',
    summary: 'Long-term ecosystem partnerships for developer clouds, coding bootcamps, certification bodies, and student voucher programs.',
    deliverables: [
      'Dedicated mentoring or scholarship track',
      'Co-branded landing page & curriculum links',
      'Quarterly campaign & recruitment support',
    ],
  },
]

const PLACEMENT_SPECS: Record<
  PreviewSurface,
  {
    label: string
    surfacePath: string
    specs: Array<{ key: string; value: string }>
  }
> = {
  category_pin: {
    label: 'Category Pin',
    surfacePath: 'aihubtools.ma/tools/coding',
    specs: [
      { key: 'Position', value: 'Slot #1 above organic directory grid' },
      { key: 'Exclusivity', value: 'Max 1 active sponsor per category' },
      { key: 'Headline', value: 'Up to 42 characters + brand mark' },
      { key: 'Copy', value: '1–2 sentences (max 140 characters)' },
      { key: 'Attribution', value: 'Clean rel="sponsored" URL with custom UTMs' },
    ],
  },
  homepage_bar: {
    label: 'Homepage Partner',
    surfacePath: 'aihubtools.ma/',
    specs: [
      { key: 'Position', value: 'Dedicated editorial partner block on /' },
      { key: 'Exclusivity', value: '1-of-1 — never rotated with other sponsors' },
      { key: 'Headline', value: 'Up to 60 characters + short value prop' },
      { key: 'Extras', value: 'Optional exclusive promo code or free tier perk' },
      { key: 'Lead Time', value: 'Preview sent within 24 hours of booking' },
    ],
  },
  newsletter_drop: {
    label: 'Newsletter Feature',
    surfacePath: 'Weekly Tools Drop · Inbox',
    specs: [
      { key: 'Position', value: 'Top primary block before curated tools list' },
      { key: 'Exclusivity', value: '1 primary sponsor per issue' },
      { key: 'Format', value: 'Logo/mark + 60-word editorial writeup + CTA' },
      { key: 'Tone', value: 'Written to match developer-first editorial voice' },
      { key: 'Reporting', value: 'Verified outbound click summary post-send' },
    ],
  },
}

export function SponsorPageClient({
  totalResources,
  toolsCount,
  devToolsCount,
  coursesCount,
}: {
  totalResources: number
  toolsCount: number
  devToolsCount: number
  coursesCount: number
}) {
  const [previewSurface, setPreviewSurface] = useState<PreviewSurface>('category_pin')
  const [selectedPkg, setSelectedPkg] = useState<PackageId>('launch_bundle')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const handleSelectRate = (pkgId: PackageId) => {
    setSelectedPkg(pkgId)
    const el = document.getElementById('inquire')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setResult(null)
    try {
      const res = await fetch('/api/sponsor/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          productUrl: productUrl.trim(),
          packageId: selectedPkg,
          notes: notes.trim(),
          companyPhone: honeypot,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
      }
      if (!res.ok || !json.ok) {
        setResult({
          ok: false,
          text: json.error || 'Could not submit inquiry right now. Please try emailing our sponsorship desk.',
        })
        return
      }
      setResult({
        ok: true,
        text: 'Inquiry received. We will reply within 24 hours with open calendar windows and a live preview of your placement.',
      })
      setName('')
      setEmail('')
      setProductUrl('')
      setNotes('')
    } catch {
      setResult({
        ok: false,
        text: 'Network error while submitting. Please use the direct email option on the left.',
      })
    } finally {
      setBusy(false)
    }
  }

  const activeSpec = PLACEMENT_SPECS[previewSurface]

  return (
    <div className="container-page pb-20 pt-8 sm:pt-12">
      <div className="mx-auto max-w-5xl">
        {/* Minimal Editorial Top Masthead */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            <Link href="/" className="transition-colors hover:text-foreground">
              AIHubTools
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-foreground">Partnerships</span>
          </nav>
          <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            Media Kit · 2026 Rate Card
          </span>
        </div>

        {/* Statement Hero (Linear / Console.dev inspired — open canvas, strong typography) */}
        <header className="py-12 sm:py-16">
          <h1 className="max-w-3xl font-heading text-4xl font-bold tracking-[-0.03em] text-foreground sm:text-5xl lg:text-[54px] lg:leading-[1.06]">
            Reach builders who are actively choosing their next tool.
          </h1>
          <p className="mt-5 max-w-2xl text-left text-base leading-relaxed text-muted-foreground sm:text-[17px]">
            AIHubTools is an independent directory and learning hub for developers, AI engineers, and
            computer science students across Morocco, MENA, and globally. We offer a small number of
            clearly labeled first-party placements — no ad networks, no popups, and no bought rankings.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#rates"
              className="btn-primary inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
            >
              View placements &amp; rates
              <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
            </a>
            <a
              href="#inquire"
              className="liquid-glass-btn inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
            >
              Check availability
            </a>
          </div>

          {/* Hairline Data Ledger (Stripe-style typographic strip — zero card bloat) */}
          <dl className="mt-12 grid grid-cols-2 gap-x-6 gap-y-6 border-y border-border/80 py-6 sm:grid-cols-4">
            <div>
              <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Curated Index
              </dt>
              <dd className="mt-1.5 font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-[26px]">
                {totalResources.toLocaleString()}+
              </dd>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">Tools, dev stacks &amp; courses</p>
            </div>

            <div>
              <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Core Reader
              </dt>
              <dd className="mt-1.5 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-[26px]">
                Builders
              </dd>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">Devs, makers &amp; CS students</p>
            </div>

            <div>
              <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Geography
              </dt>
              <dd className="mt-1.5 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-[26px]">
                MENA + Global
              </dd>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">Morocco-first · EN / FR / AR</p>
            </div>

            <div>
              <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Inventory Cap
              </dt>
              <dd className="mt-1.5 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-[26px]">
                1 / Surface
              </dd>
              <p className="mt-0.5 text-left text-xs text-muted-foreground">First-party · ad-blocker safe</p>
            </div>
          </dl>
        </header>

        {/* SECTION 01 — AUDIENCE & EDITORIAL INTEGRITY */}
        <section className="grid gap-8 border-t border-border/80 py-14 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand-orange">
              01 / Audience
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground">
              High-intent discovery, not passive scrolling.
            </h2>
            <p className="mt-3 text-left text-sm leading-relaxed text-muted-foreground">
              Visitors land on AIHubTools when they are comparing AI workflows, choosing developer
              infrastructure, or planning a technical career roadmap.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="grid overflow-hidden rounded-2xl border border-border/80 bg-card/50 backdrop-blur-sm sm:grid-cols-2">
              <div className="border-b border-border/70 p-6 sm:border-r">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  01 · Tool Evaluators
                </p>
                <h3 className="mt-2 font-heading text-base font-bold text-foreground">
                  AI Builders &amp; Software Engineers
                </h3>
                <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground">
                  Hands-on practitioners browsing {toolsCount.toLocaleString()} AI tools and{' '}
                  {devToolsCount.toLocaleString()} developer utilities to adopt in production stacks.
                </p>
              </div>

              <div className="border-b border-border/70 p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  02 · Active Learners
                </p>
                <h3 className="mt-2 font-heading text-base font-bold text-foreground">
                  CS Students &amp; Career Switchers
                </h3>
                <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground">
                  High-retention learners using our AI Career Advisor, Learning Calendars,{' '}
                  {coursesCount.toLocaleString()} courses, and certification scholarship tracks.
                </p>
              </div>

              <div className="border-b border-border/70 p-6 sm:border-b-0 sm:border-r">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  03 · Regional Footprint
                </p>
                <h3 className="mt-2 font-heading text-base font-bold text-foreground">
                  Morocco &amp; MENA Authority + Global Search
                </h3>
                <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground">
                  Strong organic footprint across Morocco and Francophone MENA, combined with global
                  English search traffic on developer and AI categories.
                </p>
              </div>

              <div className="p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                  04 · Editorial Policy
                </p>
                <h3 className="mt-2 font-heading text-base font-bold text-foreground">
                  Strict Separation from Rankings
                </h3>
                <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground">
                  Community upvotes and organic search positions are never for sale. Every paid
                  placement carries an explicit, transparent Partner label.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 02 — INTERACTIVE PLACEMENT WIREFRAME INSPECTOR (TLDR style) */}
        <section className="space-y-6 border-t border-border/80 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand-orange">
                02 / Placement Specs
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground">
                See exactly where your product appears.
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Placement preview surfaces"
              className="inline-flex flex-wrap items-center gap-1 rounded-full border border-border/80 bg-card/60 p-1 backdrop-blur-sm"
            >
              {(
                [
                  { id: 'category_pin' as const, label: 'Category Pin' },
                  { id: 'homepage_bar' as const, label: 'Homepage Partner' },
                  { id: 'newsletter_drop' as const, label: 'Newsletter' },
                ] satisfies Array<{ id: PreviewSurface; label: string }>
              ).map((tab) => {
                const active = previewSurface === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPreviewSurface(tab.id)}
                    className={cn(
                      'cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-foreground text-background'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid overflow-hidden rounded-2xl border border-border/80 bg-card/50 backdrop-blur-sm lg:grid-cols-12">
            {/* Left: Wireframe UI Preview */}
            <div className="border-b border-border/70 p-5 sm:p-7 lg:col-span-7 lg:border-b-0 lg:border-r">
              {/* Minimal browser chrome */}
              <div className="overflow-hidden rounded-xl border border-border/80 bg-background/90">
                <div className="flex items-center justify-between border-b border-border/70 px-3.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-border" />
                    <span className="h-2 w-2 rounded-full bg-border" />
                    <span className="h-2 w-2 rounded-full bg-border" />
                  </div>
                  <span className="font-mono text-[10.5px] text-muted-foreground">
                    {activeSpec.surfacePath}
                  </span>
                  <span className="w-8" />
                </div>

                <div className="p-4 sm:p-5">
                  {previewSurface === 'category_pin' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="h-3 w-36 rounded bg-foreground/15" />
                        <div className="h-2.5 w-20 rounded bg-foreground/10" />
                      </div>
                      {/* Highlighted Partner Slot */}
                      <div className="rounded-xl border border-brand-orange/50 bg-brand-orange/[0.06] p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-xs font-bold text-background">
                              AC
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-heading text-xs font-bold text-foreground">
                                  Acme Cloud API
                                </span>
                                <span className="rounded border border-brand-orange/40 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-brand-orange">
                                  Partner
                                </span>
                              </div>
                              <p className="mt-1 text-left text-[11px] leading-snug text-muted-foreground">
                                Deploy serverless GPU endpoints in 30 seconds with $50 starter credit for AIHubTools devs.
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-foreground px-2.5 py-1 text-[10px] font-semibold text-background">
                            Visit →
                          </span>
                        </div>
                      </div>
                      {/* Organic muted skeleton below */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1 opacity-55">
                        <div className="rounded-xl border border-border/70 p-3">
                          <div className="h-2.5 w-20 rounded bg-foreground/15" />
                          <div className="mt-2 h-2 w-full rounded bg-foreground/10" />
                          <div className="mt-1.5 h-2 w-2/3 rounded bg-foreground/10" />
                        </div>
                        <div className="rounded-xl border border-border/70 p-3">
                          <div className="h-2.5 w-24 rounded bg-foreground/15" />
                          <div className="mt-2 h-2 w-full rounded bg-foreground/10" />
                          <div className="mt-1.5 h-2 w-3/4 rounded bg-foreground/10" />
                        </div>
                      </div>
                    </div>
                  )}

                  {previewSurface === 'homepage_bar' && (
                    <div className="space-y-3">
                      <div className="space-y-2 py-2 text-center opacity-55">
                        <div className="mx-auto h-3.5 w-48 rounded bg-foreground/15" />
                        <div className="mx-auto h-2 w-64 rounded bg-foreground/10" />
                        <div className="mx-auto mt-2 h-7 w-56 rounded-full border border-border/80 bg-foreground/5" />
                      </div>
                      <div className="grid grid-cols-3 gap-2 opacity-45">
                        <div className="h-10 rounded-lg border border-border/70" />
                        <div className="h-10 rounded-lg border border-border/70" />
                        <div className="h-10 rounded-lg border border-border/70" />
                      </div>
                      <div className="rounded-xl border border-brand-orange/50 bg-brand-orange/[0.06] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-brand-orange">
                              Homepage Partner · 1 of 1
                            </span>
                            <p className="mt-1 text-left font-heading text-xs font-bold text-foreground">
                              Ship full-stack AI apps faster with Acme Cloud
                            </p>
                            <p className="mt-0.5 text-left text-[11px] text-muted-foreground">
                              Zero-cold-start inference + native TypeScript SDK.
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-foreground px-3 py-1 text-[10px] font-semibold text-background">
                            Try Free →
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {previewSurface === 'newsletter_drop' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          AIHubTools Weekly Drop
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">Issue #42</span>
                      </div>
                      <div className="rounded-xl border border-brand-orange/50 bg-brand-orange/[0.06] p-3.5">
                        <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-brand-orange">
                          Sponsored Feature
                        </span>
                        <p className="mt-1 text-left font-heading text-xs font-bold text-foreground">
                          Why 14,000+ engineers switched to Acme Cloud for evals
                        </p>
                        <p className="mt-1 text-left text-[11px] leading-relaxed text-muted-foreground">
                          Run regression tests across prompts and models in CI before shipping. Free tier included for indie builders.
                        </p>
                        <span className="mt-2 inline-block font-mono text-[10.5px] font-semibold text-brand-orange underline underline-offset-2">
                          Claim starter credits →
                        </span>
                      </div>
                      <div className="space-y-1.5 pt-1 opacity-55">
                        <div className="h-2.5 w-32 rounded bg-foreground/15" />
                        <div className="h-2 w-full rounded bg-foreground/10" />
                        <div className="h-2 w-5/6 rounded bg-foreground/10" />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Technical Spec Sheet */}
            <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-5">
              <div>
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  Creative Specification · {activeSpec.label}
                </p>
                <dl className="mt-4 divide-y divide-border/70 text-left">
                  {activeSpec.specs.map((row) => (
                    <div key={row.key} className="py-3 first:pt-0 last:pb-0">
                      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                        {row.key}
                      </dt>
                      <dd className="mt-0.5 text-xs font-medium text-foreground">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="mt-5 border-t border-border/70 pt-3.5 text-left font-mono text-[10.5px] text-muted-foreground">
                No third-party ad scripts · Zero layout shift · Dark &amp; light mode native.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 03 — RATE CARD (Editorial hairline rows — no generic SaaS pricing boxes) */}
        <section id="rates" className="scroll-mt-24 space-y-6 border-t border-border/80 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand-orange">
                03 / Rate Card
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground">
                Founding partner rates.
              </h2>
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              Transparent flat pricing · No CPM guesswork
            </p>
          </div>

          <div className="divide-y divide-border/80 border-y border-border/80">
            {RATE_CARD.map((row) => {
              const isSelected = selectedPkg === row.id
              return (
                <div
                  key={row.id}
                  className={cn(
                    'grid items-start gap-5 py-6 transition-colors md:grid-cols-12 md:items-center',
                    isSelected && 'bg-brand-orange/[0.03]'
                  )}
                >
                  <div className="space-y-1.5 md:col-span-6">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-heading text-lg font-bold tracking-tight text-foreground">
                        {row.name}
                      </h3>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {row.duration}
                      </span>
                    </div>
                    <p className="text-left text-xs leading-relaxed text-muted-foreground">
                      {row.summary}
                    </p>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11.5px] text-foreground/85">
                      {row.deliverables.map((d) => (
                        <li key={d} className="inline-flex items-center gap-1.5">
                          <span className="h-1 w-1 rounded-full bg-brand-orange" aria-hidden="true" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-baseline gap-1.5 md:col-span-3 md:justify-end">
                    <span className="font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">
                      {row.price}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{row.cadence}</span>
                  </div>

                  <div className="flex md:col-span-3 md:justify-end">
                    <button
                      type="button"
                      onClick={() => handleSelectRate(row.id)}
                      className={cn(
                        'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all',
                        isSelected
                          ? 'btn-primary'
                          : 'liquid-glass-btn text-foreground hover:text-brand-orange'
                      )}
                    >
                      {isSelected ? 'Selected' : 'Select'}
                      <FacetedGlyph kind="arrow" onAccent={isSelected} className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          <p className="text-left text-xs leading-relaxed text-muted-foreground">
            <strong className="font-semibold text-foreground">Fit &amp; billing:</strong> We accept AI tools,
            developer platforms, cloud infrastructure, coding bootcamps, and educational partners.
            Invoicing via Wise, PayPal, or Moroccan bank transfer (Virement).
          </p>
        </section>

        {/* SECTION 04 — DIRECT INQUIRY & BOOKING */}
        <section id="inquire" className="scroll-mt-24 grid gap-10 border-t border-border/80 pt-14 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-brand-orange">
                04 / Book a Slot
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Reserve upcoming dates.
              </h2>
              <p className="mt-3 text-left text-sm leading-relaxed text-muted-foreground">
                Share your product URL and preferred launch window. We reply within 24 hours with
                available slots and a live mockup showing how your placement renders on AIHubTools.
              </p>
            </div>

            <ol className="space-y-3 border-t border-border/70 pt-5 text-left text-xs">
              <li className="flex items-start gap-3">
                <span className="font-mono text-[11px] font-semibold text-brand-orange">01</span>
                <span className="text-muted-foreground">
                  <strong className="font-semibold text-foreground">Send URL &amp; target window</strong> — tell us which category or issue fits your launch.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-[11px] font-semibold text-brand-orange">02</span>
                <span className="text-muted-foreground">
                  <strong className="font-semibold text-foreground">Review live preview</strong> — approve exact copy, badge, and UTM parameters before paying.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-[11px] font-semibold text-brand-orange">03</span>
                <span className="text-muted-foreground">
                  <strong className="font-semibold text-foreground">Go live &amp; measure</strong> — receive click reporting at the end of your campaign.
                </span>
              </li>
            </ol>

            <div className="pt-1">
              <a
                href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Partnership%20Inquiry"
                className="liquid-glass-btn inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                Email Sponsorship Desk
              </a>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-border/80 bg-card/60 p-6 backdrop-blur-sm sm:p-7 lg:col-span-7"
          >
            {/* Silent honeypot */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              aria-hidden="true"
              className="hidden"
            />

            {/* Segmented Package Selector */}
            <div>
              <span className="mb-2 block font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Placement Track
              </span>
              <div className="grid grid-cols-2 gap-2">
                {RATE_CARD.map((pkg) => {
                  const active = selectedPkg === pkg.id
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setSelectedPkg(pkg.id)}
                      className={cn(
                        'cursor-pointer rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all',
                        active
                          ? 'border-brand-orange bg-brand-orange/10 text-foreground'
                          : 'border-border/80 bg-background/70 text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                      )}
                    >
                      {pkg.shortLabel}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sponsor-name"
                  className="mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Name or Brand *
                </label>
                <input
                  id="sponsor-name"
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Acme AI"
                  className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none transition-colors focus:border-brand-orange"
                />
              </div>
              <div>
                <label
                  htmlFor="sponsor-email"
                  className="mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
                >
                  Work Email *
                </label>
                <input
                  id="sponsor-email"
                  type="email"
                  required
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none transition-colors focus:border-brand-orange"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sponsor-url"
                className="mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
              >
                Product or Website URL *
              </label>
              <input
                id="sponsor-url"
                type="url"
                required
                maxLength={240}
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="https://yourproduct.com"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none transition-colors focus:border-brand-orange"
              />
            </div>

            <div>
              <label
                htmlFor="sponsor-notes"
                className="mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
              >
                Target Dates, Category &amp; Optional Offer
              </label>
              <textarea
                id="sponsor-notes"
                rows={3}
                maxLength={1200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Preferred start week, target directory category, or any exclusive code for AIHubTools builders..."
                className="w-full resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs text-foreground outline-none transition-colors focus:border-brand-orange"
              />
            </div>

            {result && (
              <p
                role="status"
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium',
                  result.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                )}
              >
                {result.text}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="font-mono text-[10.5px] text-muted-foreground">
                Reply within 24h · No obligation
              </span>
              <button
                type="submit"
                disabled={busy}
                className="btn-primary inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-6 text-xs font-semibold disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    Send Inquiry
                    <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
