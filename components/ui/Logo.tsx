'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

interface LogoProps {
  src?: string
  name: string
  size?: number
  className?: string
  onUnavailable?: () => void
}

export function Logo({ src, name, size = 48, className, onUnavailable }: LogoProps) {
  const initial = (name?.[0] ?? '?').toUpperCase()
  const cleanSrc = typeof src === 'string' ? src.trim() : ''
  const [loadState, setLoadState] = useState({ src: '', attempt: 0 })
  const attempt = loadState.src === cleanSrc ? loadState.attempt : 0
  // Retry a failed favicon through the other provider, then show the
  // existing initials tile. Never substitute the generic GitHub icon.
  let alternate = ''
  try {
    const parsed = new URL(cleanSrc)
    if (parsed.hostname === 'icons.duckduckgo.com') {
      const match = parsed.pathname.match(/^\/ip3\/([a-z0-9.-]+)\.ico$/i)
      const domain = match?.[1]
      if (domain) alternate = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(domain) + '&sz=128'
    } else if (parsed.hostname === 'www.google.com' && parsed.pathname === '/s2/favicons') {
      const domain = parsed.searchParams.get('domain')
      if (domain && /^[a-z0-9.-]+$/i.test(domain)) alternate = 'https://icons.duckduckgo.com/ip3/' + domain + '.ico'
    }
  } catch {
    // Local asset paths and empty sources do not require a remote retry.
  }
  const imageSrc = attempt === 0 ? cleanSrc : alternate
  const showFallback = !cleanSrc || cleanSrc.includes('placeholder') || attempt > 1 || !imageSrc
  useEffect(() => {
    if (showFallback) onUnavailable?.()
  }, [showFallback, onUnavailable])
  if (showFallback) {
    if (onUnavailable) return null
    return (
      <div
        className={cn(
          'flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-orange/20 to-brand-orange/5 font-heading text-lg font-bold text-foreground',
          className
        )}
        style={{ width: size, height: size }}
      >
        {initial}
      </div>
    )
  }
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card',
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- remote favicons from arbitrary allowlisted hosts; optimization not worth the config churn */}
      <img
        key={imageSrc}
        src={imageSrc}
        alt={`${name} logo`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full bg-white object-contain p-1.5"
        onError={() => setLoadState({ src: cleanSrc, attempt: attempt + 1 })}
      />
    </div>
  )
}
