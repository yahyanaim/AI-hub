'use client'
import { useEffect, useRef, useState, useMemo } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { getTurnstileHeaders } from '@/lib/client/turnstile'
import {
  isSocialSlug,
  socialTools,
  type SocialResult,
  type SocialSlug,
  type SocialField,
} from '@/lib/kits/social-media/catalog'
import { rowText, saveRows } from '@/lib/kits/social-media/export'
import type { Kit } from '@/lib/kits/types'

const labels: Record<SocialField, string> = {
  query: 'Search keywords',
  video: 'YouTube video URL or ID',
  channel: 'Channel URL, @handle or channel ID',
  creator: 'TikTok profile URL or @username',
  clip: 'TikTok video URL or numeric ID',
  post: 'Reddit post URL or ID',
  community: 'Subreddit name or URL',
  user: 'Reddit username or profile URL',
}
const errors: Record<string, string> = {
  disabled: 'Online lookups are currently disabled. Please check back later.',
  unverified: 'We could not verify this free tool. The lookup has been stopped.',
  quota:
    'The shared free allowance is exhausted. Try a previously cached lookup or come back later.',
  rate: 'You have reached the lookup limit. Please try again later.',
  busy: 'This tool is busy. Please try again in a few minutes.',
  offline: 'The lookup service is temporarily unavailable.',
  timeout: 'The provider took too long to respond. Please try again later.',
  forbidden: 'Browser verification failed. Refresh the page and try again.',
  provider: 'The provider did not return a supported public result.',
}
const control =
  'liquid-glass-control inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50'
const fieldClass =
  'liquid-glass-control min-w-0 rounded-xl bg-transparent px-4 py-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-brand-orange/60'
