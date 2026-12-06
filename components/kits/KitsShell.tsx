'use client'

import { Suspense, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KitsSidebar } from './KitsSidebar'
import styles from './workbench.module.css'

export function KitsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)')
    const update = () => setCompact(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const toolPage = pathname.split('/').filter(Boolean).length > 2
  useEffect(() => setMobileOpen(false), [pathname])
  useEffect(() => {
    if (!mobileOpen) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [mobileOpen])
  return (
    <div className={styles.appShell} data-collapsed={collapsed} data-mobile-open={mobileOpen}>
      <header className={styles.mobileHeader}>
        <button
          type="button"
          aria-label="Open Kits navigation"
          aria-expanded={mobileOpen}
          aria-controls="kits-sidebar"
          onClick={() => setMobileOpen(true)}
          className={styles.iconButton}
        >
          <FacetedGlyph kind="menu" size={18} />
        </button>
        <Link href="/kits" className="text-sm font-bold">
          Kits <span className="text-brand-orange">by AIHubTools</span>
        </Link>
      </header>
      {mobileOpen && (
        <button
          type="button"
          className={styles.navBackdrop}
          aria-label="Close Kits navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <Suspense fallback={<aside className={styles.appSidebar} />}>
        <KitsSidebar
          collapsed={compact ? false : collapsed}
          onToggle={() => setCollapsed((value) => !value)}
          onNavigate={() => setMobileOpen(false)}
        />
      </Suspense>
      <div className={toolPage ? styles.toolPage : styles.directoryPage} id="kits-content">
        {children}
      </div>
    </div>
  )
}
