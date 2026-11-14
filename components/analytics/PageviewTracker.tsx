'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

const PING_INTERVAL_MS = 5 * 60 * 1000
const VID_STORAGE_KEY = 'aihunt_tab_vid'
const PING_AT_KEY = 'aihunt_tab_ping_at'

function getOrCreateTabVid(): string | null {
  try {
    let vid = sessionStorage.getItem(VID_STORAGE_KEY)
    if (!vid) {
      vid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      sessionStorage.setItem(VID_STORAGE_KEY, vid)
    }
    return vid
  } catch {
    return null
  }
}

export function PageviewTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin')) return
    const now = Date.now()
    try {
      const lastPing = Number(sessionStorage.getItem(PING_AT_KEY) || '0')
      if (Number.isFinite(lastPing) && now - lastPing < PING_INTERVAL_MS) {
        return
      }
      sessionStorage.setItem(PING_AT_KEY, String(now))
    } catch {
      return
    }

    const vid = getOrCreateTabVid()
    if (!vid) return

    void fetch('/api/analytics/pageview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname, vid }),
      keepalive: true,
    }).catch(() => {})
  }, [pathname])

  return null
}
