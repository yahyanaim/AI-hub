'use client'

import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { invalidateAuthMeCache } from '@/lib/client/auth-me'
import Image from 'next/image'
import { useApp } from '@/lib/store'

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, signIn, resolvePendingAction } = useApp()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
  const pwdChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  }
  const pwdScore = Object.values(pwdChecks).filter(Boolean).length
  const isStrongPassword = pwdScore === 5

  useEffect(() => {
    if (authModalOpen) {
      setUsername('')
      setEmail('')
      setPassword('')
      setShowPassword(false)
      setNameError(null)
      setSubmitting(false)
    }
  }, [authModalOpen])

  useEffect(() => {
    if (!authModalOpen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalOpen(false)
    }
    window.addEventListener('keydown', onEsc)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onEsc)
      document.body.style.overflow = ''
    }
  }, [authModalOpen, setAuthModalOpen])

  if (!authModalOpen) return null

  const handleSignIn = async () => {
    if (submitting) return
    const name = username
    if (!name.trim()) {
      setNameError('Enter a username first.')
      return
    }
    const clean = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (clean.length < 2) {
      setNameError('Use at least 2 letters, numbers or underscores.')
      return
    }
    if (mode === 'signup') {
      if (name.includes('@')) {
        setNameError('Enter a username (not an email) — it will be your @profile handle.')
        return
      }
      if (!isEmailValid) {
        setNameError('Enter a valid email address.')
        return
      }
    }
    const minPwdLen = mode === 'signup' ? 8 : 6
    if (password.length < minPwdLen) {
      setNameError(`Password must be at least ${minPwdLen} characters.`)
      return
    }
    if (mode === 'signup' && !isStrongPassword) {
      setNameError(
        'Use a strong password: 8+ chars with uppercase, lowercase, number, and special character.'
      )
      return
    }
    setNameError(null)
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: name.trim(),
          ...(mode === 'signup' ? { email: email.trim() } : {}),
          password,
          mode,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        user?: { username: string; displayName?: string }
        error?: string
        code?: string
      }
      if (!res.ok || !data.user?.username) {
        if (data.code === 'account-not-migrated') {
          setMode('signup')
        }
        setNameError(data.error || 'Authentication failed.')
        return
      }
      invalidateAuthMeCache()
      signIn(data.user.username, {
        skipSignupPing: true,
        displayName: data.user.displayName,
      })
      window.dispatchEvent(new Event('aihunt-auth-changed'))
      setAuthModalOpen(false)
      setTimeout(() => resolvePendingAction(), 0)
    } catch {
      setNameError('Network error, please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in"
        onClick={() => setAuthModalOpen(false)}
      />
      <div className="liquid-glass-modal relative w-full max-w-md overflow-hidden rounded-3xl animate-slide-up">
        <div className="pointer-events-none absolute -left-20 -top-20 h-60 w-60 rounded-full bg-brand-orange/10 blur-[100px]" />
        <button
          onClick={() => setAuthModalOpen(false)}
          className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          aria-label="Close"
        >
          <FacetedGlyph kind="close" className="h-4 w-4" />
        </button>

        <div className="relative p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-border/50">
              <Image src="/logo.png" alt="AI Hunt" width={36} height={36} className="object-contain" />
            </div>
            <h2 className="font-heading text-xl font-bold text-foreground">
              Join AI Hunt
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in to upvote, bookmark, and submit.
            </p>
          </div>

          <div className="mb-4 flex rounded-lg border border-border bg-muted/40 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => { setMode('login'); setNameError(null) }}
              className={`flex-1 rounded-md py-1.5 transition-colors ${
                mode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('signup'); setNameError(null) }}
              className={`flex-1 rounded-md py-1.5 transition-colors ${
                mode === 'signup' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Create account
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void handleSignIn()
            }}
            className="space-y-3"
          >
            <label htmlFor="auth-username" className="sr-only">Username</label>
            <input
              id="auth-username"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setNameError(null) }}
              placeholder={mode === 'signup' ? 'Username (your @profile handle)' : 'Username'}
              maxLength={32}
              autoComplete="username"
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-input"
              autoFocus
            />
            {mode === 'signup' && (
              <>
                <label htmlFor="auth-email" className="sr-only">Email</label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setNameError(null) }}
                  placeholder="Email address (you@example.com)"
                  maxLength={120}
                  autoComplete="email"
                  required
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-input"
                />
              </>
            )}
            <label htmlFor="auth-password" className="sr-only">Password</label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => { setPassword(e.target.value); setNameError(null) }}
                placeholder={mode === 'signup' ? 'Strong password (8+ chars)' : 'Password'}
                maxLength={128}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 pr-14 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-input"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {mode === 'signup' && (
              <div className="rounded-lg border border-border/70 bg-muted/30 p-2.5 text-[11px]">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-muted-foreground">Password strength</span>
                  <span
                    className={
                      pwdScore === 5
                        ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                        : pwdScore >= 3
                          ? 'font-semibold text-amber-600 dark:text-amber-400'
                          : 'font-semibold text-muted-foreground'
                    }
                  >
                    {pwdScore === 0 ? 'Required' : pwdScore <= 2 ? 'Weak' : pwdScore <= 4 ? 'Medium' : 'Strong'}
                  </span>
                </div>
                <div className="mb-2 grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((bar) => (
                    <span
                      key={bar}
                      className={`h-1 rounded-full transition-colors ${
                        pwdScore >= bar
                          ? pwdScore === 5
                            ? 'bg-emerald-500'
                            : pwdScore >= 3
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          : 'bg-border'
                      }`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                  <span className={pwdChecks.length ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                    {pwdChecks.length ? '✓' : '•'} 8+ characters
                  </span>
                  <span className={pwdChecks.upper ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                    {pwdChecks.upper ? '✓' : '•'} Uppercase (A–Z)
                  </span>
                  <span className={pwdChecks.lower ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                    {pwdChecks.lower ? '✓' : '•'} Lowercase (a–z)
                  </span>
                  <span className={pwdChecks.number ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                    {pwdChecks.number ? '✓' : '•'} Number (0–9)
                  </span>
                  <span className={`col-span-2 ${pwdChecks.special ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                    {pwdChecks.special ? '✓' : '•'} Special character (!@#$%^&*)
                  </span>
                </div>
              </div>
            )}
            {nameError && (
              <p className="text-xs text-red-500" role="alert">{nameError}</p>
            )}
            <button
              type="submit"
              disabled={
                !username.trim() ||
                (mode === 'signup' ? !isEmailValid || !isStrongPassword : password.length < 6) ||
                submitting
              }
              className="btn-primary w-full"
            >
              <FacetedGlyph onAccent kind="sparkles" className="h-4 w-4" />
              {submitting ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Your account &amp; AI quota stay synced across browsers.
          </p>
        </div>
      </div>
    </div>
  )
}
