import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest } from '@/lib/server/auth'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

/** Lightweight admin check for client-side UI gating (bell push row). */
export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }
  return NextResponse.json({ admin: true, name: admin.name }, { headers: NO_STORE_HEADERS })
}
