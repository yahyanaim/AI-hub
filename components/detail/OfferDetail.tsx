'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp } from '@/lib/store'
import { OfferLogo } from '@/components/ui/OfferLogo'
import { Avatar } from '@/components/ui/Avatar'
import {
  CategoryBadge,
  PricingBadge,
  OfferUrgencyBadge,
  OfferDateBadge,
} from '@/components/ui/Badges'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { HoverTranslate } from '@/components/ui/HoverTranslate'
import { OFFER_CATEGORY_LABELS, PRICING_LABELS, type Offer } from '@/types'
import { isPaidGuide, GUIDES_ENABLED } from '@/lib/guides'
import { cn } from '@/lib/utils'

const OFFER_OVERFLOW_ART: Record<string, { light: string; dark: string; alt: string }> = {
  learning: {
    light: '/illustrations/overflow/iso-48-chat-light.svg',
    dark: '/illustrations/overflow/iso-48-chat-dark.svg',
    alt: 'Learning offer isometric illustration',
  },
  fellowship: {
    light: '/illustrations/overflow/iso-48-star-light.svg',
    dark: '/illustrations/overflow/iso-48-star-dark.svg',
    alt: 'Fellowship isometric illustration',
  },
  scholarship: {
    light: '/illustrations/overflow/iso-48-star-light.svg',
    dark: '/illustrations/overflow/iso-48-star-dark.svg',
    alt: 'Scholarship isometric illustration',
  },
  'free-certs': {
    light: '/illustrations/overflow/iso-240-cards-light.svg',
    dark: '/illustrations/overflow/iso-240-cards-dark.svg',
    alt: 'Free certification isometric illustration',
  },
  bootcamp: {
    light: '/illustrations/overflow/iso-48-code-light.svg',
    dark: '/illustrations/overflow/iso-48-code-dark.svg',
    alt: 'Bootcamp isometric illustration',
  },
  forstartups: {
    light: '/illustrations/overflow/iso-48-bolt-light.svg',
    dark: '/illustrations/overflow/iso-48-bolt-dark.svg',
    alt: 'Startup offer isometric illustration',
  },
  'startup-discounts': {
    light: '/illustrations/overflow/iso-48-bolt-light.svg',
    dark: '/illustrations/overflow/iso-48-bolt-dark.svg',
    alt: 'Startup discount isometric illustration',
  },
  'student-packs': {
    light: '/illustrations/overflow/iso-48-code-light.svg',
    dark: '/illustrations/overflow/iso-48-code-dark.svg',
    alt: 'Student pack isometric illustration',
  },
  hackathons: {
    light: '/illustrations/overflow/iso-48-network-light.svg',
    dark: '/illustrations/overflow/iso-48-network-dark.svg',
    alt: 'Hackathon isometric illustration',
  },
  edu: {
    light: '/illustrations/overflow/iso-240-cards-light.svg',
    dark: '/illustrations/overflow/iso-240-cards-dark.svg',
    alt: 'Education perk isometric illustration',
  },
  jobs: {
    light: '/illustrations/overflow/iso-48-network-light.svg',
    dark: '/illustrations/overflow/iso-48-network-dark.svg',
    alt: 'Career opportunity isometric illustration',
  },
}

const DEFAULT_OVERFLOW_ART = {
  light: '/illustrations/overflow/iso-240-cards-light.svg',
  dark: '/illustrations/overflow/iso-240-cards-dark.svg',
  alt: 'Offer isometric illustration',
}

