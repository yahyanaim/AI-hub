'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { SPONSOR_PACKAGE_META, type SponsorPackageId } from '@/lib/sponsors'
import { cn } from '@/lib/utils'

const CONTACT_EMAIL = 'yahyanaim2001@gmail.com'
const CALENDLY_URL = 'https://calendly.com/yahyanaim2001/30min'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

type PreviewTabId = 'category-pin' | 'homepage-feature' | 'newsletter-slot'

interface SponsorPageClientProps {
  totalResources: number
  toolsCount: number
  devToolsCount: number
  coursesCount: number
}

const PREVIEW_TABS: ReadonlyArray<{
  id: PreviewTabId
  label: string
  specs: ReadonlyArray<{ label: string; value: string }>
}> = [
  {
    id: 'category-pin',
    label: 'Category #1 Pin',
    specs: [
      { label: 'Placement', value: '#1 Card on /tools, /dev-tools, or /courses' },
      { label: 'Logo Asset', value: '64 × 64 px SVG or transparent PNG' },
      { label: 'Headline Limit', value: 'Up to 48 characters (brand + label)' },
      { label: 'Description', value: 'Up to 110 characters + optional promo code' },
      { label: 'Tracking', value: 'Dedicated UTM redirect + click counter' },
    ],
  },
  {
    id: 'homepage-feature',
    label: 'Homepage Feature',
    specs: [
      { label: 'Placement', value: '1-of-1 Featured Partner card on /' },
      { label: 'Visibility', value: 'Exclusive right-rail showcase, zero crowding' },
      { label: 'Logo & Copy', value: 'Square icon + 2-line pitch + custom CTA' },
      { label: 'Preview', value: 'Interactive staging screenshot before billing' },
      { label: 'Ad-Block Safety', value: 'First-party Liquid Glass HTML (0% blocked)' },
    ],
  },
  {
    id: 'newsletter-slot',
    label: 'Newsletter Top Slot',
    specs: [
      { label: 'Placement', value: 'Top callout box above directory picks' },
      { label: 'Exclusivity', value: 'Strictly 1 primary sponsor per issue' },
      { label: 'Copy Format', value: 'Headline (≤ 60 chars) + 40-word pitch + CTA' },
      { label: 'Audience', value: 'Opt-in developers, AI engineers & students' },
      { label: 'Deliverables', value: 'Confirmed UTM clicks + subscriber stats' },
    ],
  },
]

const PRICING_TIERS: ReadonlyArray<{
  id: SponsorPackageId
  name: string
  tag?: string
  price: string
  period: string
  description: string
  features: ReadonlyArray<string>
  featured?: boolean
}> = [
  {
    id: 'spotlight',
    name: 'Weekly Spotlight',
    price: '$79',
    period: '/ week or issue',
    description: 'Ideal for product launches, free developer tiers, or one-issue newsletter reach.',
    features: [
      '1 dedicated AIHubTools Newsletter top slot OR 7-day Homepage feature',
      'Clean logo, tagline, CTA button & UTM link',
      'Optional exclusive promo code chip for readers',
      'Post-send click summary sent to your inbox',
    ],
  },
  {
    id: 'launch_bundle',
    name: 'Launch Bundle',
    tag: 'Most Popular',
    price: '$199',
    period: '/ month',
    description: 'Full-funnel coverage across our directory, homepage, and subscriber inbox.',
    features: [
      '30-day Category #1 Pin (/tools, /dev-tools, or /courses)',
      '7-day Homepage Bento Featured Partner slot',
      '1 dedicated top callout in the AIHubTools Newsletter',
      '24-hour mockup preview + 30-day click report',
    ],
    featured: true,
  },
  {
    id: 'featured_pin',
    name: 'Category #1 Pin',
    price: '$129',
    period: '/ month',
    description: 'Own the top native card inside the exact category where buyers compare stacks.',
    features: [
      'Pinned #1 position on page 1 of your chosen directory',
      'Optional category scoping (e.g. coding, image, api)',
      'Clear Partner badge (organic rankings stay untouched)',
      'Real-time outbound click counter via /api/sponsor/click',
    ],
  },
]

const RADIO_PACKAGE_ORDER: SponsorPackageId[] = [
  'launch_bundle',
  'featured_pin',
  'spotlight',
  'custom',
]

