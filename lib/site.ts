// Canonical site URL for metadata/JSON-LD/sitemap.
// Override per environment with NEXT_PUBLIC_SITE_URL (e.g. preview deploys).
// Falls back to the placeholder domain below — set the env var in production
// or every canonical / OG / sitemap URL will point at the wrong host.
const FALLBACK_SITE_URL = 'https://www.aihubtools.ma'

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '').trim()
  if (raw) {
    try {
      const u = new URL(raw)
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin + u.pathname.replace(/\/+$/, '')
    } catch {
      // fall through to default
    }
  }
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'production' && !raw) {
    console.warn(
      '[site] NEXT_PUBLIC_SITE_URL is not set — falling back to ' +
        `${FALLBACK_SITE_URL}. Set it to your production domain to fix canonicals/OG/sitemap.`
    )
  }
  return FALLBACK_SITE_URL
}
export const SITE_URL = resolveSiteUrl()

// Shared by general pages so social crawlers always see the homepage hero.
export const SITE_HERO_IMAGE = `${SITE_URL}/og-hero-v2.png`

// Resolve an item logo to an absolute og:image URL for link previews.
// Absolute URLs pass through, site-relative paths get the site origin,
// empty/missing logos fall back to the homepage hero.
// SVG logos are NEVER emitted: Facebook/X/LinkedIn/WhatsApp crawlers cannot
// render SVG og:images, so they show no preview at all. Those fall back to
// the hero (on-site <img> rendering is unaffected — this only feeds metadata).
export function resolveOgImage(logoUrl?: string): { src: string; isLogo: boolean } {
  const raw = logoUrl?.trim()
  if (raw) {
    const path = raw.split(/[?#]/)[0] ?? ''
    if (!/\.svg$/i.test(path)) {
      if (/^https?:\/\//i.test(raw)) return { src: raw, isLogo: true }
      if (raw.startsWith('/')) return { src: `${SITE_URL}${raw}`, isLogo: true }
    }
  }
  return { src: SITE_HERO_IMAGE, isLogo: false }
}

/**
 * Rasterize the resource's actual icon for social crawlers, including SVG/ICO
 * sources they cannot display directly. Version the URL to refresh the old
 * text-heavy card cached by image CDNs and sharing platforms.
 */
export function buildItemOgImage(
  type: 'offer' | 'course' | 'tool' | 'devtool' | 'edittool' | 'kit',
  slug: string
): { url: string; width: number; height: number } {
  return {
    url: `${SITE_URL}/api/og?type=${type}&slug=${encodeURIComponent(slug)}&v=2`,
    width: 1200,
    height: 630,
  }
}
