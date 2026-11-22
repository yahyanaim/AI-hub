'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

export function AdminLoginForm() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [company, setCompany] = useState('') // Honeypot field for bot defense
  const [showPassword, setShowPassword] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'))
    let cancelled = false
    fetch('/api/admin/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: { authenticated?: boolean }) => {
        if (cancelled) return
        if (data.authenticated) {
          router.replace('/admin/dashboard')
          return
        }
        setChecking(false)
      })
      .catch(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [router])

  const applyTheme = (dark: boolean) => {
    setIsDark(dark)
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {}
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, company }),
      })
      if (res.status === 401) {
        setError('Wrong email or password.')
        return
      }
      if (res.status === 429) {
        const data = (await res.json().catch(() => ({}))) as {
          retryAfterSeconds?: number
        }
        const mins = data.retryAfterSeconds
          ? Math.max(1, Math.ceil(data.retryAfterSeconds / 60))
          : 15
        setError(
          `Too many failed attempts. Login temporarily locked for ${mins} minute${mins === 1 ? '' : 's'}.`
        )
        return
      }
      if (res.status === 403) {
        setError('Request blocked by security firewall.')
        return
      }
      if (!res.ok) {
        setError('Admin authentication is currently unavailable.')
        return
      }
      setEmail('')
      setPassword('')
      try {
        sessionStorage.removeItem('aihub_admin_ping_v1')
      } catch {}
      router.replace('/admin/dashboard')
      router.refresh()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6FA] px-4 dark:bg-[#0B0D12]">
        <FacetedGlyph kind="spinner" className="h-5 w-5 animate-spin text-brand-orange" />
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#F5F6FA] px-4 py-8 text-slate-900 dark:bg-[#0B0D12] dark:text-slate-100">
      {/* Subtle ambient accent */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 h-72 w-[38rem] -translate-x-1/2 rounded-full bg-brand-orange/10 blur-3xl dark:bg-brand-orange/15"
      />

      {/* Top bar */}
      <div className="relative mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-14 w-14 items-center justify-center overflow-hidden">
            <Image
              src="/logo.png"
              alt="AIhubtools"
              width={56}
              height={56}
              className="h-full w-full object-contain"
              priority
            />
          </span>
          <div>
            <span className="font-heading text-base font-bold tracking-tight text-slate-900 dark:text-white">
              AIhubtools
            </span>
            <span className="ml-2 rounded-full bg-brand-orange/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-orange">
              Admin
            </span>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white p-1 shadow-xs dark:border-white/10 dark:bg-[#13161E]">
          <button
            type="button"
            onClick={() => applyTheme(false)}
            aria-label="Light mode"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
              !isDark ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-400 hover:text-slate-700'
            )}
          >
            <FacetedGlyph kind="sun" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyTheme(true)}
            aria-label="Dark mode"
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors',
              isDark ? 'bg-brand-orange text-white' : 'text-slate-400 hover:text-slate-700'
            )}
          >
            <FacetedGlyph onAccent={isDark} kind="moon" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Auth Card */}
      <div className="relative mx-auto my-8 w-full max-w-[430px]">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_12px_40px_-12px_rgba(16,24,40,0.12)] sm:p-8 dark:border-white/10 dark:bg-[#13161E] dark:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.5)]">
          <div className="mb-6 space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <FacetedGlyph kind="shield-check" className="h-3.5 w-3.5" />
              HttpOnly JWT · Private Console
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Admin Sign In
            </h1>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Authenticate with your administrator credentials to access analytics, user quotas, and security controls.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            {/* Hidden bot honeypot — legitimate users never see or fill this */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="admin-company-field">Company</label>
              <input
                id="admin-company-field"
                name="company"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Administrator Email
              </label>
              <div className="relative">
                <FacetedGlyph kind="mail" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="admin@aihubtools.ma"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange focus:bg-white dark:border-white/10 dark:bg-[#0B0D12] dark:text-white dark:focus:border-brand-orange"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <div className="relative">
                <FacetedGlyph kind="lock" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-slate-900 outline-none transition-colors focus:border-brand-orange focus:bg-white dark:border-white/10 dark:bg-[#0B0D12] dark:text-white dark:focus:border-brand-orange"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? <FacetedGlyph kind="eye-off" className="h-4 w-4" /> : <FacetedGlyph kind="eye" className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-orange/25 transition-all hover:bg-brand-orange/90 disabled:opacity-60"
            >
              {submitting ? 'Signing in…' : 'Sign in to Admin Console'}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-[11px] text-slate-400 dark:border-white/10">
            <span>Firewall &amp; Brute-Force Protected</span>
            <span>HttpOnly JWT</span>
          </div>
        </div>
      </div>

      <p className="relative text-center text-[11px] text-slate-400">
        AIhubtools Private Administration · Unauthorized access attempts are logged.
      </p>
    </div>
  )
}
