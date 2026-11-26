'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

interface SponsorPackage {
  id: 'featured_pin' | 'homepage_spotlight' | 'launch_bundle'
  name: string
  badge?: string
  price: string
  cadence: string
  summary: string
  features: string[]
  highlighted?: boolean
}

const PACKAGES: SponsorPackage[] = [
  {
    id: 'featured_pin',
    name: 'Featured Tool Pin',
    price: '$129',
    cadence: '/ month',
    summary: 'Own the top native Liquid Glass partner slot in a high-intent directory category.',
    features: [
      'Position #1 in your chosen category (/tools, /dev-tools, or /courses)',
      'Native Apple Liquid Glass card with clear "Sponsored" badge',
      'Custom UTM tracking link + optional exclusive discount pill',
      'Ad-blocker proof first-party placement',
    ],
  },
  {
    id: 'launch_bundle',
    name: 'Launch Bundle',
    badge: 'Most Popular',
    price: '$199',
    cadence: '/ month',
    summary: 'Maximum launch momentum combining directory visibility + direct inbox reach.',
    features: [
      'Everything in Featured Tool Pin for 30 days',
      '1 dedicated Top Sponsor placement in the AIHubTools Newsletter',
      'Homepage Partner Spotlight feature during launch week',
      'Post-campaign 30-day click & engagement report',
    ],
    highlighted: true,
  },
  {
    id: 'homepage_spotlight',
    name: 'Homepage Spotlight',
    price: '$99',
    cadence: '/ week',
    summary: 'Exclusive 1-of-1 spotlight strip directly below the Homepage hero search.',
    features: [
      'Only 1 active sponsor visible per viewport — zero clutter',
      'Seen by both Morocco/MENA and global AI/dev traffic',
      'Direct CTA button + custom brand copy & exclusive perk',
      'Fast 24-hour onboarding & live mockup preview before launch',
    ],
  },
]

