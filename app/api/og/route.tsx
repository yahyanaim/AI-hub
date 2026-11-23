import { ImageResponse } from 'next/og'
import { NextRequest } from 'next/server'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { findOfferBySlug } from '@/lib/server/index-offers'
import { findCourseBySlug } from '@/lib/server/index-courses'
import { findToolBySlug } from '@/lib/server/index-tools'
import { findDevToolBySlug } from '@/lib/server/index-dev-tools'
import { SEED_REPOS } from '@/lib/seed/repos'
import {
  COURSE_CATEGORY_LABELS,
  DEVTOOL_CATEGORY_LABELS,
  OFFER_CATEGORY_LABELS,
  TOOL_CATEGORY_LABELS,
} from '@/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type OgItem = {
  kindLabel: string
  categoryLabel: string
  name: string
  tagline: string
  pricing: string
  logoUrl?: string
  url?: string
}

let cachedSiteLogo: string | null | undefined

async function getSiteLogoDataUri(): Promise<string | null> {
  if (cachedSiteLogo !== undefined) return cachedSiteLogo
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', 'logo.png'))
    cachedSiteLogo = `data:image/png;base64,${buf.toString('base64')}`
  } catch {
    cachedSiteLogo = null
  }
  return cachedSiteLogo
}

function resolveLookupItem(type: string, slug: string): OgItem | null {
  if (!slug) return null
  if (type === 'offer') {
    const o = findOfferBySlug(slug)
    if (!o) return null
    return {
      kindLabel: 'Offer & Perks',
      categoryLabel: OFFER_CATEGORY_LABELS[o.category] ?? o.category,
      name: o.name,
      tagline: o.tagline,
      pricing: o.pricing ?? 'free',
      logoUrl: o.logoUrl,
      url: o.url,
    }
  }
  if (type === 'course') {
    const c = findCourseBySlug(slug)
    if (!c) return null
    return {
      kindLabel: 'Course',
      categoryLabel: COURSE_CATEGORY_LABELS[c.category] ?? c.category,
      name: c.name,
      tagline: c.tagline,
      pricing: c.pricing ?? 'free',
      logoUrl: c.logoUrl,
      url: c.url,
    }
  }
  if (type === 'tool') {
    const t = findToolBySlug(slug)
    if (!t) return null
    return {
      kindLabel: 'AI Tool',
      categoryLabel: TOOL_CATEGORY_LABELS[t.category] ?? t.category,
      name: t.name,
      tagline: t.tagline,
      pricing: t.pricing ?? 'free',
      logoUrl: t.logoUrl,
      url: t.url,
    }
  }
  if (type === 'devtool') {
    const d = findDevToolBySlug(slug)
    if (!d) return null
    return {
      kindLabel: 'Dev Tool',
      categoryLabel: DEVTOOL_CATEGORY_LABELS[d.category] ?? d.category,
      name: d.name,
      tagline: d.tagline,
      pricing: d.pricing ?? 'free',
      logoUrl: d.logoUrl,
      url: d.url,
    }
  }
  if (type === 'edittool') {
    const r = SEED_REPOS.find((x) => x.slug === slug)
    if (!r) return null
    return {
      kindLabel: 'Editing Tool',
      categoryLabel: r.category,
      name: r.name,
      tagline: r.tagline,
      pricing: r.pricing ?? 'free',
      logoUrl: r.logoUrl,
      url: r.url,
    }
  }
  return null
}

function extractHost(rawUrl?: string): string | null {
  if (!rawUrl) return null
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./, '')
    return host || null
  } catch {
    return null
  }
}

async function fetchAsDataUri(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'image/png,image/jpeg,image/webp,image/svg+xml,*/*' },
    })
    if (!res.ok) return null
    const ct = (res.headers.get('content-type') || '').toLowerCase()
    if (!ct.startsWith('image/') || ct.includes('icon') || ct.includes('x-icon')) {
      return null
    }
    const ab = await res.arrayBuffer()
    if (ab.byteLength < 64 || ab.byteLength > 1_500_000) return null
    const mime = ct.split(';')[0]!.trim()
    return `data:${mime};base64,${Buffer.from(ab).toString('base64')}`
  } catch {
    return null
  }
}

