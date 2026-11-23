'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { useApp, notificationHref, type AppNotification } from '@/lib/store'
import { cn, relativeTime } from '@/lib/utils'
import { Logo } from '@/components/ui/Logo'
import { PushSubscribeButton } from '@/components/layout/PushSubscribeButton'

const LABELS: Record<AppNotification['itemType'], string> = {
  tool: 'AI Tool added',
  devtool: 'Dev Tool added',
  repo: 'Editing Tool added',
  offer: 'Offer added',
}

const CATALOG_LABELS: Record<AppNotification['itemType'], string> = {
  tool: 'New AI Tool',
  devtool: 'New Dev Tool',
  repo: 'New Editing Tool',
  offer: 'New Offer',
}

const labelFor = (n: AppNotification) =>
  (n.source === 'catalog' ? CATALOG_LABELS : LABELS)[n.itemType]

/** Short two-tone chime via Web Audio (no asset, no autoplay policy issue
 * after a user gesture — submissions happen on click so the context resumes). */
function playNotificationSound() {
  try {
    const w = window as Window & { webkitAudioContext?: typeof AudioContext }
    const Ctx = window.AudioContext ?? w.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)
    osc.frequency.setValueAtTime(1174.7, ctx.currentTime + 0.12)
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.5)
    osc.onended = () => ctx.close().catch(() => {})
  } catch {}
}

