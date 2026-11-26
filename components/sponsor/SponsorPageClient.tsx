'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

type PackageId = 'featured_pin' | 'launch_bundle' | 'homepage_spotlight' | 'custom_partner'

interface PricingTier {
  id: PackageId
  name: string
  tag?: string
  price: string
  period: string
  description: string
  features: string[]
  featured?: boolean
}

const PRICING_TIERS: PricingTier[] = [
  {
    id: 'featured_pin',
    name: 'Category Pin',
    price: '$129',
    period: '/ month',
    description: 'Own the top spot in one directory category where builders compare tools.',
    features: [
      'Top #1 spot in /tools, /dev-tools, or /courses',
      'Clean native card with clear Partner label',
      'Custom UTM tracking link & optional promo code',
      'Ad-blocker safe first-party placement',
    ],
  },
  {
    id: 'launch_bundle',
    name: 'Launch Bundle',
    tag: 'Best Value',
    price: '$199',
    period: '/ month',
    description: 'Full launch visibility across our directory, homepage, and newsletter.',
    features: [
      '30-day Category Pin in your chosen category',
      '7-day Homepage Partner feature during launch week',
      '1 dedicated feature in the AIHubTools Newsletter',
      'End-of-campaign click & traffic summary',
    ],
    featured: true,
  },
  {
    id: 'homepage_spotlight',
    name: 'Homepage Spotlight',
    price: '$99',
    period: '/ week',
    description: 'Exclusive 1-of-1 partner placement directly on the AIHubTools homepage.',
    features: [
      'Only 1 active partner on the homepage at a time',
      'Reached by Morocco, MENA & global tech visitors',
      'Custom product headline, summary & direct CTA',
      'Live visual preview sent before going live',
    ],
  },
]

