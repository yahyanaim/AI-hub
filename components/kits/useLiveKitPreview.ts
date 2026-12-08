'use client'

import { useEffect, useRef } from 'react'
import type { KitResult } from '@/lib/kits/types'

export function useLiveKitPreview({
  enabled,
  execute,
  onResult,
  onError,
  onPending,
  delay = 250,
}: {
  enabled: boolean
  execute: (signal: AbortSignal) => Promise<KitResult>
  onResult: (result: KitResult) => void
  onError: (message: string) => void
  onPending: (pending: boolean) => void
  delay?: number
}) {
  const current = useRef({ enabled, execute, onResult, onError, onPending })
  current.current = { enabled, execute, onResult, onError, onPending }
  useEffect(() => {
    if (!enabled) {
      current.current.onPending(false)
      return
    }
    const controller = new AbortController()
    let active = true
    const isCurrent = () => active && current.current.enabled && current.current.execute === execute
    current.current.onPending(true)
    const timer = setTimeout(() => {
      // The async boundary also catches synchronous startup failures, such as
      // unavailable workers, and turns them into a visible workspace error.
      void Promise.resolve()
        .then(() => execute(controller.signal))
        .then((result) => {
          if (isCurrent()) {
            current.current.onError('')
            current.current.onResult(result)
          }
        })
        .catch((error) => {
          if (isCurrent() && !controller.signal.aborted)
            current.current.onError(
              error instanceof Error ? error.message : 'Could not update the preview.',
            )
        })
        .finally(() => {
          if (isCurrent()) current.current.onPending(false)
        })
    }, delay)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [enabled, execute, delay])
}
