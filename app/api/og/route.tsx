import { ImageResponse } from 'next/og'
import { NextRequest } from 'next/server'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { findOfferBySlug } from '@/lib/server/index-offers'
import { findCourseBySlug } from '@/lib/server/index-courses'
import { findToolBySlug } from '@/lib/server/index-tools'
import { findDevToolBySlug } from '@/lib/server/index-dev-tools'
import { findRepoBySlug } from '@/lib/server/index-repos'
import { getKit, KIT_CATEGORIES } from '@/lib/kits/catalog'
import { FLAGSHIP_KIT_SEO } from '@/lib/kits/seo-profiles'
import { loadLogoCandidates } from '@/lib/server/og-logo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

type OgItem = { logoUrl?: string; url?: string }

function resolveItem(type: string, slug: string): OgItem | undefined {
  if (!slug) return undefined
  switch (type) {
    case 'tool': return findToolBySlug(slug)
    case 'devtool': return findDevToolBySlug(slug)
    case 'edittool': return findRepoBySlug(slug)
    case 'course': return findCourseBySlug(slug)
    case 'offer': return findOfferBySlug(slug)
    default: return undefined
  }
}

async function heroResponse(): Promise<Response> {
  const hero = await readFile(path.join(process.cwd(), 'public', 'og-hero-v2.png'))
  return new Response(new Uint8Array(hero), {
    headers: {
      'Content-Type': 'image/png',
      // Retry missing remote icons soon; do not cache an outage for a week.
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  })
}

export async function GET(req: NextRequest) {
  const type = (req.nextUrl.searchParams.get('type') || '').toLowerCase()
  const slug = (req.nextUrl.searchParams.get('slug') || '').trim()

  if (type === 'kit' && slug) {
    const kit = getKit(slug)
    if (!kit) return heroResponse()
    const cat = KIT_CATEGORIES.find((c) => c.slug === kit.category)
    const seo = FLAGSHIP_KIT_SEO[kit.slug]
    const desc = (seo?.description ?? kit.description).slice(0, 145)
    try {
      const rendered = new ImageResponse(
        (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '64px 72px',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #2b1810 100%)',
              color: '#f8fafc',
              fontFamily: 'sans-serif',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  fontSize: '28px',
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                }}
              >
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #ff8f34, #ea580c)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontSize: '22px',
                    fontWeight: 900,
                  }}
                >
                  AI
                </div>
                <span>AIHubTools Kits</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  padding: '10px 22px',
                  borderRadius: '999px',
                  background: 'rgba(255, 107, 0, 0.18)',
                  border: '1px solid rgba(255, 143, 52, 0.45)',
                  color: '#ffad69',
                  fontSize: '22px',
                  fontWeight: 700,
                }}
              >
                {cat?.name ?? kit.category} Kit
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
              <div
                style={{
                  fontSize: '64px',
                  fontWeight: 900,
                  lineHeight: 1.08,
                  letterSpacing: '-0.03em',
                  color: '#ffffff',
                }}
              >
                {kit.name}
              </div>
              <div
                style={{
                  fontSize: '28px',
                  lineHeight: 1.4,
                  color: '#cbd5e1',
                  maxWidth: '960px',
                }}
              >
                {desc}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderTop: '1px solid rgba(148, 163, 184, 0.25)',
                paddingTop: '24px',
                fontSize: '22px',
                color: '#94a3b8',
              }}
            >
              <div style={{ display: 'flex', gap: '28px', color: '#e2e8f0', fontWeight: 600 }}>
                <span>100% Free</span>
                <span>•</span>
                <span>Runs Locally in Browser</span>
                <span>•</span>
                <span>No Sign-Up</span>
              </div>
              <span style={{ color: '#ffad69', fontWeight: 700 }}>aihubtools.ma</span>
            </div>
          </div>
        ),
        { width: 1200, height: 630 }
      )
      const png = await rendered.arrayBuffer()
      return new Response(png, {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
        },
      })
    } catch {
      return heroResponse()
    }
  }

  const item = resolveItem(type, slug)
  if (!item) return heroResponse()

  for await (const logo of loadLogoCandidates(item.logoUrl, item.url)) {
    try {
      // Social crawlers receive a real PNG, even when the original icon is
      // SVG or ICO. Keep the product icon large and centered; page metadata
      // already supplies its title and description beside the shared image.
      const rendered = new ImageResponse(
        (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#FFFFFF',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="" width={440} height={440} style={{ objectFit: 'contain' }} />
          </div>
        ),
        { width: 1200, height: 630 }
      )
      // ImageResponse renders lazily. Consume it here so decode failures are
      // caught and the next logo candidate is tried rather than returning 500.
      const png = await rendered.arrayBuffer()
      return new Response(png, {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
        },
      })
    } catch {
      // Malformed or unsupported image: use the next source.
    }
  }

  return heroResponse()
}
