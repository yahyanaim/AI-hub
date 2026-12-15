// ============================================================
// Legacy-URL redirects — real 308s for old one-segment URLs.
//
// Background: statically-rendered redirect() calls in the App Router are
// prerendered as HTTP 200 pages with a 1-second <meta http-equiv="refresh">
// instead of genuine 3xx responses. AI crawlers do not follow meta refresh,
// and Google passes signals weakly compared to a 301/308. This middleware
// returns proper 308 (Permanent Redirect) responses for:
//
//   /tools/<slug>          → /tools/<category>/<slug>
//   /dev-tools/<slug>      → /dev-tools/<category>/<slug>
//   /courses/<slug>        → /courses/<category>/<slug>
//   /offers/<slug>         → /offers/<category>/<slug>
//   /categories/<category> → section listing (mirrors the old mapping)
//   /offers/edu/<college>    → the EDU master guide (thin-template
//                              consolidation, audit §6.8)
//
// The slug maps are generated at build time by scripts/gen-legacy-redirects.mjs
// so the middleware stays a fast, dependency-free lookup.
// ============================================================

import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import legacy from '@/lib/legacy-redirects.json'
import { GUIDES_ENABLED } from '@/lib/guides'

const ADMIN_COOKIE = 'aihunt_admin'
const ADMIN_GATE_COOKIE = 'aihunt_admin_gate'

const BLOCKED_ADMIN_UA =
  /\b(sqlmap|nikto|hydra|gobuster|dirbuster|wfuzz|nuclei|masscan|zgrab|nmap|acunetix|burpsuite|scrapy|libwww-perl)\b|^(curl|wget|python-requests|go-http-client|python-urllib|httpie)\//i

function getEdgeClientIp(request: NextRequest): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  const xff = request.headers.get('x-forwarded-for')
  if (xff) {
    const first = xff.split(',')[0]?.trim()
    if (first) return first
  }
  return (
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    ''
  )
}

async function sha256HexEdge(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function applyAdminSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('Referrer-Policy', 'no-referrer')
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  return res
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4))
    const bin = atob(normalized + pad)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

async function hasValidAdminJwtEdge(request: NextRequest): Promise<boolean> {
  const secret = process.env.AUTH_SECRET?.trim()
  const token = request.cookies.get(ADMIN_COOKIE)?.value
  if (!secret || secret.length < 32 || !token) return false
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const [headerB64, payloadB64, sigB64] = parts as [string, string, string]
    const headerBytes = base64UrlToBytes(headerB64)
    const payloadBytes = base64UrlToBytes(payloadB64)
    const sigBytes = base64UrlToBytes(sigB64)
    if (!headerBytes || !payloadBytes || !sigBytes) return false

    const header = JSON.parse(new TextDecoder().decode(headerBytes)) as { alg?: string }
    if (header.alg !== 'HS256') return false

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    )
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    )
    if (!validSig) return false

    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      role?: unknown
      sub?: unknown
      exp?: unknown
    }
    const now = Math.floor(Date.now() / 1000)
    if (typeof payload.exp !== 'number' || payload.exp <= now) return false
    return payload.role === 'admin' && typeof payload.sub === 'string' && payload.sub.length > 0
  } catch {
    return false
  }
}

