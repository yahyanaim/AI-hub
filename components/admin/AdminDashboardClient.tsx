'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import { Avatar } from '@/components/ui/Avatar'
import { FruitAvatar } from '@/components/ui/FruitAvatar'
import { cn, formatNumber } from '@/lib/utils'
import { BarTrendChart, HorizontalBreakdown, LineTrendChart, MiniSparkline } from '@/components/admin/AdminCharts'
import { TopCountriesMap } from '@/components/admin/TopCountriesMap'

const AdminNewsletterSection = dynamic(
  () => import('@/components/admin/AdminNewsletterSection').then((m) => m.AdminNewsletterSection),
  { ssr: false, loading: () => <div className="p-8 text-center text-xs text-muted-foreground">Loading Newsletter Studio…</div> }
)

const AdminMentoringSection = dynamic(
  () => import('@/components/admin/mentoring/AdminMentoringSection').then((m) => m.AdminMentoringSection),
  { ssr: false, loading: () => <div className="p-8 text-center text-xs text-muted-foreground">Loading Mentoring &amp; Scholarships…</div> }
)
import type {
  AdminDashboardPayload,
  AdminSectionId,
  DateRangePreset,
  GscDashboardPayload,
  SafeUserSummary,
  UsersPageResponse,
} from '@/components/admin/types'

const NAV_ITEMS: Array<{
  id: AdminSectionId
  label: string
  group: 'Overview' | 'Users' | 'Operations' | 'Security'
  subtitle: string
  icon: FacetedGlyphKind
}> = [
  { id: 'overview', label: 'Overview', group: 'Overview', subtitle: 'Executive summary of registrations, active users, AI usage, and platform health.', icon: 'dashboard' },
  { id: 'analytics', label: 'Analytics', group: 'Overview', subtitle: 'Daily active actors (DAU/WAU/MAU), signups, and endpoint breakdown.', icon: 'bar-chart' },
  { id: 'google-analytics', label: 'Google Analytics', group: 'Overview', subtitle: 'Organic search clicks, impressions, CTR, rankings, top queries, and landing pages.', icon: 'search' },
  { id: 'users', label: 'Users', group: 'Users', subtitle: 'Registered accounts, safe metadata, and monthly CV quota consumption.', icon: 'users' },
  { id: 'cv-quotas', label: 'CV & Portfolios', group: 'Users', subtitle: 'Monthly CV quotas, portfolio statistics (Cloudinary + $5 paid pack / promo), and payment requests.', icon: 'file' },
  { id: 'ai-usage', label: 'AI Usage', group: 'Operations', subtitle: 'AI Chat and Goal Match throughput, success rates, and rejections.', icon: 'cpu' },
  { id: 'content', label: 'Content', group: 'Operations', subtitle: 'Catalog counts across tools, dev tools, courses, offers, and repos.', icon: 'folder' },
  { id: 'mentoring', label: 'Mentoring', group: 'Operations', subtitle: 'Manage partners, certification scholarship programs, tracks, applications, beneficiaries, mentors, and vouchers.', icon: 'award' },
  { id: 'newsletter', label: 'Newsletter', group: 'Operations', subtitle: 'Build, preview, and export subscriber newsletters featuring new AI tools, dev tools, and editing tools.', icon: 'mail' },
  { id: 'infrastructure', label: 'Infrastructure & Costs', group: 'Operations', subtitle: 'Upstash Redis, Cloudinary storage, AI provider health, and Vercel Pro budget guardrails.', icon: 'server' },
  { id: 'security', label: 'Security', group: 'Security', subtitle: 'Rate limits (429), anti-bot blocks (403), auth failures, and protections.', icon: 'shield-alert' },
  { id: 'settings', label: 'Settings', group: 'Security', subtitle: 'Global AI chat lock, push broadcasts, and one-time account recovery.', icon: 'settings' },
]

const TOP_GROUPS: Array<{
  label: 'Overview' | 'Users' | 'Operations' | 'Security'
  defaultSection: AdminSectionId
}> = [
  { label: 'Overview', defaultSection: 'overview' },
  { label: 'Users', defaultSection: 'users' },
  { label: 'Operations', defaultSection: 'ai-usage' },
  { label: 'Security', defaultSection: 'security' },
]

function pctDelta(current: number, prev: number | null | undefined): string | null {
  if (prev === null || prev === undefined) return null
  if (prev === 0) return current === 0 ? '0%' : null
  const pct = Math.round(((current - prev) / prev) * 1000) / 10
  return `${pct > 0 ? '+' : ''}${pct}%`
}

