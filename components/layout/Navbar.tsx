'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useEffect, useRef } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import { SupportArt } from '@/components/ui/SupportArt'
import { useApp } from '@/lib/store'
import { Avatar } from '@/components/ui/Avatar'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { NotificationBell } from '@/components/layout/NotificationBell'

/** All catalogue pages grouped behind a single desktop nav selector. */
const TOOLS_SELECTOR = [
  { href: '/tools', label: 'AI Tools' },
  { href: '/dev-tools', label: 'Dev Tools' },
  { href: '/edittools', label: 'Editing Tools' },
]

const NAV_LINKS = [
  { href: '/courses', label: 'Courses' },
  { href: '/offers', label: 'Offers' },
  { href: '/find-by-goal', label: 'Find by Goal' },
  { href: '/support', label: 'Support' },
]

export function Navbar() {
  const pathname = usePathname()
  const { currentUser, setAuthModalOpen, signOut, setPaletteOpen } = useApp()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [mobileToolsOpen, setMobileToolsOpen] = useState(true)
  const toolsRef = useRef<HTMLDivElement>(null)
  // Global search lives on every page except /support.
  const showSearch = pathname !== '/support'
  const toolsActive = TOOLS_SELECTOR.some(
    (t) => pathname === t.href || pathname?.startsWith(t.href)
  )

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  // Close the tools selector on outside click / Escape.
  useEffect(() => {
    if (!toolsOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [toolsOpen])

  return (
    <header className="sticky top-0 z-40 bg-gradient-to-b from-background/90 via-background/55 to-transparent px-3 pb-1 pt-3 sm:px-5 sm:pt-4">
      <div className="liquid-glass-nav mx-auto flex w-full max-w-7xl items-center gap-4 rounded-[22px] px-4 py-2">
        {/* Left side: Logo */}
        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-foreground"
            aria-label="AI Hunt home"
          >
            <span className="flex h-11 w-20 items-center justify-center overflow-hidden rounded-xl bg-transparent transition-transform group-hover:scale-105 dark:bg-white/95 dark:px-2 dark:py-1 dark:shadow-sm sm:h-12 sm:w-24">
              <Image src="/logo.png" alt="AI Hunt" width={88} height={44} priority className="h-full w-full object-contain" />
            </span>
          </Link>

          {/* Desktop nav */}
          <nav aria-label="Primary" className="ml-4 hidden items-center gap-1 lg:flex">
            {/* Grouped catalogue selector: AI Tools / Dev Tools / Editing Tools */}
            <div ref={toolsRef} className="relative">
              <button
                onClick={() => setToolsOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={toolsOpen}
                className={cn(
                  'flex items-center gap-1 rounded-full px-3.5 py-2 text-sm transition-all',
                  toolsActive
                    ? 'liquid-glass-pill-active font-semibold text-foreground'
                    : 'text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10'
                )}
              >
                AI Tools
                <FacetedGlyph kind="chevron-down"
                  className={cn(
                    'h-3.5 w-3.5 transition-transform',
                    toolsOpen && 'rotate-180'
                  )}
                />
              </button>
              <div
                aria-hidden={!toolsOpen}
                className={cn(
                  'liquid-glass-popover absolute left-0 top-11 z-50 w-44 overflow-hidden rounded-2xl p-1.5 transition-opacity',
                  toolsOpen ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'
                )}
              >
                {TOOLS_SELECTOR.map((t) => {
                  const active = pathname === t.href || pathname?.startsWith(t.href)
                  return (
                    <Link
                      key={t.href}
                      href={t.href}
                      tabIndex={toolsOpen ? 0 : -1}
                      onClick={() => setToolsOpen(false)}
                      className={cn(
                        'block rounded-lg px-3 py-2 text-sm transition-colors',
                        active
                          ? 'bg-secondary font-semibold text-foreground'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                      )}
                    >
                      {t.label}
                    </Link>
                  )
                })}
              </div>
            </div>
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href ||
                (link.href !== '/' && pathname?.startsWith(link.href))
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm transition-all',
                    active
                      ? 'liquid-glass-pill-active font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10'
                  )}
                >
                  {link.href === '/support' && <SupportArt kind="coffee" size={20} className="h-5 w-5" />}
                  {link.label}
                </Link>
              )
            })}
          </nav>
        </div>

        {/* Right side: actions */}
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <NotificationBell />

          {/* Global search (opens the command palette) */}
          {showSearch && (
            <button
              onClick={() => setPaletteOpen(true)}
              aria-label="Search tools"
              className="liquid-glass-control hidden h-9 items-center gap-2 rounded-full px-3.5 text-sm text-muted-foreground transition-all hover:text-foreground sm:inline-flex"
            >
              <FacetedGlyph kind="search" className="h-4 w-4" />
              <span className="hidden lg:inline">Search…</span>
              <kbd className="hidden rounded-md border border-border/80 bg-background/70 px-1.5 py-0.5 font-sans text-[11px] xl:inline-block">
                ⌘K
              </kbd>
            </button>
          )}

          {/* Submit button */}
          <Link href="/submit" className="liquid-glass-btn-accent group/nav-submit hidden h-9 items-center rounded-full px-3.5 text-sm font-semibold sm:inline-flex">
            <FacetedGlyph kind="plus" className="mr-1 h-4 w-4 group-hover/nav-submit:hidden" />
            <FacetedGlyph kind="plus" onAccent className="mr-1 hidden h-4 w-4 group-hover/nav-submit:block" />
            Submit
          </Link>

          {/* Auth */}
          {currentUser ? (
            <div className="flex items-center gap-1">
              <Link
                href={`/profile/${currentUser.username}`}
                className="rounded-xl ring-2 ring-transparent transition hover:ring-brand-orange/40"
                aria-label="Your profile"
              >
                <Avatar
                  name={currentUser.displayName}
                  src={currentUser.avatarUrl}
                  size={32}
                />
              </Link>
              <button
                onClick={async () => {
                  await signOut()
                  router.push('/')
                  router.refresh()
                }}
                className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Sign out"
                title="Sign out"
              >
                <FacetedGlyph kind="logout" className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className="btn-primary h-9 rounded-full px-4 py-0 text-sm font-semibold"
            >
              Sign in
            </button>
          )}

          {/* Mobile menu toggle */}
          <button
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex size-9 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted lg:hidden"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-controls="mobile-nav"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <FacetedGlyph kind="close" className="h-5 w-5" /> : <FacetedGlyph kind="menu" className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div id="mobile-nav" className="liquid-glass-popover mx-auto mt-2 w-full max-w-7xl rounded-[22px] p-2.5 lg:hidden">
          <nav className="flex flex-col gap-1">
            {showSearch && (
              <button
                onClick={() => {
                  setMobileOpen(false)
                  setPaletteOpen(true)
                }}
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <FacetedGlyph kind="search" className="h-4 w-4" /> Search
              </button>
            )}
            {/* Mobile mirror of the desktop tools selector */}
            <div className="overflow-hidden rounded-xl border border-border bg-secondary/40">
              <button
                onClick={() => setMobileToolsOpen((o) => !o)}
                aria-expanded={mobileToolsOpen}
                className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left"
              >
                <span className="flex size-7 items-center justify-center rounded-lg bg-brand-orange/10">
                  <FacetedGlyph kind="sparkles" className="h-4 w-4 text-brand-orange" />
                </span>
                <span className="flex-1 text-sm font-semibold text-foreground">
                  AI Tools
                </span>
                <span className="rounded-full bg-brand-orange/10 px-2 py-0.5 text-[11px] font-semibold text-brand-orange">
                  3
                </span>
                <FacetedGlyph kind="chevron-down"
                  className={cn(
                    'h-4 w-4 text-muted-foreground transition-transform',
                    mobileToolsOpen && 'rotate-180'
                  )}
                />
              </button>
              {mobileToolsOpen && (
                <div className="border-t border-border/70 p-1">
                  {TOOLS_SELECTOR.map((link) => {
                    const active =
                      pathname === link.href || pathname?.startsWith(link.href)
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                          active
                            ? 'bg-secondary text-foreground'
                            : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground'
                        )}
                      >
                        {link.label}
                        <FacetedGlyph kind="chevron-right" className="h-3.5 w-3.5 opacity-50" />
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="block rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/submit"
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-brand-orange hover:bg-secondary"
            >
              <FacetedGlyph kind="sparkles" className="h-4 w-4" /> Submit
            </Link>
          </nav>
        </div>
      )}
    </header>
  )
}