async function runAdminFirewall(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl
  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/')
  const isAdminApi =
    pathname.startsWith('/api/admin/') || pathname === '/api/auth/admin-login'

  if (!isAdminPage && !isAdminApi) return null

  // 1. Block known automated scanners & brute-force CLI tools
  const ua = request.headers.get('user-agent')?.trim() ?? ''
  if (!ua || BLOCKED_ADMIN_UA.test(ua)) {
    return applyAdminSecurityHeaders(new NextResponse('Forbidden', { status: 403 }))
  }

  // 2. Optional IP Allowlist Firewall (ADMIN_ALLOWED_IPS="1.2.3.4,5.6.7.8")
  const allowedIpsRaw = process.env.ADMIN_ALLOWED_IPS?.trim()
  if (allowedIpsRaw) {
    const allowedSet = new Set(
      allowedIpsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
    const clientIp = getEdgeClientIp(request)
    if (!clientIp || !allowedSet.has(clientIp)) {
      return applyAdminSecurityHeaders(new NextResponse('Not Found', { status: 404 }))
    }
  }

  // 3. Optional Stealth Gate Key (ADMIN_GATE_KEY) for /admin/login & /api/auth/admin-login
  const gateKey = process.env.ADMIN_GATE_KEY?.trim()
  if (gateKey && gateKey.length >= 12) {
    const isLoginPath = pathname === '/admin/login' || pathname === '/api/auth/admin-login'
    const queryGate = request.nextUrl.searchParams.get('gate')?.trim() ?? ''
    const expectedCookieDigest = await sha256HexEdge(`admin-gate:${gateKey}`)

    if (pathname === '/admin/login' && queryGate && constantTimeStringEqual(queryGate, gateKey)) {
      const cleanUrl = request.nextUrl.clone()
      cleanUrl.searchParams.delete('gate')
      const redirectRes = NextResponse.redirect(cleanUrl, 307)
      redirectRes.cookies.set(ADMIN_GATE_COOKIE, expectedCookieDigest, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24, // 24 hours
      })
      return applyAdminSecurityHeaders(redirectRes)
    }

    if (isLoginPath) {
      const cookieGate = request.cookies.get(ADMIN_GATE_COOKIE)?.value ?? ''
      const hasGate = cookieGate.length > 0 && constantTimeStringEqual(cookieGate, expectedCookieDigest)
      const hasJwt = hasGate ? false : await hasValidAdminJwtEdge(request)
      if (!hasGate && !hasJwt) {
        return applyAdminSecurityHeaders(new NextResponse('Not Found', { status: 404 }))
      }
    }
  }

  // 4. Edge JWT Gate on /admin/dashboard* and protected /api/admin/* routes
  const isDashboardPage =
    pathname === '/admin/dashboard' || pathname.startsWith('/admin/dashboard/')
  const isPublicAdminCheckApi =
    pathname === '/api/admin/ping' || pathname === '/api/admin/session'

  if (isDashboardPage) {
    const valid = await hasValidAdminJwtEdge(request)
    if (!valid) {
      return applyAdminSecurityHeaders(
        NextResponse.redirect(new URL('/admin/login', request.url), 307)
      )
    }
  } else if (pathname.startsWith('/api/admin/') && !isPublicAdminCheckApi) {
    const valid = await hasValidAdminJwtEdge(request)
    if (!valid) {
      return applyAdminSecurityHeaders(
        NextResponse.json({ error: 'unauthorized' }, { status: 401 })
      )
    }
  }

  return applyAdminSecurityHeaders(NextResponse.next())
}

const MAPS: Record<string, Record<string, string>> = {
  tools: legacy.tools,
  'dev-tools': legacy.devtools,
  courses: legacy.courses,
  offers: legacy.offers,
}

// Canonical-host enforcement: the legacy Vercel domain serves the full site
// with HTTP 200 instead of redirecting, splitting indexation signals across
// two origins. Exact-host match only — localhost (hostname 'localhost',
// never includes the port) and preview '*.vercel.app' deployments pass
// through untouched.
const LEGACY_HOST = 'aihubtools.vercel.app'
const CANONICAL_HOST = 'www.aihubtools.ma'

/**
 * Real request host. `request.nextUrl.hostname` reflects the server's local
 * bind address under `next start` (and can't be trusted behind proxies in
 * general), so derive it from headers: `x-forwarded-host` set by Vercel's
 * edge, falling back to `Host`. Port stripped, lowercased.
 */
function requestHostname(request: NextRequest): string {
  const raw =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? ''
  return raw.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? ''
}

