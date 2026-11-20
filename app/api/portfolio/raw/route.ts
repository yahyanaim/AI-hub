import { NextRequest, NextResponse } from 'next/server'
import { getUserPortfolioWithHtml } from '@/lib/server/portfolio-storage'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'

const PORTFOLIO_SANDBOX_CSP =
  "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"

export async function GET(req: NextRequest) {
  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return new NextResponse('Unauthorized — please sign in to view your portfolio.', {
      status: 401,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  const id = req.nextUrl.searchParams.get('id')?.trim() || ''
  if (!id) {
    return new NextResponse('Missing portfolio id.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  const found = await getUserPortfolioWithHtml(user.username, id)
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
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
      'Content-Security-Policy': PORTFOLIO_SANDBOX_CSP,
      'Cache-Control': 'no-store',
    },
  })
}
