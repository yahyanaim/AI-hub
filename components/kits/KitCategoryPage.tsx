'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { useKitPreferences } from '@/lib/kits/preferences'
import { acceptsFiles } from '@/lib/kits/workspace-config'
import { KIT_SIDEBAR_STARTERS } from '@/lib/kits/workbench'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'
import { KitPreview } from './KitPreview'
import styles from './category.module.css'

const popular: Record<string, string[]> = {
  images: ['image-convert', 'image-resize', 'image-crop', 'image-watermark', 'image-metadata'],
  pdf: ['pdf-merge', 'pdf-split', 'pdf-unlock', 'pdf-to-images', 'images-to-pdf'],
  data: ['csv-analyzer', 'csv-cleaner', 'csv-to-json', 'statistics-calculator', 'csv-chart'],
  developer: [
    'css-formatter',
    'css-playground',
    'timestamp-converter',
    'yaml-json',
    'code-to-image',
  ],
  text: ['word-counter', 'character-counter', 'markdown-preview', 'text-analyzer', 'lorem-ipsum'],
  design: ['palette-generator', 'css-shadow', 'border-radius', 'contrast-checker', 'svg-tools'],
  files: ['zip-create', 'batch-rename', 'duplicate-files', 'file-compare', 'hex-viewer'],
  utilities: [
    'length-converter',
    'weight-converter',
    'temperature-converter',
    'aspect-ratio',
    'unix-timestamp',
  ],
  business: [
    'quote-generator',
    'salary-calculator',
    'roi-calculator',
    'profit-margin',
    'expense-report',
  ],
  social: [
    'social-image-resizer',
    'instagram-post-image',
    'youtube-thumbnail-image',
    'caption-formatter',
    'thread-splitter',
  ],
  security: ['decrypt-text', 'file-hash', 'passphrase-generator', 'encrypt-file', 'text-redactor'],
  media: ['audio-trimmer', 'video-inspector', 'video-to-gif', 'audio-waveform', 'tone-generator'],
}

// Labels describe the input users work with, rather than the tool's output format.
function inputType(kit: Kit): string {
  if (kit.slug === 'images-to-pdf' || kit.slug === 'qr-scanner') return 'Image'
  if (/svg/.test(kit.slug)) return 'SVG'
  if (/^docx-to/.test(kit.slug)) return 'DOCX'
  if (/^pptx-to/.test(kit.slug)) return 'PPTX'
  if (/^markdown/.test(kit.slug)) return 'Markdown'
  if (/^html-to-pdf/.test(kit.slug)) return 'HTML'
  if (/^text-to-pdf/.test(kit.slug)) return 'Text'
  if (/file-hash|encrypt-file|decrypt-file|font-inspector/.test(kit.slug)) return 'Files'
  if (kit.engine === 'image') return acceptsFiles(kit) ? 'Image' : 'Values'
  if (kit.engine === 'pdf') return 'PDF'
  if (kit.engine === 'data') {
    if (kit.slug === 'yaml-json') return 'YAML'
    if (kit.slug.startsWith('json')) return 'JSON'
    return /csv|tsv/.test(kit.slug) ? 'CSV' : 'Data'
  }
  if (kit.engine === 'developer') return 'Code'
  if (kit.engine === 'media') return acceptsFiles(kit) ? 'Audio / Video' : 'Values'
  if (kit.engine === 'recorder') return 'Browser'
  if (kit.engine === 'files') return 'Files'
  if (['calculator', 'design', 'clock'].includes(kit.engine)) return 'Values'
  if (
    /password-generator|passphrase-generator|random|secret-generator|key-generator/.test(kit.slug)
  )
    return 'Values'
  return 'Text'
}

const sortOptions = ['Recommended', 'Popular', 'Recently used', 'A–Z'] as const
type Sort = (typeof sortOptions)[number]

