'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

const LIVE_HEARTBEAT_MS = 3.5 * 60 * 1000 // 3.5 min (safely inside 5-min LIVE_WINDOW_MS)
const DUPLICATE_PATH_WINDOW_MS = 30_000
const VID_STORAGE_KEY = 'aihunt_vid_v1'
const SEEN_TOTAL_KEY = 'aihunt_seen_total_v1'
const SEEN_DAY_KEY = 'aihunt_seen_day_v1'
const LIVE_PING_AT_KEY = 'aihunt_live_ping_at_v1'

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    try {
      sessionStorage.setItem(key, value)
    } catch {}
  }
}

function getOrCreateStableVid(): string | null {
  let vid = safeStorageGet(VID_STORAGE_KEY)
  if (!vid) {
    vid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    safeStorageSet(VID_STORAGE_KEY, vid)
  }
  return vid
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

function sendBeaconPayload(payload: Record<string, unknown>): void {
  void fetch('/api/analytics/pageview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {})
}

export function PageviewTracker() {
  const pathname = usePathname()
  const lastTrackedRef = useRef<{ path: string; at: number }>({ path: '', at: 0 })

  // Track genuine visible pageviews (skip hidden/prerendered tabs & rapid duplicate reloads)
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return

    const trackIfVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return false
      }
      const now = Date.now()
      if (
        lastTrackedRef.current.path === pathname &&
        now - lastTrackedRef.current.at < DUPLICATE_PATH_WINDOW_MS
      ) {
        return true
      }

      const vid = getOrCreateStableVid()
      if (!vid) return true

      const today = utcDay()
      const isNewVisitor = safeStorageGet(SEEN_TOTAL_KEY) !== '1'
      const isNewDay = safeStorageGet(SEEN_DAY_KEY) !== today
      const lastLiveAt = Number(safeStorageGet(LIVE_PING_AT_KEY) || '0')
      const touchLive = !Number.isFinite(lastLiveAt) || now - lastLiveAt >= LIVE_HEARTBEAT_MS

      lastTrackedRef.current = { path: pathname, at: now }
      if (isNewVisitor) safeStorageSet(SEEN_TOTAL_KEY, '1')
      if (isNewDay) safeStorageSet(SEEN_DAY_KEY, today)
      if (touchLive) safeStorageSet(LIVE_PING_AT_KEY, String(now))

      sendBeaconPayload({
        path: pathname,
        vid,
        isNewVisitor,
        isNewDay,
        touchLive,
      })
      return true
    }

    if (trackIfVisible()) return

    // Tab loaded in background — wait until user actually views it.
    const onVisible = () => {
      if (trackIfVisible()) {
        document.removeEventListener('visibilitychange', onVisible)
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [pathname])

  // Gentle active-tab heartbeat so live visitor count stays accurate without pinging hidden tabs
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      const now = Date.now()
      const lastLiveAt = Number(safeStorageGet(LIVE_PING_AT_KEY) || '0')
      if (Number.isFinite(lastLiveAt) && now - lastLiveAt < LIVE_HEARTBEAT_MS) return
      const vid = getOrCreateStableVid()
      if (!vid) return
      safeStorageSet(LIVE_PING_AT_KEY, String(now))
      sendBeaconPayload({ vid, isHeartbeat: true })
    }, LIVE_HEARTBEAT_MS)
    return () => clearInterval(timer)
  }, [pathname])

  return null
}
