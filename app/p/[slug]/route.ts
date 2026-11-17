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

  return new NextResponse(found.html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=60, s-maxage=300',
    },
  })
}
