'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { getKit, KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { handOffKitFiles, suggestedFileKits, validateKitFiles } from '@/lib/kits/file-handoff'
import { useKitPreferences } from '@/lib/kits/preferences'
import type { Kit } from '@/lib/kits/types'
import { KitPreview } from './KitPreview'
import styles from './kits.module.css'

const featured: Record<string, string[]> = {
  images: ['photo-editor', 'screenshot-studio'],
  pdf: ['pdf-editor', 'pdf-studio'],
  data: ['csv-studio', 'json-studio'],
  developer: ['regex-tester', 'diff-checker'],
  text: ['markdown-editor', 'text-cleaner'],
  design: ['color-tools', 'gradient-generator'],
  files: ['file-inspector', 'zip-tool'],
  utilities: ['scientific-calculator-pro', 'unit-converter'],
  business: ['invoice-generator', 'receipt-generator'],
  social: ['social-image-maker', 'social-character-counter'],
  media: ['audio-inspector', 'video-frames'],
  security: ['password-generator', 'encrypt-text'],
}
const quickActions = [
  'image-compress',
  'image-convert',
  'pdf-merge',
  'pdf-split',
  'json-studio',
  'csv-studio',
  'qr-generator',
  'password-generator',
  'word-counter',
  'color-tools',
  'zip-tool',
  'unit-converter',
]
const essentials = [
  'photo-editor',
  'pdf-editor',
  'json-studio',
  'image-compress',
  'qr-generator',
  'markdown-editor',
]

function KitLink({ kit }: { kit: Kit }) {
  const category = KIT_CATEGORIES.find((c) => c.slug === kit.category)!
  return (
    <Link
      prefetch={false}
      href={kitHref(kit)}
      className="group flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-secondary/70"
    >
      <span className="liquid-glass-control flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-brand-orange">
        <FacetedGlyph kind={category.icon} size={16} />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs font-semibold group-hover:text-brand-orange">
        {kit.name}
      </span>
      <FacetedGlyph kind="chevron-right" size={10} className="shrink-0 text-muted-foreground" />
    </Link>
  )
}

