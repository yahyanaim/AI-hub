'use client'

import { useCallback, useEffect, useRef } from 'react'
import type { DataStudioRequest } from '@/lib/kits/data-studio'

export function useDataStudioWorker() {
  const worker = useRef<Worker | null>(null)
  const nextId = useRef(0)
  const pending = useRef(
    new Map<
      number,
      {
        resolve: (value: unknown) => void
        reject: (error: Error) => void
        timer: ReturnType<typeof setTimeout>
      }
    >(),
  )
  useEffect(() => {
    const requests = pending.current
    return () => {
      worker.current?.terminate()
      worker.current = null
      for (const request of requests.values()) {
        clearTimeout(request.timer)
        request.reject(new Error('The workspace was closed.'))
      }
      requests.clear()
    }
  }, [])
  return useCallback(async <T>(request: DataStudioRequest): Promise<T> => {
    if (!worker.current) {
      const instance = new Worker(
        new URL('../../../lib/kits/data-studio-worker.ts', import.meta.url),
        { type: 'module' },
      )
      const rejectAll = (message: string) => {
        instance.terminate()
        if (worker.current === instance) worker.current = null
        for (const request of pending.current.values()) {
          clearTimeout(request.timer)
          request.reject(new Error(message))
        }
        pending.current.clear()
      }
      instance.onmessage = ({ data }) => {
        const request = pending.current.get(data.id)
        if (!request) return
        clearTimeout(request.timer)
        pending.current.delete(data.id)
        if (data.error) request.reject(new Error(data.error))
        else request.resolve(data.result)
      }
      instance.onerror = () =>
        rejectAll('The data worker stopped. Try a smaller file or reopen the workspace.')
      instance.onmessageerror = () => rejectAll('The data worker could not read this message.')
      worker.current = instance
    }
    const id = ++nextId.current
    return new Promise<T>((resolve, reject) => {
      const instance = worker.current!
      const timer = setTimeout(() => {
        instance.terminate()
        if (worker.current === instance) worker.current = null
        for (const request of pending.current.values()) {
          clearTimeout(request.timer)
          request.reject(new Error('The operation reached the 45-second limit.'))
        }
        pending.current.clear()
      }, 45000)
      pending.current.set(id, { resolve: (value) => resolve(value as T), reject, timer })
      try {
        instance.postMessage({ id, request })
      } catch (error) {
        clearTimeout(timer)
        pending.current.delete(id)
        reject(error instanceof Error ? error : new Error('Could not send data to the worker.'))
      }
    })
  }, [])
}
