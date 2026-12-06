'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { cn } from '@/lib/utils'
import { KIT_SIDEBAR_STARTERS } from '@/lib/kits/workbench'
import styles from './workbench.module.css'

export function KitsSidebar({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean
  onToggle: () => void
  onNavigate: () => void
}) {
  const pathname = usePathname()
  const params = useSearchParams()
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const navigation = useRef<HTMLElement>(null)
  useEffect(() => {
    const category = pathname.split('/')[2]
    if (!category) return
    setExpanded({ [category]: true })
    const frame = requestAnimationFrame(() =>
      navigation.current
        ?.querySelector('[data-active-kit="true"]')
        ?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [pathname])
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
  const normalized = query.trim().toLowerCase()
  const navigate = () => {
    setQuery('')
    onNavigate()
  }
  return (
    <aside
      id="kits-sidebar"
      aria-label="Kits sidebar"
      className={cn(styles.appSidebar, 'liquid-glass-sidebar')}
    >
      <div className={styles.sidebarBrand}>
        <Link
          href="/kits"
          onClick={navigate}
          aria-label="Kits by AIHubTools"
          className="flex min-w-0 items-center gap-2.5"
        >
          <span className="liquid-glass-control flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-brand-orange">
            <FacetedGlyph kind="wrench" size={18} />
          </span>
          <span className={styles.sidebarLabel}>
            <strong className="block text-sm">AIHubTools</strong>
            <span className="text-[10px] text-muted-foreground">Kits workspace</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand Kits sidebar' : 'Collapse Kits sidebar'}
          className={cn(styles.iconButton, styles.desktopCollapse)}
        >
          <FacetedGlyph kind={collapsed ? 'chevron-right' : 'panel-close'} size={15} />
        </button>
        <button
          type="button"
          onClick={onNavigate}
          aria-label="Close Kits navigation"
          className={cn(styles.iconButton, styles.mobileClose)}
        >
          <FacetedGlyph kind="close" size={15} />
        </button>
      </div>
      <div className={styles.sidebarSearch}>
        <FacetedGlyph kind="search" size={14} />
        <input
          id="kits-sidebar-search"
          type="search"
          value={query}
          onChange={(event) => {
            if (collapsed) onToggle()
            setQuery(event.target.value)
          }}
          aria-label="Find a kit from the sidebar"
          placeholder="Search tools…"
          className={styles.sidebarLabel}
        />
      </div>
      <nav ref={navigation} aria-label="Kits navigation" className={styles.sidebarScroll}>
        <div className="mb-5 space-y-1">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={navigate}
              title={link.label}
              aria-current={link.active ? 'page' : undefined}
              className={cn(styles.navLink, link.active && styles.navActive)}
            >
              <FacetedGlyph kind={link.icon} size={15} />
              <span className={styles.sidebarLabel}>{link.label}</span>
              {link.label === 'All kits' && (
                <span className={cn(styles.sidebarLabel, 'ml-auto text-[10px] opacity-60')}>
                  {KITS.length}
                </span>
              )}
            </Link>
          ))}
        </div>
        <p
          className={cn(
            styles.sidebarLabel,
            'mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground',
          )}
        >
          Tools
        </p>
        {KIT_CATEGORIES.map((category) => {
          const all = KITS.filter((kit) => kit.category === category.slug)
          const featured = (KIT_SIDEBAR_STARTERS[category.slug] || []).flatMap((slug) =>
            all.filter((kit) => kit.slug === slug),
          )
          const current = all.find((kit) => pathname === kitHref(kit))
          const shortcuts = featured.length ? featured : all.slice(0, 3)
          const tools = normalized
            ? all.filter((kit) => (kit.name + ' ' + kit.slug).toLowerCase().includes(normalized))
            : current && !shortcuts.some((kit) => kit.slug === current.slug)
              ? [...shortcuts, current]
              : shortcuts
          if (normalized && !tools.length) return null
          const active = pathname.startsWith('/kits/' + category.slug)
          const isOpen = !collapsed && (normalized ? true : (expanded[category.slug] ?? active))
          return (
            <div key={category.slug} className="mb-1">
              <div className={cn(styles.categoryRow, active && styles.navActive)}>
                <Link
                  href={'/kits/' + category.slug}
                  title={category.name}
                  onClick={navigate}
                  className={styles.categoryLink}
                >
                  <FacetedGlyph kind={category.icon} size={15} />
                  <span className={styles.sidebarLabel}>{category.name}</span>
                  <span
                    className={cn(
                      styles.sidebarLabel,
                      'ml-auto text-[10px] tabular-nums opacity-60',
                    )}
                  >
                    {all.length}
                  </span>
                </Link>
                {!collapsed && (
                  <button
                    type="button"
                    aria-label={(isOpen ? 'Collapse ' : 'Expand ') + category.name}
                    aria-expanded={isOpen}
                    onClick={() => setExpanded((value) => ({ ...value, [category.slug]: !isOpen }))}
                    className={styles.categoryToggle}
                  >
                    <FacetedGlyph kind={isOpen ? 'chevron-down' : 'chevron-right'} size={9} />
                  </button>
                )}
              </div>
              {isOpen && (
                <ul className={styles.toolLinks}>
                  {tools.map((kit) => (
                    <li key={kit.slug}>
                      <Link
                        href={kitHref(kit)}
                        prefetch={false}
                        onClick={navigate}
                        aria-current={pathname === kitHref(kit) ? 'page' : undefined}
                        data-active-kit={pathname === kitHref(kit) ? 'true' : undefined}
                        className={cn(
                          styles.toolLink,
                          pathname === kitHref(kit) && styles.toolLinkActive,
                        )}
                      >
                        {kit.name}
                      </Link>
                    </li>
                  ))}
                  {!normalized && (
                    <li>
                      <Link
                        href={'/kits/' + category.slug}
                        onClick={navigate}
                        className={cn(styles.toolLink, 'font-medium')}
                      >
                        All {all.length} →
                      </Link>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )
        })}
        {normalized &&
          !KITS.some((kit) => (kit.name + ' ' + kit.slug).toLowerCase().includes(normalized)) && (
            <p className="px-3 py-6 text-xs text-muted-foreground">No tools found.</p>
          )}
      </nav>
      <footer className={styles.sidebarFooter}>
        <Link href="/" title="Back to AIHubTools" className={styles.backToSite}>
          <FacetedGlyph kind="chevron-left" size={13} />
          <span className={styles.sidebarLabel}>Back to AIHubTools</span>
        </Link>
        <div className="flex items-center justify-between gap-2">
          <div className={cn(styles.sidebarLabel, 'flex gap-3 text-[10px] text-muted-foreground')}>
            <Link href="/support">Support</Link>
            <Link href="/privacy">Privacy</Link>
          </div>
          <ThemeToggle />
        </div>
      </footer>
    </aside>
  )
}
