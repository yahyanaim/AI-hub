import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest } from '@/lib/server/auth'
import { getCvCreditReceipt } from '@/lib/server/cv-credit-requests'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
  }

  const id = req.nextUrl.searchParams.get('id')?.trim() || ''
  if (!/^[a-f0-9]{8,32}$/.test(id)) {
    return NextResponse.json({ error: 'invalid-id' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const receipt = await getCvCreditReceipt(id)
  if (!receipt) {
    return NextResponse.json({ error: 'receipt-not-found' }, { status: 404, headers: NO_STORE_HEADERS })
  }

  const bytes = Buffer.from(receipt.base64, 'base64')
  const safeFilename = (receipt.name || 'receipt').replace(/[\r\n"\\;]+/g, '_').slice(0, 120) || 'receipt'
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': receipt.mime,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      ...NO_STORE_HEADERS,
    },
  })
}
