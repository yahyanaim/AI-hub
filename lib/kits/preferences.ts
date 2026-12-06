'use client'

import { useEffect, useState } from 'react'

export const FAVORITE_KITS = 'aihubtools-kits-favorites'
export const RECENT_KITS = 'aihubtools-kits-recent'
const CHANGE_EVENT = 'aihubtools-kits-preferences'

export function readKitList(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function saveKitList(key: string, value: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    window.dispatchEvent(new Event(CHANGE_EVENT))
  } catch {
    /* Preferences are optional when browser storage is unavailable. */
  }
}

export function useKitPreferences() {
  const [favorites, setFavorites] = useState<string[]>([])
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    const sync = () => {
      setFavorites(readKitList(FAVORITE_KITS))
      setRecent(readKitList(RECENT_KITS))
    }
    sync()
    window.addEventListener('storage', sync)
    window.addEventListener(CHANGE_EVENT, sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener(CHANGE_EVENT, sync)
    }
  }, [])
  function toggleFavorite(slug: string) {
    const current = readKitList(FAVORITE_KITS)
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug]
    saveKitList(FAVORITE_KITS, next)
    setFavorites(next)
  }
  return { favorites, recent, toggleFavorite }
}
