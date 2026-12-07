'use client'

import { useEffect, useState } from 'react'
import { useApp } from '@/lib/store'
import { kitItemId, kitsForActivity } from './interactions'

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
  const { currentUser, importKitBookmarks } = useApp()
  const [legacyFavorites, setLegacyFavorites] = useState<string[]>([])
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    const sync = () => {
      setLegacyFavorites(readKitList(FAVORITE_KITS))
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
  useEffect(() => {
    if (!currentUser) return
    const legacy = readKitList(FAVORITE_KITS)
    if (!legacy.length) return
    importKitBookmarks(kitsForActivity(legacy.map(kitItemId)).map((kit) => kit.id))
    saveKitList(FAVORITE_KITS, [])
  }, [currentUser, importKitBookmarks])
  const favorites = currentUser
    ? kitsForActivity(currentUser.bookmarkedItems).map((kit) => kit.slug)
    : legacyFavorites
  return { favorites, recent }
}
