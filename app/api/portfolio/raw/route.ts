import { NextRequest, NextResponse } from 'next/server'
import { getUserPortfolioWithHtml } from '@/lib/server/portfolio-storage'
import { getUserSessionFromRequest } from '@/lib/server/user-session'

export async function GET(req: NextRequest) {
  const user = getUserSessionFromRequest(req)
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
      'Cache-Control': 'no-store',
    },
  })
}
