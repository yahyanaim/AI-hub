import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit'
import {
  authenticateUser,
  createEmailVerificationCode,
  getUserEmailStatus,
  isValidEmail,
  normalizeUsername,
  registerUser,
} from '@/lib/server/user-auth'
import { getUserProfile } from '@/lib/server/user-profile'
import {
  renderEmailVerificationTemplate,
  sendTransactionalEmail,
} from '@/lib/server/email'
import { attachUserCookie, UserSessionSecretError } from '@/lib/server/user-session'
import {
  attachVisitorCookie,
  hmacIdentifier,
  resolveVisitorIdentity,
  VisitorSecretError,
  type VisitorIdentity,
} from '@/lib/server/visitor'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }
const MAX_AUTH_ATTEMPTS_PER_HOUR = 20
const MAX_SIGNUPS_PER_IP_PER_DAY = 5

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE_HEADERS })
  }
  let body: { username?: unknown; email?: unknown; password?: unknown; mode?: unknown } | null = null
  try {
    body = (await req.json()) as { username?: unknown; email?: unknown; password?: unknown; mode?: unknown }
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const username = typeof body?.username === 'string' ? body.username : ''
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const mode = body?.mode === 'signup' ? 'signup' : 'login'

  const ip = getClientIp(req)
  if (await checkRateLimit('userauth', ip, MAX_AUTH_ATTEMPTS_PER_HOUR, 60 * 60)) {
    return NextResponse.json(
      { error: 'Too many authentication attempts. Please try again later.' },
      { status: 429, headers: NO_STORE_HEADERS }
    )
  }

  let identity: VisitorIdentity
  try {
    identity = resolveVisitorIdentity(req)
  } catch (err) {
    if (err instanceof VisitorSecretError) {
      return NextResponse.json(
        { error: 'Authentication service temporarily unavailable.' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }
    throw err
  }

  if (mode === 'signup') {
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }
    if (await checkRateLimit('usersignup', ip, MAX_SIGNUPS_PER_IP_PER_DAY, 60 * 60 * 24)) {
      return NextResponse.json(
        { error: 'Too many accounts created from this network. Please sign in to your existing account.' },
        { status: 429, headers: NO_STORE_HEADERS }
      )
    }
  }

  const physicalDeviceHash = hmacIdentifier('dev', identity.rawDeviceId)
  const admin =
    mode === 'signup' && req.cookies ? await getAdminFromRequest(req) : null
  const adminUsername = (process.env.ADMIN_USERNAME?.trim().toLowerCase() || 'yahianaim')
  const bypassDeviceLimit = Boolean(admin && normalizeUsername(username) === adminUsername)

  const result =
    mode === 'signup'
      ? await registerUser(username, password, physicalDeviceHash, { bypassDeviceLimit, email })
      : await authenticateUser(username, password)

  if (!result.ok) {
    const errRes = NextResponse.json(
      result.code ? { error: result.error, code: result.code } : { error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS }
    )
    attachVisitorCookie(errRes, identity)
    return errRes
  }

  let verificationSent = false
  if (mode === 'signup') {
    const vCode = await createEmailVerificationCode(result.user.username).catch(() => null)
    if (vCode && vCode.ok) {
      const tpl = renderEmailVerificationTemplate({
        username: vCode.username,
        displayName: vCode.displayName,
        code: vCode.code,
      })
      const dispatch = await sendTransactionalEmail({
        to: vCode.email,
        subject: tpl.subject,
        html: tpl.html,
        text: tpl.text,
        category: 'verification',
        username: vCode.username,
        criticalAuth: true,
      }).catch(() => null)
      verificationSent = Boolean(dispatch?.sent)
    }
  }

  const [profile, emailStatus] = await Promise.all([
    getUserProfile(result.user.username).catch(() => null),
    getUserEmailStatus(result.user.username).catch(() => ({ emailVerified: false })),
  ])

  try {
    const res = NextResponse.json(
      {
        ok: true,
        user: {
          ...result.user,
          avatarUrl: profile?.avatarUrl,
          emailVerified: Boolean(emailStatus.emailVerified),
        },
        ...(mode === 'signup' ? { verificationSent } : {}),
      },
      { headers: NO_STORE_HEADERS }
    )
    attachVisitorCookie(res, identity)
    attachUserCookie(res, result.user.username, result.user.displayName)
    return res
  } catch (err) {
    if (err instanceof UserSessionSecretError) {
      return NextResponse.json(
        { error: 'Authentication service temporarily unavailable.' },
        { status: 503, headers: NO_STORE_HEADERS }
      )
    }
    throw err
  }
}