export function KitsDashboard() {
  const router = useRouter()
  const picker = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const { favorites, recent } = useKitPreferences()
  function choose(next: File[]) {
    const message = validateKitFiles(next)
    setError(message)
    if (!message) setFiles(next)
  }
  function openWith(kit: Kit) {
    try {
      handOffKitFiles(kit.slug, files)
      router.push(kitHref(kit))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h1 className="text-sm font-bold">Kits workspace</h1>
        <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-orange" />
          {KITS.length} tools · Free · No account
        </span>
      </header>
      <div className={styles.hero}>
        <section className="min-w-0 py-1">
          <p className="mb-3 text-xs font-semibold text-brand-orange">
            Small tools. Everyday possibilities.
          </p>
          <h2 className="max-w-lg font-heading text-3xl font-bold leading-[1.15] tracking-tight sm:text-4xl">
            Everything you need.
            <br />
            <span className="text-brand-orange">Right in your browser.</span>
          </h2>
          <p className="mb-5 mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
            Edit a photo, tidy a PDF, format your code. A handy workspace for the things you need to
            get done.
          </p>
          <Link
            href="/kits?browse=all"
            className="mb-6 inline-flex items-center gap-2 text-xs font-semibold hover:text-brand-orange"
          >
            Explore all {KITS.length} kits <FacetedGlyph kind="arrow" size={13} />
          </Link>
          <div
            className={`${styles.drop} ${dragging ? styles.dragging : ''} rounded-2xl p-5`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              choose(Array.from(e.dataTransfer.files))
            }}
          >
            <input
              ref={picker}
              type="file"
              multiple
              className="sr-only"
              aria-label="Open files in Kits"
              onChange={(e) => {
                choose(Array.from(e.target.files || []))
                e.target.value = ''
              }}
            />
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold">
              <FacetedGlyph kind="attachment" size={17} />
              Universal drop
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Drop your files here. Pick a tool to start working with them.
            </p>
            <button
              onClick={() => picker.current?.click()}
              className="liquid-glass-btn mt-4 flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold"
            >
              <FacetedGlyph kind="plus" size={12} />
              Choose files
            </button>
            <p className="mt-3 text-[10px] text-muted-foreground">
              Up to 100 files · 128 MB combined · Files stay on your device
            </p>
            {error && (
              <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            {files.length > 0 && (
              <div className="mt-4 border-t border-border pt-3">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-xs font-semibold">
                    {files.length === 1 ? files[0]!.name : `${files.length} files selected`}
                  </p>
                  <button
                    onClick={() => {
                      setFiles([])
                      setError('')
                    }}
                    className="text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                </div>
                <p className="mb-2 text-[10px] text-muted-foreground">Open with</p>
                <div className="flex flex-wrap gap-2">
                  {suggestedFileKits(files)
                    .map(getKit)
                    .filter((kit): kit is Kit => !!kit)
                    .map((kit) => (
                      <button
                        key={kit.slug}
                        onClick={() => openWith(kit)}
                        className="liquid-glass-btn rounded-lg px-3 py-2 text-[11px] font-medium"
                      >
                        {kit.name}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>
        <aside
          aria-label="Sponsors"
          className={`liquid-glass-card ${styles.surface} ${styles.sponsor} rounded-2xl p-5`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xs font-semibold">Sponsors</h2>
            <span className="text-[9px] text-muted-foreground">Available placement</span>
          </div>
          <div className={styles.sponsorSlot}>
            <span className="liquid-glass-control mb-5 flex h-14 w-14 items-center justify-center rounded-2xl text-brand-orange">
              <FacetedGlyph kind="megaphone" size={25} />
            </span>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-brand-orange">
              Our next sponsor
            </p>
            <h3 className="font-heading text-xl font-bold tracking-tight">
              Your brand could be here.
            </h3>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-muted-foreground">
              A space for a partner supporting useful tools and the people who use them.
            </p>
            <a
              href="mailto:yahyanaim2001@gmail.com?subject=AIHubTools%20Kits%20Sponsorship"
              className="liquid-glass-btn-accent mt-6 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-semibold"
            >
              Become a sponsor <FacetedGlyph kind="arrow" size={12} />
            </a>
          </div>
          <p className="mt-4 text-center text-[10px] leading-relaxed text-muted-foreground">
            This placement is reserved for a future sponsor.
          </p>
        </aside>
      </div>
      <section className="mt-9" aria-labelledby="kits-quick-actions">
        <h2 id="kits-quick-actions" className="mb-4 text-sm font-bold">
          Quick actions
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {quickActions
            .map(getKit)
            .filter((kit): kit is Kit => !!kit)
            .map((kit) => (
              <Link
                key={kit.slug}
                prefetch={false}
                href={kitHref(kit)}
                className="liquid-glass-control flex items-center gap-2 rounded-xl px-3 py-3 text-[11px] font-medium hover:text-brand-orange"
              >
                <FacetedGlyph
                  kind={KIT_CATEGORIES.find((c) => c.slug === kit.category)!.icon}
                  size={13}
                />
                {kit.name}
              </Link>
            ))}
        </div>
      </section>
      <div className="mt-7 grid gap-4 sm:grid-cols-2">
        {[
          {
            title: 'Recently opened',
            icon: 'clock' as const,
            list: recent,
            view: 'recent',
            empty: 'Open a kit and it will be waiting here next time.',
          },
          {
            title: 'Your favorites',
            icon: 'bookmark' as const,
            list: favorites,
            view: 'favorites',
            empty: 'Bookmark your go-to kits while browsing the collection.',
          },
        ].map((group) => (
          <section
            key={group.view}
            className={`liquid-glass-card ${styles.surface} rounded-2xl p-4`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-bold">
                <FacetedGlyph kind={group.icon} size={13} />
                {group.title}
              </h2>
              <Link
                href={`/kits?view=${group.view}`}
                className="text-[10px] text-muted-foreground hover:text-brand-orange"
              >
                View all
              </Link>
            </div>
            {group.list.length ? (
              group.list
                .slice(0, 3)
                .map(getKit)
                .filter((kit): kit is Kit => !!kit)
                .map((kit) => <KitLink key={kit.slug} kit={kit} />)
            ) : (
              <p className="flex min-h-24 items-center px-2 text-xs leading-relaxed text-muted-foreground">
                {group.empty}
              </p>
            )}
          </section>
        ))}
      </div>
      <section className="mt-9">
        <div className="mb-4">
          <h2 className="text-sm font-bold">Everyday essentials</h2>
          <p className="mt-1 text-xs text-muted-foreground">A few useful places to start.</p>
        </div>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {essentials
            .map(getKit)
            .filter((kit): kit is Kit => !!kit)
            .map((kit, i) => (
              <div key={kit.slug} className="flex items-center border-b border-border/60">
                <span className="pl-2 font-mono text-[10px] text-muted-foreground">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <KitLink kit={kit} />
                </div>
              </div>
            ))}
        </div>
      </section>
      <section className="mt-9">
        <h2 className="mb-4 text-sm font-bold">Browse categories</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {KIT_CATEGORIES.map((category) => (
            <Link
              key={category.slug}
              href={`/kits/${category.slug}`}
              className="liquid-glass-control flex items-center gap-3 rounded-xl p-3 transition-colors hover:text-brand-orange"
            >
              <FacetedGlyph kind={category.icon} size={18} />
              <span>
                <span className="block text-xs font-semibold">{category.name}</span>
                <span className="mt-1 block text-[10px] text-muted-foreground">
                  {KITS.filter((kit) => kit.category === category.slug).length} tools
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      {KIT_CATEGORIES.map((category) => {
        const picks = (featured[category.slug] || []).map(getKit).filter((kit): kit is Kit => !!kit)
        const rest = KITS.filter(
          (kit) => kit.category === category.slug && !picks.some((pick) => pick.slug === kit.slug),
        ).slice(0, 6)
        return (
          <section key={category.slug} className="mt-10 border-t border-border pt-7">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold">
                  <FacetedGlyph kind={category.icon} size={18} />
                  {category.name}
                </h2>
                <p className="mt-2 text-xs text-muted-foreground">{category.description}</p>
              </div>
              <Link
                href={`/kits/${category.slug}`}
                className="flex shrink-0 items-center gap-1.5 pt-1 text-[11px] font-semibold text-brand-orange"
              >
                View all <FacetedGlyph kind="arrow" size={11} />
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {picks.map((kit) => (
                <Link
                  prefetch={false}
                  href={kitHref(kit)}
                  key={kit.slug}
                  className="liquid-glass-card group rounded-2xl"
                >
                  <KitPreview kit={kit} />
                  <div className="p-4">
                    <h3 className="flex items-center justify-between gap-2 text-sm font-bold group-hover:text-brand-orange">
                      {kit.name}
                      <FacetedGlyph kind="arrow" size={13} />
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {kit.description}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
            <div className="mt-3 grid sm:grid-cols-2">
              {rest.map((kit) => (
                <KitLink kit={kit} key={kit.slug} />
              ))}
            </div>
          </section>
        )
      })}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-[11px] text-muted-foreground">
        <span>{KITS.length} useful tools, one workspace.</span>
        <Link href="/kits?browse=all" className="font-semibold text-brand-orange">
          Browse the full collection →
        </Link>
      </div>
    </div>
  )
}