export function NotificationBell() {
  const router = useRouter()
  const {
    currentUser,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    tools,
    devTools,
    repos,
    offers,
  } = useApp()
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 76, right: 16 })
  // The push opt-in row is admin-only: visitors never see it, so only the
  // admin's devices receive "new tool" pushes for now.
  const [isAdmin, setIsAdmin] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const updatePosition = useCallback(() => {
    const el = btnRef.current
    if (!el || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const panelWidth = Math.min(400, window.innerWidth - 24)
    const rawRight = window.innerWidth - rect.right
    const maxRight = Math.max(12, window.innerWidth - panelWidth - 12)
    setCoords({
      top: Math.round(rect.bottom + 12),
      right: Math.round(Math.min(Math.max(12, rawRight), maxRight)),
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, updatePosition])

  // Notifications are a signed-in feature: signed-out visitors get no bell,
  // no sound, nothing. Hook order stays stable — the gate sits below all hooks.
  const prevUnreadRef = useRef<number | null>(null)

  // Chime whenever the unread count GROWS (a new item was just submitted or
  // arrived via another tab). The first observed value is skipped so a page
  // load with old unread entries never beeps on open.
  useEffect(() => {
    const prev = prevUnreadRef.current
    prevUnreadRef.current = unreadNotificationCount
    if (prev === null) return
    if (unreadNotificationCount > prev) playNotificationSound()
  }, [unreadNotificationCount])

  // Reset the panel when signed out.
  useEffect(() => {
    if (!currentUser) setOpen(false)
  }, [currentUser])

  // Admin check for the push opt-in row (verifies the HttpOnly JWT cookie).
  // Only check when signed in and cache per-session to avoid hitting the
  // serverless endpoint on every page navigation.
  useEffect(() => {
    if (!currentUser) {
      setIsAdmin(false)
      return
    }
    try {
      const cached = sessionStorage.getItem('aihub_admin_ping_v1')
      if (cached) {
        const parsed = JSON.parse(cached) as { v?: boolean; ts?: number }
        if (typeof parsed.v === 'boolean' && typeof parsed.ts === 'number' && Date.now() - parsed.ts < 10 * 60_000) {
          setIsAdmin(parsed.v)
          return
        }
      }
    } catch {}
    let alive = true
    fetch('/api/admin/ping')
      .then((r) => {
        const ok = r.ok
        if (alive) setIsAdmin(ok)
        try {
          sessionStorage.setItem('aihub_admin_ping_v1', JSON.stringify({ v: ok, ts: Date.now() }))
        } catch {}
      })
      .catch(() => {
        if (alive) setIsAdmin(false)
      })
    return () => {
      alive = false
    }
  }, [currentUser])

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (rootRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!currentUser) return null

  // Belt-and-braces ordering: the newest entry always reads first, no matter
  // how the stored list was merged.
  const sorted = [...notifications].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )

  const openNotification = (n: AppNotification) => {
    markNotificationRead(n.id)
    setOpen(false)
    router.push(notificationHref(n))
  }

  // Real item favicon/logo for the notification row, resolved from the data
  // lists by slug (types Tool/DevTool/Repo/Offer all carry logoUrl).
  const logoFor = (n: AppNotification): string | undefined => {
    switch (n.itemType) {
      case 'tool':
        return tools.find((t) => t.slug === n.slug)?.logoUrl
      case 'devtool':
        return devTools.find((d) => d.slug === n.slug)?.logoUrl
      case 'offer':
        return offers.find((o) => o.slug === n.slug)?.logoUrl
      default:
        return repos.find((r) => r.slug === n.slug)?.logoUrl
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          updatePosition()
          setOpen((o) => !o)
        }}
        className={cn(
          'relative inline-flex size-9 items-center justify-center rounded-full transition-all',
          open
            ? 'liquid-glass-pill-active text-brand-orange'
            : 'text-muted-foreground hover:bg-white/60 hover:text-foreground dark:hover:bg-white/10'
        )}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifications${unreadNotificationCount ? ` (${unreadNotificationCount} unread)` : ''}`}
        title="Notifications"
      >
        <FacetedGlyph kind="bell" className="h-4 w-4" />
        {unreadNotificationCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm">
            {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {mounted
        ? createPortal(
            <AnimatePresence>
              {open && (
                <>
                  <motion.div
                    key="notif-scrim"
                    aria-hidden="true"
                    onClick={() => setOpen(false)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="fixed inset-0 z-30 bg-slate-950/16 backdrop-blur-[2px] dark:bg-black/42"
                  />

                  <motion.div
                    key="notif-popover"
                    ref={panelRef}
                    role="dialog"
                    aria-label="Notifications"
                    style={{ top: coords.top, right: coords.right }}
                    initial={{ opacity: 0, scale: 0.92, y: -10, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.95, y: -8, filter: 'blur(4px)' }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                    className="liquid-glass-popover fixed z-50 w-[min(25rem,calc(100vw-1.5rem))] origin-top-right overflow-hidden rounded-3xl !shadow-[0_28px_64px_-16px_rgba(15,23,42,0.32)] dark:!shadow-[0_32px_72px_-16px_rgba(0,0,0,0.82)]"
                  >
                    <div className="flex items-center justify-between border-b border-white/55 px-4 py-3 dark:border-white/10">
                      <span className="text-sm font-semibold text-foreground">Notifications</span>
                      <div className="flex items-center gap-2.5">
                        {notifications.length > 0 && (
                          <>
                            {unreadNotificationCount > 0 && (
                              <button
                                onClick={markAllNotificationsRead}
                                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                                title="Mark all as read"
                              >
                                <FacetedGlyph kind="check" className="h-3 w-3" />
                                Mark all read
                              </button>
                            )}
                            <button
                              onClick={clearNotifications}
                              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-red-500"
                              title="Clear all notifications"
                            >
                              <FacetedGlyph kind="trash" className="h-3 w-3" />
                              Clear
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {isAdmin ? (
                      <div className="flex items-center justify-between gap-2 border-b border-white/55 px-4 py-2.5 dark:border-white/10">
                        <span className="text-xs font-medium text-muted-foreground">Push for new tools</span>
                        <PushSubscribeButton />
                      </div>
                    ) : null}

                    {sorted.length === 0 ? (
                      <p className="flex min-h-24 items-center justify-center px-4 py-6 text-center text-xs text-muted-foreground">
                        Nothing here yet.
                      </p>
                    ) : (
                      <ul className="max-h-[min(22rem,58vh)] overflow-y-auto overscroll-contain p-1.5">
                        {sorted.map((n) => (
                          <li key={n.id}>
                            <button
                              onClick={() => openNotification(n)}
                              className={cn(
                                'flex w-full items-start gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-all hover:bg-white/60 dark:hover:bg-white/10',
                                !n.read && 'bg-brand-orange/8'
                              )}
                            >
                              <Logo
                                src={logoFor(n)}
                                name={n.name}
                                size={28}
                                className="mt-0.5 size-7 shrink-0 rounded-lg"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-medium text-muted-foreground">
                                    {labelFor(n)}
                                  </span>
                                  {!n.read && (
                                    <span className="size-1.5 shrink-0 rounded-full bg-brand-orange" aria-label="Unread" />
                                  )}
                                </span>
                                <span className="mt-0.5 block truncate text-sm font-medium text-foreground">
                                  {n.name}
                                </span>
                                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                  {relativeTime(n.createdAt)}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>,
            document.body
          )
        : null}
    </div>
  )
}
