import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_COOKIE, isCrossSiteRequest } from '@/lib/server/auth'

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json(
      { error: 'forbidden-cross-site' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  res.cookies.set(ADMIN_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return res
}