export default function SocialWorkbench({
  kit,
  onStatus,
}: {
  kit: Kit
  onStatus: (s: string) => void
}) {
  if (!isSocialSlug(kit.slug)) return null
  return <Lookup slug={kit.slug} name={kit.name} onStatus={onStatus} />
}
type Entry = { result: SocialResult; cached: boolean }
function Lookup({
  slug,
  name,
  onStatus,
}: {
  slug: SocialSlug
  name: string
  onStatus: (s: string) => void
}) {
  const { field, platform, group, description } = socialTools[slug]
  const [value, setValue] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('')
  const [entry, setEntry] = useState<Entry>()
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [alert, setAlert] = useState('')
  const [notice, setNotice] = useState('')
  const active = useRef<AbortController | null>(null)
  const rows = entry?.result.rows
  const metrics = useMemo(
    () => Array.from(new Set(rows?.flatMap((r) => Object.keys(r.metrics)))),
    [rows],
  )
  const visible = useMemo(() => {
    const list =
      rows?.filter((r) => rowText(r).toLowerCase().includes(filter.trim().toLowerCase())) ?? []
    if (sort) list.sort((a, b) => (b.metrics[sort] ?? -Infinity) - (a.metrics[sort] ?? -Infinity))
    return list
  }, [rows, filter, sort])
  const transcript = group === 'transcript'
  const pageCount = transcript ? 1 : Math.ceil(visible.length / 10)
  const displayed = transcript ? visible : visible.slice((page - 1) * 10, page * 10)
  const action =
    field === 'query'
      ? 'Search'
      : transcript
        ? 'Get transcript'
        : group === 'comments'
          ? 'Get comments'
          : group === 'search'
            ? 'Explore'
            : 'View details'
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    onStatus(
      busy
        ? 'Looking up…'
        : entry
          ? (entry.cached ? 'Cached' : 'Retrieved') +
            ' · ' +
            new Date(entry.result.fetchedAt).toLocaleString()
          : 'Ready',
    )
  }, [busy, entry, onStatus])
  function resetView() {
    setFilter('')
    setSort('')
    setAlert('')
    setNotice('')
  }
  async function run() {
    if (busy || active.current || !value.trim()) return
    resetView()
    setPage(1)
    if (entry) return
    if (!navigator.onLine) {
      setAlert('Connect to the internet to use this tool.')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    try {
      const signal = controller.signal
      const guard = await getTurnstileHeaders({ action: 'social', signal })
      const response = await fetch('/api/kits/social-media', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', ...guard },
        body: JSON.stringify({ slug, value }),
      })
      const data = await response.json()
      if (!response.ok) {
        setAlert(
          data.error === 'input'
            ? 'Check your input. Use a valid ' + labels[field].toLowerCase() + '.'
            : errors[data.error] || 'Lookup unavailable. Please try again later.',
        )
        return
      }
      setEntry(data)
    } catch {
      if (!controller.signal.aborted)
        setAlert('Could not complete this lookup. Check your connection or browser verification.')
    } finally {
      active.current = null
      setBusy(false)
    }
  }
  async function exportData(type: 'copy' | 'csv' | 'json' | 'txt' | 'pdf') {
    setAlert('')
    setNotice('')
    setExporting(true)
    try {
      if (type === 'copy') {
        await navigator.clipboard.writeText(visible.map(rowText).join('\n\n'))
        setNotice('Copied to clipboard.')
      } else {
        await saveRows(visible, name, type)
        setNotice(type.toUpperCase() + ' export ready.')
      }
    } catch {
      setAlert('Export failed. Check browser permissions or try another format.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <form
          className="liquid-glass-card space-y-4 rounded-2xl p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault()
            void run()
          }}
        >
          <div className="flex items-center gap-3">
            <span className="liquid-glass-control flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
              <FacetedGlyph
                kind={
                  transcript
                    ? 'file'
                    : group === 'comments'
                      ? 'message'
                      : group === 'search'
                        ? 'search'
                        : 'bar-chart'
                }
                size={25}
              />
            </span>
            <div>
              <h2 className="font-heading text-base font-bold">
                {action} · {platform}
              </h2>
              <p className="text-sm text-muted-foreground">{description}</p>
            </div>
          </div>
          <div>
            <label htmlFor="lookup" className="mb-2 block text-sm font-semibold">
              {labels[field]}
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="lookup"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className={fieldClass + ' w-full flex-1'}
                maxLength={field === 'query' ? 120 : 512}
                disabled={busy}
                required
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  setEntry(undefined)
                  setPage(1)
                  resetView()
                }}
              />
              <button
                className="liquid-glass-btn-accent inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold disabled:opacity-80"
                disabled={!value.trim() || busy}
              >
                <FacetedGlyph kind={field === 'query' ? 'search' : 'arrow'} onAccent size={16} />
                {busy ? 'Looking up…' : action}
              </button>
            </div>
          </div>
          <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
            <FacetedGlyph kind="info" size={15} className="mt-0.5" />
            <span>
              Internet required. Your lookup goes to Monid through AIHubTools. Public results may be
              cached for up to seven days. Use only content you have permission to reuse.
            </span>
          </p>
        </form>
        {busy && slug === 'reddit-search' && (
          <p role="status" className="text-sm text-muted-foreground">
            Searching Reddit… Slow responses can take about 40 seconds.
          </p>
        )}
        {alert && (
          <p
            role="alert"
            className="rounded-xl border border-brand-orange/30 bg-brand-orange/5 p-4 text-sm"
          >
            {alert}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
        {busy ? (
          <div role="status" aria-label="Loading results" className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl bg-muted-foreground/10 motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : !entry ? null : !rows?.length ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            No public results found.
          </p>
        ) : (
          <section className="space-y-4" aria-label="Results">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-heading text-base font-bold">
                {transcript ? 'Transcript' : 'Results'} · {visible.length}
              </h2>
              {(
                ['copy', 'csv', 'json', ...(transcript ? (['txt', 'pdf'] as const) : [])] as const
              ).map((ext) => (
                <button
                  key={ext}
                  disabled={exporting || !visible.length}
                  className={control}
                  onClick={() => void exportData(ext)}
                >
                  <FacetedGlyph kind={ext === 'copy' ? 'copy' : 'download'} size={14} />
                  {ext === 'copy' ? 'Copy' : ext.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <input
                className={fieldClass + ' w-full flex-auto sm:w-auto'}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value)
                  setPage(1)
                }}
                type="search"
                placeholder="Filter results…"
                aria-label="Filter results"
              />
              {!!metrics.length && (
                <select
                  className={fieldClass + ' max-w-full'}
                  aria-label="Sort results"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value)
                    setPage(1)
                  }}
                >
                  <option value="">Original order</option>
                  {metrics.map((m) => (
                    <option key={m} value={m}>
                      {m} · High to low
                    </option>
                  ))}
                </select>
              )}
            </div>
            {!visible.length && (
              <p role="status" className="text-sm text-muted-foreground">
                No matches in these results.
              </p>
            )}
            {entry.result.source && transcript && (
              <a
                className="inline-flex items-center gap-1 text-sm text-brand-orange"
                href={entry.result.source}
                target="_blank"
                rel="noopener noreferrer nofollow"
              >
                Open on {platform}
                <FacetedGlyph kind="arrow" size={13} />
              </a>
            )}
            {transcript ? (
              <article className="liquid-glass-card space-y-2 rounded-2xl p-5">
                {displayed.map((row, i) => (
                  <p
                    key={i}
                    className="whitespace-pre-wrap break-words text-sm leading-7"
                    dir="auto"
                  >
                    {row.timestamp && (
                      <span className="me-3 text-xs text-muted-foreground">{row.timestamp}</span>
                    )}
                    {row.text}
                  </p>
                ))}
              </article>
            ) : (
              displayed.map((row, i) => (
                <article
                  key={i}
                  className="liquid-glass-card space-y-3 break-words rounded-2xl p-5"
                >
                  {row.title && (
                    <h3 dir="auto" className="font-heading text-base font-bold">
                      {row.title}
                    </h3>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                    {row.creator && <span dir="auto">{row.creator}</span>}
                    {row.community && <span>r/{row.community}</span>}
                    {row.published && <span>{row.published}</span>}
                    {row.url && (
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="ml-auto inline-flex items-center gap-1 text-brand-orange"
                      >
                        Open on {platform}
                        <FacetedGlyph kind="arrow" size={13} />
                      </a>
                    )}
                  </div>
                  {row.text && (
                    <p className="whitespace-pre-wrap text-sm leading-6" dir="auto">
                      {row.text}
                    </p>
                  )}
                  <dl className="flex flex-wrap gap-x-6 gap-y-2">
                    {Object.entries(row.metrics).map(([key, count]) => (
                      <div key={key}>
                        <dt className="text-xs text-muted-foreground">{key}</dt>
                        <dd className="text-base font-semibold tabular-nums">
                          {count.toLocaleString()}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))
            )}
          </section>
        )}
        {!busy && entry && pageCount > 1 && (
          <nav aria-label="Result pages" className="flex items-center justify-center gap-4 text-xs">
            <button className={control} disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            Page {page} of {pageCount}
            <button
              className={control}
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </div>
    </div>
  )
}