function TablePagination({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (next: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null

  const start = (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)

  const pages: number[] = []
  const minP = Math.max(1, page - 2)
  const maxP = Math.min(totalPages, minP + 4)
  for (let p = Math.max(1, maxP - 4); p <= maxP; p++) {
    pages.push(p)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
      <span>
        Showing <strong className="text-slate-800 dark:text-slate-200">{start}</strong>–
        <strong className="text-slate-800 dark:text-slate-200">{end}</strong> of{' '}
        <strong className="text-slate-800 dark:text-slate-200">{formatNumber(total)}</strong>
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
          Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onPageChange(p)}
            className={cn(
              'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-xs font-semibold transition-colors',
              p === page
                ? 'bg-brand-orange text-white shadow-sm'
                : 'border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
            )}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Next
          <FacetedGlyph kind="chevron-right" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  delta,
  icon,
  sparkline,
  tone = 'default',
}: {
  label: string
  value: string
  sub: string
  delta?: string | null
  icon: FacetedGlyphKind
  sparkline?: number[]
  tone?: 'default' | 'orange' | 'emerald' | 'rose'
}) {
  const valueTone =
    tone === 'orange'
      ? 'text-brand-orange'
      : tone === 'emerald'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'rose'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-slate-900 dark:text-white'

  const iconTone =
    tone === 'orange'
      ? 'bg-brand-orange/10 text-brand-orange'
      : tone === 'emerald'
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : tone === 'rose'
      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
      : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'

  return (
    <div className="liquid-glass-card rounded-2xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className={cn('mt-2 font-heading text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]', valueTone)}>
            {value}
          </p>
        </div>
        <span className={cn('liquid-glass-badge inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-white/60 dark:border-white/15', iconTone)}>
          <FacetedGlyph kind={icon} className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2.5 flex items-end justify-between gap-2">
        <div className="min-w-0 space-y-1">
          {delta && (
            <div>
              <span
                className={cn(
                  'liquid-glass-badge inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums',
                  delta.startsWith('+')
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : delta.startsWith('-')
                    ? 'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'border-white/60 bg-slate-100/80 text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300'
                )}
              >
                {delta} vs prev
              </span>
            </div>
          )}
          <p className="truncate text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">{sub}</p>
        </div>
        {sparkline && sparkline.length >= 2 && <MiniSparkline values={sparkline} />}
      </div>
    </div>
  )
}

export function AdminDashboardClient({
  adminName,
  adminRoleTitle = 'Platform Owner',
  initialSection = 'overview',
}: {
  adminName: string
  adminRoleTitle?: string
  initialSection?: AdminSectionId
}) {
  const router = useRouter()
  const [section, setSection] = useState<AdminSectionId>(initialSection)
  const [profileName, setProfileName] = useState(adminName)
  const [profileRoleTitle, setProfileRoleTitle] = useState(adminRoleTitle)
  const [editDisplayName, setEditDisplayName] = useState(adminName)
  const [editRoleTitle, setEditRoleTitle] = useState(adminRoleTitle)
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileFeedback, setProfileFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showHowItWorks, setShowHowItWorks] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const [quotaFilter, setQuotaFilter] = useState<'all' | 'zero' | 'partial' | 'maxed'>('all')
  const [emailFilter, setEmailFilter] = useState<'all' | 'verified' | 'unverified' | 'missing'>('all')
  const [inspectedProfile, setInspectedProfile] = useState<{
    avatarUrl?: string
    bio?: string
    headline?: string
    workplace?: string
    education?: string
    location?: string
    website?: string
    portfolio?: string
    github?: string
    linkedin?: string
    twitter?: string
  } | null>(null)
  const [inspectedProfileLoading, setInspectedProfileLoading] = useState(false)
  const [gscQueriesPage, setGscQueriesPage] = useState(1)
  const [gscPagesPage, setGscPagesPage] = useState(1)
  const [promoPage, setPromoPage] = useState(1)

  const navigateSection = useCallback((next: AdminSectionId) => {
    setSection(next)
    if (typeof window !== 'undefined') {
      const targetUrl = next === 'overview' ? '/admin/dashboard' : `/admin/dashboard/${next}`
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ section: next }, '', targetUrl)
      }
    }
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname
      const seg = path.startsWith('/admin/dashboard/')
        ? (path.replace('/admin/dashboard/', '').split('/')[0] as AdminSectionId)
        : 'overview'
      const valid = NAV_ITEMS.some((item) => item.id === seg)
      setSection(valid ? seg : 'overview')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
  }, [])

  const applyTheme = (dark: boolean) => {
    setIsDark(dark)
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {}
  }

  const [preset, setPreset] = useState<DateRangePreset>('30d')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  const [data, setData] = useState<AdminDashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [gscData, setGscData] = useState<GscDashboardPayload | null>(null)
  const [gscLoading, setGscLoading] = useState(false)

  const fetchGsc = useCallback(
    async (opts?: { forceRefresh?: boolean }) => {
      setGscLoading(true)
      try {
        const params = new URLSearchParams({ range: preset })
        if (preset === 'custom' && customFrom && customTo) {
          params.set('from', customFrom)
          params.set('to', customTo)
        }
        if (opts?.forceRefresh) {
          params.set('refresh', '1')
        }
        const res = await fetch(`/api/admin/gsc?${params.toString()}`, { cache: 'no-store' })
        if (res.status === 401) {
          router.replace('/admin/login')
          return
        }
        if (res.ok) {
          const json = (await res.json()) as GscDashboardPayload
          setGscData(json)
        }
      } catch {
        // Keep previous state on transient network error
      } finally {
        setGscLoading(false)
      }
    },
    [preset, customFrom, customTo, router]
  )

  useEffect(() => {
    if (section !== 'google-analytics') return
    if (preset === 'custom' && (!customFrom || !customTo)) return
    // GSC data updates daily — fetch once on tab open (manual Refresh button forces refresh).
    void fetchGsc({ forceRefresh: false })
  }, [section, preset, customFrom, customTo, fetchGsc])

  // Paginated tables state
  const [usersQuery, setUsersQuery] = useState('')
  const [usersPage, setUsersPage] = useState(1)
  const [usersData, setUsersData] = useState<UsersPageResponse | null>(null)
  const [usersLoading, setUsersLoading] = useState(false)
  const [analyticsPage, setAnalyticsPage] = useState(1)
  const [analyticsFilter, setAnalyticsFilter] = useState<'all' | 'anomalies'>('all')
  const [deploymentsPage, setDeploymentsPage] = useState(1)
  const [inspectedUser, setInspectedUser] = useState<SafeUserSummary | null>(null)
  const [renderedUser, setRenderedUser] = useState<SafeUserSummary | null>(null)
  const [userDrawerOpen, setUserDrawerOpen] = useState(false)
  const [editUserDisplayName, setEditUserDisplayName] = useState('')
  const [editUserEmail, setEditUserEmail] = useState('')
  const [userActionBusy, setUserActionBusy] = useState(false)
  const [userActionFeedback, setUserActionFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [confirmDeleteUsername, setConfirmDeleteUsername] = useState<string | null>(null)
  const [testEmailTo, setTestEmailTo] = useState('')
  const [testEmailBusy, setTestEmailBusy] = useState(false)
  const [testEmailFeedback, setTestEmailFeedback] = useState<{ text: string; ok: boolean } | null>(null)

  const handleSendAdminTestEmail = useCallback(async () => {
    const to = testEmailTo.trim()
    if (!to || testEmailBusy) return
    setTestEmailBusy(true)
    setTestEmailFeedback(null)
    try {
      const res = await fetch('/api/admin/email-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
        result?: { sent?: boolean; status?: string; provider?: string; error?: string }
        emailService?: AdminDashboardPayload['emailService']
      }
      if (json.emailService) {
        setData((prev) => (prev ? { ...prev, emailService: json.emailService } : prev))
      }
      if (res.ok && json.ok) {
        setTestEmailFeedback({
          text: `Test email sent to ${to} via ${json.result?.provider || 'provider'}.`,
          ok: true,
        })
      } else {
        setTestEmailFeedback({
          text:
            json.error ||
            json.result?.error ||
            (json.result?.status === 'queued_no_provider'
              ? 'RESEND_API_KEY is not configured in Vercel env yet.'
              : 'Failed to send test email.'),
          ok: false,
        })
      }
    } catch {
      setTestEmailFeedback({ text: 'Network error while sending test email.', ok: false })
    } finally {
      setTestEmailBusy(false)
    }
  }, [testEmailTo, testEmailBusy])
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null)

  useEffect(() => {
    if (inspectedUser) {
      setRenderedUser(inspectedUser)
      let raf2 = 0
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setUserDrawerOpen(true))
      })
      return () => {
        cancelAnimationFrame(raf1)
        if (raf2) cancelAnimationFrame(raf2)
      }
    }
    setUserDrawerOpen(false)
    const timer = setTimeout(() => setRenderedUser(null), 260)
    return () => clearTimeout(timer)
  }, [inspectedUser])

  const openInspectUser = useCallback((u: SafeUserSummary) => {
    setInspectedUser(u)
    setEditUserDisplayName(u.displayName || u.username)
    setEditUserEmail(u.email || '')
    setUserActionFeedback(null)
    setConfirmDeleteUsername(null)
    setInspectedProfile(null)
    setInspectedProfileLoading(true)
    fetch(`/api/profile/${encodeURIComponent(u.username)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { profile?: {
        avatarUrl?: string
        bio?: string
        headline?: string
        workplace?: string
        education?: string
        location?: string
        website?: string
        portfolio?: string
        github?: string
        linkedin?: string
        twitter?: string
      } | null } | null) => {
        setInspectedProfile(d?.profile ?? null)
      })
      .catch(() => setInspectedProfile(null))
      .finally(() => setInspectedProfileLoading(false))
  }, [])

  const handleDeleteUser = useCallback(async (username: string) => {
    setUserActionBusy(true)
    setUserActionFeedback(null)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setUserActionFeedback({ text: json.error || 'Failed to delete user.', ok: false })
        return
      }
      setUsersData((prev) =>
        prev
          ? {
              ...prev,
              total: Math.max(0, prev.total - 1),
              users: prev.users.filter((u) => u.username !== username),
            }
          : prev
      )
      setInspectedUser((prev) => (prev?.username === username ? null : prev))
      setConfirmDeleteUsername(null)
    } catch {
      setUserActionFeedback({ text: 'Network error deleting user.', ok: false })
    } finally {
      setUserActionBusy(false)
    }
  }, [])
  const [sendingVerifyUser, setSendingVerifyUser] = useState<string | null>(null)
  const [sentVerifyUsers, setSentVerifyUsers] = useState<Record<string, boolean>>({})
  const [verifyUserNotice, setVerifyUserNotice] = useState<{
    username: string
    text: string
    ok: boolean
  } | null>(null)

  const handleSendVerifyEmail = useCallback(
    async (target: { username: string; email?: string }) => {
      if (!target.email || sendingVerifyUser) return
      setSendingVerifyUser(target.username)
      setVerifyUserNotice(null)
      try {
        const res = await fetch('/api/admin/users/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: target.username }),
        })
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean
          sent?: boolean
          status?: string
          email?: string
          error?: string
          emailService?: AdminDashboardPayload['emailService']
        }
        if (json.emailService) {
          setData((prev) => (prev ? { ...prev, emailService: json.emailService } : prev))
        }
        if (res.ok && json.ok) {
          setSentVerifyUsers((prev) => ({ ...prev, [target.username]: true }))
          const msg = `Verification email sent to ${json.email || target.email} (@${target.username}).`
          setVerifyUserNotice({ username: target.username, text: msg, ok: true })
          setUserActionFeedback((prev) =>
            inspectedUser?.username === target.username ? { text: msg, ok: true } : prev
          )
        } else {
          const errMsg =
            json.error ||
            (json.status === 'queued_no_provider'
              ? 'RESEND_API_KEY is not configured in Vercel environment.'
              : json.status === 'skipped_quota'
              ? 'Daily/monthly Resend free-tier email cap reached.'
              : `Could not send verification email to @${target.username}.`)
          setVerifyUserNotice({ username: target.username, text: errMsg, ok: false })
          setUserActionFeedback((prev) =>
            inspectedUser?.username === target.username ? { text: errMsg, ok: false } : prev
          )
        }
      } catch {
        const errMsg = `Network error sending verification email to @${target.username}.`
        setVerifyUserNotice({ username: target.username, text: errMsg, ok: false })
      } finally {
        setSendingVerifyUser(null)
      }
    },
    [sendingVerifyUser, inspectedUser]
  )
  const [creditRequests, setCreditRequests] = useState<
    Array<{
      id: string
      username: string | null
      displayName: string | null
      createdAt: string
      status: 'pending' | 'approved' | 'dismissed'
      kind?: 'cv_credits' | 'portfolio' | 'bundle'
      promoCode?: string | null
      note?: string | null
      hasReceipt?: boolean
      receiptMime?: string | null
      receiptName?: string | null
    }>
  >([])
  const [previewReceiptReq, setPreviewReceiptReq] = useState<{
    id: string
    username: string | null
    displayName: string | null
    note?: string | null
    receiptMime?: string | null
    receiptName?: string | null
  } | null>(null)
  const [resolvingCreditId, setResolvingCreditId] = useState<string | null>(null)
  const [creditActionError, setCreditActionError] = useState<string | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [toastCreditReq, setToastCreditReq] = useState<{
    id: string
    username: string | null
    displayName: string | null
    kind?: 'cv_credits' | 'portfolio' | 'bundle'
    promoCode?: string | null
    note?: string | null
    hasReceipt?: boolean
    receiptMime?: string | null
    receiptName?: string | null
  } | null>(null)
  const knownPendingIdsRef = useRef<Set<string> | null>(null)
  const [creditBusy, setCreditBusy] = useState(false)
  const [creditFeedback, setCreditFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [promos, setPromos] = useState<
    Array<{
      code: string
      displayCode: string
      credits: number
      cvCredits?: number
      priceLabel?: string
      badgeText?: string
      bannerMessage?: string
      showOnBanner?: boolean
      createdAt?: string
      expiresAt: string
      active: boolean
      redemptions: number
    }>
  >([])
  const [promoBannerEnabled, setPromoBannerEnabled] = useState(true)
  const [newPromoCode, setNewPromoCode] = useState('')
  const [newPromoDays, setNewPromoDays] = useState(7)
  const [newPromoCvCredits, setNewPromoCvCredits] = useState(5)
  const [newPromoPortfolioCredits, setNewPromoPortfolioCredits] = useState(1)
  const [newPromoPrice, setNewPromoPrice] = useState('$5')
  const [newPromoBadge, setNewPromoBadge] = useState('-30% OFF')
  const [newPromoMessage, setNewPromoMessage] = useState('')
  const [newPromoShowOnBanner, setNewPromoShowOnBanner] = useState(true)
  const [promoAdminBusy, setPromoAdminBusy] = useState(false)
  const [promoAdminMsg, setPromoAdminMsg] = useState<string | null>(null)
  const [dismissedBanner, setDismissedBanner] = useState(false)
  const [auditLogPage, setAuditLogPage] = useState(1)
  const AUDIT_LOG_PAGE_SIZE = 8
  const [userSort, setUserSort] = useState<{ field: 'name' | 'createdAt' | 'quota'; dir: 'asc' | 'desc' }>({
    field: 'createdAt',
    dir: 'desc',
  })

  // Admin control actions
  const [confirmAction, setConfirmAction] = useState<'chat-lock' | 'push-broadcast' | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionFeedback, setActionFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const [recoverPassword, setRecoverPassword] = useState('')
  const [recoverBusy, setRecoverBusy] = useState(false)

  const usersLoadedKeyRef = useRef<string | null>(null)
  const usersQueryRef = useRef(usersQuery)
  const usersPageRef = useRef(usersPage)
  const quotaFilterRef = useRef(quotaFilter)
  const emailFilterRef = useRef(emailFilter)
  const fetchUsersRef = useRef<
    (
      q: string,
      page: number,
      status?: 'all' | 'zero' | 'partial' | 'maxed',
      sortField?: 'name' | 'createdAt' | 'quota',
      sortDir?: 'asc' | 'desc',
      emailStatus?: 'all' | 'verified' | 'unverified' | 'missing'
    ) => Promise<void>
  >(async () => {})
  usersQueryRef.current = usersQuery
  usersPageRef.current = usersPage
  quotaFilterRef.current = quotaFilter
  emailFilterRef.current = emailFilter

  const lastDashboardFetchAtRef = useRef<number>(0)

  const fetchDashboard = useCallback(
    async (opts?: { silent?: boolean; force?: boolean }) => {
      if (opts?.silent) setRefreshing(true)
      else setLoading(true)
      setError(null)
      try {
        const params = new URLSearchParams({ range: preset })
        if (preset === 'custom' && customFrom && customTo) {
          params.set('from', customFrom)
          params.set('to', customTo)
        }
        if (opts?.force) {
          params.set('refresh', '1')
        }
        lastDashboardFetchAtRef.current = Date.now()
        const [res, reqsRes] = await Promise.all([
          fetch(`/api/admin/dashboard?${params.toString()}`, {
            cache: 'no-store',
          }),
          fetch('/api/admin/cv-credit-requests', {
            cache: 'no-store',
          }).catch(() => null),
        ])
        if (res.status === 401) {
          router.replace('/admin/login')
          return
        }
        if (!res.ok) {
          setError('Could not load dashboard metrics.')
          return
        }
        const json = (await res.json()) as AdminDashboardPayload
        setData(json)
        if (Array.isArray(json.portfolioStats?.promoCodes)) {
          setPromos(json.portfolioStats.promoCodes)
        }
        if (typeof json.portfolioStats?.promoBannerEnabled === 'boolean') {
          setPromoBannerEnabled(json.portfolioStats.promoBannerEnabled)
        }
        if (
          usersQueryRef.current === '' &&
          usersPageRef.current === 1 &&
          quotaFilterRef.current === 'all' &&
          emailFilterRef.current === 'all'
        ) {
          if (json.usersPreview) usersLoadedKeyRef.current = '|1|all|all|createdAt|desc'
          setUsersData(json.usersPreview)
        } else if (opts?.silent) {
          void fetchUsersRef.current(
            usersQueryRef.current,
            usersPageRef.current,
            quotaFilterRef.current,
            'createdAt',
            'desc',
            emailFilterRef.current
          )
        }
        if (reqsRes?.ok) {
          const reqJson = (await reqsRes.json()) as {
            requests?: Array<{
              id: string
              username: string | null
              displayName: string | null
              createdAt: string
              status: 'pending' | 'approved' | 'dismissed'
            }>
          }
          if (Array.isArray(reqJson.requests)) {
            setCreditRequests(reqJson.requests)
            knownPendingIdsRef.current = new Set(
              reqJson.requests.filter((r) => r.status === 'pending').map((r) => r.id)
            )
          }
        }
      } catch {
        setError('Network error while loading dashboard.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [preset, customFrom, customTo, router]
  )

  useEffect(() => {
    if (preset === 'custom' && (!customFrom || !customTo)) return
    void fetchDashboard()
  }, [fetchDashboard, preset, customFrom, customTo])

  useEffect(() => {
    const syncNow = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (preset === 'custom' && (!customFrom || !customTo)) return
      if (Date.now() - lastDashboardFetchAtRef.current < 120_000) return
      void fetchDashboard({ silent: true })
    }
    const timer = setInterval(syncNow, 300_000)
    document.addEventListener('visibilitychange', syncNow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', syncNow)
    }
  }, [fetchDashboard, preset, customFrom, customTo])

  useEffect(() => {
    const pollCreditRequests = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/api/admin/cv-credit-requests', { cache: 'no-store' })
        if (!res.ok) return
        const reqJson = (await res.json()) as {
          requests?: Array<{
            id: string
            username: string | null
            displayName: string | null
            createdAt: string
            status: 'pending' | 'approved' | 'dismissed'
            note?: string | null
            hasReceipt?: boolean
            receiptMime?: string | null
            receiptName?: string | null
          }>
        }
        if (Array.isArray(reqJson.requests)) {
          const prevKnown = knownPendingIdsRef.current
          const nextPending = reqJson.requests.filter((r) => r.status === 'pending')
          if (prevKnown) {
            const newlyArrived = nextPending.find((r) => !prevKnown.has(r.id))
            if (newlyArrived) {
              setToastCreditReq(newlyArrived)
            }
          }
          knownPendingIdsRef.current = new Set(nextPending.map((r) => r.id))
          setCreditRequests(reqJson.requests)
        }
      } catch {
        // ignore transient poll errors
      }
    }
    const timer = setInterval(() => {
      void pollCreditRequests()
    }, 300_000)
    return () => clearInterval(timer)
  }, [])

  const handleCreditRequestAction = async (
    reqItem: { id: string; username: string | null; kind?: 'cv_credits' | 'portfolio' | 'bundle'; promoCode?: string | null },
    action: 'approve' | 'dismiss'
  ) => {
    setResolvingCreditId(reqItem.id)
    setCreditActionError(null)
    try {
      const r = await fetch('/api/admin/cv-credit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: reqItem.id, action }),
      })
      if (r.status === 401) {
        router.replace('/admin/login')
        return
      }
      if (!r.ok) {
        const errJson = (await r.json().catch(() => null)) as { error?: string; request?: { status?: string } } | null
        setCreditActionError(errJson?.error || `Failed to ${action} request (HTTP ${r.status}).`)
        if (r.status === 409 && errJson?.request?.status) {
          const st = errJson.request.status as 'pending' | 'approved' | 'dismissed'
          setCreditRequests((prev) => prev.map((x) => (x.id === reqItem.id ? { ...x, status: st } : x)))
          setToastCreditReq((prev) => (prev?.id === reqItem.id ? null : prev))
        }
        return
      }
      if (r.ok) {
        const nextStatus = action === 'approve' ? 'approved' : 'dismissed'
        setCreditRequests((prev) =>
          prev.map((x) => (x.id === reqItem.id ? { ...x, status: nextStatus } : x))
        )
        setToastCreditReq((prev) => (prev?.id === reqItem.id ? null : prev))
        if (action === 'approve' && reqItem.username) {
          const addPortfolio = 1
          const addCv = 5
          setUsersData((prev) =>
            prev
              ? {
                  ...prev,
                  users: prev.users.map((u) =>
                    u.username === reqItem.username
                      ? {
                          ...u,
                          cvMonthlyLimit: u.cvMonthlyLimit + addCv,
                          portfolioCredits: (u.portfolioCredits ?? 0) + addPortfolio,
                        }
                      : u
                  ),
                }
              : prev
          )
          setInspectedUser((prev) =>
            prev && prev.username === reqItem.username
              ? {
                  ...prev,
                  cvMonthlyLimit: prev.cvMonthlyLimit + addCv,
                  portfolioCredits: (prev.portfolioCredits ?? 0) + addPortfolio,
                }
              : prev
          )
        }
      }
    } catch {
      setCreditActionError('Network error communicating with admin server.')
    } finally {
      setResolvingCreditId(null)
    }
  }

  const fetchUsers = useCallback(
    async (
      q: string,
      page: number,
      status: 'all' | 'zero' | 'partial' | 'maxed' = 'all',
      sortField: 'name' | 'createdAt' | 'quota' = 'createdAt',
      sortDir: 'asc' | 'desc' = 'desc',
      emailStatus: 'all' | 'verified' | 'unverified' | 'missing' = 'all'
    ) => {
      setUsersLoading(true)
      try {
        const params = new URLSearchParams({
          q,
          page: String(page),
          limit: '15',
          status,
          emailStatus,
          sort: sortField,
          dir: sortDir,
        })
        const res = await fetch(`/api/admin/users?${params.toString()}`, {
          cache: 'no-store',
        })
        if (res.status === 401) {
          router.replace('/admin/login')
          return
        }
        if (res.ok) {
          const json = (await res.json()) as UsersPageResponse
          usersLoadedKeyRef.current = `${q}|${page}|${status}|${emailStatus}|${sortField}|${sortDir}`
          setUsersData(json)
        }
      } finally {
        setUsersLoading(false)
      }
    },
    [router]
  )
  fetchUsersRef.current = fetchUsers

  useEffect(() => {
    if (section !== 'users') return
    const targetKey = `${usersQuery}|${usersPage}|${quotaFilter}|${emailFilter}|${userSort.field}|${userSort.dir}`
    if (usersLoadedKeyRef.current === targetKey) {
      return
    }
    const t = setTimeout(() => {
      void fetchUsers(usersQuery, usersPage, quotaFilter, userSort.field, userSort.dir, emailFilter)
    }, 150)
    return () => clearTimeout(t)
  }, [section, usersQuery, usersPage, quotaFilter, emailFilter, userSort, fetchUsers])

  const csvCell = (v: unknown): string => {
    const s = String(v ?? '')
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
    return `"${safe.replace(/"/g, '""')}"`
  }

  const exportSeriesCsv = () => {
    if (!data) return
    const header = 'date,pageviews,dau,signups,aiChatTotal,goalMatchTotal,cv_ok,portfolio_ok,rl_429,bot_403,err_503\n'
    const body = data.series
      .map((r) =>
        [r.date, r.pageviews, r.dau, r.signups, r.aiChatTotal, r.goalMatchTotal, r.cv_ok, r.portfolio_ok ?? 0, r.rl_429, r.bot_403, r.err_503]
          .map(csvCell)
          .join(',')
      )
      .join('\n')
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aihubtools-analytics-${data.range.from}-to-${data.range.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportDashboardJson = () => {
    if (!data) return
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aihubtools-dashboard-${data.range.from}-to-${data.range.to}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleLogout = async () => {
    await fetch('/api/auth/admin-logout', { method: 'POST', cache: 'no-store' }).catch(() => {})
    try {
      sessionStorage.removeItem('aihub_admin_ping_v1')
    } catch {}
    router.replace('/admin/login')
    router.refresh()
  }

  const runConfirmedAction = async () => {
    if (!confirmAction || !data || actionBusy) return
    setActionBusy(true)
    setActionFeedback(null)
    try {
      if (confirmAction === 'chat-lock') {
        const nextLocked = !data.controls.chatLocked
        const res = await fetch('/api/admin/chat-lock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locked: nextLocked }),
        })
        if (res.status === 401) {
          router.replace('/admin/login')
          return
        }
        if (!res.ok) {
          setActionFeedback({ text: 'Failed to update AI chat lock state.', ok: false })
          return
        }
        setActionFeedback({
          text: nextLocked ? 'AI Chat is now locked for visitors.' : 'AI Chat is now unlocked.',
          ok: true,
        })
        await fetchDashboard({ silent: true })
      } else if (confirmAction === 'push-broadcast') {
        const res = await fetch('/api/admin/push-broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
        const json = (await res.json().catch(() => ({}))) as {
          sent?: number
          total?: number
          error?: string
        }
        if (res.status === 401) {
          router.replace('/admin/login')
          return
        }
        if (!res.ok) {
          setActionFeedback({ text: json.error || 'Push broadcast failed.', ok: false })
          return
        }
        setActionFeedback({
          text: `Sent push notification to ${json.sent ?? 0} of ${json.total ?? 0} subscribers.`,
          ok: true,
        })
        await fetchDashboard({ silent: true })
      }
    } finally {
      setActionBusy(false)
      setConfirmAction(null)
    }
  }

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault()
    if (recoverBusy || recoverPassword.length < 6) return
    setRecoverBusy(true)
    setActionFeedback(null)
    try {
      const res = await fetch('/api/admin/recover-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: recoverPassword }),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        setActionFeedback({ text: json.error || 'Could not set password.', ok: false })
      } else {
        setRecoverPassword('')
        setActionFeedback({ text: 'One-time password set for the owner account.', ok: true })
      }
      await fetchDashboard({ silent: true })
    } finally {
      setRecoverBusy(false)
    }
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0]!

  const sparklines = useMemo(() => {
    const s = data?.series ?? []
    return {
      signups: s.map((r) => r.signups),
      dau: s.map((r) => r.dau),
      chat: s.map((r) => r.aiChatTotal),
      cv: s.map((r) => r.cvUploadsTotal),
      goal: s.map((r) => r.goalMatchTotal),
    }
  }, [data])

  const renderMobileNav = () => (
    <nav className="flex-1 space-y-1 p-3">
      {NAV_ITEMS.map((item) => {
        const icon = item.icon
        const active = section === item.id
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              navigateSection(item.id)
              setMobileOpen(false)
            }}
            className={cn(
              'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors',
              active
                ? 'bg-brand-orange text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
            )}
          >
            <FacetedGlyph kind={icon} onAccent={active} className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        )
      })}
    </nav>
  )

  return (
    <div className="admin-liquid-glass min-h-screen overflow-x-clip text-slate-900 dark:text-slate-100">
      {/* Live Floating Toast when a new payment receipt arrives */}
      {toastCreditReq && (
        <div
          role="status"
          className="fixed bottom-4 left-4 right-4 z-50 rounded-2xl border border-brand-orange/40 bg-white p-4 shadow-2xl sm:bottom-5 sm:left-auto sm:right-5 sm:w-80 dark:bg-[#13161E]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-brand-orange">
                {toastCreditReq.kind === 'bundle'
                  ? 'New $5 Pack Payment Receipt'
                  : 'New $5 Pack Payment Receipt'}
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-900 dark:text-white">
                @{toastCreditReq.username || toastCreditReq.displayName || 'user'}{' '}
                {toastCreditReq.promoCode
                  ? `requested Promo ${toastCreditReq.promoCode} (+5 ATS CVs + 1 Portfolio · $5)`
                  : 'requested 5 ATS CVs + 1 Portfolio ($5)'}
              </p>
              {toastCreditReq.note && (
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {toastCreditReq.note}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToastCreditReq(null)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {toastCreditReq.hasReceipt && (
              <button
                type="button"
                onClick={() => {
                  setPreviewReceiptReq(toastCreditReq)
                  setToastCreditReq(null)
                }}
                className="rounded-lg border border-brand-orange/40 px-2.5 py-1 text-[11px] font-medium text-brand-orange hover:bg-brand-orange/10"
              >
                View Receipt
              </button>
            )}
            <button
              type="button"
              disabled={resolvingCreditId === toastCreditReq.id}
              onClick={() => void handleCreditRequestAction(toastCreditReq, 'approve')}
              className="btn-primary px-2.5 py-1 text-[11px]"
            >
              Approve ($5)
            </button>
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {previewReceiptReq && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setPreviewReceiptReq(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#13161E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                  Payment Receipt · @{previewReceiptReq.username || previewReceiptReq.displayName || 'user'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {previewReceiptReq.receiptName || 'Payment receipt'}
                  {previewReceiptReq.note ? ` · ${previewReceiptReq.note}` : ''}
                  {' · '}
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">Cloudinary</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptReq(null)}
                aria-label="Close receipt preview"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex max-h-[60vh] items-center justify-center overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-white/10 dark:bg-[#0B0D12]">
              {previewReceiptReq.receiptMime === 'application/pdf' ? (
                <iframe
                  title="Payment receipt PDF"
                  src={`/api/admin/cv-credit-requests/receipt?id=${encodeURIComponent(previewReceiptReq.id)}`}
                  className="h-[52vh] w-full rounded-lg"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/admin/cv-credit-requests/receipt?id=${encodeURIComponent(previewReceiptReq.id)}`}
                  alt="Payment receipt"
                  className="max-h-[55vh] rounded-lg object-contain"
                />
              )}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2">
              <a
                href={`/api/admin/cv-credit-requests/receipt?id=${encodeURIComponent(previewReceiptReq.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-brand-orange hover:underline"
              >
                Open in new tab
              </a>
              <button
                type="button"
                onClick={() => setPreviewReceiptReq(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation dialog */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <h3 className="font-heading text-base font-semibold">
              {confirmAction === 'chat-lock'
                ? data?.controls.chatLocked
                  ? 'Unlock AI Chat?'
                  : 'Lock AI Chat for all visitors?'
                : 'Send Push Broadcast?'}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {confirmAction === 'chat-lock'
                ? data?.controls.chatLocked
                  ? 'Visitors will be able to send AI Chat and CV requests again.'
                  : 'All visitor AI Chat and CV upload requests will be blocked with HTTP 423 until unlocked.'
                : `This will send a push notification about the newest tools to ${formatNumber(data?.content.pushSubscribers ?? 0)} active subscribers.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={actionBusy}
                className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={runConfirmedAction}
                disabled={actionBusy}
                className="btn-primary px-4 py-2 text-xs"
              >
                {actionBusy ? 'Applying…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Right-Side User Detail Drawer */}
      {renderedUser && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 overflow-hidden">
          <div
            aria-hidden="true"
            onClick={() => setInspectedUser(null)}
            className={cn(
              'fixed inset-0 bg-black/30 transition-opacity duration-200 ease-out',
              userDrawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
            )}
          />
          <aside
            className={cn(
              'fixed right-4 top-4 z-10 flex max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-[380px] flex-col justify-between overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xl transition-[transform,opacity] duration-200 ease-out dark:border-white/10 dark:bg-[#13161E]',
              userDrawerOpen ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
            )}
            aria-label="User details"
          >
            <div>
              <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <Avatar
                    name={renderedUser.displayName || renderedUser.username}
                    src={inspectedProfile?.avatarUrl || renderedUser.avatarUrl}
                    size={48}
                    className="rounded-full"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                        {renderedUser.displayName || renderedUser.username}
                      </h3>
                      {renderedUser.emailVerified && (
                        <span title="Verified email" aria-label="Verified email" className="inline-flex shrink-0">
                          <FacetedGlyph kind="check-circle" className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                    <p className="font-sans text-xs text-slate-500 dark:text-slate-400">
                      @{renderedUser.username} ·{' '}
                      <span className="font-mono font-semibold text-brand-orange">
                        {renderedUser.userId || `AIH-${renderedUser.username.slice(0, 6).toUpperCase()}`}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedUser(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
                  aria-label="Close user details"
                >
                  <FacetedGlyph kind="close" className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Account Status
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                      renderedUser.disabled
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : renderedUser.cvUsedThisMonth >= renderedUser.cvMonthlyLimit
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    )}
                  >
                    {renderedUser.disabled
                      ? 'Suspended'
                      : renderedUser.cvUsedThisMonth >= renderedUser.cvMonthlyLimit
                      ? 'Quota Reached'
                      : 'Active'}
                  </span>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Email Verification
                    </span>
                    {renderedUser.email ? (
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          renderedUser.emailVerified
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        )}
                      >
                        {renderedUser.emailVerified ? 'Verified' : 'Unverified'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-400">
                        No email
                      </span>
                    )}
                  </div>
                  {renderedUser.email && (
                    <p className="mt-1 truncate text-xs font-medium text-slate-800 dark:text-slate-200" title={renderedUser.email}>
                      {renderedUser.email}
                    </p>
                  )}
                  {renderedUser.email && !renderedUser.emailVerified && !renderedUser.disabled && (
                    <button
                      type="button"
                      disabled={sendingVerifyUser === renderedUser.username}
                      onClick={() => void handleSendVerifyEmail(renderedUser)}
                      className={cn(
                        'mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50',
                        sentVerifyUsers[renderedUser.username]
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                          : 'border-brand-orange/35 bg-brand-orange/10 text-brand-orange hover:border-brand-orange/60 hover:bg-brand-orange/20'
                      )}
                    >
                      <FacetedGlyph kind="mail" className="h-3.5 w-3.5" />
                      {sendingVerifyUser === renderedUser.username
                        ? 'Sending verification email…'
                        : sentVerifyUsers[renderedUser.username]
                        ? 'Verification Sent ✓ (Resend)'
                        : 'Send Verification Email'}
                    </button>
                  )}
                </div>

                {/* User's Rich Profile Information (Bio, Headline, Workplace, Education, Location, Links) */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Profile Information
                  </div>
                  {inspectedProfileLoading ? (
                    <p className="mt-2 text-[11px] text-slate-400">Loading profile details…</p>
                  ) : inspectedProfile &&
                    (inspectedProfile.headline ||
                      inspectedProfile.bio ||
                      inspectedProfile.workplace ||
                      inspectedProfile.education ||
                      inspectedProfile.location ||
                      inspectedProfile.website ||
                      inspectedProfile.portfolio ||
                      inspectedProfile.github ||
                      inspectedProfile.linkedin ||
                      inspectedProfile.twitter) ? (
                    <div className="mt-2 space-y-1.5 text-[11.5px] text-slate-700 dark:text-slate-300">
                      {inspectedProfile.headline && (
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {inspectedProfile.headline}
                        </p>
                      )}
                      {inspectedProfile.bio && (
                        <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                          {inspectedProfile.bio}
                        </p>
                      )}
                      <div className="space-y-1 pt-1 text-[11px]">
                        {inspectedProfile.workplace && (
                          <p>
                            <span className="text-slate-400">Works at:</span>{' '}
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {inspectedProfile.workplace}
                            </strong>
                          </p>
                        )}
                        {inspectedProfile.education && (
                          <p>
                            <span className="text-slate-400">Studied at:</span>{' '}
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {inspectedProfile.education}
                            </strong>
                          </p>
                        )}
                        {inspectedProfile.location && (
                          <p>
                            <span className="text-slate-400">Lives in:</span>{' '}
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {inspectedProfile.location}
                            </strong>
                          </p>
                        )}
                      </div>
                      {(inspectedProfile.website ||
                        inspectedProfile.portfolio ||
                        inspectedProfile.github ||
                        inspectedProfile.linkedin ||
                        inspectedProfile.twitter) && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5">
                          {[
                            inspectedProfile.website ? { label: 'Website', url: inspectedProfile.website } : null,
                            inspectedProfile.portfolio ? { label: 'Portfolio', url: inspectedProfile.portfolio } : null,
                            inspectedProfile.github ? { label: 'GitHub', url: inspectedProfile.github } : null,
                            inspectedProfile.linkedin ? { label: 'LinkedIn', url: inspectedProfile.linkedin } : null,
                            inspectedProfile.twitter ? { label: 'X / Twitter', url: inspectedProfile.twitter } : null,
                          ]
                            .filter((x): x is { label: string; url: string } => Boolean(x))
                            .map((lk) => (
                              <a
                                key={lk.url}
                                href={lk.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10.5px] font-medium text-slate-700 hover:border-brand-orange/45 hover:text-brand-orange dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              >
                                {lk.label} ↗
                              </a>
                            ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      No extra bio, intro details, or links added yet.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Monthly CV Analysis Quota
                    </span>
                    <span className="font-sans font-semibold text-slate-900 dark:text-white">
                      {formatNumber(renderedUser.cvUsedThisMonth)} /{' '}
                      {formatNumber(renderedUser.cvMonthlyLimit)}
                    </span>
                  </div>
                  <div className="liquid-glass-track mt-2.5 h-2.5 w-full overflow-hidden rounded-full p-[1px]">
                    <div
                      className={cn(
                        'liquid-glass-bar h-full rounded-full transition-all duration-300',
                        renderedUser.cvUsedThisMonth >= renderedUser.cvMonthlyLimit
                          ? 'bg-amber-500'
                          : 'bg-brand-orange'
                      )}
                      style={{
                        width: `${Math.min(
                          100,
                          renderedUser.cvMonthlyLimit > 0
                            ? Math.round(
                                (renderedUser.cvUsedThisMonth / renderedUser.cvMonthlyLimit) * 100
                              )
                            : 0
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    {renderedUser.cvMonthlyLimit > 0
                      ? `${Math.max(
                          0,
                          renderedUser.cvMonthlyLimit - renderedUser.cvUsedThisMonth
                        )} analyses remaining this month`
                      : 'No monthly CV quota configured'}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-xs dark:border-white/10">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Portfolio Credits / Cloudinary
                    </span>
                    <span className="font-sans font-semibold text-emerald-700 dark:text-emerald-300">
                      {formatNumber(renderedUser.portfolioCredits ?? 0)} credits · {formatNumber(renderedUser.portfoliosCount ?? 0)} saved
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Registered At
                  </div>
                  <div className="mt-1 font-sans text-xs text-slate-900 dark:text-white">
                    {renderedUser.createdAt
                      ? new Date(renderedUser.createdAt).toLocaleString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Unknown'}
                  </div>
                </div>

                <div className="rounded-xl border border-brand-orange/25 bg-brand-orange/5 p-4 dark:border-brand-orange/30 dark:bg-brand-orange/10">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Paid Offer Pack ($5): 5 ATS CVs + 1 Portfolio
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    Grant +5 ATS CV credits and +1 Portfolio credit to @{renderedUser.username}.
                  </p>
                  <button
                    type="button"
                    disabled={creditBusy}
                    onClick={async () => {
                      const target = renderedUser
                      setCreditBusy(true)
                      setCreditFeedback(null)
                      try {
                        const [cvRes, pfRes] = await Promise.all([
                          fetch('/api/admin/cv-credits', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username: target.username, credits: 5 }),
                          }),
                          fetch('/api/admin/cv-credits', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username: target.username, kind: 'portfolio', credits: 1 }),
                          }),
                        ])
                        const cvJson = (await cvRes.json()) as { ok?: boolean; error?: string; totalBonus?: number }
                        const pfJson = (await pfRes.json()) as { ok?: boolean; error?: string; totalCredits?: number }
                        if (!cvRes.ok || !cvJson.ok || !pfRes.ok || !pfJson.ok) {
                          setCreditFeedback({
                            text: cvJson.error || pfJson.error || 'Failed to grant paid pack credits.',
                            ok: false,
                          })
                        } else {
                          setInspectedUser((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  cvMonthlyLimit: prev.cvMonthlyLimit + 5,
                                  portfolioCredits: (prev.portfolioCredits ?? 0) + 1,
                                }
                              : prev
                          )
                          setUsersData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  users: prev.users.map((u) =>
                                    u.username === target.username
                                      ? {
                                          ...u,
                                          cvMonthlyLimit: u.cvMonthlyLimit + 5,
                                          portfolioCredits: (u.portfolioCredits ?? 0) + 1,
                                        }
                                      : u
                                  ),
                                }
                              : prev
                          )
                          setCreditFeedback({
                            text: `Granted $5 Pack (+5 ATS CVs & +1 Portfolio) to @${target.username}.`,
                            ok: true,
                          })
                        }
                      } catch {
                        setCreditFeedback({ text: 'Network error granting credits.', ok: false })
                      } finally {
                        setCreditBusy(false)
                      }
                    }}
                    className="btn-primary mt-3 w-full py-2 text-xs"
                  >
                    {creditBusy ? 'Granting…' : 'Grant 5 ATS CVs + 1 Portfolio ($5)'}
                  </button>
                  {creditFeedback && (
                    <p
                      className={cn(
                        'mt-2 text-[11px] font-medium',
                        creditFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {creditFeedback.text}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Edit / Update Account
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (!inspectedUser) return
                      setUserActionBusy(true)
                      setUserActionFeedback(null)
                      try {
                        const res = await fetch('/api/admin/users', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            username: inspectedUser.username,
                            displayName: editUserDisplayName,
                            email: editUserEmail,
                          }),
                        })
                        const json = (await res.json()) as {
                          ok?: boolean
                          displayName?: string
                          email?: string
                          error?: string
                        }
                        if (!res.ok || !json.ok) {
                          setUserActionFeedback({ text: json.error || 'Failed to update user.', ok: false })
                        } else {
                          const nextName = json.displayName ?? editUserDisplayName.trim()
                          const nextEmail = json.email ?? (editUserEmail.trim() || undefined)
                          setInspectedUser((prev) =>
                            prev ? { ...prev, displayName: nextName, email: nextEmail } : prev
                          )
                          setUsersData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  users: prev.users.map((u) =>
                                    u.username === inspectedUser.username
                                      ? { ...u, displayName: nextName, email: nextEmail }
                                      : u
                                  ),
                                }
                              : prev
                          )
                          setUserActionFeedback({ text: 'Account updated.', ok: true })
                        }
                      } catch {
                        setUserActionFeedback({ text: 'Network error updating user.', ok: false })
                      } finally {
                        setUserActionBusy(false)
                      }
                    }}
                    className="mt-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={editUserDisplayName}
                        onChange={(e) => setEditUserDisplayName(e.target.value)}
                        placeholder="Display name"
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-[#0B0D12]"
                        required
                      />
                      <button
                        type="submit"
                        disabled={userActionBusy || !editUserDisplayName.trim()}
                        className="btn-primary shrink-0 px-3 py-1.5 text-xs"
                      >
                        {userActionBusy ? 'Saving…' : 'Update'}
                      </button>
                    </div>
                    <input
                      type="email"
                      maxLength={120}
                      value={editUserEmail}
                      onChange={(e) => setEditUserEmail(e.target.value)}
                      placeholder="User email (e.g. user@example.com)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-[#0B0D12]"
                    />
                  </form>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {renderedUser.disabled ? 'Account login is currently blocked.' : 'Account can sign in normally.'}
                    </span>
                    <button
                      type="button"
                      disabled={userActionBusy}
                      onClick={async () => {
                        const target = renderedUser
                        const nextDisabled = !target.disabled
                        setUserActionBusy(true)
                        setUserActionFeedback(null)
                        try {
                          const res = await fetch('/api/admin/users', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ username: target.username, disabled: nextDisabled }),
                          })
                          const json = (await res.json()) as { ok?: boolean; disabled?: boolean; error?: string }
                          if (!res.ok || !json.ok) {
                            setUserActionFeedback({ text: json.error || 'Failed to update status.', ok: false })
                          } else {
                            const finalDisabled = Boolean(json.disabled)
                            setInspectedUser((prev) => (prev ? { ...prev, disabled: finalDisabled } : prev))
                            setUsersData((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    users: prev.users.map((u) =>
                                      u.username === target.username ? { ...u, disabled: finalDisabled } : u
                                    ),
                                  }
                                : prev
                            )
                            setUserActionFeedback({
                              text: finalDisabled ? 'Account suspended.' : 'Account reactivated.',
                              ok: true,
                            })
                          }
                        } catch {
                          setUserActionFeedback({ text: 'Network error updating status.', ok: false })
                        } finally {
                          setUserActionBusy(false)
                        }
                      }}
                      className={cn(
                        'shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50',
                        renderedUser.disabled
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400'
                      )}
                    >
                      {renderedUser.disabled ? 'Reactivate' : 'Suspend'}
                    </button>
                  </div>
                  {userActionFeedback && (
                    <p
                      className={cn(
                        'mt-2 text-[11px] font-medium',
                        userActionFeedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {userActionFeedback.text}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 border-t border-slate-200/80 pt-4 dark:border-white/10">
              {(() => {
                const targetEmail = (
                  editUserEmail.trim() ||
                  renderedUser.email ||
                  (renderedUser.username.includes('@') ? renderedUser.username : '')
                ).trim()
                if (!targetEmail) {
                  return (
                    <button
                      type="button"
                      disabled
                      className="flex w-full cursor-not-allowed items-center justify-center rounded-xl bg-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400"
                    >
                      No email on file, add one above to send email
                    </button>
                  )
                }
                return (
                  <a
                    href={`mailto:${targetEmail}?subject=${encodeURIComponent(`AIhubtools, Hello ${renderedUser.displayName || renderedUser.username}`)}&body=${encodeURIComponent(`Hi ${renderedUser.displayName || renderedUser.username},\n\n`)}`}
                    className="flex w-full items-center justify-center rounded-xl bg-brand-orange px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-orange/90"
                  >
                    Send Email to {targetEmail}
                  </a>
                )
              })()}
            </div>
          </aside>
        </div>
      )}

      {/* Top Floating Header Bar */}
      <header className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-700 shadow-sm lg:hidden dark:border-white/10 dark:bg-[#13161E] dark:text-slate-200"
            aria-label="Open navigation"
          >
            <FacetedGlyph kind="menu" className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center overflow-hidden sm:h-14 sm:w-14">
              <Image
                src="/logo.png"
                alt="AIhubtools"
                width={56}
                height={56}
                className="h-full w-full object-contain"
                priority
              />
            </span>
          </div>
        </div>

        {/* Center Top-Level Pill Navigation (lg+ to avoid crowding with lg:hidden hamburger on md tablets) */}
        <nav
          aria-label="Admin workspace sections"
          className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:inline-flex dark:border-white/10 dark:bg-[#13161E]"
        >
          {TOP_GROUPS.map((g) => {
            const isActiveGroup = activeNav.group === g.label
            return (
              <button
                key={g.label}
                type="button"
                onClick={() => navigateSection(g.defaultSection)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition-all',
                  isActiveGroup
                    ? 'bg-brand-orange text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                )}
              >
                {g.label}
              </button>
            )
          })}
        </nav>

        {/* Right Floating Utility Pill */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <button
              type="button"
              onClick={() => {
                void fetchDashboard({ silent: true, force: true })
                if (section === 'google-analytics') void fetchGsc({ forceRefresh: true })
              }}
              disabled={refreshing || gscLoading}
              title="Refresh metrics"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <FacetedGlyph kind="refresh" className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={() => navigateSection('users')}
              title="Search users"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <FacetedGlyph kind="search" className="h-4 w-4" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((v) => !v)}
                aria-expanded={notificationsOpen}
                title="CV credit & payment receipt notifications"
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <FacetedGlyph kind="shield-alert" className="h-4 w-4" />
                {creditRequests.some((r) => r.status === 'pending') && (
                  <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-orange px-1 text-[10px] font-bold text-white">
                    {creditRequests.filter((r) => r.status === 'pending').length}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <div className="fixed inset-x-3 top-[4.5rem] z-50 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96 dark:border-white/10 dark:bg-[#13161E]">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="font-heading text-xs font-semibold text-slate-900 dark:text-white">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
                    >
                      <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {creditRequests.filter((r) => r.status === 'pending').length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No pending CV credit notifications.
                    </p>
                  ) : (
                    <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
                      {creditActionError && (
                        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                          {creditActionError}
                        </div>
                      )}
                      {creditRequests
                        .filter((r) => r.status === 'pending')
                        .map((reqItem) => (
                          <div
                            key={reqItem.id}
                            className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs dark:border-white/10 dark:bg-white/5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  @{reqItem.username || reqItem.displayName || 'user'}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {reqItem.promoCode
                                    ? `Promo ${reqItem.promoCode}: 5 ATS CVs + 1 Portfolio ($5)`
                                    : '5 ATS CVs + 1 Portfolio ($5)'}{' '}
                                  · {reqItem.createdAt.slice(0, 16).replace('T', ' ')} UTC
                                </p>
                                {reqItem.note && (
                                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                    Note: {reqItem.note}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {reqItem.hasReceipt && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNotificationsOpen(false)
                                    setPreviewReceiptReq({
                                      id: reqItem.id,
                                      username: reqItem.username,
                                      displayName: reqItem.displayName,
                                      note: reqItem.note,
                                      receiptMime: reqItem.receiptMime,
                                      receiptName: reqItem.receiptName,
                                    })
                                  }}
                                  className="rounded-lg border border-brand-orange/40 bg-white px-2 py-1 text-[11px] font-medium text-brand-orange hover:bg-brand-orange/10 dark:bg-[#13161E]"
                                >
                                  View Receipt
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={resolvingCreditId === reqItem.id}
                                onClick={() => void handleCreditRequestAction(reqItem, 'approve')}
                                className="btn-primary px-2.5 py-1 text-[11px]"
                              >
                                {resolvingCreditId === reqItem.id
                                  ? 'Granting…'
                                  : 'Approve ($5)'}
                              </button>
                              <button
                                type="button"
                                disabled={resolvingCreditId === reqItem.id}
                                onClick={() => void handleCreditRequestAction(reqItem, 'dismiss')}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="inline-flex h-10 items-center gap-2 rounded-full border border-slate-200/80 bg-white pl-1.5 pr-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <FruitAvatar name={profileName} size={28} className="rounded-full" />
            <span className="hidden text-xs font-semibold text-slate-700 sm:inline dark:text-slate-200">
              {profileName}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-slate-200 bg-white dark:border-white/10 dark:bg-[#13161E]">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-white/10">
              <Image src="/logo.png" alt="AIhubtools admin" width={40} height={40} className="h-10 w-10 object-contain" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <FacetedGlyph kind="close" className="h-4 w-4" />
              </button>
            </div>
            {renderMobileNav()}
            <div className="flex items-center justify-between border-t border-slate-200 p-3 dark:border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="flex flex-1 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
              >
                <FacetedGlyph kind="logout" className="h-4 w-4" />
                Log out
              </button>
              <button
                type="button"
                onClick={() => applyTheme(!isDark)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300"
                aria-label="Toggle theme"
              >
                {isDark ? <FacetedGlyph kind="sun" className="h-4 w-4" /> : <FacetedGlyph kind="moon" className="h-4 w-4" />}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Layout: Left Floating Icon Rail + Content Workspace */}
      <div className="mx-auto flex w-full max-w-[1440px] gap-5 px-4 py-5 sm:px-6">
        {/* Left Floating Vertical Icon Rail (Nexora-style) */}
        <aside
          aria-label="Admin section rail"
          className="sticky top-5 z-40 hidden h-[calc(100vh-7rem)] w-[62px] shrink-0 flex-col items-center justify-between rounded-[28px] border border-slate-200/80 bg-white py-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:flex dark:border-white/10 dark:bg-[#13161E]"
        >
          {/* Theme Toggle Pill */}
          <div className="flex flex-col items-center gap-1 rounded-full bg-slate-100 p-1 dark:bg-white/5">
            <button
              type="button"
              onClick={() => applyTheme(false)}
              title="Light mode"
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
                !isDark
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              <FacetedGlyph kind="sun" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyTheme(true)}
              title="Dark mode"
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
                isDark
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-700'
              )}
            >
              <FacetedGlyph kind="moon" className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Section Icons */}
          <nav className="flex flex-col items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const icon = item.icon
              const active = section === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSection(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={cn(
                    'group relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-all',
                    active
                      ? 'bg-brand-orange text-white shadow-md shadow-brand-orange/25'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white'
                  )}
                >
                  <FacetedGlyph kind={icon} onAccent={active} className="h-[18px] w-[18px]" />
                  <span className="pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg ring-1 ring-white/15 transition-opacity group-hover:opacity-100 dark:bg-slate-800">
                    {item.label}
                  </span>
                </button>
              )
            })}
          </nav>

          {/* Logout Icon */}
          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
          >
            <FacetedGlyph kind="logout" className="h-[18px] w-[18px]" />
          </button>
        </aside>

        {/* Main Content Workspace */}
        <main className="relative z-10 min-w-0 flex-1 space-y-5">
          {/* Identity & Environment Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <FacetedGlyph kind="shield-check" className="h-4 w-4 text-slate-400" />
              <span className="font-semibold text-slate-900 dark:text-white">{profileName}</span>
              <span className="rounded-full bg-brand-orange/12 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange">
                {profileRoleTitle}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="text-slate-500 dark:text-slate-400">Environment</span>
              <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Production (Upstash Redis)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-50 p-0.5 text-[11px] dark:border-white/10 dark:bg-white/5">
                {(['today', '7d', '30d', '90d', 'custom'] as DateRangePreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreset(p)}
                    className={cn(
                      'rounded-full px-2.5 py-1 font-medium transition-colors',
                      preset === p
                        ? 'bg-brand-orange text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    )}
                  >
                    {p === 'today' ? 'Today' : p === 'custom' ? 'Custom' : p.toUpperCase()}
                  </button>
                ))}
              </div>
              {preset === 'custom' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-white/10 dark:bg-[#0B0D12]"
                  />
                  <span className="text-slate-400">–</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-white/10 dark:bg-[#0B0D12]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Page Header Card — always sits at the top above section content */}
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6 dark:border-white/10 dark:bg-[#13161E]">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <span>{activeNav.group}</span>
                <FacetedGlyph kind="chevron-right" className="h-2.5 w-2.5 opacity-60" />
                <span className="font-medium text-slate-600 dark:text-slate-300">{activeNav.label}</span>
              </div>
              <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {activeNav.label}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">{activeNav.subtitle}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowHowItWorks((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-orange/10 px-3 py-1 text-xs font-medium text-brand-orange transition-colors hover:bg-brand-orange/15"
                >
                  <FacetedGlyph kind="info" className="h-3.5 w-3.5" />
                  How metrics work
                  <FacetedGlyph kind="chevron-down" className={cn('h-3 w-3 transition-transform', showHowItWorks && 'rotate-180')} />
                </button>
                {showHowItWorks && data && (
                  <p className="mt-2 max-w-2xl rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                    Range: <strong>{data.range.from}</strong> to <strong>{data.range.to}</strong> ({data.range.daysCount}d).{' '}
                    {data.range.trackingStartedAt
                      ? `Time-series tracking started on ${data.range.trackingStartedAt}; prior days are zero and never fabricated.`
                      : 'Time-series tracking starts on first recorded event; lifetime totals reflect existing Redis data.'}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data && (
                <>
                  <button
                    type="button"
                    onClick={exportSeriesCsv}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={exportDashboardJson}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    Export JSON
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  void fetchDashboard({ silent: true, force: true })
                  if (section === 'google-analytics') void fetchGsc({ forceRefresh: true })
                }}
                disabled={refreshing || gscLoading}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <FacetedGlyph kind="refresh" className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                {refreshing ? 'Refreshing…' : 'Refresh metrics'}
              </button>
            </div>
          </div>

          {/* Pending Payment Requests ($5: 5 ATS CVs + 1 Portfolio) */}
          {creditRequests.some((r) => r.status === 'pending') && (
            <div className="rounded-2xl border border-brand-orange/30 bg-brand-orange/5 p-4 dark:border-brand-orange/30 dark:bg-brand-orange/10">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FacetedGlyph kind="file" className="h-4 w-4 text-brand-orange" />
                  <h3 className="font-heading text-xs font-semibold text-slate-900 dark:text-white">
                    Payment Requests ($5: 5 ATS CVs + 1 Portfolio)
                  </h3>
                  <span className="rounded-full bg-brand-orange px-2 py-0.5 text-[10px] font-bold text-white">
                    {creditRequests.filter((r) => r.status === 'pending').length}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                {creditRequests
                  .filter((r) => r.status === 'pending')
                  .map((reqItem) => (
                    <div
                      key={reqItem.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#13161E]"
                    >
                      <div className="flex items-center gap-2.5">
                        <FruitAvatar name={reqItem.username || reqItem.displayName || 'guest'} size={28} />
                        <div>
                          <p className="font-medium text-slate-900 dark:text-white">
                            {reqItem.displayName || reqItem.username || 'User'}
                            {reqItem.username && (
                              <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                                @{reqItem.username}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {reqItem.promoCode
                              ? `Promo ${reqItem.promoCode} Paid Receipt (5 ATS CVs + 1 Portfolio · $5)`
                              : 'Requested 5 ATS CVs + 1 Portfolio ($5)'}{' '}
                            · {reqItem.createdAt.slice(0, 16).replace('T', ' ')} UTC
                            {reqItem.note ? ` · Note: ${reqItem.note}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {reqItem.hasReceipt && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewReceiptReq({
                                id: reqItem.id,
                                username: reqItem.username,
                                displayName: reqItem.displayName,
                                note: reqItem.note,
                                receiptMime: reqItem.receiptMime,
                                receiptName: reqItem.receiptName,
                              })
                            }
                            className="rounded-lg border border-brand-orange/40 bg-white px-2.5 py-1.5 text-[11px] font-medium text-brand-orange hover:bg-brand-orange/10 dark:bg-[#13161E]"
                          >
                            View Receipt
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={resolvingCreditId === reqItem.id}
                          onClick={() => void handleCreditRequestAction(reqItem, 'approve')}
                          className="btn-primary px-3 py-1.5 text-[11px]"
                        >
                          {resolvingCreditId === reqItem.id ? 'Granting…' : 'Approve ($5)'}
                        </button>
                        <button
                          type="button"
                          disabled={resolvingCreditId === reqItem.id}
                          onClick={async () => {
                            setResolvingCreditId(reqItem.id)
                            try {
                              const r = await fetch('/api/admin/cv-credit-requests', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ id: reqItem.id, action: 'dismiss' }),
                              })
                              if (r.ok) {
                                setCreditRequests((prev) =>
                                  prev.map((x) => (x.id === reqItem.id ? { ...x, status: 'dismissed' } : x))
                                )
                              }
                            } finally {
                              setResolvingCreditId(null)
                            }
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Top Status Notice Banner (when AI Chat is locked or Emergency Disable is active) */}
          {!dismissedBanner && data && (data.controls.chatLocked || data.aiUsage.emergencyDisabled) && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <FacetedGlyph kind="alert" className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {data.aiUsage.emergencyDisabled
                    ? 'AI Emergency Disable is active (AI_EMERGENCY_DISABLE=true). All AI routes are returning HTTP 503.'
                    : 'AI Chat is currently locked for all visitors (HTTP 423). Unlock it in Settings when ready.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedBanner(true)}
                aria-label="Dismiss notice"
                className="rounded-full p-1 hover:bg-amber-500/20"
              >
                <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {actionFeedback && (
            <div
              className={cn(
                'flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-medium',
                actionFeedback.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              )}
            >
              <span>{actionFeedback.text}</span>
              <button type="button" onClick={() => setActionFeedback(null)}>
                <FacetedGlyph kind="close" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {loading && !data ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#13161E]" />
              ))}
            </div>
          ) : data ? (
              <>
                {/* 1. OVERVIEW */}
                {section === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <KpiCard
                        label="Live Visitors (5m)"
                        value={formatNumber(data.overview.activeUsers.liveNow)}
                        sub="Real-time active tabs in last 5 min"
                        icon="activity"
                        tone="emerald"
                      />
                      <KpiCard
                        label="Total Unique Visitors"
                        value={formatNumber(data.overview.totalVisitors)}
                        sub={`Lifetime HLL · ${formatNumber(data.overview.totals.pageviews)} pageviews in window`}
                        icon="trending"
                        tone="orange"
                      />
                      <KpiCard
                        label="Total Registered Users"
                        value={formatNumber(data.overview.totalRegisteredUsers)}
                        sub={`${formatNumber(data.overview.totals.signups)} new in ${data.range.daysCount}d window`}
                        delta={pctDelta(data.overview.totals.signups, data.overview.previousTotals?.signups)}
                        icon="users"
                        sparkline={sparklines.signups}
                      />
                      <KpiCard
                        label="Active Users (DAU / WAU / MAU)"
                        value={`${formatNumber(data.overview.activeUsers.dau)} / ${formatNumber(data.overview.activeUsers.wau)} / ${formatNumber(data.overview.activeUsers.mau)}`}
                        sub="Privacy-safe HyperLogLog uniques"
                        icon="activity"
                        sparkline={sparklines.dau}
                        tone="emerald"
                      />
                      <KpiCard
                        label="Total AI Chat Requests"
                        value={formatNumber(data.overview.totals.chatTotal)}
                        sub={`${formatNumber(data.aiUsage.chatDailyUsed)} today (live)`}
                        delta={pctDelta(data.overview.totals.chatTotal, data.overview.previousTotals?.chatTotal)}
                        icon="message"
                        sparkline={sparklines.chat}
                      />
                      <KpiCard
                        label="Total CV Uploads"
                        value={formatNumber(data.overview.totals.cvOk)}
                        sub={`${formatNumber(data.overview.totals.cvBlocked429)} blocked · ${formatNumber(data.overview.totals.cvRefunded)} refunded`}
                        delta={pctDelta(data.overview.totals.cvOk, data.overview.previousTotals?.cvOk)}
                        icon="file"
                        sparkline={sparklines.cv}
                      />
                      <KpiCard
                        label="Total Goal Match Requests"
                        value={formatNumber(data.overview.totals.goalTotal)}
                        sub={`${formatNumber(data.aiUsage.goalDailyUsed)} today (live)`}
                        delta={pctDelta(data.overview.totals.goalTotal, data.overview.previousTotals?.goalTotal)}
                        icon="target"
                        sparkline={sparklines.goal}
                      />
                      <KpiCard
                        label="AI Request Success Rate"
                        value={
                          data.overview.totals.aiSuccessRate !== null
                            ? `${data.overview.totals.aiSuccessRate}%`
                            : '-'
                        }
                        sub={`${formatNumber(data.overview.totals.aiTotal)} total evaluated`}
                        icon="check-circle"
                        tone="emerald"
                      />
                      <KpiCard
                        label="API Error Rate"
                        value={
                          data.overview.totals.apiErrorRate !== null
                            ? `${data.overview.totals.apiErrorRate}%`
                            : '-'
                        }
                        sub={`${formatNumber(data.overview.totals.err503)} 503 · ${formatNumber(data.overview.totals.chatErr + data.overview.totals.goalErr)} 5xx`}
                        icon="alert"
                        tone="rose"
                      />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <LineTrendChart
                        title="User Registrations Growth"
                        subtitle="Total new signups in selected window"
                        data={data.series}
                        valueKey="signups"
                        valueLabel="Signups"
                      />
                      <BarTrendChart
                        title="AI Usage Over Time"
                        subtitle="AI Chat & Goal Match executions"
                        data={data.series}
                        series={[
                          { key: 'aiChatTotal', label: 'AI Chat', colorClass: 'bg-brand-orange', dotClass: 'bg-brand-orange' },
                          { key: 'goalMatchTotal', label: 'Goal Match', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                        ]}
                      />
                      <BarTrendChart
                        title="CV Uploads Over Time"
                        subtitle="Successful vs blocked 4th-upload attempts"
                        data={data.series}
                        series={[
                          { key: 'cv_ok', label: 'Processed', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                          { key: 'cv_blocked_429', label: 'Blocked (429)', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
                        ]}
                      />
                      <BarTrendChart
                        title="Successful vs Rejected AI Requests"
                        subtitle="Rate-limits (429), anti-bot (403), infra (503)"
                        data={data.series}
                        series={[
                          { key: 'chat_ok', label: 'Chat OK', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                          { key: 'rl_429', label: '429 Limit', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
                          { key: 'bot_403', label: '403 Bot', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                          { key: 'err_503', label: '503 Infra', colorClass: 'bg-slate-500', dotClass: 'bg-slate-500' },
                        ]}
                      />
                    </div>
                  </div>
                )}

                {/* 2. ANALYTICS */}
                {section === 'analytics' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                      <KpiCard label="Live Visitors (5m)" value={formatNumber(data.overview.activeUsers.liveNow)} sub="Active tabs right now" icon="activity" tone="emerald" />
                      <KpiCard label="Total Visitors" value={formatNumber(data.overview.totalVisitors)} sub="All-time unique visitors (HLL)" icon="users" tone="orange" />
                      <KpiCard label="Pageviews" value={formatNumber(data.overview.totals.pageviews)} sub="5-min throttled session pings" icon="trending" />
                      <KpiCard label="DAU / WAU" value={`${formatNumber(data.overview.activeUsers.dau)} / ${formatNumber(data.overview.activeUsers.wau)}`} sub="Today & 7-day uniques" icon="activity" />
                      <KpiCard label="MAU (30 Days)" value={formatNumber(data.overview.activeUsers.mau)} sub="30-day unique visitors (HLL)" icon="activity" />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <BarTrendChart
                        title="Pageviews & Active Actors"
                        subtitle="Daily public pageviews vs HyperLogLog active actors"
                        data={data.series}
                        series={[
                          { key: 'pageviews', label: 'Pageviews', colorClass: 'bg-brand-orange', dotClass: 'bg-brand-orange' },
                          { key: 'dau', label: 'DAU', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                        ]}
                      />
                      <HorizontalBreakdown
                        title="Top Visited Pages (Last 14 Days)"
                        subtitle={data.topPages.length > 0 ? 'Aggregated from privacy-safe Redis path counters' : 'Pageviews will appear here as visitors browse public pages'}
                        variant="donut"
                        items={
                          data.topPages.length > 0
                            ? data.topPages.map((p, idx) => ({
                                label: p.path,
                                value: p.views,
                                colorClass: [
                                  'bg-brand-orange',
                                  'bg-slate-900',
                                  'bg-amber-400',
                                  'bg-emerald-500',
                                  'bg-indigo-500',
                                  'bg-slate-400',
                                ][idx % 6],
                              }))
                            : [{ label: 'No pageviews recorded yet', value: 0, colorClass: 'bg-slate-300' }]
                        }
                      />
                    </div>
                    {(() => {
                      const prevByDate = new Map(
                        data.series.map((r, i) => [r.date, i > 0 ? data.series[i - 1] : undefined])
                      )
                      const anomalyCount = data.series.filter(
                        (r) => r.rl_429 + r.bot_403 + r.err_503 > 0
                      ).length
                      const filteredSeries = [...data.series]
                        .reverse()
                        .filter((r) =>
                          analyticsFilter === 'anomalies'
                            ? r.rl_429 + r.bot_403 + r.err_503 > 0
                            : true
                        )
                      const pageRows = filteredSeries.slice(
                        (analyticsPage - 1) * 10,
                        analyticsPage * 10
                      )
                      const totals = filteredSeries.reduce(
                        (acc, r) => ({
                          pageviews: acc.pageviews + r.pageviews,
                          dau: acc.dau + r.dau,
                          signups: acc.signups + r.signups,
                          aiChat: acc.aiChat + r.aiChatTotal,
                          goalMatch: acc.goalMatch + r.goalMatchTotal,
                          cv: acc.cv + r.cv_ok,
                          portfolios: acc.portfolios + (r.portfolio_ok ?? 0),
                          rl429: acc.rl429 + r.rl_429,
                          bot403: acc.bot403 + r.bot_403,
                          err503: acc.err503 + r.err_503,
                        }),
                        { pageviews: 0, dau: 0, signups: 0, aiChat: 0, goalMatch: 0, cv: 0, portfolios: 0, rl429: 0, bot403: 0, err503: 0 }
                      )
                      const dayCount = Math.max(filteredSeries.length, 1)
                      const renderDelta = (curr: number, prev?: number) => {
                        if (prev === undefined || prev <= 0) return null
                        const pct = Math.round(((curr - prev) / prev) * 100)
                        if (pct === 0) return null
                        return (
                          <span
                            className={cn(
                              'ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                              pct > 0
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {pct > 0 ? `↑ ${pct}%` : `↓ ${Math.abs(pct)}%`}
                          </span>
                        )
                      }

                      return (
                        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-white/10">
                            <div>
                              <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                                Daily Activity Breakdown
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                UTC daily counters for pageviews, active actors, signups, AI endpoints, and rejections.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAnalyticsFilter('all')
                                    setAnalyticsPage(1)
                                  }}
                                  className={cn(
                                    'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors',
                                    analyticsFilter === 'all'
                                      ? 'bg-brand-orange text-white shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                  )}
                                >
                                  All days ({data.series.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAnalyticsFilter('anomalies')
                                    setAnalyticsPage(1)
                                  }}
                                  className={cn(
                                    'rounded-full px-3 py-1 text-[11px] font-semibold transition-colors',
                                    analyticsFilter === 'anomalies'
                                      ? 'bg-rose-500 text-white shadow-sm'
                                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                  )}
                                >
                                  Anomalies ({anomalyCount})
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={exportSeriesCsv}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                              >
                                Export CSV
                              </button>
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:border-white/10">
                                <tr>
                                  <th className="px-6 py-3.5">Date (UTC)</th>
                                  <th className="px-4 py-3.5">Pageviews</th>
                                  <th className="px-4 py-3.5">DAU</th>
                                  <th className="px-4 py-3.5">Signups</th>
                                  <th className="px-4 py-3.5">Conv / AI·DAU</th>
                                  <th className="px-4 py-3.5">AI Chat</th>
                                  <th className="px-4 py-3.5">Goal Match</th>
                                  <th className="px-4 py-3.5">CV Uploads</th>
                                  <th className="px-4 py-3.5">Portfolios</th>
                                  <th className="px-6 py-3.5">429 / 403 / 503</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                {filteredSeries.length > 0 && (
                                  <tr className="bg-slate-50/90 text-[11px] font-semibold text-slate-700 dark:bg-white/[0.04] dark:text-slate-200">
                                    <td className="px-6 py-3">
                                      Total <span className="font-normal text-slate-400">({filteredSeries.length}d avg)</span>
                                    </td>
                                    <td className="px-4 py-3 tabular-nums">
                                      {formatNumber(totals.pageviews)}{' '}
                                      <span className="font-normal text-slate-400">/ {formatNumber(Math.round(totals.pageviews / dayCount))}</span>
                                    </td>
                                    <td className="px-4 py-3 tabular-nums">
                                      {formatNumber(totals.dau)}{' '}
                                      <span className="font-normal text-slate-400">/ {formatNumber(Math.round(totals.dau / dayCount))}</span>
                                    </td>
                                    <td className="px-4 py-3 tabular-nums">
                                      {formatNumber(totals.signups)}{' '}
                                      <span className="font-normal text-slate-400">/ {formatNumber(Math.round(totals.signups / dayCount))}</span>
                                    </td>
                                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                                      {totals.dau > 0 ? `${((totals.signups / totals.dau) * 100).toFixed(1)}%` : '-'}
                                      {' · '}
                                      {totals.dau > 0 ? `${((totals.aiChat + totals.goalMatch) / totals.dau).toFixed(1)}x` : '-'}
                                    </td>
                                    <td className="px-4 py-3 tabular-nums">{formatNumber(totals.aiChat)}</td>
                                    <td className="px-4 py-3 tabular-nums">{formatNumber(totals.goalMatch)}</td>
                                    <td className="px-4 py-3 tabular-nums">{formatNumber(totals.cv)}</td>
                                    <td className="px-4 py-3 tabular-nums text-emerald-700 dark:text-emerald-400">{formatNumber(totals.portfolios)}</td>
                                    <td className="px-6 py-3 tabular-nums">
                                      <span className="text-slate-500 dark:text-slate-400">
                                        {totals.rl429} / {totals.bot403} / {totals.err503}
                                      </span>
                                    </td>
                                  </tr>
                                )}
                                {pageRows.length === 0 ? (
                                  <tr>
                                    <td colSpan={10} className="px-6 py-8 text-center text-xs text-slate-400">
                                      No anomaly days recorded in this window.
                                    </td>
                                  </tr>
                                ) : (
                                  pageRows.map((row) => {
                                    const prev = prevByDate.get(row.date)
                                    const convPct = row.dau > 0 ? ((row.signups / row.dau) * 100).toFixed(1) : null
                                    const aiPerActor = row.dau > 0 ? ((row.aiChatTotal + row.goalMatchTotal) / row.dau).toFixed(1) : null
                                    const hasRejection = row.rl_429 + row.bot_403 + row.err_503 > 0
                                    return (
                                      <tr key={row.date} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
                                        <td className="px-6 py-3.5 font-sans text-xs font-semibold text-slate-900 tabular-nums dark:text-white">
                                          {row.date}
                                        </td>
                                        <td className="px-4 py-3.5 tabular-nums font-medium text-slate-900 dark:text-white">
                                          {formatNumber(row.pageviews)}
                                          {renderDelta(row.pageviews, prev?.pageviews)}
                                        </td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">
                                          {formatNumber(row.dau)}
                                          {renderDelta(row.dau, prev?.dau)}
                                        </td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">
                                          {formatNumber(row.signups)}
                                          {renderDelta(row.signups, prev?.signups)}
                                        </td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-500 dark:text-slate-400">
                                          {convPct !== null ? `${convPct}%` : '-'} · {aiPerActor !== null ? `${aiPerActor}x` : '-'}
                                        </td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">{formatNumber(row.aiChatTotal)}</td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">{formatNumber(row.goalMatchTotal)}</td>
                                        <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">{formatNumber(row.cv_ok)}</td>
                                        <td className="px-4 py-3.5 tabular-nums font-medium text-emerald-700 dark:text-emerald-400">{formatNumber(row.portfolio_ok ?? 0)}</td>
                                        <td className="px-6 py-3.5 tabular-nums">
                                          {!hasRejection ? (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                                              0 / 0 / 0
                                            </span>
                                          ) : (
                                            <div className="inline-flex flex-wrap items-center gap-1">
                                              <span
                                                className={cn(
                                                  'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                  row.rl_429 > 0
                                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                    : 'bg-slate-100 text-slate-400 dark:bg-white/10'
                                                )}
                                              >
                                                429: {row.rl_429}
                                              </span>
                                              <span
                                                className={cn(
                                                  'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                  row.bot_403 > 0
                                                    ? 'bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-slate-200'
                                                    : 'bg-slate-100 text-slate-400 dark:bg-white/10'
                                                )}
                                              >
                                                403: {row.bot_403}
                                              </span>
                                              <span
                                                className={cn(
                                                  'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                  row.err_503 > 0
                                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                    : 'bg-slate-100 text-slate-400 dark:bg-white/10'
                                                )}
                                              >
                                                503: {row.err_503}
                                              </span>
                                            </div>
                                          )}
                                        </td>
                                      </tr>
                                    )
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                          <TablePagination
                            page={analyticsPage}
                            total={filteredSeries.length}
                            pageSize={10}
                            onPageChange={setAnalyticsPage}
                          />
                        </div>
                      )
                    })()}
                  </div>
                )}

                {/* 2b. GOOGLE ANALYTICS (Google Search Console) */}
                {section === 'google-analytics' && (
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-6 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
                            <FacetedGlyph kind="search" className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                                Google Search Console
                              </h3>
                              {gscData?.siteUrl && (
                                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                                  {gscData.siteUrl}
                                </span>
                              )}
                              {gscData?.configured && !gscData.error && (
                                <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  {gscData.cached ? 'Connected · Cached' : 'Connected · Live'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {gscData
                                ? `Organic search clicks, impressions, CTR, and rankings (${gscData.range.startDate} → ${gscData.range.endDate}) · Synced ${gscData.fetchedAt.slice(11, 19)} UTC${
                                    gscData.daily.length > 0
                                      ? ` · Latest day: ${gscData.daily[gscData.daily.length - 1]!.date}`
                                      : ''
                                  }`
                                : 'Loading organic search performance from Google Search Console…'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void fetchGsc({ forceRefresh: true })}
                          disabled={gscLoading}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                        >
                          {gscLoading ? 'Syncing…' : 'Sync GSC'}
                        </button>
                      </div>

                      {!gscData && gscLoading && (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#13161E] dark:text-slate-400">
                          Fetching Search Console statistics…
                        </div>
                      )}

                      {gscData && !gscData.configured && (
                        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-6 dark:border-amber-500/20 dark:bg-amber-500/10">
                          <h4 className="font-heading text-sm font-semibold text-amber-900 dark:text-amber-200">
                            Connect Google Search Console
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-amber-800/90 dark:text-amber-200/80">
                            To display your organic clicks, impressions, CTR, top queries, and top landing pages here, add a Google Cloud Service Account with Search Console read access:
                          </p>
                          <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs text-amber-900/90 dark:text-amber-100/85">
                            <li>
                              Enable <strong>Google Search Console API</strong> in Google Cloud Console and create a Service Account key (JSON).
                            </li>
                            <li>
                              In <strong>Google Search Console → Settings → Users and permissions</strong>, add that service account email as a <strong>Restricted</strong> (or Full) user on <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono">{gscData.siteUrl}</code>.
                            </li>
                            <li>
                              Add <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono">GSC_CLIENT_EMAIL</code>, <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono">GSC_PRIVATE_KEY</code> (or <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono">GSC_SERVICE_ACCOUNT_JSON</code>), and optionally <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono">GSC_SITE_URL</code> in Vercel Environment Variables and redeploy.
                            </li>
                          </ol>
                        </div>
                      )}

                      {gscData && gscData.configured && gscData.error && (
                        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 text-xs text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">
                          <p className="font-semibold">Google Search Console API Error</p>
                          <p className="mt-1">{gscData.error}</p>
                          {gscData.serviceAccountEmail && (
                            <p className="mt-2 text-[11px] opacity-80">
                              Verify that <code className="font-mono">{gscData.serviceAccountEmail}</code> has access to <code className="font-mono">{gscData.siteUrl}</code> in Search Console.
                            </p>
                          )}
                        </div>
                      )}

                      {gscData && gscData.configured && !gscData.error && (
                        <>
                          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            <KpiCard
                              label="Organic Clicks"
                              value={formatNumber(gscData.summary.clicks)}
                              sub={`Last ${gscData.range.days} days`}
                              icon="trending"
                              tone="orange"
                            />
                            <KpiCard
                              label="Impressions"
                              value={formatNumber(gscData.summary.impressions)}
                              sub="Google Search appearances"
                              icon="search"
                            />
                            <KpiCard
                              label="Average CTR"
                              value={`${(gscData.summary.ctr * 100).toFixed(2)}%`}
                              sub="Clicks / Impressions"
                              icon="activity"
                              tone="emerald"
                            />
                            <KpiCard
                              label="Average Position"
                              value={gscData.summary.position > 0 ? `#${gscData.summary.position.toFixed(1)}` : '-'}
                              sub="Weighted search rank"
                              icon="bar-chart"
                            />
                          </div>

                          <div className="grid gap-4 lg:grid-cols-2">
                            <BarTrendChart
                              title="Organic Search Performance"
                              subtitle="Daily clicks vs impressions from Google Search"
                              data={gscData.daily}
                              series={[
                                { key: 'clicks', label: 'Clicks', colorClass: 'bg-brand-orange', dotClass: 'bg-brand-orange' },
                                { key: 'impressions', label: 'Impressions', colorClass: 'bg-indigo-500', dotClass: 'bg-indigo-500' },
                              ]}
                            />
                            <HorizontalBreakdown
                              title="Search Clicks by Device"
                              subtitle="Desktop, mobile, and tablet organic clicks"
                              variant="donut"
                              items={
                                gscData.devices.length > 0
                                  ? gscData.devices.map((d, idx) => ({
                                      label: d.device.charAt(0) + d.device.slice(1).toLowerCase(),
                                      value: d.clicks,
                                      hint: `${formatNumber(d.impressions)} impr · ${(d.ctr * 100).toFixed(1)}% CTR`,
                                      colorClass: ['bg-brand-orange', 'bg-slate-900', 'bg-emerald-500', 'bg-amber-400'][idx % 4],
                                    }))
                                  : [{ label: 'No device clicks yet', value: 0, colorClass: 'bg-slate-300' }]
                              }
                            />
                          </div>

                          <div className="grid gap-4 lg:grid-cols-2">
                            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                              <div className="border-b border-slate-100 px-6 py-4 dark:border-white/10">
                                <h4 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                                  Top Search Queries
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Keywords driving organic traffic to your site
                                </p>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                                    <tr>
                                      <th className="px-5 py-2.5">Query</th>
                                      <th className="px-3 py-2.5 text-right">Clicks</th>
                                      <th className="px-3 py-2.5 text-right">Impr.</th>
                                      <th className="px-3 py-2.5 text-right">CTR</th>
                                      <th className="px-4 py-2.5 text-right">Pos.</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                    {gscData.topQueries.length === 0 ? (
                                      <tr>
                                        <td colSpan={5} className="px-5 py-6 text-center text-slate-400">
                                          No search queries recorded in this period.
                                        </td>
                                      </tr>
                                    ) : (
                                      gscData.topQueries
                                        .slice((gscQueriesPage - 1) * 10, gscQueriesPage * 10)
                                        .map((q) => (
                                        <tr key={q.query} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                                          <td className="max-w-[200px] truncate px-5 py-2.5 font-medium text-slate-800 dark:text-slate-200" title={q.query}>
                                            {q.query}
                                          </td>
                                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                                            {formatNumber(q.clicks)}
                                          </td>
                                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                            {formatNumber(q.impressions)}
                                          </td>
                                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                            {(q.ctr * 100).toFixed(1)}%
                                          </td>
                                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                                            {q.position.toFixed(1)}
                                          </td>
                                        </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>
                              </div>
                              <TablePagination
                                page={gscQueriesPage}
                                total={gscData.topQueries.length}
                                pageSize={10}
                                onPageChange={setGscQueriesPage}
                              />
                            </div>

                            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                              <div className="border-b border-slate-100 px-6 py-4 dark:border-white/10">
                                <h4 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                                  Top Organic Landing Pages
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Pages ranking highest in Google Search
                                </p>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                                    <tr>
                                      <th className="px-5 py-2.5">Page</th>
                                      <th className="px-3 py-2.5 text-right">Clicks</th>
                                      <th className="px-3 py-2.5 text-right">Impr.</th>
                                      <th className="px-3 py-2.5 text-right">CTR</th>
                                      <th className="px-4 py-2.5 text-right">Pos.</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                    {gscData.topPages.length === 0 ? (
                                      <tr>
                                        <td colSpan={5} className="px-5 py-6 text-center text-slate-400">
                                          No landing pages recorded in this period.
                                        </td>
                                      </tr>
                                    ) : (
                                      gscData.topPages
                                        .slice((gscPagesPage - 1) * 10, gscPagesPage * 10)
                                        .map((p) => (
                                        <tr key={p.url} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                                          <td className="max-w-[200px] truncate px-5 py-2.5 font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200" title={p.url}>
                                            {p.path}
                                          </td>
                                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                                            {formatNumber(p.clicks)}
                                          </td>
                                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                            {formatNumber(p.impressions)}
                                          </td>
                                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                            {(p.ctr * 100).toFixed(1)}%
                                          </td>
                                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                                            {p.position.toFixed(1)}
                                          </td>
                                        </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>
                              </div>
                              <TablePagination
                                page={gscPagesPage}
                                total={gscData.topPages.length}
                                pageSize={10}
                                onPageChange={setGscPagesPage}
                              />
                            </div>
                          </div>

                          <TopCountriesMap countries={gscData.countries} />
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. USERS */}
                {section === 'users' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <KpiCard label="Total Signups Counter" value={formatNumber(data.overview.totalRegisteredUsers)} sub="Redis signup counter" icon="users" tone="orange" />
                      <KpiCard label="Indexed Accounts" value={formatNumber(data.usersPreview.total)} sub="Accounts in Redis index" icon="database" />
                      <KpiCard label={`Accounts at ${data.cvQuotas.monthlyLimitPerUser}/${data.cvQuotas.monthlyLimitPerUser} CV Limit`} value={formatNumber(data.cvQuotas.accountsAtLimit)} sub="Current UTC month" icon="file" tone="rose" />
                    </div>

                    <HorizontalBreakdown
                      title="Monthly CV Quota Consumption Distribution"
                      subtitle="Safe aggregate across indexed accounts"
                      variant="segmented"
                      items={[
                        { label: '0 uploads used', value: data.cvQuotas.quotaDistribution.zero, colorClass: 'bg-slate-400' },
                        { label: '1–2 uploads used', value: data.cvQuotas.quotaDistribution.partial, colorClass: 'bg-brand-orange' },
                        { label: '3/3 limit reached', value: data.cvQuotas.quotaDistribution.maxed, colorClass: 'bg-rose-500' },
                      ]}
                    />

                    {/* Filter Pills matching Clients layout (Quota + Verified Email filters) */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          { id: 'all' as const, label: 'All', count: data.usersPreview.total },
                          { id: 'zero' as const, label: 'Available', count: data.cvQuotas.quotaDistribution.zero },
                          { id: 'partial' as const, label: 'Active', count: data.cvQuotas.quotaDistribution.partial },
                          { id: 'maxed' as const, label: 'Limit reached', count: data.cvQuotas.quotaDistribution.maxed },
                        ].map((tab) => {
                          const active = quotaFilter === tab.id
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setQuotaFilter(tab.id)
                                setUsersPage(1)
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                                active
                                  ? 'border-brand-orange bg-brand-orange/10 text-brand-orange'
                                  : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#13161E] dark:text-slate-300 dark:hover:bg-white/5'
                              )}
                            >
                              <span>{tab.label}</span>
                              <span className="text-[11px] opacity-75">({formatNumber(tab.count)})</span>
                            </button>
                          )
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const dist = usersData?.emailDistribution ?? data.usersPreview.emailDistribution
                          return [
                            { id: 'all' as const, label: 'All Emails', count: null as number | null },
                            { id: 'verified' as const, label: 'Verified Emails', count: dist?.verified ?? null },
                            { id: 'unverified' as const, label: 'Unverified', count: dist?.unverified ?? null },
                            { id: 'missing' as const, label: 'Missing Email', count: dist?.missing ?? null },
                          ].map((ef) => {
                            const active = emailFilter === ef.id
                            return (
                              <button
                                key={ef.id}
                                type="button"
                                onClick={() => {
                                  setEmailFilter(ef.id)
                                  setUsersPage(1)
                                }}
                                className={cn(
                                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                                  active
                                    ? ef.id === 'verified'
                                      ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                      : 'border-brand-orange bg-brand-orange/10 text-brand-orange'
                                    : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#13161E] dark:text-slate-300 dark:hover:bg-white/5'
                                )}
                              >
                                {ef.id === 'verified' && <FacetedGlyph kind="check-circle" className="h-3.5 w-3.5" />}
                                <span>{ef.label}</span>
                                {ef.count !== null && (
                                  <span className="text-[11px] opacity-75">({formatNumber(ef.count)})</span>
                                )}
                              </button>
                            )
                          })
                        })()}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                      {(() => {
                        const filteredUsers = (usersData?.users ?? [])
                          .filter((u) => {
                            if (quotaFilter === 'zero') return u.cvUsedThisMonth === 0
                            if (quotaFilter === 'partial') return u.cvUsedThisMonth > 0 && u.cvUsedThisMonth < u.cvMonthlyLimit
                            if (quotaFilter === 'maxed') return u.cvUsedThisMonth >= u.cvMonthlyLimit
                            return true
                          })
                          .sort((a, b) => {
                            const dir = userSort.dir === 'asc' ? 1 : -1
                            if (userSort.field === 'name') {
                              return a.displayName.localeCompare(b.displayName) * dir
                            }
                            if (userSort.field === 'quota') {
                              return (a.cvUsedThisMonth - b.cvUsedThisMonth) * dir
                            }
                            return a.createdAt.localeCompare(b.createdAt) * dir
                          })

                        const toggleSort = (field: 'name' | 'createdAt' | 'quota') => {
                          setUserSort((prev) =>
                            prev.field === field
                              ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                              : { field, dir: 'asc' }
                          )
                        }

                        const exportSelectedCsv = () => {
                          const rows = filteredUsers
                          const header = 'id,username,displayName,email,createdAt,cvUsedThisMonth,cvMonthlyLimit,portfoliosCreated,portfolioCredits\n'
                          const body = rows
                            .map((r) =>
                              [
                                r.userId || `AIH-${r.username.slice(0, 6).toUpperCase()}`,
                                r.username,
                                r.displayName,
                                r.email || '',
                                r.createdAt,
                                r.cvUsedThisMonth,
                                r.cvMonthlyLimit,
                                r.portfoliosCount ?? 0,
                                r.portfolioCredits ?? 0,
                              ]
                                .map(csvCell)
                                .join(',')
                            )
                            .join('\n')
                          const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
                          const url = URL.createObjectURL(blob)
                          const a = document.createElement('a')
                          a.href = url
                          a.download = 'aihubtools-users.csv'
                          a.click()
                          URL.revokeObjectURL(url)
                        }

                        return (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-white/10">
                              <div>
                                <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                                  Registered Accounts
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Safe metadata only. Hashes, salts, tokens, and IPs are never exposed.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="relative w-full sm:w-64">
                                  <FacetedGlyph kind="search" className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                  <input
                                    type="search"
                                    value={usersQuery}
                                    onChange={(e) => {
                                      setUsersQuery(e.target.value)
                                      setUsersPage(1)
                                    }}
                                    placeholder="Search ID, username, email or name…"
                                    className="w-full rounded-full border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3.5 text-xs outline-none transition-colors focus:border-brand-orange focus:bg-white dark:border-white/10 dark:bg-white/5 dark:focus:bg-[#0B0D12]"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={exportSelectedCsv}
                                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  Export CSV
                                </button>
                              </div>
                            </div>

                            {verifyUserNotice && (
                              <div
                                className={cn(
                                  'flex items-center justify-between gap-3 border-b px-6 py-2.5 text-xs font-medium',
                                  verifyUserNotice.ok
                                    ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                )}
                              >
                                <span className="flex items-center gap-2">
                                  <FacetedGlyph kind="mail" className="h-3.5 w-3.5 shrink-0" />
                                  {verifyUserNotice.text}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setVerifyUserNotice(null)}
                                  className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
                                  aria-label="Dismiss notice"
                                >
                                  ✕
                                </button>
                              </div>
                            )}

                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:border-white/10">
                                  <tr>
                                    <th className="px-6 py-3.5">ID</th>
                                    <th aria-sort={userSort.field === 'name' ? (userSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-3 py-3.5">
                                      <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200">
                                        ACCOUNT <FacetedGlyph kind={userSort.field === 'name' ? (userSort.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'sort'} className={cn('h-3 w-3', userSort.field !== 'name' && 'opacity-50')} />
                                      </button>
                                    </th>
                                    <th className="px-4 py-3.5">EMAIL</th>
                                    <th aria-sort={userSort.field === 'createdAt' ? (userSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-4 py-3.5">
                                      <button type="button" onClick={() => toggleSort('createdAt')} className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200">
                                        REGISTERED <FacetedGlyph kind={userSort.field === 'createdAt' ? (userSort.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'sort'} className={cn('h-3 w-3', userSort.field !== 'createdAt' && 'opacity-50')} />
                                      </button>
                                    </th>
                                    <th aria-sort={userSort.field === 'quota' ? (userSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-4 py-3.5">
                                      <button type="button" onClick={() => toggleSort('quota')} className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200">
                                        CV QUOTA <FacetedGlyph kind={userSort.field === 'quota' ? (userSort.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'sort'} className={cn('h-3 w-3', userSort.field !== 'quota' && 'opacity-50')} />
                                      </button>
                                    </th>
                                    <th className="px-4 py-3.5">PORTFOLIOS</th>
                                    <th className="px-4 py-3.5 text-right">STATUS</th>
                                    <th className="px-6 py-3.5 text-right">ACTION</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                  {usersLoading ? (
                                    <tr>
                                      <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                                        Loading accounts…
                                      </td>
                                    </tr>
                                  ) : filteredUsers.length === 0 ? (
                                    <tr>
                                      <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                                        No matching accounts found.
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredUsers.map((u) => {
                                      const maxed = u.cvUsedThisMonth >= u.cvMonthlyLimit
                                      const partial = u.cvUsedThisMonth > 0 && !maxed
                                      const aihId = u.userId || `AIH-${u.username.slice(0, 6).toUpperCase()}`
                                      const pendingCv = creditRequests.some(
                                        (r) =>
                                          r.status === 'pending' &&
                                          ((r.kind ?? 'cv_credits') === 'cv_credits' || r.kind === 'bundle') &&
                                          r.username?.toLowerCase() === u.username.toLowerCase()
                                      )
                                      const pendingPortfolio = creditRequests.some(
                                        (r) =>
                                          r.status === 'pending' &&
                                          (r.kind === 'portfolio' || r.kind === 'bundle') &&
                                          r.username?.toLowerCase() === u.username.toLowerCase()
                                      )
                                      const bonusCredits = Math.max(0, u.cvMonthlyLimit - data.cvQuotas.monthlyLimitPerUser)
                                      const portfolioCredits = u.portfolioCredits ?? 0
                                      const portfoliosCount = u.portfoliosCount ?? 0
                                      return (
                                        <tr
                                          key={u.username}
                                          onClick={() => openInspectUser(u)}
                                          className="cursor-pointer transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                                        >
                                          <td
                                            className="px-6 py-3.5 whitespace-nowrap"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              void navigator.clipboard?.writeText(aihId)
                                              setCopiedUserId(aihId)
                                              setTimeout(() => setCopiedUserId((prev) => (prev === aihId ? null : prev)), 1500)
                                            }}
                                            title="Click to copy ID"
                                          >
                                            <span className="inline-flex items-center gap-1 rounded-md border border-brand-orange/25 bg-brand-orange/5 px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-orange transition-colors hover:bg-brand-orange/15">
                                              {copiedUserId === aihId ? 'Copied!' : aihId}
                                            </span>
                                          </td>
                                          <td className="px-3 py-3.5">
                                            <div className="flex items-center gap-3">
                                              <div className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center">
                                                <Avatar
                                                  name={u.displayName || u.username}
                                                  src={u.avatarUrl}
                                                  size={36}
                                                  className="rounded-full"
                                                />
                                                <span
                                                  className={cn(
                                                    'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[#13161E]',
                                                    u.disabled ? 'bg-slate-400' : maxed ? 'bg-rose-500' : partial ? 'bg-brand-orange' : 'bg-emerald-500'
                                                  )}
                                                />
                                              </div>
                                              <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                                                    {u.displayName}
                                                  </p>
                                                  {u.emailVerified && (
                                                    <span title="Verified email" aria-label="Verified email" className="inline-flex shrink-0">
                                                      <FacetedGlyph kind="check-circle" className="h-3.5 w-3.5" />
                                                    </span>
                                                  )}
                                                  {pendingCv && (
                                                    <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                                      Pending $5
                                                    </span>
                                                  )}
                                                  {pendingPortfolio && (
                                                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                      Pending $5
                                                    </span>
                                                  )}
                                                </div>
                                                <p className="truncate font-sans text-[11px] text-slate-500 dark:text-slate-400">
                                                  @{u.username}
                                                </p>
                                              </div>
                                            </div>
                                          </td>
                                          <td className="px-4 py-3.5">
                                            {u.email ? (
                                              <div className="flex flex-col items-start gap-1">
                                                <span className="inline-flex max-w-[200px] items-center gap-1.5 truncate text-xs font-medium text-slate-700 dark:text-slate-200" title={u.email}>
                                                  <FacetedGlyph kind="mail" className="h-3.5 w-3.5 shrink-0 text-brand-orange/80" />
                                                  <span className="truncate">{u.email}</span>
                                                </span>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span
                                                    className={cn(
                                                      'inline-flex items-center rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold',
                                                      u.emailVerified
                                                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                                        : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-400'
                                                    )}
                                                  >
                                                    {u.emailVerified ? 'Verified' : 'Unverified'}
                                                  </span>
                                                  {!u.emailVerified && !u.disabled && (
                                                    <button
                                                      type="button"
                                                      disabled={sendingVerifyUser === u.username}
                                                      onClick={(e) => {
                                                        e.stopPropagation()
                                                        void handleSendVerifyEmail(u)
                                                      }}
                                                      title={`Send verification code email to ${u.email}`}
                                                      className={cn(
                                                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50',
                                                        sentVerifyUsers[u.username]
                                                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                                                          : 'border-brand-orange/35 bg-brand-orange/10 text-brand-orange hover:border-brand-orange/60 hover:bg-brand-orange/20'
                                                      )}
                                                    >
                                                      <FacetedGlyph kind="mail" className="h-2.5 w-2.5" />
                                                      {sendingVerifyUser === u.username
                                                        ? 'Sending…'
                                                        : sentVerifyUsers[u.username]
                                                        ? 'Sent ✓'
                                                        : 'Send Verify'}
                                                    </button>
                                                  )}
                                                </div>
                                              </div>
                                            ) : (
                                              <span className="inline-flex items-center rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                                Missing
                                              </span>
                                            )}
                                          </td>
                                          <td className="px-4 py-3.5 text-slate-600 tabular-nums dark:text-slate-300">
                                            <p className="font-medium">{u.createdAt ? u.createdAt.slice(0, 10) : '-'}</p>
                                            <p className="text-[11px] text-slate-400">
                                              {u.createdAt && !Number.isNaN(Date.parse(u.createdAt))
                                                ? `${new Date(u.createdAt).toISOString().slice(11, 19)} UTC`
                                                : 'UTC'}
                                            </p>
                                          </td>
                                          <td className="px-4 py-3.5 tabular-nums">
                                            <div className="flex items-center gap-1.5">
                                              <p className="font-semibold text-slate-900 dark:text-white">
                                                {u.cvUsedThisMonth} / {u.cvMonthlyLimit}
                                              </p>
                                              {bonusCredits > 0 && (
                                                <span className="rounded-full bg-brand-orange/12 px-1.5 py-0.5 text-[10px] font-semibold text-brand-orange">
                                                  +{bonusCredits} Bonus
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-[11px] text-slate-400">Monthly CV uploads</p>
                                          </td>
                                          <td className="px-4 py-3.5 tabular-nums">
                                            <div className="flex items-center gap-1.5">
                                              <p className="font-semibold text-slate-900 dark:text-white">
                                                {formatNumber(portfoliosCount)}
                                              </p>
                                              {portfolioCredits > 0 && (
                                                <span className="rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                  {formatNumber(portfolioCredits)} cr
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-[11px] text-slate-400">Portfolios created</p>
                                          </td>
                                          <td className="px-4 py-3.5 text-right">
                                            <span
                                              className={cn(
                                                'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                                                u.disabled
                                                  ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                                  : maxed
                                                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                                  : partial
                                                  ? 'bg-brand-orange/12 text-brand-orange'
                                                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                              )}
                                            >
                                              {u.disabled ? 'Suspended' : maxed ? 'Limit reached' : partial ? 'Active' : 'Available'}
                                            </span>
                                          </td>
                                          <td className="px-6 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                                            {confirmDeleteUsername === u.username ? (
                                              <div className="inline-flex items-center justify-end gap-1.5">
                                                <button
                                                  type="button"
                                                  disabled={userActionBusy}
                                                  onClick={() => void handleDeleteUser(u.username)}
                                                  className="inline-flex items-center rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
                                                >
                                                  {userActionBusy ? '…' : 'Confirm'}
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={userActionBusy}
                                                  onClick={() => setConfirmDeleteUsername(null)}
                                                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                                                >
                                                  Cancel
                                                </button>
                                              </div>
                                            ) : (
                                              <button
                                                type="button"
                                                disabled={userActionBusy}
                                                onClick={() => setConfirmDeleteUsername(u.username)}
                                                className="inline-flex items-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-400"
                                              >
                                                Delete
                                              </button>
                                            )}
                                          </td>
                                        </tr>
                                      )
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {usersData && (
                              <TablePagination
                                page={usersPage}
                                total={usersData.total}
                                pageSize={usersData.limit}
                                onPageChange={setUsersPage}
                              />
                            )}
                          </>
                        )
                      })()}
                    </div>

                    {/* Portfolio & Home Banner Promo Codes */}
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                            Promo Codes &amp; Home Page Banner
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Create promo codes with price, duration, credits, and custom home banner message, or disable the home banner anytime.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={promoAdminBusy}
                          onClick={async () => {
                            setPromoAdminBusy(true)
                            setPromoAdminMsg(null)
                            try {
                              const nextEnabled = !promoBannerEnabled
                              const r = await fetch('/api/admin/promo', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ bannerEnabled: nextEnabled }),
                              })
                              const j = (await r.json()) as { ok?: boolean; bannerEnabled?: boolean; error?: string }
                              if (r.ok && typeof j.bannerEnabled === 'boolean') {
                                setPromoBannerEnabled(j.bannerEnabled)
                                setPromoAdminMsg(
                                  j.bannerEnabled
                                    ? 'Home page promo banner is now ENABLED.'
                                    : 'Home page promo banner is now DISABLED.'
                                )
                              } else {
                                setPromoAdminMsg(j.error || 'Could not update banner visibility.')
                              }
                            } finally {
                              setPromoAdminBusy(false)
                            }
                          }}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-50',
                            promoBannerEnabled
                              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300'
                              : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-white/15 dark:bg-white/10 dark:text-slate-300'
                          )}
                        >
                          <span
                            className={cn(
                              'h-2 w-2 rounded-full',
                              promoBannerEnabled ? 'bg-emerald-500' : 'bg-slate-400'
                            )}
                          />
                          {promoBannerEnabled ? 'Home Banner: Enabled' : 'Home Banner: Disabled'}
                        </button>
                      </div>

                      <form
                        className="mt-4 grid gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.02] sm:grid-cols-2 lg:grid-cols-6"
                        onSubmit={async (e) => {
                          e.preventDefault()
                          if (!newPromoCode.trim() || promoAdminBusy) return
                          setPromoAdminBusy(true)
                          setPromoAdminMsg(null)
                          try {
                            const computedMessage =
                              newPromoMessage.trim() ||
                              `Get ${newPromoCvCredits} ATS CVs & ${newPromoPortfolioCredits} Portfolio for only ${newPromoPrice.trim() || '$5'}`
                            const r = await fetch('/api/admin/promo', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                code: newPromoCode.trim(),
                                credits: newPromoPortfolioCredits,
                                cvCredits: newPromoCvCredits,
                                validDays: newPromoDays,
                                priceLabel: newPromoPrice.trim() || '$5',
                                badgeText: newPromoBadge.trim() || '-30% OFF',
                                bannerMessage: computedMessage,
                                showOnBanner: newPromoShowOnBanner,
                              }),
                            })
                            const j = (await r.json()) as {
                              ok?: boolean
                              promo?: (typeof promos)[number]
                              promos?: typeof promos
                              error?: string
                            }
                            if (r.ok && j.promo) {
                              if (Array.isArray(j.promos)) {
                                setPromos(j.promos)
                              } else {
                                setPromos((prev) => [j.promo!, ...prev.filter((x) => x.code !== j.promo!.code)])
                              }
                              setNewPromoCode('')
                              setNewPromoMessage('')
                              setPromoAdminMsg(
                                `Promo "${j.promo.displayCode}" saved (${newPromoPrice.trim() || '$5'}, ${newPromoCvCredits} CV + ${newPromoPortfolioCredits} Portfolio, ${newPromoDays}d).`
                              )
                            } else {
                              setPromoAdminMsg(j.error || 'Could not save promo.')
                            }
                          } finally {
                            setPromoAdminBusy(false)
                          }
                        }}
                      >
                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Promo Code
                          </label>
                          <input
                            type="text"
                            maxLength={32}
                            value={newPromoCode}
                            onChange={(e) => setNewPromoCode(e.target.value)}
                            placeholder="e.g. Welcome2026"
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Price
                          </label>
                          <input
                            type="text"
                            maxLength={24}
                            value={newPromoPrice}
                            onChange={(e) => setNewPromoPrice(e.target.value)}
                            placeholder="e.g. $5 or Free"
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Badge
                          </label>
                          <input
                            type="text"
                            maxLength={24}
                            value={newPromoBadge}
                            onChange={(e) => setNewPromoBadge(e.target.value)}
                            placeholder="e.g. -30% OFF"
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Duration (Days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={newPromoDays}
                            onChange={(e) => setNewPromoDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            CV Credits
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={newPromoCvCredits}
                            onChange={(e) => setNewPromoCvCredits(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Portfolios
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={newPromoPortfolioCredits}
                            onChange={(e) =>
                              setNewPromoPortfolioCredits(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                            }
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-4">
                          <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Home Page Promo Message
                          </label>
                          <input
                            type="text"
                            maxLength={140}
                            value={newPromoMessage}
                            onChange={(e) => setNewPromoMessage(e.target.value)}
                            placeholder={`Get ${newPromoCvCredits} ATS CVs & ${newPromoPortfolioCredits} Portfolio for only ${newPromoPrice || '$5'}`}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-orange dark:border-white/10 dark:bg-white/5"
                          />
                        </div>

                        <div className="flex items-end justify-between gap-2 sm:col-span-2 lg:col-span-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={newPromoShowOnBanner}
                              onChange={(e) => setNewPromoShowOnBanner(e.target.checked)}
                              className="h-3.5 w-3.5 accent-brand-orange"
                            />
                            Show on Banner
                          </label>
                          <button
                            type="submit"
                            disabled={promoAdminBusy || !newPromoCode.trim()}
                            className="btn-primary rounded-full px-4 py-1.5 text-xs disabled:opacity-50"
                          >
                            Save Promo
                          </button>
                        </div>
                      </form>

                      {promoAdminMsg && (
                        <p className="mt-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          {promoAdminMsg}
                        </p>
                      )}

                      <div className="mt-4 space-y-2">
                        {promos.map((p) => {
                          const expired = Date.now() > Date.parse(p.expiresAt)
                          return (
                            <div
                              key={p.code}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                    {p.displayCode}
                                  </span>
                                  <span
                                    className={cn(
                                      'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                      !p.active
                                        ? 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                                        : expired
                                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    )}
                                  >
                                    {!p.active ? 'Disabled' : expired ? 'Expired' : 'Active'}
                                  </span>
                                  {p.showOnBanner && (
                                    <span className="rounded-full bg-brand-orange/15 px-2 py-0.5 text-[10px] font-semibold text-brand-orange">
                                      On Home Banner
                                    </span>
                                  )}
                                  {p.priceLabel && (
                                    <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                                      {p.priceLabel}
                                    </span>
                                  )}
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {(p.cvCredits ?? 0) > 0 ? `+${p.cvCredits} CV · ` : ''}
                                    +{p.credits} Portfolio · {p.redemptions} redeemed · expires {p.expiresAt.slice(0, 16).replace('T', ' ')} UTC
                                  </span>
                                </div>
                                {p.bannerMessage && (
                                  <p className="truncate text-[11px] text-slate-600 dark:text-slate-400">
                                    Banner: {p.badgeText ? `[${p.badgeText}] ` : ''}
                                    {p.bannerMessage}
                                  </p>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {!p.showOnBanner && p.active && !expired && (
                                  <button
                                    type="button"
                                    disabled={promoAdminBusy}
                                    onClick={async () => {
                                      setPromoAdminBusy(true)
                                      try {
                                        const r = await fetch('/api/admin/promo', {
                                          method: 'PATCH',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ code: p.code, showOnBanner: true }),
                                        })
                                        const j = (await r.json()) as { ok?: boolean; promos?: typeof promos }
                                        if (r.ok && Array.isArray(j.promos)) {
                                          setPromos(j.promos)
                                          setPromoAdminMsg(`"${p.displayCode}" is now featured on the home page banner.`)
                                        }
                                      } finally {
                                        setPromoAdminBusy(false)
                                      }
                                    }}
                                    className="rounded-lg border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-1 text-[11px] font-medium text-brand-orange hover:bg-brand-orange/20"
                                  >
                                    Show on Banner
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={promoAdminBusy}
                                  onClick={async () => {
                                    setPromoAdminBusy(true)
                                    try {
                                      const r = await fetch('/api/admin/promo', {
                                        method: 'PATCH',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ code: p.code, extendDays: 7 }),
                                      })
                                      const j = (await r.json()) as { ok?: boolean; promo?: typeof p }
                                      if (r.ok && j.promo) {
                                        setPromos((prev) => prev.map((x) => (x.code === p.code ? j.promo! : x)))
                                        setPromoAdminMsg(`Extended "${p.displayCode}" by +7 days.`)
                                      }
                                    } finally {
                                      setPromoAdminBusy(false)
                                    }
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  +7d
                                </button>
                                <button
                                  type="button"
                                  disabled={promoAdminBusy}
                                  onClick={async () => {
                                    setPromoAdminBusy(true)
                                    try {
                                      const r = await fetch('/api/admin/promo', {
                                        method: 'PATCH',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ code: p.code, active: !p.active }),
                                      })
                                      const j = (await r.json()) as { ok?: boolean; promo?: typeof p }
                                      if (r.ok && j.promo) {
                                        setPromos((prev) => prev.map((x) => (x.code === p.code ? j.promo! : x)))
                                      }
                                    } finally {
                                      setPromoAdminBusy(false)
                                    }
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                                >
                                  {p.active ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  disabled={promoAdminBusy}
                                  onClick={async () => {
                                    setPromoAdminBusy(true)
                                    try {
                                      const r = await fetch(`/api/admin/promo?code=${encodeURIComponent(p.code)}`, {
                                        method: 'DELETE',
                                      })
                                      if (r.ok) {
                                        setPromos((prev) => prev.filter((x) => x.code !== p.code))
                                        setPromoAdminMsg(`Deleted promo "${p.displayCode}".`)
                                      }
                                    } finally {
                                      setPromoAdminBusy(false)
                                    }
                                  }}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-100 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. AI USAGE */}
                {section === 'ai-usage' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <KpiCard label="Global Daily Requests" value={`${formatNumber(data.aiUsage.globalDailyUsed)} / ${formatNumber(data.aiUsage.limits.globalDailyLimit)}`} sub="Current UTC day" icon="cpu" tone="orange" />
                      <KpiCard label="Global Monthly Requests" value={`${formatNumber(data.aiUsage.globalMonthlyUsed)} / ${formatNumber(data.aiUsage.limits.globalMonthlyLimit)}`} sub="Current UTC month" icon="cpu" />
                      <KpiCard label="HTTP 429 Rate Limits" value={formatNumber(data.overview.totals.rl429)} sub={`${formatNumber(data.overview.totals.conc429)} concurrency rejections`} icon="alert" tone="rose" />
                      <KpiCard label="HTTP 403 / 503 Rejections" value={`${formatNumber(data.overview.totals.bot403)} / ${formatNumber(data.overview.totals.err503)}`} sub="Anti-bot / infra failures" icon="bot" />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <HorizontalBreakdown
                        title="Live Global & Endpoint Utilization"
                        subtitle="Configured budget caps vs live UTC counters"
                        items={[
                          { label: 'Global Daily AI Budget', value: data.aiUsage.globalDailyUsed, max: data.aiUsage.limits.globalDailyLimit },
                          { label: 'Global Monthly AI Budget', value: data.aiUsage.globalMonthlyUsed, max: data.aiUsage.limits.globalMonthlyLimit },
                          { label: 'AI Chat Today', value: data.aiUsage.chatDailyUsed, max: data.aiUsage.limits.globalDailyLimit, colorClass: 'bg-emerald-500' },
                          { label: 'Goal Match Today', value: data.aiUsage.goalDailyUsed, max: data.aiUsage.limits.globalDailyLimit, colorClass: 'bg-sky-500' },
                        ]}
                      />
                      <BarTrendChart
                        title="AI Executions vs Rejections"
                        subtitle="Successful executions separated from blocked traffic"
                        data={data.series}
                        series={[
                          { key: 'chat_ok', label: 'Chat OK', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                          { key: 'goal_ok', label: 'Goal OK', colorClass: 'bg-brand-orange', dotClass: 'bg-brand-orange' },
                          { key: 'rl_429', label: '429', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
                          { key: 'bot_403', label: '403', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                        ]}
                      />
                    </div>
                  </div>
                )}

                {/* 5. CV & PORTFOLIOS */}
                {section === 'cv-quotas' && (
                  <div className="space-y-8">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                            CV Generation &amp; Monthly Quotas
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Monthly CV upload usage, blocks, refunds, and per-account limit distribution.
                          </p>
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <KpiCard label="Successful CV Uploads" value={formatNumber(data.overview.totals.cvOk)} sub={`Limit: ${data.cvQuotas.monthlyLimitPerUser}/account/month`} icon="file" tone="emerald" />
                        <KpiCard label="Accounts at Monthly Limit" value={formatNumber(data.cvQuotas.accountsAtLimit)} sub="Reached 3/3 this UTC month" icon="users" tone="rose" />
                        <KpiCard label="Blocked 4th-Upload Attempts" value={formatNumber(data.overview.totals.cvBlocked429)} sub={`${formatNumber(data.overview.totals.cvRefunded)} invalid uploads refunded`} icon="alert" tone="orange" />
                        <KpiCard label="Next UTC Monthly Reset" value={data.cvQuotas.nextResetAt.slice(0, 10)} sub={`${data.cvQuotas.pendingReservations} pending reservations`} icon="calendar" />
                      </div>
                      <div className="grid gap-4 lg:grid-cols-2">
                        <BarTrendChart
                          title="CV Uploads, Blocks & Refunds"
                          subtitle="No CV files or extracted resume contents are ever stored"
                          data={data.series}
                          series={[
                            { key: 'cv_ok', label: 'Processed', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                            { key: 'cv_blocked_429', label: 'Blocked (429)', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                            { key: 'cv_refunded', label: 'Refunded', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
                          ]}
                        />
                        <HorizontalBreakdown
                          title="Account Quota Distribution"
                          subtitle={`Enforced per authenticated account (${data.cvQuotas.monthlyLimitPerUser}/month) & IP cap (${data.cvQuotas.ipMonthlyLimit}/month)`}
                          variant="donut"
                          showLegend
                          items={[
                            { label: '0 / 3 used', value: data.cvQuotas.quotaDistribution.zero, colorClass: 'bg-slate-400' },
                            { label: '1–2 / 3 used', value: data.cvQuotas.quotaDistribution.partial, colorClass: 'bg-brand-orange' },
                            { label: '3 / 3 maxed out', value: data.cvQuotas.quotaDistribution.maxed, colorClass: 'bg-rose-500' },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="space-y-4 border-t border-slate-200/80 pt-6 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                            Portfolio &amp; Paid Offer Statistics ($5: 5 ATS CVs + 1 Portfolio)
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Generated natochi.cv portfolios stored on Cloudinary, public /p/[slug] URLs, $5 paid receipts (5 ATS CVs + 1 Portfolio), and promo unlocks.
                          </p>
                        </div>
                        <span className="inline-flex rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {data.infrastructure.cloudinary.configured ? 'Cloudinary Active' : 'Local Fallback'}
                        </span>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <KpiCard
                          label="Saved Portfolios (Cloudinary)"
                          value={formatNumber(data.portfolioStats.totalSaved)}
                          sub={`${formatNumber(data.portfolioStats.usersWithPortfolios)} creators · ${(data.portfolioStats.totalHtmlBytes / 1024).toFixed(1)} KB HTML`}
                          icon="sparkles"
                          tone="emerald"
                        />
                        <KpiCard
                          label="Portfolios Generated (Range)"
                          value={formatNumber(data.portfolioStats.generatedInRange)}
                          sub={`${formatNumber(data.portfolioStats.portfoliosWithPhoto)} with portrait photo · ${formatNumber(data.portfolioStats.errorsInRange)} failed/blocked`}
                          icon="activity"
                          tone="orange"
                        />
                        <KpiCard
                          label="$5 Paid Packs & Promo Unlocks"
                          value={`${formatNumber(data.portfolioStats.requestsApproved)} paid ($${formatNumber(data.portfolioStats.estimatedRevenueUsd)})`}
                          sub={`${formatNumber(data.portfolioStats.promoRedemptionsTotal)} promo redemptions · ${formatNumber(data.portfolioStats.requestsPending)} pending review`}
                          icon="check"
                          tone="emerald"
                        />
                        <KpiCard
                          label="Available Portfolio Credits"
                          value={formatNumber(data.portfolioStats.totalCreditsRemaining)}
                          sub={`Across ${formatNumber(data.portfolioStats.usersWithCredits)} user accounts`}
                          icon="users"
                        />
                      </div>

                      <div className="grid gap-4 lg:grid-cols-2">
                        <BarTrendChart
                          title="Portfolio Generations & Blocks"
                          subtitle="HTML code stored in Cloudinary & served publicly at /p/<slug>"
                          data={data.series}
                          series={[
                            { key: 'portfolio_ok', label: 'Generated', colorClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                            { key: 'portfolio_err', label: 'Blocked / Failed', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                          ]}
                        />
                        <HorizontalBreakdown
                          title="Portfolio Fulfillment & Requests"
                          subtitle="Portrait photos attached, $5 pack receipt approvals, and promo unlocks"
                          variant="donut"
                          showLegend
                          items={[
                            { label: 'With Portrait Photo', value: data.portfolioStats.portfoliosWithPhoto, colorClass: 'bg-emerald-500' },
                            { label: 'Without Photo (Placeholder)', value: Math.max(0, data.portfolioStats.totalSaved - data.portfolioStats.portfoliosWithPhoto), colorClass: 'bg-slate-400' },
                            { label: 'Approved $5 Packs', value: data.portfolioStats.requestsApproved, colorClass: 'bg-brand-orange' },
                            { label: 'Pending $5 Requests', value: data.portfolioStats.requestsPending, colorClass: 'bg-amber-500' },
                            { label: 'Promo Redemptions', value: data.portfolioStats.promoRedemptionsTotal, colorClass: 'bg-violet-500' },
                          ]}
                        />
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                              Paid Offer &amp; Promo Summary
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Live tracking for promo redemptions and manual CIH receipt approvals ($5: 5 ATS CVs + 1 Portfolio).
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>Dismissed receipts: {formatNumber(data.portfolioStats.requestsRejected)}</span>
                            <span>·</span>
                            <span>Approved $5 packs: {formatNumber(data.portfolioStats.cvPackApproved)}</span>
                          </div>
                        </div>
                        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {data.portfolioStats.promoCodes.length === 0 ? (
                            <p className="text-xs text-slate-400">No promo codes configured.</p>
                          ) : (
                            data.portfolioStats.promoCodes
                              .slice((promoPage - 1) * 6, promoPage * 6)
                              .map((p) => {
                              const expired = Date.parse(p.expiresAt) <= Date.now()
                              return (
                                <div key={p.code} className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{p.displayCode}</span>
                                    <span
                                      className={cn(
                                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                        p.active && !expired
                                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                          : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                                      )}
                                    >
                                      {expired ? 'Expired' : p.active ? 'Active' : 'Paused'}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                    {formatNumber(p.redemptions)} redemptions · +{p.credits} free portfolio
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-400">
                                    Expires {p.expiresAt.slice(0, 16).replace('T', ' ')} UTC
                                  </p>
                                </div>
                              )
                            })
                          )}
                        </div>
                        <TablePagination
                          page={promoPage}
                          total={data.portfolioStats.promoCodes.length}
                          pageSize={6}
                          onPageChange={setPromoPage}
                        />
                      </div>

                      {/* Synchronized Interactive Career Roadmap Calendars Panel */}
                      {data.roadmapsStats && (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                                Interactive Career Roadmap Calendars
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Live sync with /chat Career Advisor schedules, progress tracking, and Google Calendar reminders.
                              </p>
                            </div>
                            <span className="inline-flex items-center rounded-full bg-brand-orange/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-orange">
                              {formatNumber(data.roadmapsStats.totalCalendars)} calendars · {data.roadmapsStats.completionPct}% avg completion
                            </span>
                          </div>

                          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <KpiCard
                              label="Saved Calendars"
                              value={formatNumber(data.roadmapsStats.totalCalendars)}
                              sub={`Across ${formatNumber(data.roadmapsStats.usersWithCalendars)} learners`}
                              icon="calendar"
                              tone="orange"
                            />
                            <KpiCard
                              label="Scheduled Sessions"
                              value={formatNumber(data.roadmapsStats.totalSessions)}
                              sub="Course-grounded blocks"
                              icon="clock"
                            />
                            <KpiCard
                              label="Completed Sessions"
                              value={formatNumber(data.roadmapsStats.completedSessions)}
                              sub="Logged by learners"
                              icon="check"
                              tone="emerald"
                            />
                            <KpiCard
                              label="Avg Completion Rate"
                              value={`${data.roadmapsStats.completionPct}%`}
                              sub="Across active schedules"
                              icon="activity"
                            />
                          </div>

                          <div className="mt-4 space-y-2 text-xs">
                            {data.roadmapsStats.recentCalendars.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-slate-400 dark:border-white/10">
                                No learner calendars saved yet.
                              </p>
                            ) : (
                              data.roadmapsStats.recentCalendars.map((rm) => (
                                <div
                                  key={rm.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                                      {rm.title}
                                    </p>
                                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                      @{rm.owner} · {rm.careerObjective} · {rm.weeksCount}w · {rm.completedSessions}/{rm.studySessions} lessons
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className="rounded-full bg-brand-orange/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-brand-orange">
                                      {rm.completionPct}%
                                    </span>
                                    <span className="font-mono text-[10.5px] text-slate-400">
                                      {rm.updatedAt.slice(0, 10)}
                                    </span>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 6. CONTENT */}
                {section === 'content' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                      <KpiCard label="AI Tools" value={formatNumber(data.content.counts.tools)} sub="Curated catalog" icon="folder" tone="orange" />
                      <KpiCard label="Dev Tools" value={formatNumber(data.content.counts.devTools)} sub="Developer ecosystem" icon="folder" />
                      <KpiCard label="GitHub Repos" value={formatNumber(data.content.counts.repos)} sub="Open-source index" icon="folder" />
                      <KpiCard label="Courses" value={formatNumber(data.content.counts.courses)} sub="Learning tracks" icon="folder" />
                      <KpiCard label="Offers" value={formatNumber(data.content.counts.offers)} sub={`${formatNumber(data.content.pushSubscribers)} push subscribers`} icon="megaphone" tone="emerald" />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <HorizontalBreakdown title="Top AI Tool Categories" items={data.content.toolCategories.map((c) => ({ label: c.category, value: c.count }))} />
                      <HorizontalBreakdown title="Top Dev Tool Categories" items={data.content.devToolCategories.map((c) => ({ label: c.category, value: c.count, colorClass: 'bg-emerald-500' }))} />
                    </div>
                  </div>
                )}

                {/* 7. INFRASTRUCTURE & COSTS */}
                {section === 'infrastructure' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                      <KpiCard label="Vercel Plan & Budget" value={data.infrastructure.vercel.plan} sub={`Metered budget: $${data.infrastructure.vercel.meteredBudgetUsd}/mo`} icon="server" tone="orange" />
                      <KpiCard
                        label="Redis Health"
                        value={data.infrastructure.redis.healthy ? 'Healthy' : data.infrastructure.redis.configured ? 'Degraded' : 'Memory Fallback'}
                        sub={data.infrastructure.redis.latencyMs !== null ? `PING ${data.infrastructure.redis.latencyMs}ms · Fail-closed: ${data.infrastructure.redis.failClosed ? 'ON' : 'OFF'}` : 'Upstash REST'}
                        icon="database"
                        tone={data.infrastructure.redis.healthy ? 'emerald' : 'rose'}
                      />
                      <KpiCard
                        label="Cloudinary Storage"
                        value={data.infrastructure.cloudinary.configured ? (data.infrastructure.cloudinary.healthy ? 'Connected' : 'Configured') : 'Not Configured'}
                        sub={
                          data.infrastructure.cloudinary.configured
                            ? `${data.infrastructure.cloudinary.cloudName || 'cloud'}${
                                data.infrastructure.cloudinary.storageUsedBytes !== null
                                  ? ` · ${(data.infrastructure.cloudinary.storageUsedBytes / (1024 * 1024)).toFixed(2)} MB`
                                  : ''
                              }${
                                data.infrastructure.cloudinary.objectsCount !== null
                                  ? ` · ${formatNumber(data.infrastructure.cloudinary.objectsCount)} obj`
                                  : ''
                              }`
                            : 'Fallback to Redis/memory'
                        }
                        icon="folder"
                        tone={data.infrastructure.cloudinary.configured ? 'emerald' : 'rose'}
                      />
                      <KpiCard
                        label="Deployment"
                        value={data.infrastructure.vercel.environment.toUpperCase()}
                        sub={`${data.infrastructure.vercel.region}${data.infrastructure.vercel.commitSha ? ` · ${data.infrastructure.vercel.commitSha}` : ''}`}
                        icon="activity"
                      />
                      <KpiCard
                        label="AI Provider"
                        value={data.infrastructure.aiProvider.provider}
                        sub={data.infrastructure.aiProvider.configured ? 'API key configured' : 'API key missing'}
                        icon="cpu"
                        tone={data.infrastructure.aiProvider.configured ? 'emerald' : 'rose'}
                      />
                    </div>

                    {/* Synchronized Resend Permanent Free-Tier Email Service Panel */}
                    {data.emailService && (
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                              Transactional Email &amp; Notifications (Resend Free Tier)
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              Powers Email Verification, Forgot Password / Username recovery, Google Calendar reminders (.ics), and Mentoring voucher alerts.
                            </p>
                          </div>
                          <span
                            className={cn(
                              'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase',
                              data.emailService.configured
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            )}
                          >
                            {data.emailService.configured
                              ? 'Active · Resend'
                              : 'Not Configured'}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-4 lg:grid-cols-2">
                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Resend Free Tier Guardrails
                              </span>
                              <span className="font-mono font-bold text-brand-orange">
                                {data.emailService.dailyUsed}/{data.emailService.dailyLimit} day · {data.emailService.monthlyUsed ?? 0}/{data.emailService.monthlyLimit ?? 3000} mo
                              </span>
                            </div>
                            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-brand-orange transition-[width] duration-300"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round((data.emailService.dailyUsed / Math.max(1, data.emailService.dailyLimit)) * 100)
                                  )}%`,
                                }}
                              />
                            </div>
                            <p className="mt-2 text-left text-[11px] text-slate-500 dark:text-slate-400">
                              {data.emailService.freeTierNote}
                            </p>
                            <p className="mt-1 text-left font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              From: {data.emailService.fromAddress}
                            </p>
                          </div>

                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                            <p className="text-left text-xs font-semibold text-slate-700 dark:text-slate-200">
                              Send Live Test Email
                            </p>
                            <div className="mt-2 flex gap-2">
                              <input
                                type="email"
                                value={testEmailTo}
                                onChange={(e) => setTestEmailTo(e.target.value)}
                                placeholder="admin@aihubtools.ma"
                                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-brand-orange dark:border-white/15 dark:bg-[#0E1118] dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={testEmailBusy || !testEmailTo.trim()}
                                onClick={() => void handleSendAdminTestEmail()}
                                className="btn-primary h-9 shrink-0 rounded-lg px-3.5 text-xs font-semibold disabled:opacity-50"
                              >
                                {testEmailBusy ? 'Sending…' : 'Send Test'}
                              </button>
                            </div>
                            {testEmailFeedback && (
                              <p
                                className={cn(
                                  'mt-2 text-left text-[11px] font-medium',
                                  testEmailFeedback.ok
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                )}
                              >
                                {testEmailFeedback.text}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-4">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Recent Email Activity ({data.emailService.recentLogs.length})
                          </h4>
                          <div className="mt-2 space-y-1.5 text-xs">
                            {data.emailService.recentLogs.length === 0 ? (
                              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-400 dark:border-white/10">
                                No transactional emails dispatched yet.
                              </p>
                            ) : (
                              data.emailService.recentLogs.slice(0, 10).map((log) => (
                                <div
                                  key={log.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-white/10"
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:bg-white/10 dark:text-slate-200">
                                      {log.category.replace('_', ' ')}
                                    </span>
                                    <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                                      {log.to}
                                    </span>
                                    <span className="hidden truncate text-[11px] text-slate-400 sm:inline">
                                      · {log.subject}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span
                                      className={cn(
                                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                        log.status === 'sent'
                                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                          : log.status === 'queued_no_provider'
                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                      )}
                                    >
                                      {log.status}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-400">
                                      {log.createdAt.slice(0, 16).replace('T', ' ')}
                                    </span>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                            Cloudinary Object Storage &amp; Redis Offloading
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Offloads heavy CV/doc history, CIH payment receipts, and generated portfolio HTML code from Upstash Redis.
                          </p>
                        </div>
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            data.infrastructure.cloudinary.configured
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {data.infrastructure.cloudinary.configured
                            ? `Active · ${data.infrastructure.cloudinary.cloudName || 'Cloudinary'}`
                            : 'Not Configured'}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Plan &amp; Cloud</p>
                          <p className="mt-1 font-heading text-sm font-bold text-slate-900 dark:text-white">
                            {data.infrastructure.cloudinary.plan || (data.infrastructure.cloudinary.configured ? 'Active' : '-')}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {data.infrastructure.cloudinary.cloudName || 'No cloud name'}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Storage Used</p>
                          <p className="mt-1 font-heading text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {data.infrastructure.cloudinary.storageUsedBytes !== null
                              ? `${(data.infrastructure.cloudinary.storageUsedBytes / (1024 * 1024)).toFixed(2)} MB`
                              : 'Connected'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {data.infrastructure.cloudinary.storageLimitBytes !== null
                              ? `Limit: ${(data.infrastructure.cloudinary.storageLimitBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
                              : 'Raw object storage'}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Stored Objects / Bandwidth</p>
                          <p className="mt-1 font-heading text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                            {data.infrastructure.cloudinary.objectsCount !== null
                              ? `${formatNumber(data.infrastructure.cloudinary.objectsCount)} objects`
                              : 'Active'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {data.infrastructure.cloudinary.bandwidthUsedBytes !== null
                              ? `Bandwidth: ${(data.infrastructure.cloudinary.bandwidthUsedBytes / (1024 * 1024)).toFixed(2)} MB`
                              : 'Monthly transfer'}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Offloaded Buckets</p>
                          <p className="mt-1 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            aihunt/chat-docs/
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            aihunt/receipts/ · aihunt/portfolios/
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <h3 className="font-heading text-base font-semibold">Vercel Spend & Usage API</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Status:{' '}
                          <strong className="text-foreground">
                            {data.infrastructure.vercel.billingApiConnected ? 'Connected' : 'Not connected'}
                          </strong>
                          {data.infrastructure.vercel.currentMonthChargesUsd !== null && (
                            <>
                              {' · '}Current charges:{' '}
                              <strong className="text-foreground">
                                ${data.infrastructure.vercel.currentMonthChargesUsd.toFixed(2)}
                              </strong>
                            </>
                          )}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                          {data.infrastructure.vercel.billingNote}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <h3 className="font-heading text-base font-semibold">AI Provider Spend Visibility</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Status:{' '}
                          <strong className="text-foreground">
                            {data.infrastructure.aiProvider.billingApiConnected ? 'Connected' : 'Not connected'}
                          </strong>
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                          {data.infrastructure.aiProvider.billingNote}
                        </p>
                      </div>
                    </div>

                    {data.chatSync && (
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                              Cross-Device Chat Sync Telemetry
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Real-time Redis counters for incremental sync (PATCH), ETag 304 savings, and Cloudinary offloading for CV/doc payloads. Upstash billing API: Unavailable.
                            </p>
                          </div>
                        </div>
                        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Sync Reads (GET / 304)</p>
                            <p className="mt-1 font-heading text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatNumber(data.chatSync.gets)}{' '}
                              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                ({formatNumber(data.chatSync.notModified304)} 304s)
                              </span>
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Sync Writes (PATCH / PUT)</p>
                            <p className="mt-1 font-heading text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                              {formatNumber(data.chatSync.writes)}{' '}
                              <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                ({formatNumber(data.chatSync.errors)} err)
                              </span>
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Avg / Max Payload</p>
                            <p className="mt-1 font-heading text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                              {(data.chatSync.avgPayloadBytes / 1024).toFixed(1)} KB{' '}
                              <span className="text-xs font-normal text-slate-500">
                                / {(data.chatSync.maxPayloadBytes / 1024).toFixed(1)} KB
                              </span>
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Stored / Compression</p>
                            <p className="mt-1 font-heading text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                              {(data.chatSync.totalStoredBytes / 1024).toFixed(1)} KB{' '}
                              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                (-{data.chatSync.compressionSavedPct}%)
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-white/10">
                        <div>
                          <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                            Recent Vercel Deployments
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {data.infrastructure.vercel.recentDeployments.length > 0
                              ? 'Live deployment feed from Vercel REST API (/v6/deployments).'
                              : 'Add a read-only VERCEL_API_TOKEN env var in Vercel Production to display live deployments here.'}
                          </p>
                        </div>
                      </div>
                      {data.infrastructure.vercel.recentDeployments.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:border-white/10">
                              <tr>
                                <th className="px-6 py-3.5">Commit</th>
                                <th className="px-4 py-3.5">Environment</th>
                                <th className="px-4 py-3.5">Build</th>
                                <th className="px-4 py-3.5">Created</th>
                                <th className="px-6 py-3.5 text-right">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                              {data.infrastructure.vercel.recentDeployments
                                .slice((deploymentsPage - 1) * 5, deploymentsPage * 5)
                                .map((d) => (
                                <tr key={d.uid} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
                                  <td className="px-6 py-3.5">
                                    <span className="font-sans text-xs font-semibold text-slate-900 dark:text-white">
                                      {d.commitSha ?? d.uid.slice(0, 7)}
                                    </span>
                                    {d.commitMessage && (
                                      <p className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500">
                                        {d.commitMessage}
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-4 py-3.5 capitalize text-slate-700 dark:text-slate-300">
                                    {d.target || 'preview'}
                                  </td>
                                  <td className="px-4 py-3.5 tabular-nums text-slate-700 dark:text-slate-300">
                                    {d.buildDurationSec !== null ? `${d.buildDurationSec}s` : '-'}
                                  </td>
                                  <td className="px-4 py-3.5 tabular-nums text-slate-500">
                                    {d.createdAt ? new Date(d.createdAt).toISOString().slice(0, 16).replace('T', ' ') : '-'}
                                  </td>
                                  <td className="px-6 py-3.5 text-right">
                                    <span
                                      className={cn(
                                        'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                                        d.state === 'READY'
                                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                          : d.state === 'ERROR'
                                          ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                          : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                      )}
                                    >
                                      {d.state}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <TablePagination
                            page={deploymentsPage}
                            total={data.infrastructure.vercel.recentDeployments.length}
                            pageSize={5}
                            onPageChange={setDeploymentsPage}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 8. SECURITY */}
                {section === 'security' && (
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                      <KpiCard label="Rate-Limited (429)" value={formatNumber(data.overview.totals.rl429)} sub="Window + abuse limits" icon="alert" tone="orange" />
                      <KpiCard label="Anti-Bot Rejections (403)" value={formatNumber(data.overview.totals.bot403)} sub="Turnstile + origin + UA" icon="bot" tone="rose" />
                      <KpiCard label="Auth Failures (401)" value={formatNumber(data.overview.totals.authFail)} sub="Failed user/admin logins" icon="lock" />
                      <KpiCard label="Unauthorized Admin (401)" value={formatNumber(data.overview.totals.adminUnauth)} sub="Blocked /api/admin/* calls" icon="shield-alert" tone="rose" />
                      <KpiCard label="Infra / Redis (503)" value={formatNumber(data.overview.totals.err503)} sub="Fail-closed / budget blocks" icon="database" />
                    </div>
                    <BarTrendChart
                      title="Security & Protection Events Over Time"
                      subtitle="Privacy-preserving aggregates only. Zero raw IPs or credentials stored."
                      data={data.series}
                      series={[
                        { key: 'rl_429', label: '429 Rate Limit', colorClass: 'bg-amber-500', dotClass: 'bg-amber-500' },
                        { key: 'bot_403', label: '403 Anti-Bot', colorClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                        { key: 'auth_fail', label: '401 Auth Fail', colorClass: 'bg-brand-orange', dotClass: 'bg-brand-orange' },
                        { key: 'admin_unauth', label: '401 Admin Probe', colorClass: 'bg-slate-500', dotClass: 'bg-slate-500' },
                      ]}
                    />
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                          System Health Checks
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Live service and fail-closed guardrail readiness
                        </p>
                        <div className="mt-4 space-y-2.5 text-xs">
                          {[
                            {
                              label: 'Upstash Redis',
                              ok: data.infrastructure.redis.healthy,
                              detail: data.infrastructure.redis.latencyMs !== null ? `${data.infrastructure.redis.latencyMs}ms PING` : 'Not configured',
                            },
                            {
                              label: 'Cloudinary Storage',
                              ok: data.infrastructure.cloudinary.configured && data.infrastructure.cloudinary.healthy,
                              detail: data.infrastructure.cloudinary.configured
                                ? `${data.infrastructure.cloudinary.cloudName || 'Connected'}${
                                    data.infrastructure.cloudinary.objectsCount !== null
                                      ? ` · ${formatNumber(data.infrastructure.cloudinary.objectsCount)} obj`
                                      : ''
                                  }`
                                : 'Not configured',
                            },
                            {
                              label: 'Fail-Closed Guard',
                              ok: data.infrastructure.redis.failClosed,
                              detail: data.infrastructure.redis.failClosed ? 'Enforced' : 'Memory fallback',
                            },
                            {
                              label: 'AI Provider (NVIDIA NIM)',
                              ok: data.infrastructure.aiProvider.configured,
                              detail: data.infrastructure.aiProvider.configured ? 'Key present' : 'Missing key',
                            },
                            {
                              label: 'AI Chat Access',
                              ok: !data.controls.chatLocked && !data.aiUsage.emergencyDisabled,
                              detail: data.aiUsage.emergencyDisabled ? 'Emergency 503' : data.controls.chatLocked ? 'Locked (423)' : 'Open',
                            },
                          ].map((chk) => (
                            <div
                              key={chk.label}
                              className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-white/10"
                            >
                              <span className="font-medium text-slate-800 dark:text-slate-200">{chk.label}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-slate-500 dark:text-slate-400">{chk.detail}</span>
                                <span
                                  className={cn(
                                    'inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                    chk.ok
                                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {chk.ok ? 'Healthy' : 'Attention'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                        <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                          Recent Protection Incidents
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          Days in selected window with 503, 429, or 403 rejections
                        </p>
                        <div className="mt-4 space-y-2 text-xs">
                          {(() => {
                            const incidentDays = [...data.series]
                              .reverse()
                              .filter((d) => d.err_503 + d.rl_429 + d.bot_403 > 0)
                              .slice(0, 6)
                            if (incidentDays.length === 0) {
                              return (
                                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-400 dark:border-white/10">
                                  No protection incidents recorded in this window.
                                </p>
                              )
                            }
                            return incidentDays.map((d) => (
                              <div
                                key={d.date}
                                className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-white/10"
                              >
                                <span className="font-sans font-semibold text-slate-800 dark:text-slate-200">
                                  {d.date}
                                </span>
                                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                                  429: <strong className="text-amber-600 dark:text-amber-400">{d.rl_429}</strong> · 403:{' '}
                                  <strong className="text-rose-600 dark:text-rose-400">{d.bot_403}</strong> · 503:{' '}
                                  <strong className="text-slate-700 dark:text-slate-200">{d.err_503}</strong>
                                </span>
                              </div>
                            ))
                          })()}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
                      {(() => {
                        const allAuditLogs = data.auditLogs ?? []
                        const totalAudit = allAuditLogs.length
                        const totalAuditPages = Math.max(1, Math.ceil(totalAudit / AUDIT_LOG_PAGE_SIZE))
                        const safeAuditPage = Math.min(Math.max(1, auditLogPage), totalAuditPages)
                        const startIdx = (safeAuditPage - 1) * AUDIT_LOG_PAGE_SIZE
                        const pageEntries = allAuditLogs.slice(startIdx, startIdx + AUDIT_LOG_PAGE_SIZE)

                        return (
                          <>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
                                  Admin Audit Log
                                </h3>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  Recent sensitive admin actions (approvals, grants, user updates/deletes, promo changes, and chat lock toggles).
                                </p>
                              </div>
                              {totalAudit > 0 && (
                                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                                  {totalAudit} events · Page {safeAuditPage}/{totalAuditPages}
                                </span>
                              )}
                            </div>

                            <div className="mt-4 space-y-2 text-xs">
                              {totalAudit === 0 ? (
                                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-400 dark:border-white/10">
                                  No admin audit events recorded yet.
                                </p>
                              ) : (
                                pageEntries.map((entry) => (
                                  <div
                                    key={entry.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3.5 py-2.5 dark:border-white/10"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:bg-white/10 dark:text-slate-200">
                                        {entry.action}
                                      </span>
                                      {entry.target && (
                                        <span className="truncate font-medium text-slate-900 dark:text-white">
                                          {entry.target}
                                        </span>
                                      )}
                                      {entry.details && (
                                        <span className="truncate text-slate-500 dark:text-slate-400">
                                          · {entry.details}
                                        </span>
                                      )}
                                    </div>
                                    <span className="shrink-0 font-mono text-[11px] text-slate-400">
                                      {entry.at.slice(0, 19).replace('T', ' ')} UTC
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>

                            {totalAuditPages > 1 && (
                              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs dark:border-white/10">
                                <span className="text-slate-500 dark:text-slate-400">
                                  Showing <strong className="text-slate-800 dark:text-slate-200">{startIdx + 1}–{Math.min(startIdx + AUDIT_LOG_PAGE_SIZE, totalAudit)}</strong> of{' '}
                                  <strong className="text-slate-800 dark:text-slate-200">{totalAudit}</strong>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={safeAuditPage <= 1}
                                    onClick={() => setAuditLogPage((p) => Math.max(1, p - 1))}
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                                  >
                                    <FacetedGlyph kind="chevron-left" className="h-3 w-3" />
                                    Prev
                                  </button>
                                  {Array.from({ length: totalAuditPages }, (_, i) => i + 1)
                                    .filter((p) => p === 1 || p === totalAuditPages || Math.abs(p - safeAuditPage) <= 1)
                                    .map((p, idx, arr) => {
                                      const prev = arr[idx - 1]
                                      const showEllipsis = prev !== undefined && p - prev > 1
                                      return (
                                        <span key={p} className="inline-flex items-center gap-1">
                                          {showEllipsis && (
                                            <span className="px-1 text-slate-400">…</span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => setAuditLogPage(p)}
                                            aria-current={p === safeAuditPage ? 'page' : undefined}
                                            className={cn(
                                              'inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full px-2.5 font-mono text-xs font-semibold transition-colors',
                                              p === safeAuditPage
                                                ? 'bg-brand-orange text-white shadow-sm'
                                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                                            )}
                                          >
                                            {p}
                                          </button>
                                        </span>
                                      )
                                    })}
                                  <button
                                    type="button"
                                    disabled={safeAuditPage >= totalAuditPages}
                                    onClick={() => setAuditLogPage((p) => Math.min(totalAuditPages, p + 1))}
                                    className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                                  >
                                    Next
                                    <FacetedGlyph kind="chevron-right" className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )
                      })()}
                    </div>
                  </div>
                )}

                {/* 8b. NEWSLETTER */}
                {section === 'mentoring' && <AdminMentoringSection />}
                {section === 'newsletter' && <AdminNewsletterSection />}

                {/* 9. SETTINGS */}
                {section === 'settings' && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                      <div>
                        <h3 className="font-heading text-sm font-semibold">AI Chat Access Control</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Current status:{' '}
                          <strong className={data.controls.chatLocked ? 'text-amber-500' : 'text-emerald-500'}>
                            {data.controls.chatLocked ? 'Locked for visitors' : 'Open for visitors'}
                          </strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('chat-lock')}
                        className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold hover:bg-secondary"
                      >
                        {data.controls.chatLocked ? <FacetedGlyph kind="unlock" className="h-3.5 w-3.5" /> : <FacetedGlyph kind="lock" className="h-3.5 w-3.5" />}
                        {data.controls.chatLocked ? 'Unlock AI Chat' : 'Lock AI Chat'}
                      </button>
                    </div>

                    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                      <div>
                        <h3 className="font-heading text-sm font-semibold">Push Notification Broadcast</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatNumber(data.controls.pushSubscribers)} subscribers · Last sent:{' '}
                          {data.controls.lastBroadcastAt ? data.controls.lastBroadcastAt.slice(0, 16).replace('T', ' ') + ' UTC' : 'Never'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('push-broadcast')}
                        className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
                      >
                        <FacetedGlyph kind="megaphone" onAccent className="h-3.5 w-3.5" />
                        Push New Tools Notification
                      </button>
                    </div>

                    {!data.controls.recoveryUsed && (
                      <form onSubmit={handleRecovery} className="rounded-xl border border-border bg-card p-5 space-y-3">
                        <div className="flex items-center gap-2">
                          <FacetedGlyph kind="key" className="h-4 w-4 text-brand-orange" />
                          <h3 className="font-heading text-sm font-semibold">One-Time Owner Account Recovery</h3>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Sets a password for the existing owner Redis account once while preserving display name and CV quotas.
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            minLength={8}
                            maxLength={128}
                            value={recoverPassword}
                            onChange={(e) => setRecoverPassword(e.target.value)}
                            placeholder="New password (min 8 chars)"
                            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
                            required
                          />
                          <button
                            type="submit"
                            disabled={recoverBusy || recoverPassword.length < 8}
                            className="btn-primary px-4 py-2 text-xs"
                          >
                            {recoverBusy ? 'Saving…' : 'Set Password'}
                          </button>
                        </div>
                      </form>
                    )}

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault()
                        setProfileBusy(true)
                        setProfileFeedback(null)
                        try {
                          const res = await fetch('/api/admin/profile', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              displayName: editDisplayName,
                              roleTitle: editRoleTitle,
                            }),
                          })
                          const json = (await res.json()) as {
                            ok?: boolean
                            error?: string
                            profile?: { displayName: string; roleTitle: string }
                          }
                          if (!res.ok || !json.ok || !json.profile) {
                            setProfileFeedback({
                              text: json.error || 'Could not save profile.',
                              ok: false,
                            })
                          } else {
                            setProfileName(json.profile.displayName)
                            setProfileRoleTitle(json.profile.roleTitle)
                            setEditDisplayName(json.profile.displayName)
                            setEditRoleTitle(json.profile.roleTitle)
                            setProfileFeedback({
                              text: 'Admin profile updated.',
                              ok: true,
                            })
                          }
                        } catch {
                          setProfileFeedback({
                            text: 'Network error while saving profile.',
                            ok: false,
                          })
                        } finally {
                          setProfileBusy(false)
                        }
                      }}
                      className="rounded-xl border border-border bg-card p-5 space-y-4"
                    >
                      <div className="flex items-center gap-3">
                        <FruitAvatar name={editDisplayName || profileName} size={44} />
                        <div>
                          <h3 className="font-heading text-sm font-semibold">Edit Admin Profile</h3>
                          <p className="text-xs text-muted-foreground">
                            Update your display name, fruit avatar seed, and role badge shown in the admin dashboard.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="min-w-0 flex-1">
                          <label className="mb-1 block text-xs font-medium text-muted-foreground">
                            Display Name
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            placeholder="Admin display name"
                            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
                            required
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <label className="mb-1 block text-xs font-medium text-muted-foreground">
                            Role / Title
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={editRoleTitle}
                            onChange={(e) => setEditRoleTitle(e.target.value)}
                            placeholder="Platform Owner"
                            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={profileBusy || !editDisplayName.trim()}
                          className="btn-primary shrink-0 px-4 py-2 text-xs"
                        >
                          {profileBusy ? 'Saving…' : 'Save Profile'}
                        </button>
                      </div>
                      {profileFeedback && (
                        <span
                          className={cn(
                            'block text-xs font-medium',
                            profileFeedback.ok
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {profileFeedback.text}
                        </span>
                      )}
                    </form>

                    <div className="rounded-xl border border-border bg-card p-5 space-y-3">
                      <h3 className="font-heading text-sm font-semibold">Administrator Session</h3>
                      <p className="text-xs text-muted-foreground">
                        Signed in as <strong>{profileName}</strong> via HttpOnly `aihunt_admin` JWT.
                      </p>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="inline-flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                      >
                        <FacetedGlyph kind="logout" className="h-3.5 w-3.5" />
                        Log out of Admin Dashboard
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </main>
        </div>
    </div>
  )
}
