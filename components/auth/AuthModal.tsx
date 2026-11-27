'use client'

import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { invalidateAuthMeCache } from '@/lib/client/auth-me'
import Image from 'next/image'
import { useApp } from '@/lib/store'

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, signIn, updateCurrentUser, resolvePendingAction } = useApp()
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'verify'>('login')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [infoNotice, setInfoNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Account recovery (Forgot password / username) state
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('')
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'reset'>('request')
  const [otpCode, setOtpCode] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
  const activePwd = mode === 'forgot' ? newPassword : password
  const pwdChecks = {
    length: activePwd.length >= 8,
    upper: /[A-Z]/.test(activePwd),
    lower: /[a-z]/.test(activePwd),
    number: /[0-9]/.test(activePwd),
    special: /[^A-Za-z0-9]/.test(activePwd),
  }
  const pwdScore = Object.values(pwdChecks).filter(Boolean).length
  const isStrongPassword = pwdScore === 5

  useEffect(() => {
    if (authModalOpen) {
      setMode('login')
      setUsername('')
      setEmail('')
      setPassword('')
      setShowPassword(false)
      setNameError(null)
      setInfoNotice(null)
      setSubmitting(false)
      setRecoveryIdentifier('')
      setRecoveryStep('request')
      setOtpCode('')
      setNewPassword('')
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

  const finishAuthAndClose = () => {
    setAuthModalOpen(false)
    setTimeout(() => resolvePendingAction(), 0)
  }

  const handleSignIn = async () => {
    if (submitting) return
    const name = username.trim()
    if (!name) {
      setNameError(mode === 'signup' ? 'Enter a username first.' : 'Enter your username or email first.')
      return
    }
    const clean = name.toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (mode === 'signup') {
      if (name.includes('@')) {
        setNameError('Enter a username (not an email) — it will be your @profile handle.')
        return
      }
      if (clean.length < 2 || clean.length > 24) {
        setNameError('Username must be 2–24 letters, numbers, or underscores.')
        return
      }
      if (!isEmailValid) {
        setNameError('Enter a valid email address.')
        return
      }
    } else {
      const loginIsEmail = name.includes('@') && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(name)
      if (!loginIsEmail && clean.length < 2) {
        setNameError('Enter a valid username or email address.')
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
    setInfoNotice(null)
    setSubmitting(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: name,
          ...(mode === 'signup' ? { email: email.trim() } : {}),
          password,
          mode,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        user?: { username: string; displayName?: string; avatarUrl?: string; emailVerified?: boolean }
        verificationSent?: boolean
        error?: string
        code?: string
      }
      if (!res.ok || !data.user?.username) {
        setNameError(data.error || 'Authentication failed.')
        return
      }
      invalidateAuthMeCache()
      signIn(data.user.username, {
        skipSignupPing: true,
        displayName: data.user.displayName,
        avatarUrl: data.user.avatarUrl,
        emailVerified: data.user.emailVerified,
      })
      window.dispatchEvent(new Event('aihunt-auth-changed'))

      if (mode === 'signup' && data.verificationSent) {
        setOtpCode('')
        setInfoNotice(`We sent a 6-digit verification code to ${email.trim()}.`)
        setMode('verify')
        return
      }
      finishAuthAndClose()
    } catch {
      setNameError('Network error, please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRequestRecovery = async () => {
    if (submitting || recoveryIdentifier.trim().length < 2) return
    setSubmitting(true)
    setNameError(null)
    setInfoNotice(null)
    try {
      const res = await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: recoveryIdentifier.trim() }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        message?: string
        error?: string
      }
      if (!res.ok) {
        setNameError(data.error || 'Could not start account recovery.')
        return
      }
      setInfoNotice(data.message || 'Check your inbox for your 6-digit recovery code and username.')
      setRecoveryStep('reset')
    } catch {
      setNameError('Network error, please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmReset = async () => {
    if (submitting) return
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setNameError('Enter the 6-digit code from your email.')
      return
    }
    if (!isStrongPassword) {
      setNameError('Use a strong password: 8+ chars with uppercase, lowercase, number, and special character.')
      return
    }
    setSubmitting(true)
    setNameError(null)
    setInfoNotice(null)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: recoveryIdentifier.trim(),
          code: otpCode.trim(),
          newPassword,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        username?: string
        message?: string
        error?: string
      }
      if (!res.ok) {
        setNameError(data.error || 'Could not reset password.')
        return
      }
      if (data.username) setUsername(data.username)
      setPassword('')
      setNewPassword('')
      setOtpCode('')
      setRecoveryStep('request')
      setMode('login')
      setInfoNotice('Password updated! Sign in with your new password.')
    } catch {
      setNameError('Network error, please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmVerification = async () => {
    if (submitting) return
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setNameError('Enter the 6-digit verification code.')
      return
    }
    setSubmitting(true)
    setNameError(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', code: otpCode.trim() }),
      })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setNameError(data.error || 'Verification failed.')
        return
      }
      updateCurrentUser({ emailVerified: true })
      invalidateAuthMeCache()
      finishAuthAndClose()
    } catch {
      setNameError('Network error, please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResendVerification = async () => {
    if (submitting) return
    setSubmitting(true)
    setNameError(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send' }),
      })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok) {
        setNameError(data.error || 'Could not resend code.')
        return
      }
      setInfoNotice('A new 6-digit verification code was sent to your email.')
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
          className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label="Close"
        >
          <FacetedGlyph kind="close" className="h-4 w-4" />
        </button>

        <div className="relative p-8">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-border/50">
              <Image src="/logo.png" alt="AIHubTools" width={36} height={36} className="object-contain" />
            </div>
            <h2 className="font-heading text-xl font-bold text-foreground">
              {mode === 'forgot'
                ? 'Recover Your Account'
                : mode === 'verify'
                  ? 'Verify Your Email'
                  : 'Join AIHubTools'}
            </h2>
            <p className="mt-1 text-center text-sm text-muted-foreground">
              {mode === 'forgot'
                ? 'Get your @username and a 6-digit password reset code via email.'
                : mode === 'verify'
                  ? 'Confirm your email for calendar reminders and voucher alerts.'
                  : 'Sign in to upvote, bookmark, and submit.'}
            </p>
          </div>

          {(mode === 'login' || mode === 'signup') && (
            <div className="mb-4 flex rounded-lg border border-border bg-muted/40 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => { setMode('login'); setNameError(null); setInfoNotice(null) }}
                className={`flex-1 rounded-md py-1.5 transition-colors ${
                  mode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setNameError(null); setInfoNotice(null) }}
                className={`flex-1 rounded-md py-1.5 transition-colors ${
                  mode === 'signup' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {infoNotice && (
            <div className="mb-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-left text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {infoNotice}
            </div>
          )}

          {/* MODE: LOGIN / SIGNUP */}
          {(mode === 'login' || mode === 'signup') && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handleSignIn()
              }}
              className="space-y-3"
            >
              <label htmlFor="auth-username" className="sr-only">
                {mode === 'signup' ? 'Username' : 'Username or email'}
              </label>
              <input
                id="auth-username"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setNameError(null) }}
                placeholder={mode === 'signup' ? 'Username (your @profile handle)' : 'Username or email'}
                maxLength={mode === 'signup' ? 24 : 120}
                autoComplete="username"
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 pr-14 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

              {mode === 'login' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot')
                      setRecoveryStep('request')
                      setRecoveryIdentifier(username.trim())
                      setNameError(null)
                      setInfoNotice(null)
                    }}
                    className="text-xs font-medium text-brand-orange hover:underline"
                  >
                    Forgot password or username?
                  </button>
                </div>
              )}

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
                <p className="text-left text-xs text-red-500" role="alert">{nameError}</p>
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
          )}

          {/* MODE: FORGOT PASSWORD / ACCOUNT RECOVERY */}
          {mode === 'forgot' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (recoveryStep === 'request') void handleRequestRecovery()
                else void handleConfirmReset()
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={recoveryIdentifier}
                onChange={(e) => { setRecoveryIdentifier(e.target.value); setNameError(null) }}
                placeholder="Your email address or username"
                maxLength={120}
                disabled={recoveryStep === 'reset'}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                autoFocus
              />

              {recoveryStep === 'reset' && (
                <>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => { setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setNameError(null) }}
                    placeholder="6-digit recovery code from email"
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm tracking-[0.2em] text-foreground placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => { setNewPassword(e.target.value); setNameError(null) }}
                      placeholder="New strong password (8+ chars)"
                      maxLength={128}
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 pr-14 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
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
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRequestRecovery()}
                      className="font-medium text-brand-orange hover:underline disabled:opacity-50"
                    >
                      Resend code
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRecoveryStep('request'); setOtpCode(''); setNameError(null) }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      Change email/username
                    </button>
                  </div>
                </>
              )}

              {nameError && <p className="text-left text-xs text-red-500" role="alert">{nameError}</p>}

              <button
                type="submit"
                disabled={
                  submitting ||
                  recoveryIdentifier.trim().length < 2 ||
                  (recoveryStep === 'reset' && (otpCode.length !== 6 || !isStrongPassword))
                }
                className="btn-primary w-full"
              >
                {submitting
                  ? 'Please wait...'
                  : recoveryStep === 'request'
                    ? 'Send Recovery Code'
                    : 'Reset Password'}
              </button>

              <button
                type="button"
                onClick={() => { setMode('login'); setNameError(null); setInfoNotice(null) }}
                className="liquid-glass-btn inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold text-foreground transition-all hover:text-brand-orange"
              >
                <FacetedGlyph kind="chevron-left" className="h-3.5 w-3.5" />
                Back to Sign in
              </button>
            </form>
          )}

          {/* MODE: EMAIL VERIFICATION (6-DIGIT OTP) */}
          {mode === 'verify' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handleConfirmVerification()
              }}
              className="space-y-3"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => { setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setNameError(null) }}
                placeholder="Enter 6-digit code"
                autoFocus
                className="flex h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.3em] text-foreground placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {nameError && <p className="text-left text-xs text-red-500" role="alert">{nameError}</p>}

              <button
                type="submit"
                disabled={submitting || otpCode.length !== 6}
                className="btn-primary w-full"
              >
                {submitting ? 'Verifying...' : 'Verify Email'}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleResendVerification()}
                  className="font-medium text-brand-orange hover:underline disabled:opacity-50"
                >
                  Resend code
                </button>
                <button
                  type="button"
                  onClick={finishAuthAndClose}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Skip for now →
                </button>
              </div>
            </form>
          )}

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Your account &amp; AI quota stay synced across browsers.
          </p>
        </div>
      </div>
    </div>
  )
}
