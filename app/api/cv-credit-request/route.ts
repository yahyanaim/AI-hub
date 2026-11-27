import { NextRequest, NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import {
  CREDIT_REQUESTS_KEY,
  createCvCreditRequest,
  listCvCreditRequests,
  normalizeCreditRequestKind,
  type CreditRequestKind,
  type CvCreditReceipt,
  type CvCreditRequest,
} from '@/lib/server/cv-credit-requests'
import { validatePromoCodeForPayment } from '@/lib/server/promo'
import {
  CV_CREDIT_PURCHASE_MONTHLY_LIMIT,
  cvCreditPurchaseKey,
  getCvCreditPurchaseStatus,
  getPortfolioCredits,
  getPortfolioPurchaseStatus,
  nextUtcMonthResetIso,
  PORTFOLIO_PURCHASE_MONTHLY_LIMIT,
  portfolioCreditKey,
  portfolioPurchaseKey,
  promoPortfolioCreditKey,
} from '@/lib/server/quota'
import { isFailClosedMode, isRedisConfigured, redisCommandResult } from '@/lib/server/redis'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  clearUserCookie,
  getActiveUserSessionFromRequest,
  getUserSessionFromRequest,
  isRevocationRawBlocked,
  userRevokedKey,
} from '@/lib/server/user-session'
import { attachVisitorCookie, resolveVisitorIdentity, VisitorSecretError } from '@/lib/server/visitor'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }
const MAX_RECEIPT_BYTES = 2 * 1024 * 1024 // 2 MB

export async function GET(req: NextRequest) {
  let user: { username: string; displayName?: string; iat?: number } | null
  let purchaseQuota: { limit: number; used: number; remaining: number; resetAt: string }
  let portfolioPurchaseQuota: { limit: number; used: number; remaining: number; resetAt: string }
  let portfolioCredits: number
  let allRequests: CvCreditRequest[]

  if (isRedisConfigured()) {
    user = getUserSessionFromRequest(req)
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
    }
    // 1 single MGET fetches all 5 keys + revocation flag (1 billable command total)
    const now = new Date()
    const resetAt = nextUtcMonthResetIso(now)
    const mgetRes = await redisCommandResult<Array<string | number | null>>([
      'MGET',
      cvCreditPurchaseKey(user.username, now),
      portfolioPurchaseKey(user.username, now),
      portfolioCreditKey(user.username),
      promoPortfolioCreditKey(user.username),
      CREDIT_REQUESTS_KEY,
      userRevokedKey(user.username),
    ])
    if (!mgetRes.ok && isFailClosedMode()) {
      return NextResponse.json(
        { error: 'Credit request service temporarily unavailable.' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }
    const vals = mgetRes.ok ? mgetRes.result : null
    if (isRevocationRawBlocked(vals?.[5], user.iat)) {
      const res = NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
      clearUserCookie(res)
      return res
    }
    const cvUsed = Math.max(0, Number(vals?.[0] ?? 0) || 0)
    const pfUsed = Math.max(0, Number(vals?.[1] ?? 0) || 0)
    purchaseQuota = {
      limit: CV_CREDIT_PURCHASE_MONTHLY_LIMIT,
      used: cvUsed,
      remaining: Math.max(0, CV_CREDIT_PURCHASE_MONTHLY_LIMIT - cvUsed),
      resetAt,
    }
    portfolioPurchaseQuota = {
      limit: PORTFOLIO_PURCHASE_MONTHLY_LIMIT,
      used: pfUsed,
      remaining: Math.max(0, PORTFOLIO_PURCHASE_MONTHLY_LIMIT - pfUsed),
      resetAt,
    }
    portfolioCredits =
      Math.max(0, Number(vals?.[2] ?? 0) || 0) + Math.max(0, Number(vals?.[3] ?? 0) || 0)
    allRequests = []
    if (typeof vals?.[4] === 'string' && vals[4].trim()) {
      try {
        const parsed = JSON.parse(vals[4])
        if (Array.isArray(parsed)) allRequests = parsed as CvCreditRequest[]
      } catch {
        allRequests = []
      }
    }
  } else {
    user = await getActiveUserSessionFromRequest(req)
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE_HEADERS })
    }
    ;[purchaseQuota, portfolioPurchaseQuota, portfolioCredits, allRequests] = await Promise.all([
      getCvCreditPurchaseStatus(user.username),
      getPortfolioPurchaseStatus(user.username),
      getPortfolioCredits(user.username),
      listCvCreditRequests(),
    ])
  }
  const latestCv =
    allRequests.find(
      (r) =>
        r.username === user.username &&
        ((r.kind ?? 'cv_credits') === 'cv_credits' || r.kind === 'bundle')
    ) ?? null
  const latestPortfolio =
    allRequests.find(
      (r) => r.username === user.username && (r.kind === 'portfolio' || r.kind === 'bundle')
    ) ?? null
  const latestRequest = latestCv
    ? { id: latestCv.id, status: latestCv.status, createdAt: latestCv.createdAt }
    : null
  const latestPortfolioRequest = latestPortfolio
    ? { id: latestPortfolio.id, status: latestPortfolio.status, createdAt: latestPortfolio.createdAt }
    : null
  return NextResponse.json(
    {
      ok: true,
      ...purchaseQuota,
      latestRequest,
      portfolioCredits,
      portfolioPurchaseQuota,
      latestPortfolioRequest,
    },
    { headers: NO_STORE_HEADERS }
  )
}