export async function middleware(request: NextRequest) {
  // Safest earliest point: before any route-specific logic. Pathname and
  // search params are preserved by cloning the URL and swapping host only.
  const reqHost = requestHostname(request)
  if (reqHost === LEGACY_HOST) {
    const url = request.nextUrl.clone()
    url.protocol = 'https:'
    url.host = CANONICAL_HOST
    return NextResponse.redirect(url, 308)
  }

  // Edge Admin Firewall: protects /admin/*, /api/admin/*, and /api/auth/admin-login
  // before any page or serverless route handler runs.
  const adminFirewallRes = await runAdminFirewall(request)
  if (adminFirewallRes) return adminFirewallRes

  if (reqHost.endsWith('.is-a.dev') && reqHost.split('.').length === 3) {
    const sub = reqHost.slice(0, -'.is-a.dev'.length)
    if (/^[a-z0-9-]+$/i.test(sub) && request.nextUrl.pathname === '/') {
      const url = request.nextUrl.clone()
      url.pathname = `/p/${sub.toLowerCase()}`
      return NextResponse.rewrite(url)
    }
  }

  const { pathname } = request.nextUrl

  // Disabled /guides section: real 404 at the routing layer. (Calling
  // notFound() inside the statically-prerenderable guides pages produced an
  // HTTP 200 soft-404 instead.) Remove when GUIDES_ENABLED flips true.
  if (!GUIDES_ENABLED && (pathname === '/guides' || pathname.startsWith('/guides/'))) {
    return new NextResponse('Not Found', { status: 404 })
  }

  const safeDecode = (val: string): string | null => {
    try {
      return decodeURIComponent(val)
    } catch {
      return null
    }
  }

  // Legacy /categories/<cat> → section listing.
  const catMatch = /^\/categories\/([^/]+)\/?$/.exec(pathname)
  if (catMatch) {
    const raw = safeDecode(catMatch[1] ?? '')
    if (!raw) return new NextResponse('Bad Request', { status: 400 })
    const target = (legacy.categories as Record<string, string>)[raw]
    if (target) return NextResponse.redirect(new URL(target, request.url), 308)
    return NextResponse.redirect(new URL('/tools', request.url), 308)
  }

  // Thin EDU college templates → the comprehensive master guide (audit §6.8).
  // The master guide itself passes through untouched.
  const eduMatch = /^\/offers\/edu\/([^/]+)\/?$/.exec(pathname)
  if (eduMatch) {
    const slug = safeDecode(eduMatch[1] ?? '')
    if (!slug) return new NextResponse('Bad Request', { status: 400 })
    const colleges = legacy.eduColleges as string[]
    if (slug !== legacy.eduMaster && colleges.includes(slug)) {
      return NextResponse.redirect(new URL(`/offers/edu/${legacy.eduMaster}`, request.url), 308)
    }
    return NextResponse.next()
  }

  // Legacy one-segment slugs: exactly /<section>/<slug> (two segments).
  // Exception: /tools/<category> are real hub pages (audit §8) and pass
  // through. The only slug/category collision is 'seo' (a tool slug AND a
  // category): the hub wins; that tool stays reachable at its canonical URL.
  //
  // NOTE on statuses: page-level redirect()/notFound() calls on routes that
  // export generateStaticParams are served as HTTP 200 (meta-refresh / baked
  // not-found UI), even for on-demand params. So the middleware below is the
  // status-code authority for catalogue URLs: real 308s for legacy/renamed
  // links, real 404s for unknown slugs (audit §14). Page components keep
  // their fallbacks for safety.
  const m = /^\/(tools|dev-tools|courses|offers)\/([^/]+)\/?$/.exec(pathname)
  if (m) {
    const section = m[1] as string
    const slug = safeDecode(m[2] ?? '')
    if (!slug) return new NextResponse('Bad Request', { status: 400 })
    if (section === 'tools') {
      // Empty /tools/open-source category consolidates into /tools/open-source-ai
      if (slug === 'open-source') {
        return NextResponse.redirect(new URL('/tools/open-source-ai', request.url), 308)
      }
      if (legacy.toolCategories.includes(slug)) return NextResponse.next()
      const category = (legacy.tools as Record<string, string>)[slug]
      if (category) return NextResponse.redirect(new URL(`/tools/${category}/${slug}`, request.url), 308)
      return NextResponse.redirect(new URL('/tools', request.url), 308)
    }
    // The old Extensions hub URL now lives in the AI tools catalog.
    if (section === 'dev-tools' && slug === 'extension') {
      return NextResponse.redirect(new URL('/tools/extension', request.url), 308)
    }
    // Browser extensions canonicalize under /tools/extension — old
    // dev-tools URLs 308 there.
    if (section === 'dev-tools' && (legacy.extensionTools as string[]).includes(slug)) {
      return NextResponse.redirect(new URL(`/tools/extension/${slug}`, request.url), 308)
    }
    const cats =
      section === 'dev-tools' ? legacy.devCategories
      : section === 'courses' ? legacy.courseCategories
      : legacy.offerCategories
    if (cats.includes(slug)) return NextResponse.next()
    const category = MAPS[section]?.[slug]
    if (category) return NextResponse.redirect(new URL(`/${section}/${category}/${slug}`, request.url), 308)
    return new NextResponse('Not Found', { status: 404 })
  }

  // Detail pages: /<section>/<category>/<slug>. Unknown slugs are 404s;
  // right-slug-wrong-category links 308 to the canonical URL.
  const d = /^\/(tools|dev-tools|courses|offers)\/([^/]+)\/([^/]+)\/?$/.exec(pathname)
  if (d) {
    const section = d[1] as string
    const category = safeDecode(d[2] ?? '')
    const slug = safeDecode(d[3] ?? '')
    if (!category || !slug) return new NextResponse('Bad Request', { status: 400 })
    // Old /dev-tools/extension/<slug> links for moved items → tools.
    if (section === 'dev-tools' && category === 'extension' && (legacy.extensionTools as string[]).includes(slug)) {
      return NextResponse.redirect(new URL(`/tools/extension/${slug}`, request.url), 308)
    }
    const canonical = MAPS[section]?.[slug]
    if (!canonical) return new NextResponse('Not Found', { status: 404 })
    if (canonical !== category) {
      return NextResponse.redirect(new URL(`/${section}/${canonical}/${slug}`, request.url), 308)
    }
    return NextResponse.next()
  }

  // edittools has no category routes: known repo → page, else 404.
  const e = /^\/edittools\/([^/]+)\/?$/.exec(pathname)
  if (e) {
    const slug = safeDecode(e[1] ?? '')
    if (!slug) return new NextResponse('Bad Request', { status: 400 })
    // Extensions that migrated from editing tools to the AI tools
    // catalog keep working as 308s to their canonical home.
    if ((legacy.extensionTools as string[]).includes(slug)) {
      return NextResponse.redirect(new URL(`/tools/extension/${slug}`, request.url), 308)
    }
    if ((legacy.repos as Record<string, string>)[slug]) return NextResponse.next()
    return new NextResponse('Not Found', { status: 404 })
  }

  return NextResponse.next()
}

export const config = {
  // Scope Edge Middleware strictly to routes that require it (Edge Admin Firewall,
  // legacy catalog 308/404 redirects, and root subdomain rewrite). Public APIs
  // (/api/analytics/*, /api/chat/*, /api/auth/login, etc.) and static pages
  // (/chat, /support, /submit, /search, /find-by-goal) bypass Edge Middleware
  // completely to minimize Vercel Edge invocations.
  matcher: [
    '/',
    '/admin',
    '/admin/:path*',
    '/api/admin/:path*',
    '/api/auth/admin-login',
    '/tools/:path*',
    '/dev-tools/:path*',
    '/courses/:path*',
    '/offers/:path*',
    '/edittools/:path*',
    '/categories/:path*',
    '/guides',
    '/guides/:path*',
  ],
}
