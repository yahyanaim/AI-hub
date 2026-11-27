'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

type VerifyStep = 'email' | 'code' | 'verified'

const OTP_LENGTH = 6
const RESEND_COOLDOWN_SEC = 60
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function EmailVerificationModal({
  open,
  initialEmail,
  notice,
  onClose,
  onEmailSaved,
  onVerified,
}: {
  open: boolean
  initialEmail: string | null
  notice?: string | null
  onClose: () => void
  onEmailSaved: (email: string) => void
  onVerified: (email: string) => void
}) {
  const [step, setStep] = useState<VerifyStep>('email')
  const [emailDraft, setEmailDraft] = useState('')
  const [editingEmail, setEditingEmail] = useState(false)
  const [activeEmail, setActiveEmail] = useState('')
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  const emailInputRef = useRef<HTMLInputElement>(null)
  const digitRefs = useRef<Array<HTMLInputElement | null>>([])
  const lastAutoSubmittedRef = useRef<string | null>(null)
  const wasOpenRef = useRef(false)

  // Reset modal state cleanly ONLY on open: false -> true (never clobber step when onEmailSaved updates initialEmail)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      return
    }
    if (wasOpenRef.current) return
    wasOpenRef.current = true
    const clean = (initialEmail || '').trim().toLowerCase()
    setStep('email')
    setActiveEmail(clean)
    setEmailDraft(clean)
    setEditingEmail(!clean)
    setDigits(Array(OTP_LENGTH).fill(''))
    setError(null)
    setInfo(notice || null)
    setBusy(false)
    setCooldown(0)
    lastAutoSubmittedRef.current = null
  }, [open, initialEmail, notice])

  // Escape key closes modal unless request is in flight
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, busy, onClose])

  // Focus appropriate input on step transition
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      if (step === 'email' && editingEmail) {
        emailInputRef.current?.focus()
      } else if (step === 'code') {
        digitRefs.current[0]?.focus()
      }
    }, 60)
    return () => clearTimeout(t)
  }, [open, step, editingEmail])

  // 1-second resend cooldown ticker
  useEffect(() => {
    if (!open || cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [open, cooldown])

  const sendOtpCode = useCallback(async (targetEmail: string, needsSaveFirst: boolean) => {
    const clean = targetEmail.trim().toLowerCase()
    if (!EMAIL_RE.test(clean)) {
      setError('Please enter a valid email address.')
      return
    }
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (needsSaveFirst) {
        const saveRes = await fetch('/api/auth/email', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: clean }),
        })
        const saveJson = (await saveRes.json().catch(() => ({}))) as {
          ok?: boolean
          email?: string
          error?: string
        }
        if (!saveRes.ok) {
          setError(saveJson.error || 'Could not save this email address.')
          return
        }
        const saved = (saveJson.email || clean).trim().toLowerCase()
        setActiveEmail(saved)
        setEmailDraft(saved)
        setEditingEmail(false)
        onEmailSaved(saved)
      }

      const sendRes = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send' }),
      })
      const sendJson = (await sendRes.json().catch(() => ({}))) as {
        ok?: boolean
        sent?: boolean
        alreadyVerified?: boolean
        error?: string
      }

      if (!sendRes.ok) {
        setError(sendJson.error || 'Could not send verification code. Please try again.')
        return
      }

      if (sendJson.alreadyVerified) {
        setStep('verified')
        onVerified(clean)
        return
      }

      if (sendJson.sent === false) {
        setError(
          sendJson.error ||
            'Email delivery is temporarily unavailable. Please try again in a few minutes.'
        )
        return
      }

      setDigits(Array(OTP_LENGTH).fill(''))
      lastAutoSubmittedRef.current = null
      setCooldown(RESEND_COOLDOWN_SEC)
      setStep('code')
      setInfo(`We sent a 6-digit verification code to ${clean}.`)
    } catch {
      setError('Network error while sending code. Please check your connection.')
    } finally {
      setBusy(false)
    }
  }, [onEmailSaved, onVerified])

  const confirmOtpCode = useCallback(async (codeValue: string) => {
    const cleanCode = codeValue.replace(/\D/g, '')
    if (cleanCode.length !== OTP_LENGTH || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', code: cleanCode }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
      }
      if (!res.ok) {
        setError(json.error || 'Invalid or expired code. Please try again.')
        setDigits(Array(OTP_LENGTH).fill(''))
        setTimeout(() => digitRefs.current[0]?.focus(), 30)
        return
      }
      setStep('verified')
      onVerified(activeEmail)
    } catch {
      setError('Network error verifying code. Please try again.')
    } finally {
      setBusy(false)
    }
  }, [activeEmail, busy, onVerified])

  // Auto-submit once all 6 digits are entered (guarded against loops on rejection)
  const joinedCode = digits.join('')
  useEffect(() => {
    if (
      step === 'code' &&
      joinedCode.length === OTP_LENGTH &&
      !busy &&
      lastAutoSubmittedRef.current !== joinedCode
    ) {
      lastAutoSubmittedRef.current = joinedCode
      void confirmOtpCode(joinedCode)
    }
  }, [step, joinedCode, busy, confirmOtpCode])

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '')
    setError(null)
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      return
    }
    // Support pasting or autofilling multiple digits into any box
    if (cleaned.length > 1) {
      const slice = cleaned.slice(0, OTP_LENGTH)
      const next = Array(OTP_LENGTH).fill('')
      for (let i = 0; i < slice.length; i++) {
        next[i] = slice[i]!
      }
      setDigits(next)
      const focusIdx = Math.min(slice.length, OTP_LENGTH - 1)
      digitRefs.current[focusIdx]?.focus()
      return
    }
    setDigits((prev) => {
      const next = [...prev]
      next[index] = cleaned
      return next
    })
    if (index < OTP_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus()
    }
  }

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev]
          next[index] = ''
          return next
        })
      } else if (index > 0) {
        setDigits((prev) => {
          const next = [...prev]
          next[index - 1] = ''
          return next
        })
        digitRefs.current[index - 1]?.focus()
      }
      e.preventDefault()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      digitRefs.current[index - 1]?.focus()
      e.preventDefault()
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      digitRefs.current[index + 1]?.focus()
      e.preventDefault()
    }
  }

  const handleDigitPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH)
    if (!pasted) return
    e.preventDefault()
    setError(null)
    const next = Array(OTP_LENGTH).fill('')
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i]!
    }
    setDigits(next)
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1)
    digitRefs.current[focusIdx]?.focus()
  }

  if (!open) return null

  const needsSaveBeforeSend =
    editingEmail ||
    !activeEmail ||
    emailDraft.trim().toLowerCase() !== activeEmail.trim().toLowerCase()

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verify your email address"
      className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={() => {
          if (!busy) onClose()
        }}
      />

      <div className="liquid-glass-modal relative w-full max-w-md overflow-hidden rounded-3xl animate-slide-up">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/60 bg-gradient-to-b from-white/60 to-transparent px-6 py-4 dark:border-white/10 dark:from-white/[0.04]">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl',
                step === 'verified'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-brand-orange/12 text-brand-orange'
              )}
            >
              <FacetedGlyph
                kind={step === 'verified' ? 'check-circle' : 'mail'}
                className="h-5 w-5"
              />
            </span>
            <div className="min-w-0">
              <h2 className="font-heading text-base font-bold tracking-tight text-foreground">
                {step === 'verified'
                  ? 'Email Verified'
                  : step === 'code'
                    ? 'Enter Verification Code'
                    : activeEmail && !editingEmail
                      ? 'Verify Your Email'
                      : 'Add & Verify Email'}
              </h2>
              <p className="text-left text-[11.5px] text-muted-foreground">
                {step === 'verified'
                  ? 'Your account verification badge is now active.'
                  : step === 'code'
                    ? 'Check your inbox for the 6-digit OTP code.'
                    : 'Unlock your verified badge & calendar reminders.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="liquid-glass-control inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {/* STEP 1: Confirm or Enter Email */}
          {step === 'email' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void sendOtpCode(needsSaveBeforeSend ? emailDraft : activeEmail, needsSaveBeforeSend)
              }}
              className="space-y-4"
            >
              {info && (
                <p className="rounded-xl border border-brand-orange/25 bg-brand-orange/10 px-3.5 py-2.5 text-left text-xs font-medium text-foreground">
                  {info}
                </p>
              )}

              {activeEmail && !editingEmail ? (
                <div className="rounded-2xl border border-white/75 bg-white/55 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-left text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                        Account Email
                      </p>
                      <p className="mt-0.5 truncate text-left text-sm font-semibold text-foreground">
                        {activeEmail}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingEmail(true)
                        setEmailDraft(activeEmail)
                        setError(null)
                      }}
                      className="liquid-glass-btn h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-semibold text-foreground hover:text-brand-orange"
                    >
                      Change
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="verify-modal-email"
                    className="block text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                  >
                    Email Address
                  </label>
                  <input
                    ref={emailInputRef}
                    id="verify-modal-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={emailDraft}
                    onChange={(e) => {
                      setEmailDraft(e.target.value)
                      setError(null)
                    }}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition-colors focus:border-brand-orange"
                  />
                  <p className="text-left text-[11px] text-muted-foreground">
                    We&apos;ll send a single 6-digit code valid for 15 minutes.
                  </p>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-500/25 bg-rose-500/12 px-3.5 py-2.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="liquid-glass-btn h-9 rounded-full px-4 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || (needsSaveBeforeSend && !EMAIL_RE.test(emailDraft.trim()))}
                  className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />
                      Sending…
                    </>
                  ) : needsSaveBeforeSend ? (
                    'Save & Send Code'
                  ) : (
                    'Send 6-Digit Code'
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: 6-Digit OTP Entry */}
          {step === 'code' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void confirmOtpCode(joinedCode)
              }}
              className="space-y-4"
            >
              <div className="rounded-2xl border border-white/75 bg-white/55 px-4 py-3 text-left dark:border-white/10 dark:bg-white/[0.04]">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Code sent to{' '}
                  <strong className="font-semibold text-foreground">{activeEmail}</strong>.
                  Check your inbox (or spam folder) and enter the 6 digits below.
                </p>
              </div>

              {/* 6 Individual OTP Digit Boxes */}
              <div className="flex items-center justify-between gap-2" role="group" aria-label="6-digit verification code">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      digitRefs.current[idx] = el
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    disabled={busy}
                    value={digit}
                    aria-label={`Digit ${idx + 1}`}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    onPaste={handleDigitPaste}
                    className={cn(
                      'h-12 w-full min-w-0 rounded-xl border bg-background text-center font-mono text-lg font-bold text-foreground outline-none transition-all',
                      error
                        ? 'border-rose-500/60 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                        : digit
                          ? 'border-brand-orange/70 ring-1 ring-brand-orange/20 focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/25'
                          : 'border-input focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/25'
                    )}
                  />
                ))}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-500/25 bg-rose-500/12 px-3.5 py-2.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}

              {/* Resend + Switch Email Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setStep('email')
                    setEditingEmail(true)
                    setError(null)
                    setInfo(null)
                  }}
                  className="font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Use a different email
                </button>
                <button
                  type="button"
                  disabled={busy || cooldown > 0}
                  onClick={() => void sendOtpCode(activeEmail, false)}
                  className="font-semibold text-brand-orange transition-opacity hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-white/60 pt-4 dark:border-white/10">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="liquid-glass-btn h-9 rounded-full px-4 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || joinedCode.length !== OTP_LENGTH}
                  className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-semibold disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />
                      Verifying…
                    </>
                  ) : (
                    'Verify Email'
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Verified Success State */}
          {step === 'verified' && (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 shadow-sm dark:text-emerald-400">
                <FacetedGlyph kind="check-circle" className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <p className="font-heading text-base font-bold text-foreground">
                  You&apos;re verified!
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">{activeEmail}</strong> is confirmed and your
                  verification badge is now displayed next to your name.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="btn-primary inline-flex h-9 items-center justify-center rounded-full px-6 text-xs font-semibold"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
