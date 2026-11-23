import { NextRequest, NextResponse } from 'next/server'
import { recordAdminAudit, recordAdminMetric } from '@/lib/server/admin-metrics'
import { getAdminFromRequest, isCrossSiteRequest } from '@/lib/server/auth'
import { SEED_TOOLS } from '@/lib/seed/tools'
import { SEED_DEV_TOOLS } from '@/lib/seed/dev-tools'
import { SEED_REPOS } from '@/lib/seed/repos'
import { SITE_URL } from '@/lib/site'
import type { NewsletterItem } from '@/lib/newsletter-template'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

function sortNewestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  return items
    .map((item, idx) => ({ item, idx, ts: Date.parse(item.createdAt) || 0 }))
    .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
    .map((entry) => entry.item)
}

const AI_TOOLS_SUMMARY: NewsletterItem[] = sortNewestFirst(SEED_TOOLS).map((t) => ({
  id: t.id,
  kind: 'tool',
  slug: t.slug,
  name: t.name,
  tagline: t.tagline,
  description: t.description.slice(0, 260),
  logoUrl: t.logoUrl,
  category: t.category,
  pricing: t.pricing,
  createdAt: t.createdAt,
  pageUrl: `${SITE_URL}/tools/${t.category}/${t.slug}`,
}))

const DEV_TOOLS_SUMMARY: NewsletterItem[] = sortNewestFirst(SEED_DEV_TOOLS).map((t) => ({
  id: t.id,
  kind: 'devtool',
  slug: t.slug,
  name: t.name,
  tagline: t.tagline,
  description: t.description.slice(0, 260),
  logoUrl: t.logoUrl,
  category: t.category,
  pricing: t.pricing,
  createdAt: t.createdAt,
  pageUrl: `${SITE_URL}/dev-tools/${t.category}/${t.slug}`,
}))

const EDIT_TOOLS_SUMMARY: NewsletterItem[] = sortNewestFirst(SEED_REPOS).map((r) => ({
  id: r.id,
  kind: 'edittool',
  slug: r.slug,
  name: r.name,
  tagline: r.tagline,
  description: r.description.slice(0, 260),
  logoUrl: r.logoUrl,
  category: r.category,
  pricing: r.pricing,
  createdAt: r.createdAt,
  pageUrl: `${SITE_URL}/edittools/${r.slug}`,
}))

const ALL_LATEST_SUMMARY: NewsletterItem[] = sortNewestFirst([
  ...AI_TOOLS_SUMMARY,
  ...DEV_TOOLS_SUMMARY,
  ...EDIT_TOOLS_SUMMARY,
])

export async function GET(req: NextRequest) {
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const sp = req.nextUrl.searchParams
  const q = (sp.get('q') ?? '').trim().toLowerCase()
  const limitRaw = Number.parseInt(sp.get('limit') ?? '60', 10)
  const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(200, limitRaw)) : 60

  const filterList = (list: NewsletterItem[]) => {
    if (!q) return list.slice(0, limit)
    return list
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.tagline.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, limit)
  }

  return NextResponse.json(
    {
      ok: true,
      buttondownConfigured: Boolean(process.env.BUTTONDOWN_API_KEY?.trim()),
      counts: {
        aiTools: AI_TOOLS_SUMMARY.length,
        devTools: DEV_TOOLS_SUMMARY.length,
        editTools: EDIT_TOOLS_SUMMARY.length,
      },
      latestAdded: filterList(ALL_LATEST_SUMMARY),
      aiTools: filterList(AI_TOOLS_SUMMARY),
      devTools: filterList(DEV_TOOLS_SUMMARY),
      editTools: filterList(EDIT_TOOLS_SUMMARY),
    },
    { status: 200, headers: NO_STORE }
  )
}

export async function POST(req: NextRequest) {
  if (isCrossSiteRequest(req)) {
    return NextResponse.json({ error: 'forbidden-cross-site' }, { status: 403, headers: NO_STORE })
  }
  const admin = await getAdminFromRequest(req)
  if (!admin) {
    void recordAdminMetric('admin_unauth')
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const apiKey = process.env.BUTTONDOWN_API_KEY?.trim()
  if (!apiKey) {
    return NextResponse.json(
      { error: 'BUTTONDOWN_API_KEY is not configured. Use Copy HTML or Download HTML instead.' },
      { status: 503, headers: NO_STORE }
    )
  }

  let body: { subject?: unknown; html?: unknown; mode?: unknown } | null = null
  try {
    body = (await req.json()) as { subject?: unknown; html?: unknown; mode?: unknown }
  } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400, headers: NO_STORE })
  }

  const subject = typeof body?.subject === 'string' ? body.subject.trim().slice(0, 160) : ''
  const html = typeof body?.html === 'string' ? body.html.trim() : ''
  const mode = body?.mode === 'send' ? 'send' : 'draft'

  if (!subject || !html) {
    return NextResponse.json({ error: 'Subject and HTML body are required.' }, { status: 400, headers: NO_STORE })
  }
  if (Buffer.byteLength(html, 'utf8') > 350_000) {
    return NextResponse.json({ error: 'Newsletter HTML exceeds 350 KB limit.' }, { status: 413, headers: NO_STORE })
  }

  try {
    const headers: Record<string, string> = {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    }
    if (mode === 'send') {
      headers['X-Buttondown-Live-Dangerously'] = 'true'
    }

    const res = await fetch('https://api.buttondown.com/v1/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        subject,
        body: html,
        status: mode === 'send' ? 'about_to_send' : 'draft',
      }),
      signal: AbortSignal.timeout(10000),
    })

    const data = (await res.json().catch(() => null)) as { id?: string; detail?: string; absolute_url?: string } | null
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.detail || `Buttondown rejected request (${res.status}).` },
        { status: 502, headers: NO_STORE }
      )
    }

    void recordAdminAudit('newsletter_buttondown', mode, subject)
    return NextResponse.json(
      {
        ok: true,
        mode,
        emailId: data?.id ?? null,
        url: data?.absolute_url ?? null,
      },
      { status: 200, headers: NO_STORE }
    )
  } catch {
    return NextResponse.json(
      { error: 'Could not reach Buttondown API. Please try again.' },
      { status: 502, headers: NO_STORE }
    )
  }
}
