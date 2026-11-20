import { NextRequest, NextResponse } from 'next/server'
import { getPublicPortfolioHtmlBySlug } from '@/lib/server/portfolio-storage'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> | { slug: string } }
) {
  const resolved = await Promise.resolve(context.params)
  const slug = resolved?.slug?.trim() || ''
  if (!slug) {
    return new NextResponse('Portfolio not found.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  const found = await getPublicPortfolioHtmlBySlug(slug)
  if (!found) {
    return new NextResponse('Portfolio not found.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

const PORTFOLIO_SANDBOX_CSP =
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"

  return new NextResponse(found.html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Content-Security-Policy': PORTFOLIO_SANDBOX_CSP,
      'Cache-Control': 'public, max-age=60, s-maxage=300',
    },
  })
}
