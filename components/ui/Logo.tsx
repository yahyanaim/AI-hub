'use client'

import { useState } from 'react'
import { Bot, Code2, Database, FileText, Globe, Image, Layers, Music, Package, Palette, Video, BookOpen, Shield, Terminal } from 'lucide-react'
import { cn } from '@/lib/utils'

interface LogoProps {
  src?: string
  name: string
  size?: number
  className?: string
  website?: string
  category?: string
}

// Do not request GitHub's favicon for third-party repositories.
const repositoryHosts = new Set(['github.com', 'gitlab.com', 'codeberg.org', 'bitbucket.org'])
function siteHost(value?: string): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    return url.protocol === 'https:' && /^[a-z0-9.-]+$/.test(host) && !repositoryHosts.has(host) ? host : ''
  } catch {
    return ''
  }
}

function logoCandidates(src?: string, website?: string): string[] {
  const clean = typeof src === 'string' ? src.trim() : ''
  const candidates: string[] = []
  if (clean && !clean.includes('placeholder')) candidates.push(clean)

  const addFavicons = (domain: string) => {
    if (!/^[a-z0-9.-]+$/i.test(domain) || repositoryHosts.has(domain.replace(/^www\./, ''))) return
    candidates.push('https://www.google.com/s2/favicons?domain=' + encodeURIComponent(domain) + '&sz=128')
    candidates.push('https://icons.duckduckgo.com/ip3/' + domain + '.ico')
  }

  // The existing image takes priority. Recover its provider domain if possible,
  // then try the listing's official website instead of falling back to a letter.
  try {
    const url = new URL(clean)
    if (url.hostname === 'icons.duckduckgo.com') {
      const domain = url.pathname.match(/^\/ip3\/([a-z0-9.-]+)\.ico$/i)?.[1]
      if (domain) addFavicons(domain)
    } else if (url.hostname === 'www.google.com' && url.pathname === '/s2/favicons') {
      const domain = url.searchParams.get('domain')
      if (domain) addFavicons(domain)
    }
  } catch {
    // Relative paths and empty sources are supported.
  }

  const host = siteHost(website)
  if (host) addFavicons(host)
  return Array.from(new Set(candidates))
}

function fallbackIcon(category?: string) {
  switch (category) {
    case 'agents': case 'open-source-ai': case 'automation': return Bot
    case 'coding': case 'library': case 'framework': case 'ide': case 'developer-tools': return Code2
    case 'cli': return Terminal
    case 'image': case 'image-editing': case 'photo': return Image
    case 'video': case 'animation': case 'capture': return Video
    case 'audio': return Music
    case 'design': case 'design-ui-ux': case 'color': return Palette
    case 'data': case 'database': case 'analytics': return Database
    case 'pdf': case 'text': case 'file': case 'writing': return FileText
    case 'repo': case 'open-source': case '3d': case 'diagram': return Layers
    case 'education': case 'free-books': return BookOpen
    case 'websites': case 'browsers': return Globe
    case 'security': case 'auth': return Shield
    default: return Package
  }
}

export function Logo({ src, name, size = 48, className, website, category }: LogoProps) {
  const candidates = logoCandidates(src, website)
  const sourceKey = candidates.join('|')
  const [loadState, setLoadState] = useState({ key: '', attempt: 0 })
  const attempt = loadState.key === sourceKey ? loadState.attempt : 0
  const imageSrc = candidates[attempt]
  const FallbackIcon = fallbackIcon(category)

  if (!imageSrc) {
    return (
      <div
        className={cn(
          'flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-orange/20 to-brand-orange/5 text-foreground',
          className
        )}
        style={{ width: size, height: size }}
        role="img"
        aria-label={name + ' — category icon (official logo unavailable)'}
        title="Official logo unavailable"
      >
        <FallbackIcon size={Math.max(12, Math.round(size * 0.5))} strokeWidth={1.7} aria-hidden="true" />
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
      {/* eslint-disable-next-line @next/next/no-img-element -- direct static and remote logos avoid extra image optimization costs */}
      <img
        key={imageSrc}
        src={imageSrc}
        alt={name + ' logo'}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full bg-white object-contain p-1.5"
        onError={() => setLoadState({ key: sourceKey, attempt: attempt + 1 })}
      />
    </div>
  )
}