function formatShortDate(iso?: string): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function OfferDetail({ slug, initial }: { slug: string; initial?: Offer }) {
  const { offers, getUser } = useApp()
  const offer = offers.find((o) => o.slug === slug) ?? initial

  const [openSteps, setOpenSteps] = useState<Set<number>>(() => new Set([0]))
  const [activeTab, setActiveTab] = useState<'about' | 'steps' | 'details'>('about')

  if (!offer) return null
  // Guides disabled: hide paid guides even on their legacy /offers URL.
  if (isPaidGuide(offer) && !GUIDES_ENABLED) return null

  const submitter = getUser(offer.submittedBy)
  const hasAr = !!(offer.nameAr && offer.descriptionAr)
  const categoryLabel = OFFER_CATEGORY_LABELS[offer.category] ?? offer.category
  const pricingLabel = offer.pricing ? PRICING_LABELS[offer.pricing] : 'Curated Perk'
  const deadlineLabel = formatShortDate(offer.endsAt)
  const allExpanded = offer.steps.length > 0 && openSteps.size >= offer.steps.length

  const toggleStep = (index: number) => {
    setOpenSteps((prev) => {
      const next = new Set(prev)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const toggleAllSteps = () => {
    if (allExpanded) {
      setOpenSteps(new Set())
    } else {
      setOpenSteps(new Set(offer.steps.map((_, i) => i)))
    }
  }

  const scrollToSection = (id: 'about' | 'steps' | 'details') => {
    setActiveTab(id)
    const el = document.getElementById(`offer-${id}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="pb-16">
      {/* Coursera-style full-width tinted Hero Band */}
      <section className="border-b border-border bg-gradient-to-br from-slate-50 via-orange-50/35 to-slate-100/70 dark:from-[#0C1220] dark:via-[#111827] dark:to-[#0F172A]">
        <div className="container-page pb-16 pt-6 md:pb-20 md:pt-8">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <Link href="/offers" className="transition-colors hover:text-foreground">
              Offers
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              href={`/offers/${offer.category}`}
              className="transition-colors hover:text-foreground"
            >
              {categoryLabel}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-foreground">{offer.name}</span>
          </nav>

          <div className="flex items-center justify-between gap-8">
            <div className="min-w-0 max-w-3xl flex-1">
              {/* Provider logo + badges row */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <OfferLogo offer={offer} size={56} />
                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge kind="offer" category={offer.category} />
                  {offer.pricing && <PricingBadge pricing={offer.pricing} />}
                  <OfferUrgencyBadge endsAt={offer.endsAt} />
                  <OfferDateBadge endsAt={offer.endsAt} />
                </div>
              </div>

              {/* Title & Tagline (English only; hover-translate kept on long description & steps) */}
              <h1 className="font-heading text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                {offer.name}
              </h1>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">
                {offer.tagline}
              </p>

              {/* Primary CTA row */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href={offer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-orange px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
                >
                  Visit offer
                  <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
                </a>
                <UpvoteButton
                  itemType="offer"
                  itemId={offer.id}
                  count={offer.upvotes}
                  variant="detail"
                />
                <BookmarkButton
                  itemType="offer"
                  itemId={offer.id}
                  variant="detail"
                />
              </div>

              {/* Submitter & bilingual helper */}
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                {submitter && (
                  <Link
                    href={`/profile/${submitter.username}`}
                    className="inline-flex items-center gap-2 transition-colors hover:text-foreground"
                  >
                    <Avatar
                      name={submitter.displayName}
                      src={submitter.avatarUrl}
                      size={22}
                    />
                    <span>
                      Curated by <strong className="font-medium text-foreground">@{submitter.username}</strong>
                    </span>
                  </Link>
                )}
                {hasAr && (
                  <span>
                    مرّر فوق النص للترجمة · Hover text to translate
                  </span>
                )}
              </div>
            </div>

            {/* Coursera-style hero right isometric visual (Overflow Design) */}
            {(() => {
              const art = OFFER_OVERFLOW_ART[offer.category] ?? DEFAULT_OVERFLOW_ART
              return (
                <div
                  aria-hidden="true"
                  className="relative hidden shrink-0 items-center justify-center md:flex"
                >
                  <div className="pointer-events-none absolute inset-0 rounded-full bg-brand-orange/15 blur-3xl dark:bg-brand-orange/20" />
                  <Image
                    src={art.light}
                    alt=""
                    width={196}
                    height={196}
                    priority
                    className="relative h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(15,23,42,0.12)] dark:hidden lg:h-48 lg:w-48"
                  />
                  <Image
                    src={art.dark}
                    alt=""
                    width={196}
                    height={196}
                    priority
                    className="relative hidden h-40 w-40 select-none object-contain drop-shadow-[0_14px_28px_rgba(255,107,0,0.18)] dark:block lg:h-48 lg:w-48"
                  />
                </div>
              )
            })()}
          </div>
        </div>
      </section>

      {/* Coursera-style Floating Key-Facts Strip with inset vertical dividers */}
      <div className="container-page relative z-10 -mt-10">
        <div className="rounded-2xl border border-border/80 bg-card px-3 py-4 shadow-[0_10px_32px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_10px_32px_-12px_rgba(0,0,0,0.45)] sm:flex sm:items-center sm:px-2 sm:py-5">
          <div className="grid grid-cols-2 gap-y-4 sm:contents">
            <button
              type="button"
              onClick={() => scrollToSection('steps')}
              className="group px-4 py-1 text-left sm:flex-1 sm:px-6"
            >
              <div className="font-heading text-base font-bold text-foreground underline decoration-border underline-offset-4 transition-colors group-hover:text-brand-orange group-hover:decoration-brand-orange">
                {offer.steps.length} {offer.steps.length === 1 ? 'step' : 'steps'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Step-by-step walkthrough
              </div>
            </button>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {categoryLabel}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Offer category
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {pricingLabel}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Access &amp; pricing
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-10 w-px shrink-0 bg-border/90 sm:block"
            />

            <div className="px-4 py-1 sm:flex-1 sm:px-6">
              <div className="font-heading text-base font-bold text-foreground">
                {deadlineLabel ?? 'Self-paced'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {deadlineLabel ? 'Application deadline' : 'Claim anytime'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Coursera-style Sticky Section Tabs */}
      <div className="sticky top-16 z-20 mt-6 border-b border-border bg-background/95 backdrop-blur">
        <div className="container-page flex items-center gap-6 overflow-x-auto">
          {(
            [
              { id: 'about', label: 'About' },
              { id: 'steps', label: `How to get it (${offer.steps.length})` },
              { id: 'details', label: 'Quick summary' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => scrollToSection(tab.id)}
              className={cn(
                'relative shrink-0 py-3.5 text-sm font-semibold transition-colors',
                activeTab === tab.id
                  ? 'text-brand-orange'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
              {activeTab === tab.id && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand-orange" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Coursera Body */}
      <div className="container-page mt-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Main Column: About + Expandable Steps Syllabus */}
          <div className="space-y-10 lg:col-span-8">
            {/* About this offer */}
            <section id="offer-about" className="scroll-mt-32">
              <div className="rounded-xl border border-border bg-card p-6 md:p-7">
                <h2 className="font-heading text-xl font-bold tracking-tight text-foreground">
                  About this offer
                </h2>
                <div className="mt-4 text-[15px] leading-7 text-foreground/90">
                  <HoverTranslate
                    en={offer.description}
                    ar={offer.descriptionAr}
                    as="div"
                  />
                </div>

                {offer.tags.length > 0 && (
                  <div className="mt-6 border-t border-border pt-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Topics &amp; perks included
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {offer.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-lg bg-muted/85 px-3 py-1.5 text-xs font-medium text-foreground/85 dark:bg-white/[0.07]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Coursera-style Expandable Modules / Steps Syllabus */}
            <section id="offer-steps" className="scroll-mt-32">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange"
                    >
                      <FacetedGlyph kind="checklist" className="h-4 w-4" />
                    </span>
                    <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                      There {offer.steps.length === 1 ? 'is' : 'are'} {offer.steps.length}{' '}
                      {offer.steps.length === 1 ? 'step' : 'steps'} in this offer
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    Expand each step below to see what you need to do to claim this offer
                    {hasAr ? ' · مرّر فوق النص للترجمة' : ''}.
                  </p>
                </div>

                {offer.steps.length > 1 && (
                  <button
                    type="button"
                    onClick={toggleAllSteps}
                    className="text-sm font-semibold text-brand-orange transition-colors hover:underline"
                  >
                    {allExpanded ? 'Collapse all' : 'Expand all'}
                  </button>
                )}
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-card">
                {offer.steps.map((en, i) => {
                  const ar = offer.stepsAr?.[i]
                  const isOpen = openSteps.has(i)
                  const stepGlyph = (['book', 'checklist', 'shield-check', 'check'] as const)[
                    i % 4
                  ]!
                  return (
                    <div key={i}>
                      {i > 0 && (
                        <div className="mx-6 border-t border-border/80" aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => toggleStep(i)}
                        className="group flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-muted/30"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <span
                            aria-hidden="true"
                            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange"
                          >
                            <FacetedGlyph kind={stepGlyph} className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h3 className="font-heading text-base font-bold leading-snug text-foreground transition-colors group-hover:text-brand-orange sm:text-[17px]">
                              <HoverTranslate en={en.title} ar={ar?.title} />
                            </h3>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1 font-medium">
                                <FacetedGlyph kind="book" className="h-3.5 w-3.5 text-muted-foreground/80" />
                                Step {i + 1}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <FacetedGlyph kind="clock" className="h-3.5 w-3.5 text-muted-foreground/80" />
                                {en.duration ? en.duration : 'Guided step'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-brand-orange">
                          <span className="hidden sm:inline">Step details</span>
                          <FacetedGlyph
                            kind="chevron-down"
                            className={cn(
                              'h-4 w-4 transition-transform duration-200',
                              isOpen && 'rotate-180'
                            )}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="px-6 pb-6 pt-1 sm:pl-[4.125rem]">
                          <p className="text-sm leading-7 text-foreground/85">
                            <HoverTranslate
                              en={en.description}
                              ar={ar?.description}
                              as="span"
                            />
                          </p>

                          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border/60 pt-3.5 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <FacetedGlyph
                                kind="check"
                                className="h-3.5 w-3.5 text-brand-orange"
                              />
                              What&apos;s included: Step {i + 1} walkthrough
                            </span>
                            {en.duration && (
                              <span className="inline-flex items-center gap-1.5">
                                <span aria-hidden="true">·</span>
                                <FacetedGlyph kind="clock" className="h-3 w-3" />
                                {en.duration}
                              </span>
                            )}
                            {en.url && (
                              <a
                                href={en.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-orange hover:underline"
                              >
                                Open step link
                                <FacetedGlyph kind="external" className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          {/* Right Sticky Sidebar (Coursera-style Action & Quick Summary Card) */}
          <aside id="offer-details" className="scroll-mt-32 lg:col-span-4">
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm lg:sticky lg:top-32">
              <div className="flex items-center gap-3 pb-5 border-b border-border">
                <OfferLogo offer={offer} size={44} />
                <div className="min-w-0">
                  <div className="truncate font-heading text-sm font-bold text-foreground">
                    {offer.name}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {categoryLabel} · {pricingLabel}
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-3.5 text-sm">
                <div className="flex items-start gap-3">
                  <FacetedGlyph
                    kind="shield-check"
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange"
                  />
                  <div>
                    <div className="font-medium text-foreground">
                      Verified step-by-step guide
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {offer.steps.length} clear{' '}
                      {offer.steps.length === 1 ? 'step' : 'steps'} to claim
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <FacetedGlyph
                    kind="checklist"
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-orange"
                  />
                  <div>
                    <div className="font-medium text-foreground">{pricingLabel}</div>
                    <div className="text-xs text-muted-foreground">
                      {deadlineLabel
                        ? `Deadline: ${deadlineLabel}`
                        : 'Open & self-paced'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <a
                  href={offer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-orange px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
                >
                  Get this offer
                  <FacetedGlyph onAccent kind="external" className="h-4 w-4" />
                </a>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <UpvoteButton
                    itemType="offer"
                    itemId={offer.id}
                    count={offer.upvotes}
                    variant="detail"
                  />
                  <BookmarkButton
                    itemType="offer"
                    itemId={offer.id}
                    variant="detail"
                  />
                </div>
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <Link
                  href={`/offers/${offer.category}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-brand-orange"
                >
                  ← Browse more {categoryLabel} offers
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