function detectReceiptMime(buf: Buffer): string | null {
  if (buf.length < 12) return null
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png'
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg'
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf'
  }
  return null
}

function sanitizeFilename(name: string): string {
  const base = name.replace(/[/\\]+/g, '_').replace(/[^\w.\- ]+/g, '_').trim()
  return (base || 'receipt').slice(0, 80)
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }

  const ip = getClientIp(req)
  if (await checkRateLimit('cvcreditreq', ip, 5, 3600)) {
    return NextResponse.json(
      { error: 'Too many credit requests. Please wait before trying again.' },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  const user = await getActiveUserSessionFromRequest(req)
  if (!user) {
    return NextResponse.json(
      { error: 'Please sign in first so we can add ATS CV credits to your account.' },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  let receipt: CvCreditReceipt | null = null
  let note: string | null = null
  let kind: CreditRequestKind = 'cv_credits'
  let promoCode: string | null = null
  let identityObj: ReturnType<typeof resolveVisitorIdentity> | null = null

  const contentType = req.headers.get('content-type') || ''
  if (!contentType.includes('multipart/form-data')) {
    return NextResponse.json(
      { error: 'Please upload your payment receipt screenshot or PDF.' },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }
  if (contentType.includes('multipart/form-data')) {
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return NextResponse.json(
        { error: 'Invalid upload form. Please attach your payment receipt.' },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }

    kind = normalizeCreditRequestKind(form.get('kind'))

    const rawPromo = form.get('promoCode')
    if (typeof rawPromo === 'string' && rawPromo.trim()) {
      try {
        identityObj = resolveVisitorIdentity(req)
      } catch (err) {
        if (err instanceof VisitorSecretError) {
          return NextResponse.json(
            { error: 'Promo service temporarily unavailable due to incomplete security configuration.' },
            { status: 503, headers: NO_STORE_HEADERS }
          )
        }
        throw err
      }
      const validPromo = await validatePromoCodeForPayment({
        code: rawPromo,
        username: user.username,
        deviceHash: identityObj.deviceHash,
      })
      if (!validPromo.ok) {
        const errRes = NextResponse.json(
          { error: validPromo.error },
          { status: validPromo.status, headers: NO_STORE_HEADERS }
        )
        attachVisitorCookie(errRes, identityObj)
        return errRes
      }
      promoCode = validPromo.promo.displayCode
    }

    const rawNote = form.get('note')
    if (typeof rawNote === 'string' && rawNote.trim()) {
      note = rawNote.trim().slice(0, 160)
    }

    const file = form.get('receipt')
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: 'Please attach your payment receipt (PNG, JPG, WEBP, or PDF).' },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: 'Receipt file is too large (max 2 MB).' },
        { status: 413, headers: NO_STORE_HEADERS }
      )
    }

    const buf = Buffer.from(await file.arrayBuffer())
    const detectedMime = detectReceiptMime(buf)
    if (!detectedMime) {
      return NextResponse.json(
        { error: 'Unsupported receipt format. Please upload a PNG, JPG, WEBP, or PDF.' },
        { status: 415, headers: NO_STORE_HEADERS }
      )
    }

    receipt = {
      mime: detectedMime,
      name: sanitizeFilename(file.name),
      base64: buf.toString('base64'),
    }
  }

  const res = await createCvCreditRequest({
    username: user.username,
    displayName: user.username,
    kind,
    promoCode,
    deviceHash: identityObj?.deviceHash ?? null,
    note,
    receipt,
  })
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status ?? 503, headers: NO_STORE_HEADERS })
  }

  const [purchaseQuota, portfolioPurchaseQuota, portfolioCredits] = await Promise.all([
    getCvCreditPurchaseStatus(user.username),
    getPortfolioPurchaseStatus(user.username),
    getPortfolioCredits(user.username),
  ])
  const okRes = NextResponse.json(
    {
      ok: true,
      id: res.item.id,
      status: res.item.status,
      kind,
      promoCode: res.item.promoCode ?? null,
      purchaseQuota,
      portfolioPurchaseQuota,
      portfolioCredits,
    },
    { headers: NO_STORE_HEADERS }
  )
  if (identityObj) attachVisitorCookie(okRes, identityObj)
  return okRes
}
