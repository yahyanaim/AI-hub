import { ImageResponse } from 'next/og'
import { NextRequest } from 'next/server'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { findOfferBySlug } from '@/lib/server/index-offers'
import { findCourseBySlug } from '@/lib/server/index-courses'
import { findToolBySlug } from '@/lib/server/index-tools'
import { findDevToolBySlug } from '@/lib/server/index-dev-tools'
import { findRepoBySlug } from '@/lib/server/index-repos'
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
