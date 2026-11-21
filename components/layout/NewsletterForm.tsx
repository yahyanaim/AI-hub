'use client'

import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

type Status = 'idle' | 'loading' | 'done' | 'error'

export function NewsletterForm({
  dark = false,
  variant,
}: {
  dark?: boolean
  variant?: 'default' | 'dark' | 'sunset'
}) {
  const mode = variant ?? (dark ? 'dark' : 'default')
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const value = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setStatus('error')
      setMessage('Please enter a valid email address.')
      return
    }
    setStatus('loading')
    setMessage('')
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value }),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) throw new Error(data.message || 'Subscription failed. Try again.')
      setStatus('done')
      setMessage(data.message || 'Subscribed! Check your inbox to confirm.')
      setEmail('')
    } catch (err) {
      setStatus('error')
      setMessage(err instanceof Error ? err.message : 'Something went wrong.')
    }
  }

  if (mode === 'sunset') {
    return (
      <form onSubmit={handleSubmit} className="w-full" aria-label="Newsletter signup">
        {/* Compact unified inline capsule — sits naturally in a footer column without a heavy card */}
        <div className="flex items-center gap-1.5 rounded-xl border border-white/40 bg-black/25 p-1 backdrop-blur-sm transition-colors focus-within:border-white focus-within:ring-2 focus-within:ring-white/35 forced-colors:border-[ButtonText] forced-colors:bg-[Field]">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={status === 'loading' || status === 'done'}
            aria-label="Email address"
            className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm text-white placeholder:text-white/70 focus:outline-none disabled:opacity-60 forced-colors:text-[FieldText]"
          />
          <button
            type="submit"
            disabled={status === 'loading' || status === 'done'}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0B1220] px-3.5 text-xs font-semibold text-white transition-all hover:bg-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] disabled:opacity-60"
          >
            {status === 'loading' ? (
              <FacetedGlyph onAccent kind="spinner" className="h-3.5 w-3.5 animate-spin" />
            ) : status === 'done' ? (
              <FacetedGlyph onAccent kind="check" className="h-3.5 w-3.5" />
            ) : (
              <FacetedGlyph onAccent kind="send" className="h-3.5 w-3.5" />
            )}
            <span>{status === 'done' ? 'Joined' : 'Subscribe'}</span>
          </button>
        </div>
        {message && (
          <p
            role={status === 'error' ? 'alert' : 'status'}
            className="mt-2 flex w-fit items-center gap-1.5 rounded-md bg-black/35 px-2.5 py-1 text-left text-xs font-medium text-white backdrop-blur-sm"
          >
            {status === 'error' ? (
              <FacetedGlyph kind="alert" onAccent className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <FacetedGlyph kind="check" onAccent className="h-3.5 w-3.5 shrink-0" />
            )}
            {message}
          </p>
        )}
      </form>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-md" aria-label="Newsletter signup">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          disabled={status === 'loading' || status === 'done'}
          aria-label="Email address"
          className={
            mode === 'dark'
              ? 'h-10 w-full rounded-xl border border-white/15 bg-white/10 px-4 text-sm text-white placeholder:text-white/40 focus:border-brand-orange/70 focus:outline-none focus:ring-2 focus:ring-brand-orange/30 disabled:opacity-60'
              : 'h-10 w-full rounded-xl border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-brand-orange/60 focus:outline-none focus:ring-2 focus:ring-brand-orange/20 disabled:opacity-60'
          }
        />
        <button
          type="submit"
          disabled={status === 'loading' || status === 'done'}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-orange px-5 text-sm font-semibold text-white transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
        >
          {status === 'loading' ? (
            <FacetedGlyph onAccent kind="spinner" className="h-4 w-4 animate-spin" />
          ) : status === 'done' ? (
            <FacetedGlyph onAccent kind="check" className="h-4 w-4" />
          ) : (
            <FacetedGlyph onAccent kind="send" className="h-4 w-4" />
          )}
          {status === 'done' ? 'Subscribed' : 'Subscribe'}
        </button>
      </div>
      {message && (
        <p
          role={status === 'error' ? 'alert' : 'status'}
          className={`mt-2 flex items-center gap-1.5 text-xs ${status === 'error' ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}`}
        >
          {status === 'error' && <FacetedGlyph kind="alert" className="h-3.5 w-3.5" />}
          {message}
        </p>
      )}
    </form>
  )
}
