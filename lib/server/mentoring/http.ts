import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest, type AdminClaims } from '@/lib/server/auth'

export async function requireAdminApi(
  req: NextRequest,
  requireCsrf = false
): Promise<{ admin: AdminClaims; error?: never } | { admin?: never; error: NextResponse }> {
  if (requireCsrf && isCrossSiteRequest(req)) {
    return {
      error: NextResponse.json({ error: 'Cross-site request blocked.' }, { status: 403 }),
    }
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return {
      error: NextResponse.json({ error: 'Unauthorized.' }, { status: 401 }),
    }
  }
  return { admin }
}