export function KitCategoryPage({ category }: { category: string }) {
  const info = KIT_CATEGORIES.find((item) => item.slug === category)!
  const number = String(KIT_CATEGORIES.indexOf(info) + 1).padStart(2, '0')
  const title = category === 'images' ? 'Image tools' : info.name + ' tools'
  const params = useSearchParams()
  const [query, setQuery] = useState(params.get('q') || '')
  const [sort, setSort] = useState<Sort>('Recommended')
  const [input, setInput] = useState('All')
  const { favorites, recent, toggleFavorite } = useKitPreferences()
  useEffect(() => setQuery(params.get('q') || ''), [params])
  const tools = useMemo(() => KITS.filter((kit) => kit.category === category), [category])
  const featured = useMemo(() => {
    const slugs = KIT_SIDEBAR_STARTERS[category] || []
    const picked = slugs.flatMap((slug) => tools.filter((kit) => kit.slug === slug))
    return [...picked, ...tools.filter((kit) => !slugs.includes(kit.slug))].slice(0, 3)
  }, [category, tools])
  const shortcuts = useMemo(
    () =>
      (popular[category] || [])
        .flatMap((slug) => tools.filter((kit) => kit.slug === slug))
        .slice(0, 5),
    [category, tools],
  )
  const inputs = useMemo(() => {
    const counts = new Map<string, number>()
    tools.forEach((kit) => {
      const kind = inputType(kit)
      counts.set(kind, (counts.get(kind) || 0) + 1)
    })
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [tools])
  const filtered = useMemo(() => {
    const order =
      sort === 'Popular'
        ? [...shortcuts, ...featured, ...tools]
        : [...featured, ...shortcuts, ...tools]
    const rank = (kit: Kit) => order.findIndex((item) => item.slug === kit.slug)
    return tools
      .filter(
        (kit) =>
          (input === 'All' || inputType(kit) === input) &&
          (kit.name + ' ' + kit.description).toLowerCase().includes(query.trim().toLowerCase()),
      )
      .sort((a, b) => {
        if (sort === 'A–Z') return a.name.localeCompare(b.name)
        if (sort === 'Recently used') {
          const aIndex = recent.indexOf(a.slug),
            bIndex = recent.indexOf(b.slug)
          return (
            (aIndex < 0 ? Infinity : aIndex) - (bIndex < 0 ? Infinity : bIndex) || rank(a) - rank(b)
          )
        }
        return rank(a) - rank(b)
      })
  }, [featured, shortcuts, tools, input, query, sort, recent])

  return (
    <div className={styles.categoryPage}>
      <nav className={styles.breadcrumb} aria-label="Category breadcrumb">
        <Link href="/kits" className="inline-flex items-center gap-2 hover:text-brand-orange">
          <FacetedGlyph kind="chevron-left" size={12} /> Home
        </Link>
        <span>
          {number} / {KIT_CATEGORIES.length} · {info.name}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-brand-orange">
          <FacetedGlyph kind="lock" size={11} /> Local
        </span>
      </nav>
      <header className={cn(styles.hero, 'liquid-glass-card')}>
        <div className={styles.heroContent}>
          <p className="mb-5 flex items-center gap-2 text-xs text-muted-foreground">
            <span className="liquid-glass-control rounded-md px-2 py-1 font-mono text-foreground">
              {number}
            </span>
            Category
          </p>
          <h1>{title}</h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {info.description}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4 text-xs">
            <span className="liquid-glass-control rounded-lg px-3 py-2 font-semibold">
              {tools.length} tools
            </span>
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <FacetedGlyph kind="lock" size={12} /> Runs in your browser
            </span>
          </div>
        </div>
        <div className={styles.heroArt} aria-hidden="true">
          <FacetedGlyph kind={info.icon} size={160} />
        </div>
      </header>

      <section aria-labelledby="category-featured">
        <h2 id="category-featured" className={styles.sectionTitle}>
          Featured
        </h2>
        <div className={styles.featuredGrid}>
          {featured.map((kit) => (
            <Link
              key={kit.slug}
              href={kitHref(kit)}
              prefetch={false}
              className={cn(styles.featuredCard, 'liquid-glass-card')}
            >
              <div className="flex items-center justify-between px-4 py-3 text-[10px] text-muted-foreground">
                <span>{info.name}</span>
                <span>Featured</span>
              </div>
              <KitPreview kit={kit} />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-base font-bold tracking-tight group-hover:text-brand-orange">
                  {kit.name}
                </h3>
                <p className="mt-2 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {kit.description}
                </p>
                <span className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-brand-orange">
                  Open <FacetedGlyph kind="arrow" size={12} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {!!shortcuts.length && (
        <section aria-labelledby="category-popular">
          <h2 id="category-popular" className={styles.sectionTitle}>
            Popular
          </h2>
          <ul className={cn(styles.popularList, 'liquid-glass-card')}>
            {shortcuts.map((kit) => (
              <li key={kit.slug}>
                <Link href={kitHref(kit)} prefetch={false} className={styles.popularLink}>
                  <span className="liquid-glass-control flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-brand-orange">
                    <FacetedGlyph kind={info.icon} size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-xs font-semibold">{kit.name}</strong>
                    <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                      {kit.description}
                    </span>
                  </span>
                  <FacetedGlyph
                    kind="chevron-right"
                    size={11}
                    className="shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="category-all-tools">
        <div className={styles.collectionHeading}>
          <h2 id="category-all-tools" className={styles.sectionTitle}>
            All {info.name} tools
          </h2>
          <label className={cn(styles.filter, 'liquid-glass-control')}>
            <FacetedGlyph kind="search" size={14} />
            <input
              type="search"
              aria-label={`Filter ${info.name} tools`}
              placeholder={`Filter ${tools.length} tools`}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                const url = new URL(window.location.href)
                if (event.target.value) url.searchParams.set('q', event.target.value)
                else url.searchParams.delete('q')
                window.history.replaceState(null, '', url.pathname + url.search)
              }}
            />
          </label>
        </div>
        <div className={styles.sortRow} role="group" aria-label="Sort tools">
          <span className="mr-2 text-[11px] text-muted-foreground">Sort</span>
          {sortOptions.map((option) => (
            <button
              type="button"
              key={option}
              aria-pressed={sort === option}
              onClick={() => setSort(option)}
              className={cn(styles.filterButton, sort === option && 'liquid-glass-pill-active')}
            >
              {option}
            </button>
          ))}
        </div>
        {inputs.length > 1 && (
          <div className={styles.inputRow} role="group" aria-label="Filter by input">
            <button
              type="button"
              aria-pressed={input === 'All'}
              onClick={() => setInput('All')}
              className={cn(styles.filterButton, input === 'All' && 'liquid-glass-pill-active')}
            >
              All
            </button>
            {inputs.map(([kind, count]) => (
              <button
                type="button"
                key={kind}
                aria-pressed={input === kind}
                onClick={() => setInput(kind)}
                className={cn(styles.filterButton, input === kind && 'liquid-glass-pill-active')}
              >
                Works with {kind} <span className="ml-1 opacity-60">{count}</span>
              </button>
            ))}
          </div>
        )}
        <p className="mb-4 text-[11px] text-muted-foreground" aria-live="polite">
          {filtered.length} {filtered.length === 1 ? 'tool' : 'tools'}
          {query ? ` matching “${query}”` : ''}
        </p>
        {filtered.length ? (
          <ul className={styles.toolsGrid}>
            {filtered.map((kit) => (
              <li key={kit.slug} className={cn(styles.toolCard, 'liquid-glass-card')}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-[10px] text-muted-foreground">
                    <FacetedGlyph kind={info.icon} size={15} className="text-brand-orange" />
                    {inputType(kit)}
                  </span>
                  <button
                    type="button"
                    aria-label={`${favorites.includes(kit.slug) ? 'Remove' : 'Save'} ${kit.name} ${favorites.includes(kit.slug) ? 'from' : 'to'} favorites`}
                    aria-pressed={favorites.includes(kit.slug)}
                    onClick={() => toggleFavorite(kit.slug)}
                    className={cn(
                      styles.favorite,
                      favorites.includes(kit.slug) && 'text-brand-orange',
                    )}
                  >
                    <FacetedGlyph kind="bookmark" size={13} />
                  </button>
                </div>
                <h3 className="text-sm font-bold">
                  <Link href={kitHref(kit)} prefetch={false} className={styles.toolLink}>
                    {kit.name}
                  </Link>
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {kit.description}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="liquid-glass-card rounded-2xl px-6 py-12 text-center">
            <p className="text-sm font-semibold">No matching tools</p>
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setInput('All')
                const url = new URL(window.location.href)
                url.searchParams.delete('q')
                window.history.replaceState(null, '', url.pathname + url.search)
              }}
              className="liquid-glass-btn mt-4 rounded-xl px-4 py-2 text-xs"
            >
              Clear filters
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