const BOOKING_OPTIONS: Array<{ id: PackageId; label: string }> = [
  { id: 'launch_bundle', label: 'Launch Bundle ($199/mo)' },
  { id: 'featured_pin', label: 'Category Pin ($129/mo)' },
  { id: 'homepage_spotlight', label: 'Homepage ($99/wk)' },
  { id: 'custom_partner', label: 'Custom / Scholarship' },
]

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
  const [selectedPkg, setSelectedPkg] = useState<PackageId>('launch_bundle')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const handleChooseTier = (pkgId: PackageId) => {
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
          text: json.error || 'Could not send your inquiry right now. Please try emailing us directly.',
        })
        return
      }
      setResult({
        ok: true,
        text: 'Thank you! We received your inquiry and will reply within 24 hours with open dates and a preview of your placement.',
      })
      setName('')
      setEmail('')
      setProductUrl('')
      setNotes('')
    } catch {
      setResult({
        ok: false,
        text: 'Network error while sending. Please try the Email Sponsorship Desk button.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container-page pb-20 pt-8 sm:pt-12">
      <div className="mx-auto max-w-5xl space-y-12 sm:space-y-16">
        {/* Top Back Link */}
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:border-brand-orange/40 hover:text-brand-orange dark:border-white/15 dark:bg-[#111827] dark:text-slate-200"
          >
            <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
            Back to AIHubTools
          </Link>
        </div>

        {/* 1. HIGH-CONTRAST HERO CARD */}
        <header className="rounded-3xl border border-slate-200/90 bg-white p-7 shadow-sm sm:p-11 dark:border-white/10 dark:bg-[#111827]">
          <p className="text-left text-sm font-semibold text-brand-orange">
            Partnerships &amp; Media Kit
          </p>
          <h1 className="mt-3 max-w-3xl font-heading text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1] dark:text-white">
            Put your product in front of developers and AI builders.
          </h1>
          <p className="mt-4 max-w-2xl text-left text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
            AIHubTools helps software engineers, indie makers, and tech students discover AI tools,
            developer platforms, and courses across Morocco, MENA, and worldwide. We offer clean,
            clearly labeled native placements — no ad networks and no clutter.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="#pricing"
              className="btn-primary inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
            >
              See Pricing
              <FacetedGlyph kind="arrow" onAccent className="h-4 w-4" />
            </a>
            <a
              href="#inquire"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-6 text-sm font-semibold text-slate-800 transition-colors hover:border-brand-orange/50 hover:text-brand-orange dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Book a Slot
            </a>
          </div>

          {/* 3 Big Clear Key Numbers */}
          <div className="mt-9 grid gap-6 border-t border-slate-200 pt-7 sm:grid-cols-3 dark:border-white/10">
            <div>
              <p className="text-left font-heading text-3xl font-extrabold text-slate-900 dark:text-white">
                {totalResources.toLocaleString()}+
              </p>
              <p className="mt-1 text-left text-sm text-slate-600 dark:text-slate-300">
                Curated AI tools, dev tools &amp; courses
              </p>
            </div>
            <div>
              <p className="text-left font-heading text-3xl font-extrabold text-slate-900 dark:text-white">
                Morocco &amp; Global
              </p>
              <p className="mt-1 text-left text-sm text-slate-600 dark:text-slate-300">
                Strong regional hub with worldwide search reach
              </p>
            </div>
            <div>
              <p className="text-left font-heading text-3xl font-extrabold text-slate-900 dark:text-white">
                100% Native
              </p>
              <p className="mt-1 text-left text-sm text-slate-600 dark:text-slate-300">
                First-party cards that ad-blockers never hide
              </p>
            </div>
          </div>
        </header>

        {/* 2. WHO YOU REACH — SIMPLE, READABLE 3-COLUMN CARDS */}
        <section className="space-y-6">
          <div className="max-w-2xl">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Who uses AIHubTools
            </h2>
            <p className="mt-2 text-left text-base text-slate-600 dark:text-slate-300">
              People visit AIHubTools with clear intent — searching for tools, comparing platforms,
              and building technical skills.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7 dark:border-white/10 dark:bg-[#111827]">
              <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-white">
                Developers &amp; AI Builders
              </h3>
              <p className="mt-2.5 text-left text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Engineers and indie makers actively exploring{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {toolsCount.toLocaleString()}+ AI tools
                </strong>{' '}
                and{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {devToolsCount.toLocaleString()}+ dev tools
                </strong>{' '}
                to adopt in real projects.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7 dark:border-white/10 dark:bg-[#111827]">
              <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-white">
                Students &amp; Tech Learners
              </h3>
              <p className="mt-2.5 text-left text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Ambitious learners using our AI Career Advisor, weekly study calendars,{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {coursesCount.toLocaleString()}+ courses
                </strong>
                , and certification scholarship tracks.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7 dark:border-white/10 dark:bg-[#111827]">
              <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-white">
                Honest, Independent Platform
              </h3>
              <p className="mt-2.5 text-left text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Community upvotes and rankings are never sold. Every sponsor placement is clearly
                labeled as a Partner so users trust what they see.
              </p>
            </div>
          </div>
        </section>

        {/* 3. SIMPLE PRICING CARDS */}
        <section id="pricing" className="scroll-mt-24 space-y-6">
          <div className="max-w-2xl">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Simple, transparent pricing
            </h2>
            <p className="mt-2 text-left text-base text-slate-600 dark:text-slate-300">
              Choose the placement that fits your launch. We send you a live preview before you pay.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {PRICING_TIERS.map((tier) => {
              const isSelected = selectedPkg === tier.id
              return (
                <article
                  key={tier.id}
                  className={cn(
                    'flex flex-col justify-between rounded-3xl bg-white p-6 shadow-xs sm:p-7 dark:bg-[#111827]',
                    tier.featured
                      ? 'border-2 border-brand-orange shadow-md'
                      : 'border border-slate-200/90 dark:border-white/10'
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-xl font-bold text-slate-900 dark:text-white">
                        {tier.name}
                      </h3>
                      {tier.tag && (
                        <span className="rounded-full bg-brand-orange px-3 py-1 text-xs font-semibold text-white">
                          {tier.tag}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="font-heading text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                        {tier.price}
                      </span>
                      <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                        {tier.period}
                      </span>
                    </div>

                    <p className="mt-3 text-left text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {tier.description}
                    </p>

                    <ul className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-left text-sm text-slate-700 dark:border-white/10 dark:text-slate-200">
                      {tier.features.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <FacetedGlyph
                            kind="check-circle"
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleChooseTier(tier.id)}
                    className={cn(
                      'mt-7 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold transition-all',
                      tier.featured || isSelected
                        ? 'btn-primary'
                        : 'border border-slate-300 bg-slate-50 text-slate-900 hover:border-brand-orange hover:text-brand-orange dark:border-white/15 dark:bg-white/5 dark:text-white'
                    )}
                  >
                    {isSelected ? `Selected: ${tier.name}` : `Choose ${tier.name}`}
                    <FacetedGlyph kind="arrow" onAccent={tier.featured || isSelected} className="h-3.5 w-3.5" />
                  </button>
                </article>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white px-6 py-4 text-sm text-slate-600 dark:border-white/10 dark:bg-[#111827] dark:text-slate-300">
            <span>
              Need a custom quarterly plan, coding bootcamp campaign, or student scholarship track?
            </span>
            <button
              type="button"
              onClick={() => handleChooseTier('custom_partner')}
              className="cursor-pointer font-semibold text-brand-orange hover:underline"
            >
              Request a custom partnership →
            </button>
          </div>
        </section>

        {/* 4. BOOKING & CONTACT FORM */}
        <section
          id="inquire"
          className="scroll-mt-24 rounded-3xl border border-slate-200/90 bg-white p-7 shadow-sm sm:p-10 dark:border-white/10 dark:bg-[#111827]"
        >
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-5">
              <div>
                <p className="text-left text-sm font-semibold text-brand-orange">Book a Placement</p>
                <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Let&apos;s plan your launch.
                </h2>
                <p className="mt-3 text-left text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                  Tell us about your product and preferred dates. We will reply within 24 hours with
                  available slots and a mockup showing how your brand looks live.
                </p>
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm dark:border-white/10 dark:bg-white/[0.04]">
                <p className="font-heading font-bold text-slate-900 dark:text-white">
                  Payment &amp; Partner Guidelines
                </p>
                <ul className="space-y-2 text-left text-slate-600 dark:text-slate-300">
                  <li>• International: Wise, PayPal, or Invoice</li>
                  <li>• Morocco: Direct Bank Transfer (Virement)</li>
                  <li>• AI, developer, cloud, SaaS &amp; education brands only</li>
                </ul>
              </div>

              <div>
                <a
                  href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Partnership%20Inquiry"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-5 text-sm font-semibold text-slate-800 transition-colors hover:border-brand-orange hover:text-brand-orange dark:border-white/15 dark:bg-white/5 dark:text-white"
                >
                  <FacetedGlyph kind="mail" className="h-4 w-4" />
                  Email Sponsorship Desk
                </a>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 lg:col-span-7">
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

              <div>
                <span className="mb-2 block text-sm font-semibold text-slate-900 dark:text-white">
                  Select Package
                </span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {BOOKING_OPTIONS.map((opt) => {
                    const active = selectedPkg === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedPkg(opt.id)}
                        className={cn(
                          'cursor-pointer rounded-xl border px-4 py-2.5 text-left text-sm font-semibold transition-all',
                          active
                            ? 'border-brand-orange bg-brand-orange/10 text-slate-900 dark:text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                        )}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="sponsor-name"
                    className="mb-1.5 block text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    Your Name or Brand *
                  </label>
                  <input
                    id="sponsor-name"
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Acme AI"
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange dark:border-white/15 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sponsor-email"
                    className="mb-1.5 block text-sm font-semibold text-slate-900 dark:text-white"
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
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange dark:border-white/15 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sponsor-url"
                  className="mb-1.5 block text-sm font-semibold text-slate-900 dark:text-white"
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
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange dark:border-white/15 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="sponsor-notes"
                  className="mb-1.5 block text-sm font-semibold text-slate-900 dark:text-white"
                >
                  Target Dates, Category &amp; Notes
                </label>
                <textarea
                  id="sponsor-notes"
                  rows={3}
                  maxLength={1200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share your preferred launch week, target category, or any discount code for AIHubTools users..."
                  className="w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange dark:border-white/15 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {result && (
                <p
                  role="status"
                  className={cn(
                    'rounded-xl border px-4 py-3 text-left text-sm font-medium',
                    result.ok
                      ? 'border-emerald-500/35 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
                      : 'border-rose-500/35 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200'
                  )}
                >
                  {result.text}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  We reply within 24 hours.
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-7 text-sm font-semibold disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <FacetedGlyph kind="spinner" onAccent className="h-4 w-4 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      Send Inquiry
                      <FacetedGlyph kind="arrow" onAccent className="h-4 w-4" />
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