const AUDIENCE_SEGMENTS = [
  {
    icon: 'cpu' as const,
    title: 'AI Builders & Indie Makers',
    desc: 'Actively comparing LLMs, coding copilots, image/video tools, agents, and automation stacks.',
  },
  {
    icon: 'graduation' as const,
    title: 'CS Students & Career Switchers',
    desc: 'High-engagement learners using our AI Career Advisor, Learning Calendars, and certification tracks.',
  },
  {
    icon: 'target' as const,
    title: 'Morocco-First + Global Reach',
    desc: 'Unique authority in Morocco & Francophone MENA combined with strong global English search traffic.',
  },
] as const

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
  const [selectedPkg, setSelectedPkg] = useState<string>('launch_bundle')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const handleChoosePackage = (pkgId: string) => {
    setSelectedPkg(pkgId)
    const formEl = document.getElementById('sponsor-inquiry-form')
    if (formEl) {
      formEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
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
        sent?: boolean
        error?: string
      }
      if (!res.ok || !json.ok) {
        setResult({
          ok: false,
          text: json.error || 'Could not send your inquiry right now. Please try direct email below.',
        })
        return
      }
      setResult({
        ok: true,
        text: 'Inquiry received! Expect a reply within 12–24 hours with live slot availability and a custom visual mockup of your product.',
      })
      setName('')
      setEmail('')
      setProductUrl('')
      setNotes('')
    } catch {
      setResult({
        ok: false,
        text: 'Network error sending inquiry. Please use the direct email button below.',
      })
    } finally {
      setBusy(false)
    }
  }

  const stats = [
    { value: '5,000+', label: 'Monthly High-Intent Visits' },
    { value: '500+', label: 'Active Registered Builders' },
    { value: `${totalResources.toLocaleString()}+`, label: 'Curated Directory Pages' },
    { value: '100%', label: 'Native & Ad-Blocker Safe' },
  ]

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-10">
        {/* Back Button */}
        <div>
          <Link
            href="/"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
          >
            <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
            Back to AIHubTools
          </Link>
        </div>

        {/* Hero Media Kit Card */}
        <header className="liquid-glass-card relative overflow-hidden rounded-3xl p-6 sm:p-9">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-orange/15 blur-3xl"
          />
          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-orange/30 bg-brand-orange/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
              <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
              Partner &amp; Sponsorship Media Kit
            </div>
            <h1 className="mt-3 max-w-3xl font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Put your product in front of high-intent AI builders, developers &amp; tech learners.
            </h1>
            <p className="mt-3.5 max-w-2xl text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
              No noisy banners or ad networks. AIHubTools offers strictly vetted, clearly labeled
              native Liquid Glass partner placements where users actively evaluate tools, courses,
              and developer platforms every day.
            </p>

            {/* Key Stats */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl border border-border/60 bg-background/65 px-4 py-3.5 backdrop-blur-sm"
                >
                  <p className="text-left font-heading text-xl font-bold text-foreground sm:text-2xl">
                    {s.value}
                  </p>
                  <p className="mt-0.5 text-left text-[11.5px] text-muted-foreground">{s.label}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a
                href="#sponsor-packages"
                className="btn-primary inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold"
              >
                View Founding Packages
                <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
              </a>
              <a
                href="#sponsor-inquiry-form"
                className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
              >
                <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                Book a Slot
              </a>
            </div>
          </div>
        </header>

        {/* Audience Profile */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-left text-[11px] font-bold uppercase tracking-widest text-brand-orange">
                Audience &amp; Reach
              </p>
              <h2 className="mt-1 font-heading text-xl font-bold tracking-tight text-foreground">
                Who discovers products on AIHubTools
              </h2>
            </div>
            <span className="text-xs text-muted-foreground">
              {toolsCount.toLocaleString()} AI tools · {devToolsCount.toLocaleString()} dev tools · {coursesCount.toLocaleString()} courses
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {AUDIENCE_SEGMENTS.map((seg) => (
              <div key={seg.title} className="liquid-glass-card rounded-2xl p-5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-orange/12 text-brand-orange">
                  <FacetedGlyph kind={seg.icon} className="h-5 w-5" />
                </div>
                <h3 className="mt-3 font-heading text-sm font-bold text-foreground">{seg.title}</h3>
                <p className="mt-1.5 text-left text-xs leading-relaxed text-muted-foreground">
                  {seg.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Live Native Placement Mockup */}
        <section className="liquid-glass-card rounded-3xl p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-left text-[11px] font-bold uppercase tracking-widest text-brand-orange">
                Placement Preview
              </p>
              <h2 className="mt-1 font-heading text-lg font-bold tracking-tight text-foreground">
                How your Featured Partner placement looks live
              </h2>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              Native Liquid Glass · Zero Banner Blindness
            </span>
          </div>

          {/* Example Card Mockup */}
          <div className="mt-4 rounded-2xl border border-brand-orange/35 bg-gradient-to-br from-brand-orange/[0.08] via-white/75 to-white/55 p-4 shadow-sm dark:from-brand-orange/[0.12] dark:via-white/[0.05] dark:to-white/[0.02]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-brand-orange shadow-sm">
                  <FacetedGlyph kind="sparkles" className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-brand-orange/40 bg-brand-orange/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-orange">
                      Sponsored
                    </span>
                    <span className="font-heading text-sm font-bold text-foreground">
                      Your AI Product or Dev Platform
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      25% OFF: AIHUB25
                    </span>
                  </div>
                  <p className="mt-1 text-left text-xs text-muted-foreground">
                    One crisp sentence explaining why developers &amp; AI builders love your tool — with a verified UTM link.
                  </p>
                </div>
              </div>
              <span className="btn-primary inline-flex h-8 shrink-0 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-full px-4 text-xs font-semibold sm:self-center">
                Try Free
                <FacetedGlyph kind="external" onAccent className="h-3 w-3" />
              </span>
            </div>
          </div>
        </section>

        {/* Founding Partner Packages */}
        <section id="sponsor-packages" className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-left text-[11px] font-bold uppercase tracking-widest text-brand-orange">
                Founding Partner Pricing
              </p>
              <h2 className="mt-1 font-heading text-xl font-bold tracking-tight text-foreground">
                3 simple, transparent sponsorship options
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Organic upvotes &amp; rankings are never for sale · Tech &amp; education brands only
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {PACKAGES.map((pkg) => {
              const active = selectedPkg === pkg.id
              return (
                <article
                  key={pkg.id}
                  className={cn(
                    'liquid-glass-card flex flex-col justify-between rounded-2xl p-6 transition-all',
                    pkg.highlighted && 'ring-2 ring-brand-orange/50',
                    active && 'border-brand-orange/60'
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-base font-bold text-foreground">
                        {pkg.name}
                      </h3>
                      {pkg.badge && (
                        <span className="rounded-full bg-brand-orange px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          {pkg.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="font-heading text-3xl font-extrabold tracking-tight text-foreground">
                        {pkg.price}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {pkg.cadence}
                      </span>
                    </div>
                    <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground">
                      {pkg.summary}
                    </p>
                    <ul className="mt-4 space-y-2 border-t border-border/50 pt-4 text-left text-xs text-foreground/90">
                      {pkg.features.map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <FacetedGlyph kind="check-circle" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleChoosePackage(pkg.id)}
                    className={cn(
                      'mt-6 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-all',
                      pkg.highlighted ? 'btn-primary' : 'liquid-glass-btn text-foreground hover:text-brand-orange'
                    )}
                  >
                    Select {pkg.name}
                    <FacetedGlyph kind="arrow" onAccent={pkg.highlighted} className="h-3 w-3" />
                  </button>
                </article>
              )
            })}
          </div>
        </section>

        {/* Booking & Inquiry Form */}
        <section
          id="sponsor-inquiry-form"
          className="liquid-glass-card scroll-mt-24 rounded-3xl p-6 sm:p-8"
        >
          <div className="grid gap-8 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-2">
              <p className="text-left text-[11px] font-bold uppercase tracking-widest text-brand-orange">
                Fast Booking (24h Reply)
              </p>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                Reserve your sponsorship slot
              </h2>
              <p className="text-left text-sm leading-relaxed text-muted-foreground">
                Share your product URL and target dates. We&apos;ll reply within 12–24 hours with
                available slots and a custom visual mockup showing how your brand looks on
                AIHubTools.
              </p>

              <div className="space-y-2.5 rounded-2xl border border-border/60 bg-background/60 p-4 text-xs">
                <p className="font-heading font-bold text-foreground">Payment &amp; Policies</p>
                <ul className="space-y-1.5 text-left text-muted-foreground">
                  <li>• International: PayPal / Wise / Invoice</li>
                  <li>• Morocco &amp; Local Partners: Bank Transfer (Virement)</li>
                  <li>• Vetted AI, developer, cloud &amp; education brands only</li>
                  <li>• Custom annual &amp; scholarship partnerships available</li>
                </ul>
              </div>

              <div className="pt-1">
                <a
                  href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Sponsorship%20Inquiry"
                  className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
                >
                  <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                  Email Sponsorship Desk Directly
                </a>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 lg:col-span-3">
              {/* Honeypot anti-spam */}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                aria-hidden="true"
                className="hidden"
              />

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sponsor-name"
                    className="mb-1.5 block text-xs font-semibold text-foreground"
                  >
                    Your Name / Brand *
                  </label>
                  <input
                    id="sponsor-name"
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Acme AI"
                    className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none focus:border-brand-orange"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sponsor-email"
                    className="mb-1.5 block text-xs font-semibold text-foreground"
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
                    placeholder="you@company.com"
                    className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none focus:border-brand-orange"
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sponsor-url"
                    className="mb-1.5 block text-xs font-semibold text-foreground"
                  >
                    Product / Website URL *
                  </label>
                  <input
                    id="sponsor-url"
                    type="url"
                    required
                    maxLength={240}
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://yourproduct.com"
                    className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-xs text-foreground outline-none focus:border-brand-orange"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sponsor-package"
                    className="mb-1.5 block text-xs font-semibold text-foreground"
                  >
                    Preferred Package
                  </label>
                  <select
                    id="sponsor-package"
                    value={selectedPkg}
                    onChange={(e) => setSelectedPkg(e.target.value)}
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus:border-brand-orange"
                  >
                    <option value="launch_bundle">Launch Bundle ($199/mo)</option>
                    <option value="featured_pin">Featured Tool Pin ($129/mo)</option>
                    <option value="homepage_spotlight">Homepage Spotlight ($99/wk)</option>
                    <option value="custom_partner">Custom / Annual Partnership</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sponsor-notes"
                  className="mb-1.5 block text-xs font-semibold text-foreground"
                >
                  Target Dates, Category &amp; Optional Discount Code
                </label>
                <textarea
                  id="sponsor-notes"
                  rows={3}
                  maxLength={1200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share your preferred launch week, target category, or any exclusive promo code for AIHubTools learners..."
                  className="w-full resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-brand-orange"
                />
              </div>

              {result && (
                <p
                  role="status"
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium',
                    result.ok
                      ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  )}
                >
                  {result.text}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary inline-flex h-10 items-center gap-2 rounded-full px-6 text-xs font-semibold disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />
                      Sending Inquiry…
                    </>
                  ) : (
                    <>
                      Send Sponsorship Inquiry
                      <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  )
}
