'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS } from '@/lib/kits/catalog'
import { cn } from '@/lib/utils'
import styles from './kits.module.css'

export function KitsSidebar() {
  const pathname = usePathname()
  const params = useSearchParams()
  const [open, setOpen] = useState(false)
  const links = [
    {
      href: '/kits',
      label: 'Home',
      icon: 'dashboard' as const,
      active: pathname === '/kits' && !params.size,
    },
    {
      href: '/kits?browse=all',
      label: 'All kits',
      icon: 'grid' as const,
      active: pathname === '/kits' && (params.has('browse') || params.has('q')),
    },
    {
      href: '/kits?view=recent',
      label: 'Recent',
      icon: 'clock' as const,
      active: params.get('view') === 'recent',
    },
    {
      href: '/kits?view=favorites',
      label: 'Favorites',
      icon: 'bookmark' as const,
      active: params.get('view') === 'favorites',
    },
  ]
  return (
    <aside className={`${styles.sidebar} liquid-glass-sidebar rounded-2xl`}>
      <div className="flex items-center justify-between gap-2 p-4 pb-3">
        <Link
          href="/kits"
          onClick={() => setOpen(false)}
          className="flex items-center gap-2 text-sm font-bold"
        >
          <span className="liquid-glass-control flex h-8 w-8 items-center justify-center rounded-lg text-brand-orange">
            <FacetedGlyph kind="wrench" size={17} />
          </span>
          Kits <span className="text-[10px] font-medium text-muted-foreground">by AIHubTools</span>
        </Link>
        <button
          type="button"
          aria-label="Toggle Kits navigation"
          aria-expanded={open}
          aria-controls="kits-navigation"
          onClick={() => setOpen(!open)}
          className="rounded-lg p-2 lg:hidden"
        >
          <FacetedGlyph kind={open ? 'close' : 'menu'} size={15} />
        </button>
      </div>
      <div id="kits-navigation" className={cn(styles.sidebarBody, !open && styles.sidebarClosed)}>
        <form
          action="/kits"
          className="liquid-glass-control mx-3 mb-4 flex items-center gap-2 rounded-xl px-3 py-2.5"
        >
          <FacetedGlyph kind="search" size={13} />
          <input
            name="q"
            type="search"
            aria-label="Find a kit from the sidebar"
            placeholder="Find a tool…"
            className="min-w-0 w-full bg-transparent text-xs outline-none"
          />
        </form>
        <nav aria-label="Kits navigation" className="space-y-1 px-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              aria-current={link.active ? 'page' : undefined}
              className={cn(styles.navLink, link.active && styles.navActive)}
            >
              <FacetedGlyph kind={link.icon} size={14} />
              {link.label}
              {link.label === 'All kits' && (
                <span className="ml-auto text-[10px] opacity-60">{KITS.length}</span>
              )}
            </Link>
          ))}
          <p className="px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Categories
          </p>
          {KIT_CATEGORIES.map((category) => {
            const active = pathname.startsWith(`/kits/${category.slug}`)
            return (
              <Link
                key={category.slug}
                href={`/kits/${category.slug}`}
                onClick={() => setOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={cn(styles.navLink, active && styles.navActive)}
              >
                <FacetedGlyph kind={category.icon} size={14} />
                {category.name}
                <span className="ml-auto text-[10px] tabular-nums opacity-60">
                  {KITS.filter((kit) => kit.category === category.slug).length}
                </span>
              </Link>
            )
          })}
        </nav>
        <div className="mx-4 mb-4 mt-5 border-t border-border pt-4 text-[10px] leading-relaxed text-muted-foreground">
          <span className="mb-1 flex items-center gap-1.5 text-foreground">
            <FacetedGlyph kind="lock" size={11} /> A workspace on your device
          </span>
          Free tools. No account required.
        </div>
      </div>
    </aside>
  )
}
