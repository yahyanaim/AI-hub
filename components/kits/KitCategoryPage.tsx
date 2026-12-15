'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { ListingHeader } from '@/components/listing/ListingView'
import { ChipFilter, ClearButton, Dropdown } from '@/components/layout/FilterBar'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { useKitPreferences } from '@/lib/kits/preferences'
import { acceptsFiles } from '@/lib/kits/workspace-config'
import { KIT_SIDEBAR_STARTERS } from '@/lib/kits/workbench'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'
import { KitCard } from './KitCard'
import { KitPagination, useKitPagination } from './KitPagination'
import { SocialLogo } from './social-media/SocialLogo'
import styles from './category.module.css'

const SocialArt = dynamic(() => import('./social-media/SocialArt').then((mod) => mod.SocialArt), {
  loading: () => <div className="h-28 w-44" />,
})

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
  if (kit.engine === 'social-media') return kit.keywords?.[0] ?? 'Online'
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
  const online = category === 'social-media'
  const title = online ? info.name : category === 'images' ? 'Image tools' : info.name + ' tools'
  const params = useSearchParams()
  const [query, setQuery] = useState(params.get('q') || '')
  const [sort, setSort] = useState<Sort>(
    sortOptions.find((option) => option === params.get('sort')) || 'Recommended',
  )
  const [input, setInput] = useState(params.get('input') || 'All')
  const collection = useRef<HTMLElement>(null)
  const { recent } = useKitPreferences()
  useEffect(() => {
    setQuery(params.get('q') || '')
    setSort(sortOptions.find((option) => option === params.get('sort')) || 'Recommended')
    setInput(params.get('input') || 'All')
  }, [params])
  const updateFilters = (changes: Record<string, string>) => {
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    url.searchParams.delete('page')
    window.history.replaceState(null, '', url.pathname + url.search)
  }
  const clearFilters = () => {
    setQuery('')
    setSort('Recommended')
    setInput('All')
    updateFilters({ q: '', sort: '', input: '' })
  }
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
          [kit.name, kit.description, ...(kit.keywords || [])].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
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
  const pagination = useKitPagination(filtered.length, collection)
  const platforms: [string, number][] = online ? [['All', tools.length], ...inputs] : []

  return (
    <div className={styles.categoryPage} data-social={online || undefined}>
      <nav className={styles.breadcrumb} aria-label="Category breadcrumb">
        <Link href="/kits" className="inline-flex items-center gap-2 hover:text-brand-orange">
          <FacetedGlyph kind="chevron-left" size={12} /> Home
        </Link>
        <span>
          {number} / {KIT_CATEGORIES.length} · {info.name}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-brand-orange">
          <FacetedGlyph kind={online ? 'link' : 'lock'} size={11} /> {online ? 'Online' : 'Local'}
        </span>
      </nav>
      <ListingHeader
        className="mb-0"
        config={{
          title,
          eyebrow: `${tools.length} tools`,
          description: info.description,
          descriptionExtra: (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
              <FacetedGlyph kind={online ? 'link' : 'lock'} size={13} /> {online ? 'Internet required · Public lookups are sent to Monid' : 'Runs in your browser'}
            </p>
          ),
          categoryLabel: 'Category',
          categoryOptions: [],
        }}
        art={
          online ? <SocialArt /> : (
            <FacetedGlyph
              kind={info.icon}
              size={148}
              className="h-[104px] w-[132px] text-brand-orange md:h-[116px] md:w-[148px]"
            />
          )
        }
      />

      {!online && (
        <section aria-labelledby="category-featured">
          <h2 id="category-featured" className={styles.sectionTitle}>
            Featured
          </h2>
          <div className={styles.featuredGrid}>
            {featured.map((kit) => (
              <KitCard key={kit.slug} kit={kit} preview headingLevel={3} />
            ))}
          </div>
        </section>
      )}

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

      <section ref={collection} className="scroll-mt-6" aria-labelledby="category-all-tools">
        {online && (
          <div role="group" aria-label="Filter by platform" className={styles.platforms}>
            {platforms.map(([platform, count]) => {
              const first = tools.find((kit) => inputType(kit) === platform)
              return (
                <button
                  type="button"
                  key={platform}
                  aria-pressed={input === platform}
                  className="liquid-glass-control"
                  onClick={() => {
                    setInput(platform)
                    updateFilters({ input: platform === 'All' ? '' : platform })
                  }}
                >
                  {first ? <SocialLogo slug={first.slug} size={22} /> : <FacetedGlyph kind="grid" size={16} />}
                  {platform}
                  <span>{count}</span>
                </button>
              )
            })}
          </div>
        )}
        <div className={online ? styles.socialToolbar : 'contents'}>
          <div className={styles.collectionHeading}>
            <h2 id="category-all-tools" className={online ? 'sr-only' : styles.sectionTitle}>
              All {info.name}{!online && ' tools'}
            </h2>
            <label className={cn(styles.filter, 'liquid-glass-control')}>
              <FacetedGlyph kind="search" size={14} />
              <input
                type="search"
                aria-label={`Filter ${title}`}
                placeholder={online ? 'Find a tool' : `Filter ${tools.length} tools`}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  updateFilters({ q: event.target.value })
                }}
              />
            </label>
          </div>
          <div className={online ? styles.socialSort : 'mb-6 space-y-3 border-b border-border pb-4'}>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sort tools">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <FacetedGlyph kind="sliders" className="h-3.5 w-3.5" /> Sort
              </span>
              <Dropdown
                label=""
                value={sort}
                options={sortOptions.map((option) => ({ value: option, label: option }))}
                onChange={(value) => {
                  setSort(value as Sort)
                  updateFilters({ sort: value === 'Recommended' ? '' : value })
                }}
              />
              {(query || input !== 'All' || sort !== 'Recommended') && (
                <div className="ml-auto">
                  <ClearButton onClick={clearFilters} />
                </div>
              )}
            </div>
            {!online && inputs.length > 1 && (
              <ChipFilter
                label="Filter by input"
                value={input}
                options={[
                  { value: 'All', label: 'All' },
                  ...inputs.map(([kind, count]) => ({
                    value: kind,
                    label: `Works with ${kind} (${count})`,
                  })),
                ]}
                onChange={(value) => {
                  setInput(value)
                  updateFilters({ input: value === 'All' ? '' : value })
                }}
              />
            )}
          </div>
        </div>
        <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">{filtered.length}</span>{' '}
          {filtered.length === 1 ? 'tool' : 'tools'}
          {query ? ` matching “${query}”` : ''}
          {(!online || pagination.totalPages > 1) && ` · Page ${pagination.page} of ${pagination.totalPages}`}
        </p>
        {filtered.length ? (
          <ul className={styles.toolsGrid}>
            {filtered.slice(pagination.start, pagination.end).map((kit) => (
              <li key={kit.slug} className="min-w-0">
                <KitCard kit={kit} inputLabel={inputType(kit)} headingLevel={3} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="liquid-glass-card rounded-2xl px-6 py-12 text-center">
            <p className="text-sm font-semibold">No matching tools</p>
            <button
              type="button"
              onClick={clearFilters}
              className="liquid-glass-btn mt-4 rounded-xl px-4 py-2 text-xs"
            >
              Clear filters
            </button>
          </div>
        )}
        <KitPagination pagination={pagination} />
      </section>
    </div>
  )
}
