'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { RECENT_KITS, readKitList, saveKitList, useKitPreferences } from '@/lib/kits/preferences'
import type { Kit } from '@/lib/kits/types'
import { KitWorkspace } from './KitWorkspace'
import { KitLatexWorkbench } from './KitLatexWorkbench'
import styles from './workbench.module.css'

export function KitToolFrame({ kit }: { kit: Kit }) {
  const category = KIT_CATEGORIES.find((item) => item.slug === kit.category)!
  const { favorites, toggleFavorite } = useKitPreferences()
  const [relatedOpen, setRelatedOpen] = useState(false)
  const [status, setStatus] = useState('Ready')
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const requestTool = kit.slug === 'http-client'
  useEffect(() => {
    saveKitList(
      RECENT_KITS,
      [kit.slug, ...readKitList(RECENT_KITS).filter((slug) => slug !== kit.slug)].slice(0, 24),
    )
  }, [kit.slug])
  return (
    <section className={styles.toolFrame} aria-label={`${kit.name} workspace`}>
      <header className={styles.toolHeader}>
        <span className="liquid-glass-control flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-brand-orange">
          <FacetedGlyph kind={category.icon} size={20} />
        </span>
        <div className={styles.toolTitle}>
          <nav aria-label="Breadcrumb">
            <Link href={`/kits/${kit.category}`}>{category.name}</Link>
          </nav>
          <h1>{kit.name}</h1>
        </div>
        <button
          type="button"
          onClick={() => toggleFavorite(kit.slug)}
          aria-label={`${favorites.includes(kit.slug) ? 'Remove from' : 'Add to'} favorites`}
          aria-pressed={favorites.includes(kit.slug)}
          className={styles.iconButton}
          data-active={favorites.includes(kit.slug)}
        >
          <FacetedGlyph kind="bookmark" size={16} />
        </button>
        <button
          type="button"
          onClick={() => setRelatedOpen((value) => !value)}
          aria-label="Related tools"
          aria-expanded={relatedOpen}
          aria-controls="kit-related-tools"
          className={styles.relatedButton}
        >
          <FacetedGlyph kind="grid" size={14} />
          <span>Related</span>
        </button>
        <div ref={setToolbar} className={styles.headerActions} aria-label="Tool actions" />
        <span className={styles.localBadge}>
          <FacetedGlyph kind={requestTool ? 'link' : 'lock'} size={10} />
          <span>{requestTool ? 'Browser request' : 'Local'}</span>
        </span>
      </header>
      {relatedOpen && (
        <nav id="kit-related-tools" aria-label="Related tools" className={styles.relatedPanel}>
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold">More {category.name.toLowerCase()} tools</h2>
            <button
              type="button"
              aria-label="Close related tools"
              onClick={() => setRelatedOpen(false)}
              className={styles.iconButton}
            >
              <FacetedGlyph kind="close" size={13} />
            </button>
          </div>
          <div className="grid gap-1 sm:grid-cols-2">
            {KITS.filter((item) => item.category === kit.category && item.slug !== kit.slug)
              .slice(0, 16)
              .map((item) => (
                <Link
                  key={item.slug}
                  href={kitHref(item)}
                  prefetch={false}
                  className="rounded-lg px-3 py-2 text-xs hover:bg-secondary/70"
                >
                  {item.name}
                </Link>
              ))}
          </div>
          <Link
            href={`/kits/${kit.category}`}
            className="mt-4 inline-flex text-xs font-semibold text-brand-orange"
          >
            All {category.name.toLowerCase()} tools →
          </Link>
        </nav>
      )}
      <div className={styles.workspaceBody}>
        {kit.slug === 'latex-editor' ? (
          <KitLatexWorkbench />
        ) : (
          <KitWorkspace
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        )}
      </div>
      {kit.slug !== 'latex-editor' && (
        <footer className={styles.workspaceStatus}>
          <span role="status" className="flex min-w-0 items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-orange/70" />
            <span className="truncate">{status}</span>
          </span>
          <span>
            {requestTool
              ? 'Requests go only to the endpoint you choose'
              : 'Runs in your browser · Files stay on this device'}
          </span>
        </footer>
      )}
    </section>
  )
}
