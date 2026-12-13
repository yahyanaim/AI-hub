'use client'
import { useState, useEffect } from 'react'
import type { status } from '@/lib/server/monid/quota'
import { getKit } from '@/lib/kits/catalog'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

type Snapshot = Awaited<ReturnType<typeof status>>
const button =
  'liquid-glass-control inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50'
export default function MonidPanel() {
  const [data, setData] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function load(disabled?: boolean) {
    setBusy(true)
    setError(false)
    try {
      const result = await fetch('/api/admin/monid', {
        cache: 'no-store',
        ...(disabled === undefined
          ? {}
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ disabled }),
            }),
      })
      if (!result.ok) throw Error()
      setData(await result.json())
    } catch {
      setError(true)
      setData(undefined)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  const blocks =
    data &&
    ([
      ['Rolling hour', data.hour, data.limits.hour],
      ['Today · UTC', data.day, data.limits.day],
      ['All free · UTC', data.all, data.limits.all],
    ] as const)
  return (
    <section className="liquid-glass-card space-y-4 rounded-2xl p-5" aria-label="Monid monitoring">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto flex items-center gap-2 font-heading font-bold">
          <FacetedGlyph kind="share" />
          Monid · Social Media Tools
        </h2>
        <button className={button} disabled={busy} onClick={() => void load()}>
          Refresh
        </button>
        {data && (
          <button
            className={button}
            disabled={busy}
            onClick={() => {
              if (
                !data.disabled ||
                window.confirm('Resume Monid lookups within the configured limits?')
              )
                void load(!data.disabled)
            }}
          >
            <FacetedGlyph kind={data.disabled ? 'unlock' : 'lock'} size={15} />
            {data.disabled ? 'Release emergency stop' : 'Disable Monid'}
          </button>
        )}
      </div>
      {error && (
        <p role="alert">Redis or admin session unavailable. Refresh to verify the switch.</p>
      )}
      {busy && <p role="status">Checking availability…</p>}
      {data && (
        <>
          <p className="text-xs text-muted-foreground">
            {data.disabled
              ? 'Emergency stop active'
              : data.enabled
                ? 'Enabled'
                : 'Disabled by configuration'}{' '}
            · Circuit {data.breaker ? 'open for ' + data.breaker + 's' : 'closed'} · Local
            reservations only. Usage outside AIHubTools is excluded.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {blocks?.map(([name, n, cap]) => (
              <div key={name} className="liquid-glass-control rounded-xl p-4 text-sm">
                <p className="text-xs text-muted-foreground">{name}</p>
                <strong className="my-1 block text-xl">
                  {n} / {cap}
                </strong>
                {Math.max(0, cap - n)} remaining
              </div>
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            {[
              ['Cache hit rate', data.ratio === null ? '—' : data.ratio + '%'],
              ['Deduplicated', data.joined],
              ['Blocked', data.blocked],
              ['API errors', data.errors],
              ['Mean lookup', data.average === null ? '—' : data.average + ' ms'],
            ].map(([key, v]) => (
              <div key={key}>
                <dt className="text-xs text-muted-foreground">{key}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">
              {Object.entries(data.platforms)
                .map(([k, v]) => k + ' ' + v)
                .join(' · ')}{' '}
              · Tool usage
            </summary>
            <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {Object.entries(data.tools).map(([key, n]) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt>{getKit(key)?.name}</dt>
                  <dd>{n}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </section>
  )
}