async function resolveLogoDataUri(logoUrl?: string, itemUrl?: string): Promise<string | null> {
  const raw = logoUrl?.trim()

  // 1. Local public/ logo (SVG, PNG, JPG, WEBP) — instant disk read, zero latency.
  if (raw && raw.startsWith('/')) {
    const cleanRel = raw.split(/[?#]/)[0]!.replace(/^\/+/, '')
    const publicDir = path.resolve(process.cwd(), 'public')
    const fullPath = path.resolve(publicDir, cleanRel)
    if (fullPath.startsWith(publicDir + path.sep)) {
      try {
        const buf = await readFile(fullPath)
        const lower = cleanRel.toLowerCase()
        const mime = lower.endsWith('.svg')
          ? 'image/svg+xml'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : lower.endsWith('.webp')
              ? 'image/webp'
              : 'image/png'
        return `data:${mime};base64,${buf.toString('base64')}`
      } catch {
        // fall through to remote/favicon fallback
      }
    }
  }

  // 2. Direct remote raster/SVG logo (skip .ico which Satori cannot decode)
  if (raw && /^https?:\/\//i.test(raw)) {
    const cleanPath = raw.split(/[?#]/)[0] ?? ''
    if (!/\.ico$/i.test(cleanPath)) {
      const direct = await fetchAsDataUri(raw)
      if (direct) return direct
    }
  }

  // 3. High-res 256px PNG favicon via Google S2 for .ico or external item URLs
  let domain: string | null = null
  if (raw && raw.includes('icons.duckduckgo.com/ip3/')) {
    const m = raw.match(/\/ip3\/([^/?#]+)\.ico/i)
    if (m?.[1]) domain = m[1]
  }
  if (!domain) domain = extractHost(itemUrl)
  if (domain) {
    const png = await fetchAsDataUri(
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=256`
    )
    if (png) return png
  }

  return null
}

function pricingLabel(pricing: string): string {
  const p = pricing.toLowerCase()
  if (p === 'free') return 'Free'
  if (p === 'open-source') return 'Open Source'
  if (p === 'freemium') return 'Freemium'
  if (p === 'paid') return 'Paid'
  return pricing
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return `${words[0]![0]}${words[1]![0]}`.toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

export async function GET(req: NextRequest) {
  const type = (req.nextUrl.searchParams.get('type') || '').toLowerCase()
  const slug = (req.nextUrl.searchParams.get('slug') || '').trim()

  const item = resolveLookupItem(type, slug)
  const [logoUri, siteLogoUri] = await Promise.all([
    item ? resolveLogoDataUri(item.logoUrl, item.url) : Promise.resolve(null),
    getSiteLogoDataUri(),
  ])

  const title = item ? item.name : 'AIHubTools'
  const tagline = item
    ? item.tagline
    : 'Discover AI tools, dev tools, editing tools, free courses & tech offers.'
  const badge = item ? `${item.kindLabel} · ${item.categoryLabel}` : 'AI & Developer Directory'
  const price = item ? pricingLabel(item.pricing) : 'Free'
  const titleFontSize = title.length > 52 ? 42 : title.length > 34 ? 48 : 56

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 64px',
          background: 'linear-gradient(135deg, #0B1220 0%, #111B33 55%, #1E1A2E 100%)',
          color: '#FFFFFF',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          position: 'relative',
        }}
      >
        {/* Subtle warm ambient corner glow */}
        <div
          style={{
            position: 'absolute',
            top: '-120px',
            right: '-80px',
            width: '460px',
            height: '460px',
            borderRadius: '9999px',
            background: 'radial-gradient(circle, rgba(255,107,0,0.28) 0%, rgba(255,107,0,0) 70%)',
            display: 'flex',
          }}
        />

        {/* Top row: Category + Pricing badges */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 18px',
                borderRadius: '9999px',
                background: 'rgba(255, 107, 0, 0.18)',
                border: '1px solid rgba(255, 134, 42, 0.45)',
                color: '#FFB36B',
                fontSize: '20px',
                fontWeight: 700,
              }}
            >
              {badge}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 18px',
                borderRadius: '9999px',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.4)',
                color: '#6EE7B7',
                fontSize: '20px',
                fontWeight: 700,
              }}
            >
              {price}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '22px',
              fontWeight: 700,
              color: 'rgba(255,255,255,0.85)',
            }}
          >
            {siteLogoUri && (
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '4px',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={siteLogoUri} alt="" width={32} height={32} style={{ objectFit: 'contain' }} />
              </div>
            )}
            <span>AIHubTools</span>
          </div>
        </div>

        {/* Center row: Prominent Offer/Course/Tool Logo + Title & Tagline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '40px', width: '100%' }}>
          <div
            style={{
              width: '164px',
              height: '164px',
              borderRadius: '32px',
              background: logoUri
                ? 'linear-gradient(145deg, #FFFFFF 0%, #F1F5F9 100%)'
                : 'linear-gradient(145deg, #FF862A 0%, #FF6B00 100%)',
              border: '2px solid rgba(255, 255, 255, 0.35)',
              boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '22px',
              flexShrink: 0,
            }}
          >
            {logoUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUri}
                alt=""
                width={120}
                height={120}
                style={{ width: '120px', height: '120px', objectFit: 'contain' }}
              />
            ) : (
              <span style={{ fontSize: '60px', fontWeight: 800, color: '#FFFFFF' }}>
                {initialsOf(title)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: `${titleFontSize}px`,
                fontWeight: 800,
                lineHeight: 1.14,
                letterSpacing: '-0.02em',
                color: '#FFFFFF',
                display: 'flex',
              }}
            >
              {title.length > 82 ? `${title.slice(0, 80)}…` : title}
            </div>
            <div
              style={{
                fontSize: '25px',
                lineHeight: 1.38,
                color: '#CBD5E1',
                display: 'flex',
              }}
            >
              {tagline.length > 135 ? `${tagline.slice(0, 133)}…` : tagline}
            </div>
          </div>
        </div>

        {/* Bottom footer bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.14)',
            paddingTop: '20px',
            fontSize: '20px',
            color: '#94A3B8',
          }}
        >
          <span>aihubtools.ma</span>
          <span style={{ color: '#FF9447', fontWeight: 700 }}>Explore full details &amp; steps →</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
      },
    }
  )
}