function isValidHttpUrlInput(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function SponsorPageClient({
  totalResources,
  toolsCount,
  devToolsCount,
  coursesCount,
}: SponsorPageClientProps) {
  const [activeTab, setActiveTab] = useState<PreviewTabId>('category-pin')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const [packageId, setPackageId] = useState<SponsorPackageId>('launch_bundle')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [companyFax, setCompanyFax] = useState('')

  const [touched, setTouched] = useState<{ name?: boolean; email?: boolean; productUrl?: boolean }>({})
  const [errors, setErrors] = useState<{ name?: string; email?: string; productUrl?: string }>({})
  const [busy, setBusy] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [copiedEmail, setCopiedEmail] = useState(false)

  const nameInputRef = useRef<HTMLInputElement>(null)
  const emailInputRef = useRef<HTMLInputElement>(null)
  const urlInputRef = useRef<HTMLInputElement>(null)

  const validateSingleField = (
    field: 'name' | 'email' | 'productUrl',
    value: string
  ): string | undefined => {
    const clean = value.trim()
    if (field === 'name') {
      return clean.length < 2 ? 'Enter your name or company (at least 2 characters).' : undefined
    }
    if (field === 'email') {
      return EMAIL_RE.test(clean) ? undefined : 'Enter a valid work email address (e.g. name@company.com).'
    }
    return isValidHttpUrlInput(clean)
      ? undefined
      : 'Enter a valid product URL starting with https:// or http://.'
  }

  const handleFieldBlur = (field: 'name' | 'email' | 'productUrl', value: string) => {
    // Validate on blur only after the user has interacted/edited the control
    if (!touched[field] && value.trim().length === 0) return
    setTouched((prev) => ({ ...prev, [field]: true }))
    const err = validateSingleField(field, value)
    setErrors((prev) => ({ ...prev, [field]: err }))
  }

  const selectTab = (nextId: PreviewTabId, focusEl?: HTMLButtonElement | null) => {
    setActiveTab(nextId)
    if (focusEl) {
      focusEl.focus()
      focusEl.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = PREVIEW_TABS.length
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % count
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = count - 1

    if (nextIdx !== null) {
      e.preventDefault()
      const targetTab = PREVIEW_TABS[nextIdx]!
      selectTab(targetTab.id, tabRefs.current[nextIdx])
    }
  }

  const handleChooseTier = (pkg: SponsorPackageId) => {
    setPackageId(pkg)
    const el = document.getElementById('inquire')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL)
      setCopiedEmail(true)
      setTimeout(() => setCopiedEmail(false), 1800)
    } catch {
      // clipboard unavailable in restricted contexts
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (busy) return
    setSubmitStatus(null)

    const nextErrors = {
      name: validateSingleField('name', name),
      email: validateSingleField('email', email),
      productUrl: validateSingleField('productUrl', productUrl),
    }
    setTouched({ name: true, email: true, productUrl: true })
    setErrors(nextErrors)

    if (nextErrors.name) {
      nameInputRef.current?.focus()
      return
    }
    if (nextErrors.email) {
      emailInputRef.current?.focus()
      return
    }
    if (nextErrors.productUrl) {
      urlInputRef.current?.focus()
      return
    }

    setBusy(true)
    try {
      const res = await fetch('/api/sponsor/inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          productUrl: productUrl.trim(),
          packageId,
          notes: notes.trim(),
          companyFax,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setSubmitStatus({
          ok: false,
          text:
            json.error ||
            'Could not submit your inquiry right now. Please copy our email on the left.',
        })
        return
      }
      setSubmitStatus({
        ok: true,
        text: 'Inquiry received! Expect a live placement mockup and available dates in your inbox within 24 hours.',
      })
      setName('')
      setEmail('')
      setProductUrl('')
      setNotes('')
      setTouched({})
      setErrors({})
    } catch {
      setSubmitStatus({
        ok: false,
        text: 'Network error while sending. Please email yahyanaim2001@gmail.com directly.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-10 sm:space-y-12">
        {/* Back navigation */}
        <div>
          <Link
            href="/"
            className="liquid-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange"
          >
            <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
            Back to AIHubTools
          </Link>
        </div>

        {/* 1. HERO + MEDIA KIT SPEC SHEET */}
        <header className="liquid-glass-card rounded-3xl p-6 sm:p-9">
          <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-8">
            <div className="min-w-0 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-brand-orange/30 bg-brand-orange/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" />
                Partnerships &amp; Media Kit
              </div>
              <h1 className="mt-3.5 font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl lg:leading-[1.12]">
                Reach developers, AI builders &amp; CS students as they choose their stack.
              </h1>
              <p className="mt-3 max-w-2xl text-left text-sm leading-relaxed text-muted-foreground sm:text-base">
                AIHubTools connects high-intent builders across Morocco, MENA, and global search
                with vetted tools and learning tracks. Every sponsor placement uses clean native
                Liquid Glass UI &mdash; never third-party ad networks.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#pricing"
                  className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold"
                >
                  See Formats &amp; Pricing
                  <FacetedGlyph kind="arrow" onAccent className="h-3.5 w-3.5" />
                </a>
                <a
                  href="#inquire"
                  className="liquid-glass-btn-accent inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"
                >
                  Book a Placement
                </a>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-5">
              <div className="liquid-glass-sidebar rounded-2xl p-5">
                <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Platform Snapshot
                </p>
                <dl className="divide-y divide-border/50 text-sm">
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-muted-foreground">Indexed Resources</dt>
                    <dd className="font-mono font-bold text-foreground">
                      {totalResources.toLocaleString()}+
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-muted-foreground">Directory Breakdown</dt>
                    <dd className="font-mono text-xs font-semibold text-foreground">
                      {toolsCount} AI · {devToolsCount} Dev · {coursesCount} Courses
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-muted-foreground">Audience Regions</dt>
                    <dd className="font-mono text-xs font-semibold text-foreground">
                      Morocco / MENA + Global
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2.5">
                    <dt className="text-muted-foreground">Ad-Block Bypass Rate</dt>
                    <dd className="shrink-0 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      100% Native UI
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </header>

        {/* 2. INTERACTIVE PLACEMENT PREVIEW ("SHOW, DON'T TELL") */}
        <section aria-label="Interactive placement previews" className="space-y-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="inline-block size-1.5 rounded-full bg-brand-orange" />
              Live Preview
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              See exactly how your brand appears
            </h2>
          </div>

          <div>
            <div
              role="tablist"
              aria-label="Sponsorship placement formats"
              className="flex gap-1 overflow-x-auto border-b border-border/60 pb-px [scroll-snap-type:inline_proximity]"
            >
              {PREVIEW_TABS.map((tab, idx) => {
                const selected = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el
                    }}
                    type="button"
                    role="tab"
                    id={`sponsor-tab-${tab.id}`}
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className="sponsor-tab relative flex-none scroll-ml-2 snap-start whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {PREVIEW_TABS.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <div
                  key={tab.id}
                  role="tabpanel"
                  aria-labelledby={`sponsor-tab-${tab.id}`}
                  hidden={!isActive}
                  tabIndex={isActive ? 0 : undefined}
                >
                  <div className="liquid-glass-card mt-4 rounded-3xl p-6 sm:p-7">
                    <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                      {/* Left: Visual placement mockup */}
                      <div className="min-w-0 lg:col-span-6">
                        {tab.id === 'category-pin' && (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {/* Sponsored #1 mock card */}
                            <div className="liquid-glass-sidebar flex flex-col justify-between rounded-2xl border-brand-orange/45 p-4">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-orange/15 font-heading text-sm font-bold text-brand-orange">
                                    Y
                                  </div>
                                  <span className="rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2 py-0.5 text-[10px] font-semibold text-brand-orange">
                                    Partner
                                  </span>
                                </div>
                                <p className="mt-2.5 font-heading text-sm font-bold text-foreground">
                                  YourBrand AI
                                </p>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                  Ship production AI agents 5× faster with instant TypeScript evals.
                                </p>
                              </div>
                              <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px]">
                                <span className="font-mono font-semibold text-foreground">
                                  AIHUB20
                                </span>
                                <span className="font-semibold text-brand-orange">
                                  Try Free &rarr;
                                </span>
                              </div>
                            </div>

                            {/* Muted organic comparison card */}
                            <div className="liquid-glass-sidebar flex flex-col justify-between rounded-2xl p-4 opacity-60">
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted font-heading text-sm font-bold text-muted-foreground">
                                    #2
                                  </div>
                                  <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                                    Organic
                                  </span>
                                </div>
                                <p className="mt-2.5 font-heading text-sm font-bold text-foreground">
                                  Community Tool
                                </p>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                  Standard organic directory entry ranked by upvotes.
                                </p>
                              </div>
                              <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                                <span>Coding</span>
                                <span>♥ 412</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {tab.id === 'homepage-feature' && (
                          <div className="liquid-glass-sidebar rounded-2xl border-brand-orange/45 p-5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-brand-orange/15">
                                  <Image
                                    src="/illustrations/overflow/iso-48-bolt-light.svg"
                                    alt=""
                                    aria-hidden="true"
                                    width={28}
                                    height={28}
                                    className="block dark:hidden"
                                  />
                                  <Image
                                    src="/illustrations/overflow/iso-48-bolt-dark.svg"
                                    alt=""
                                    aria-hidden="true"
                                    width={28}
                                    height={28}
                                    className="hidden dark:block"
                                  />
                                </span>
                                <div>
                                  <p className="font-heading text-sm font-bold text-foreground">
                                    Your Product Name
                                  </p>
                                  <p className="font-mono text-[11px] text-muted-foreground">
                                    1-of-1 Homepage Bento Feature
                                  </p>
                                </div>
                              </div>
                              <span className="rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 text-[10px] font-semibold text-brand-orange">
                                Partner
                              </span>
                            </div>
                            <p className="mt-3 text-left text-xs leading-relaxed text-muted-foreground">
                              Reaches every visitor exploring Top Tools, Dev Tools &amp; FAQs on the
                              AIHubTools homepage with direct UTM tracking.
                            </p>
                            <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3">
                              <span className="rounded-full bg-brand-orange px-3.5 py-1 text-[11px] font-semibold text-white">
                                Launch Free &rarr;
                              </span>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                + Code: AIHUB
                              </span>
                            </div>
                          </div>
                        )}

                        {tab.id === 'newsletter-slot' && (
                          <div className="liquid-glass-sidebar rounded-2xl border-brand-orange/45 p-5">
                            <div className="flex items-center justify-between border-b border-border/50 pb-2.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <span>AIHubTools Weekly Drop</span>
                              <span className="text-brand-orange">Sponsored By</span>
                            </div>
                            <div className="mt-3 flex items-start gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-orange/15 font-heading text-sm font-bold text-brand-orange">
                                S
                              </div>
                              <div>
                                <p className="font-heading text-sm font-bold text-foreground">
                                  Deploy Next.js + Postgres in 30 seconds
                                </p>
                                <p className="mt-1 text-left text-xs leading-relaxed text-muted-foreground">
                                  Exclusive top block inside our subscriber email dispatch &mdash; zero
                                  competing ads in the same issue.
                                </p>
                              </div>
                            </div>
                            <div className="mt-4 flex justify-end">
                              <span className="rounded-full border border-brand-orange/35 bg-brand-orange/10 px-3 py-1 text-[11px] font-semibold text-brand-orange">
                                Start Free Tier &rarr;
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Right: Spec sheet */}
                      <div className="min-w-0 lg:col-span-6">
                        <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Creative &amp; Tracking Specs
                        </p>
                        <dl className="divide-y divide-border/50 text-sm">
                          {tab.specs.map((row) => (
                            <div
                              key={row.label}
                              className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                            >
                              <dt className="text-xs font-medium text-muted-foreground">
                                {row.label}
                              </dt>
                              <dd className="font-mono text-xs font-semibold text-foreground sm:text-right">
                                {row.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* 3. FOUNDING PRICING TIERS */}
        <section id="pricing" className="scroll-mt-24 space-y-5">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              <span className="inline-block size-1.5 rounded-full bg-brand-orange" />
              Founding Rates
            </p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Transparent, flat-rate packages
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {PRICING_TIERS.map((tier) => {
              const selected = packageId === tier.id
              return (
                <article
                  key={tier.id}
                  className={cn(
                    'liquid-glass-card flex flex-col justify-between rounded-3xl p-6',
                    tier.featured && 'border-brand-orange/55 ring-2 ring-brand-orange/35'
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-lg font-bold text-foreground">
                        {tier.name}
                      </h3>
                      {tier.tag && (
                        <span className="rounded-full bg-brand-orange px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          {tier.tag}
                        </span>
                      )}
                    </div>

                    <div className="mt-3.5 flex items-baseline gap-1.5">
                      <span className="font-heading text-3xl font-extrabold tracking-tight text-foreground">
                        {tier.price}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {tier.period}
                      </span>
                    </div>

                    <p className="mt-2.5 text-left text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {tier.description}
                    </p>

                    <ul className="mt-5 space-y-2.5 border-t border-border/50 pt-4 text-xs text-foreground">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-left">
                          <FacetedGlyph
                            kind="check-circle"
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleChooseTier(tier.id)}
                    className={cn(
                      'mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-5 text-xs font-semibold transition-all',
                      tier.featured || selected ? 'btn-primary' : 'liquid-glass-btn'
                    )}
                  >
                    {selected ? 'Selected Below ↓' : `Select ${tier.name}`}
                  </button>
                </article>
              )
            })}
          </div>
        </section>

        {/* 4. BOOKING DESK & DIRECT CONTACT */}
        <section id="inquire" className="scroll-mt-24">
          <div className="liquid-glass-sidebar rounded-3xl p-6 sm:p-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Left 5 columns: direct contact & editorial integrity rules */}
              <div className="min-w-0 space-y-5 lg:col-span-5">
                <div>
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    <span className="inline-block size-1.5 rounded-full bg-brand-orange" />
                    Direct Booking Desk
                  </p>
                  <h2
                    id="sponsor-form-heading"
                    className="mt-2 font-heading text-2xl font-bold tracking-tight text-foreground"
                  >
                    Request a live mockup
                  </h2>
                  <p className="mt-2 text-left text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Send your product URL and preferred slot. We reply within 24 hours with open
                    dates and a staging preview before you pay anything.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="liquid-glass-chip flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left transition-all hover:border-brand-orange/45"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <FacetedGlyph kind="mail" className="h-4 w-4 shrink-0 text-brand-orange" />
                      <span className="min-w-0">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Direct Sponsorship Email
                        </span>
                        <span className="block truncate font-mono text-xs font-semibold text-foreground">
                          {CONTACT_EMAIL}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-brand-orange">
                      {copiedEmail ? 'Copied!' : 'Copy'}
                    </span>
                  </button>

                  <a
                    href={CALENDLY_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="liquid-glass-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold"
                  >
                    <FacetedGlyph kind="calendar" className="h-4 w-4 text-brand-orange" />
                    Book a 30-min Discovery Call
                  </a>
                </div>

                <div className="rounded-2xl border border-border/50 bg-background/40 p-4">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Editorial Integrity
                  </p>
                  <ul className="mt-2.5 space-y-2 text-xs text-muted-foreground">
                    <li className="flex items-start gap-2">
                      <FacetedGlyph kind="shield-check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                      <span>Community upvotes &amp; organic rankings are never sold.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FacetedGlyph kind="shield-check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                      <span>Vetted AI, developer, cloud, and ed-tech products only.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FacetedGlyph kind="shield-check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                      <span>PayPal, Wise, or Moroccan bank transfer upon approval.</span>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Right 7 columns: progressive, accessible booking form */}
              <div className="min-w-0 lg:col-span-7">
                <form
                  method="POST"
                  action="/api/sponsor/inquiry"
                  aria-labelledby="sponsor-form-heading"
                  noValidate
                  onSubmit={handleSubmit}
                  className="liquid-glass-card space-y-4 rounded-2xl p-5 sm:p-6"
                >
                  {/* Visually hidden spam honeypot outside Tab order */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="sponsor-company-fax">Leave empty</label>
                    <input
                      id="sponsor-company-fax"
                      name="companyFax"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={companyFax}
                      onChange={(e) => setCompanyFax(e.target.value)}
                    />
                  </div>

                  {/* Radio package selector (<= 5 options as visible radios per forms guide) */}
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-foreground">
                      Select Placement Package <span aria-hidden="true" className="text-brand-orange">*</span>
                    </legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {RADIO_PACKAGE_ORDER.map((pkgId) => {
                        const meta = SPONSOR_PACKAGE_META[pkgId]
                        const radioId = `pkg-${pkgId}`
                        const checked = packageId === pkgId
                        return (
                          <label
                            key={pkgId}
                            htmlFor={radioId}
                            className={cn(
                              'flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-all',
                              checked
                                ? 'border-brand-orange bg-brand-orange/10 text-foreground'
                                : 'border-border/70 bg-background/50 text-muted-foreground hover:border-brand-orange/40 hover:text-foreground'
                            )}
                          >
                            <input
                              id={radioId}
                              name="packageId"
                              type="radio"
                              value={pkgId}
                              checked={checked}
                              onChange={() => setPackageId(pkgId)}
                              className="h-4 w-4 shrink-0 accent-brand-orange"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-foreground">
                                {meta.label}
                              </span>
                              <span className="block font-mono text-[11px] text-brand-orange">
                                {meta.price} {meta.period}
                              </span>
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="sponsor-name" className="mb-1 block text-xs font-semibold text-foreground">
                        Name / Company <span aria-hidden="true" className="text-brand-orange">*</span>
                      </label>
                      <input
                        ref={nameInputRef}
                        id="sponsor-name"
                        name="name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        enterKeyHint="next"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value)
                          if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }))
                        }}
                        onBlur={(e) => handleFieldBlur('name', e.target.value)}
                        aria-invalid={errors.name ? 'true' : undefined}
                        aria-describedby={errors.name ? 'sponsor-name-error' : undefined}
                        placeholder="Sarah · Acme AI"
                        className="min-h-[48px] w-full rounded-xl border border-input bg-background px-3.5 text-base text-foreground outline-none transition-colors focus:border-brand-orange sm:text-sm"
                      />
                      {errors.name && (
                        <p id="sponsor-name-error" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="sponsor-email" className="mb-1 block text-xs font-semibold text-foreground">
                        Work Email <span aria-hidden="true" className="text-brand-orange">*</span>
                      </label>
                      <input
                        ref={emailInputRef}
                        id="sponsor-email"
                        name="email"
                        type="email"
                        required
                        maxLength={140}
                        autoComplete="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value)
                          if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
                        }}
                        onBlur={(e) => handleFieldBlur('email', e.target.value)}
                        aria-invalid={errors.email ? 'true' : undefined}
                        aria-describedby={errors.email ? 'sponsor-email-error' : undefined}
                        placeholder="growth@company.com"
                        className="min-h-[48px] w-full rounded-xl border border-input bg-background px-3.5 text-base text-foreground outline-none transition-colors focus:border-brand-orange sm:text-sm"
                      />
                      {errors.email && (
                        <p id="sponsor-email-error" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {errors.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="sponsor-url" className="mb-1 block text-xs font-semibold text-foreground">
                      Product URL <span aria-hidden="true" className="text-brand-orange">*</span>
                    </label>
                    <input
                      ref={urlInputRef}
                      id="sponsor-url"
                      name="productUrl"
                      type="url"
                      required
                      maxLength={500}
                      autoComplete="url"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="next"
                      value={productUrl}
                      onChange={(e) => {
                        setProductUrl(e.target.value)
                        if (errors.productUrl) setErrors((prev) => ({ ...prev, productUrl: undefined }))
                      }}
                      onBlur={(e) => handleFieldBlur('productUrl', e.target.value)}
                      aria-invalid={errors.productUrl ? 'true' : undefined}
                      aria-describedby={errors.productUrl ? 'sponsor-url-error' : undefined}
                      placeholder="https://yourproduct.com"
                      className="min-h-[48px] w-full rounded-xl border border-input bg-background px-3.5 text-base text-foreground outline-none transition-colors focus:border-brand-orange sm:text-sm"
                    />
                    {errors.productUrl && (
                      <p id="sponsor-url-error" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {errors.productUrl}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="sponsor-notes" className="mb-1 block text-xs font-semibold text-foreground">
                      Preferred Dates / Promo Code / Notes <span className="text-muted-foreground">(optional)</span>
                    </label>
                    <textarea
                      id="sponsor-notes"
                      name="notes"
                      rows={3}
                      maxLength={1200}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Target launch week, category (/tools, /dev-tools, or /courses), or exclusive promo code..."
                      className="min-h-[88px] w-full rounded-xl border border-input bg-background p-3.5 text-base text-foreground outline-none transition-colors focus:border-brand-orange sm:text-sm"
                    />
                  </div>

                  <div role="status" aria-live="polite">
                    {submitStatus && (
                      <p
                        className={cn(
                          'rounded-xl border px-3.5 py-2.5 text-xs font-medium',
                          submitStatus.ok
                            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {submitStatus.text}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold disabled:opacity-60"
                  >
                    {busy ? 'Sending Inquiry…' : 'Request Placement & Live Mockup'}
                    <FacetedGlyph kind="send" onAccent className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
