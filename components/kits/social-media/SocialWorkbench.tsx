'use client'
import { useEffect, useRef, useState, useMemo } from 'react'
import Link from 'next/link'
import { Source, Transcript, ResultCard } from './SocialResults'
import { BatchInsights, ComparePanel } from './SocialInsights'
import { SocialArt } from './SocialArt'
import { hints, suggestions, formats, tools } from './presentation'
import styles from './social.module.css'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { getTurnstileHeaders } from '@/lib/client/turnstile'
import {
  isSocialSlug,
  socialTools,
  type SocialResult,
  type SocialSlug,
  type SocialField,
} from '@/lib/kits/social-media/catalog'
import { computeBatchSummary, engagementRate } from '@/lib/kits/social-media/analytics'
import { fillPost, missingPostId, redditPostId } from '@/lib/kits/social-media/reddit'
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
  timeout: 'Monid took too long to respond. Your input is still here. Try again in a moment.',
  forbidden: 'Browser verification failed. Refresh the page and try again.',
  provider: 'The provider did not return a supported public result.',
}
const control =
  'liquid-glass-control inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50'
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
type Entry = { result: SocialResult; cached: boolean; detailedPosts?: string[] }
type PostRequest = { id: string; busy: boolean; message?: string }

async function requestSocial(
  slug: SocialSlug,
  value: string,
  signal: AbortSignal,
): Promise<Entry | { error: string }> {
  if (!navigator.onLine) return { error: 'Connect to the internet to use this tool.' }
  try {
    const guard = await getTurnstileHeaders({ action: 'social', signal })
    const response = await fetch('/api/kits/social-media', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', ...guard },
      body: JSON.stringify({ slug, value }),
    })
    const data = await response.json()
    if (!response.ok)
      return {
        error:
          data.error === 'input'
            ? 'Check your input. ' + hints[socialTools[slug].field] + '.'
            : errors[data.error] || 'Lookup unavailable. Please try again later.',
      }
    if (!Array.isArray(data?.result?.rows))
      return { error: 'Lookup unavailable. Please try again later.' }
    return data
  } catch {
    return {
      error: 'Could not complete this lookup. Check your connection or browser verification.',
    }
  }
}

function Lookup({
  slug,
  name,
  onStatus,
}: {
  slug: SocialSlug
  name: string
  onStatus: (s: string) => void
}) {
  const tool = socialTools[slug]
  const { field, platform, group, description } = tool
  const [value, setValue] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('')
  const [entry, setEntry] = useState<Entry>()
  const [detail, setDetail] = useState<PostRequest>()
  const redditList = platform === 'Reddit' && group === 'search'
  const [page, setPage] = useState(1)
  const [compareIds, setCompareIds] = useState<number[]>([])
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
  const hasEngagement = useMemo(
    () => Boolean(rows?.some((r) => engagementRate(r.metrics) !== null)),
    [rows],
  )
  const batchSummary = useMemo(
    () => (rows && rows.length > 1 ? computeBatchSummary(rows, tool) : null),
    [rows, tool],
  )
  const visible = useMemo(() => {
    const list =
      rows?.filter((r) => rowText(r).toLowerCase().includes(filter.trim().toLowerCase())) ?? []
    if (sort === 'title') list.sort((a, b) => (a.title ?? '').localeCompare(b.title ?? ''))
    else if (sort === '__engagement')
      list.sort(
        (a, b) =>
          (engagementRate(b.metrics)?.rate ?? -Infinity) -
          (engagementRate(a.metrics)?.rate ?? -Infinity),
      )
    else if (sort)
      list.sort((a, b) => (b.metrics[sort] ?? -Infinity) - (a.metrics[sort] ?? -Infinity))
    return list
  }, [rows, filter, sort])
  const compareItems = useMemo(
    () =>
      rows
        ? compareIds
            .filter((idx) => idx >= 0 && idx < rows.length)
            .map((index) => ({ index, row: rows[index]! }))
        : [],
    [compareIds, rows],
  )
  const transcript = group === 'transcript'
  const comparable = !transcript && (group === 'search' || group === 'comments') && (rows?.length ?? 0) > 1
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
  useEffect(() => {
    if (typeof window === 'undefined') return
    const q = new URLSearchParams(window.location.search).get('q')?.trim()
    if (q) setValue(q.slice(0, 512))
  }, [])
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    onStatus(
      alert
        ? 'Check the message above'
        : busy
          ? 'Looking up…'
          : entry
            ? (entry.cached ? 'Cached' : 'Retrieved') +
              ' · ' +
              new Date(entry.result.fetchedAt).toLocaleString()
            : 'Ready',
    )
  }, [alert, busy, entry, onStatus])
  function resetView() {
    setFilter('')
    setSort('')
    setCompareIds([])
    setAlert('')
    setNotice('')
  }
  function toggleCompare(idx: number) {
    setCompareIds((prev) =>
      prev.includes(idx) ? prev.filter((item) => item !== idx) : prev.length < 3 ? [...prev, idx] : prev,
    )
  }
  async function run() {
    if (busy || active.current || !value.trim()) return
    if (entry) return
    resetView()
    setPage(1)
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    const data = await requestSocial(slug, value, controller.signal)
    if (controller.signal.aborted) return
    active.current = null
    setBusy(false)
    if ('error' in data) setAlert(data.error)
    else setEntry(data)
  }

  async function loadPost(id: string) {
    if (!entry || !redditList || active.current || entry.detailedPosts?.includes(id)) return
    const controller = new AbortController()
    active.current = controller
    setDetail({ id, busy: true })
    setNotice('')
    const data = await requestSocial('reddit-post-analyzer', id, controller.signal)
    if (controller.signal.aborted) return
    active.current = null
    if ('error' in data) {
      setDetail({ id, busy: false, message: data.error })
      return
    }
    const post = data.result.rows[0]
    if (!post || redditPostId(post.url) !== id) {
      setDetail({
        id,
        busy: false,
        message: 'This post is unavailable. You can still open the original on Reddit.',
      })
      return
    }
    // Update the source collection so local sort, filters and exports use the same post.
    const enriched = entry.result.rows.map((row) =>
      missingPostId(row) === id ? fillPost(row, post) : row,
    )
    setEntry({
      ...entry,
      result: { ...entry.result, rows: enriched },
      detailedPosts: [...(entry.detailedPosts ?? []), id],
    })
    setDetail(undefined)
  }
  async function exportData(type: 'copy' | 'csv' | 'json' | 'txt' | 'pdf' | 'srt') {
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
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLElement>(null)
  const compact = busy || !!entry
  const choices = suggestions(tool)
  const [, , headline] = tools[slug]
  const siblings = (Object.keys(socialTools) as SocialSlug[]).filter(
    (id) => id !== slug && socialTools[id].platform === platform,
  )
  const resultTitle = transcript
    ? 'Transcript'
    : group === 'comments'
      ? 'Comments'
      : group === 'search'
        ? platform === 'Reddit'
          ? 'Posts'
          : 'Videos'
        : group === 'profile'
          ? 'Profile'
          : platform === 'Reddit'
            ? 'Post details'
            : 'Video details'
  function changeInput(next: string) {
    if (detail?.busy) {
      active.current?.abort()
      active.current = null
    }
    setDetail(undefined)
    setValue(next)
    setEntry(undefined)
    setPage(1)
    resetView()
  }
  function changePage(next: number) {
    setPage(next)
    results.current?.focus({ preventScroll: true })
    results.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <div className={styles.workspace}>
      <div className={styles.content}>
        <form
          className={styles.hero}
          data-compact={compact || undefined}
          onSubmit={(event) => {
            event.preventDefault()
            void run()
          }}
        >
          {!compact && <SocialArt slug={slug} />}
          <div className={styles.composer}>
            {!compact && (
              <div className={styles.intro}>
                <h2 className="font-heading">{headline}</h2>
                <p>{description}</p>
              </div>
            )}
            <label htmlFor="lookup" className="sr-only">
              {labels[field]}
            </label>
            <div className={styles.inputRow}>
              <div className={styles.inputBox}>
                <FacetedGlyph kind={field === 'query' ? 'search' : 'link'} size={19} />
                <input
                  ref={input}
                  id="lookup"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={hints[field]}
                  dir="auto"
                  aria-describedby="lookup-info"
                  maxLength={field === 'query' ? 120 : 512}
                  disabled={busy}
                  required
                  value={value}
                  onChange={(event) => changeInput(event.target.value)}
                />
                {value && !busy && (
                  <button
                    type="button"
                    aria-label="Clear input"
                    className={styles.clear}
                    onClick={() => {
                      changeInput('')
                      input.current?.focus()
                    }}
                  >
                    <FacetedGlyph kind="close" size={13} />
                  </button>
                )}
              </div>
              {!entry && (
                <button
                  type="submit"
                  className={'btn-primary ' + styles.submit}
                  disabled={!value.trim() || busy}
                >
                  {busy ? 'Looking up…' : action}
                  <FacetedGlyph
                    kind={busy ? 'spinner' : 'arrow'}
                    onAccent
                    size={15}
                    className={busy ? 'motion-safe:animate-spin' : ''}
                  />
                </button>
              )}
            </div>
            {!compact &&
              (choices.length ? (
                <div className={styles.examples} role="group" aria-label="Suggestions">
                  <span>Try</span>
                  {choices.map((choice) => (
                    <button
                      type="button"
                      key={choice}
                      className="liquid-glass-control"
                      onClick={() => {
                        changeInput(choice)
                        input.current?.focus()
                      }}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.hint}>{formats[field]}</p>
              ))}
          </div>
        </form>
        {alert && (
          <div role="alert" className={styles.feedback}>
            <FacetedGlyph kind="info" size={18} />
            <p>{alert}</p>
            {!entry && (
              <button
                type="button"
                className={control}
                onClick={() => {
                  input.current?.focus()
                  input.current?.select()
                }}
              >
                Edit input
              </button>
            )}
          </div>
        )}
        {busy ? (
          <section role="status" aria-label="Loading results" className="space-y-3">
            <p className="text-sm font-medium">
              {slug === 'reddit-search'
                ? 'Searching Reddit… Slow responses can take about 40 seconds.'
                : 'Looking up public content on ' + platform + '…'}
            </p>
            {[1, 2, 3].map((i) => (
              <div key={i} className={styles.skeleton} aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            ))}
          </section>
        ) : !entry ? (
          <nav aria-label={'More tools for ' + platform}>
            <div className={styles.sectionHead}>
              <h2>More on {platform}</h2>
              <Link prefetch={false} href="/kits/social-media" className={styles.source}>
                All social tools <FacetedGlyph kind="arrow" size={13} />
              </Link>
            </div>
            <div className={styles.shortcuts} data-count={siblings.length}>
              {siblings.map((id) => (
                <Link
                  key={id}
                  prefetch={false}
                  href={'/kits/social-media/' + id}
                  className="liquid-glass-control"
                >
                  <span>
                    <FacetedGlyph kind={tools[id][1]} size={20} />
                  </span>
                  {tools[id][0]}
                </Link>
              ))}
            </div>
          </nav>
        ) : !rows?.length ? (
          <div role="status" className={styles.empty}>
            <FacetedGlyph kind="search-off" size={30} />
            <strong>No public results found</strong>
            <p>
              {field === 'query'
                ? 'Try fewer or broader keywords.'
                : 'Check that the content is public and the link or ID is correct.'}
            </p>
            <button
              className={control}
              onClick={() => {
                changeInput('')
                input.current?.focus()
              }}
            >
              New lookup
            </button>
          </div>
        ) : (
          <section ref={results} tabIndex={-1} className={styles.results} aria-label="Results">
            <div className={styles.sectionHead}>
              <h2 aria-live="polite">
                {resultTitle}{' '}
                {rows.length > 1 && (
                  <span>
                    {filter.trim() ? visible.length + ' / ' : ''}
                    {rows.length}
                  </span>
                )}
              </h2>
              {entry.result.source && transcript && (
                <Source url={entry.result.source} platform={platform} />
              )}
              <div className={styles.exports} role="group" aria-label="Export filtered results">
                {(
                  ['copy', 'csv', 'json', ...(transcript ? (['txt', 'srt', 'pdf'] as const) : [])] as const
                ).map((ext) => (
                  <button
                    key={ext}
                    disabled={exporting || detail?.busy || !visible.length}
                    className={control}
                    onClick={() => void exportData(ext)}
                  >
                    <FacetedGlyph kind={ext === 'copy' ? 'copy' : 'download'} size={14} />
                    {ext === 'copy' ? 'Copy' : ext.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            {notice && (
              <p role="status" className="mb-3 text-sm">
                {notice}
              </p>
            )}
            {!transcript && (
              <BatchInsights
                rows={rows}
                tool={tool}
                activeFilter={filter}
                onSelectFilter={(nextFilter) => {
                  setFilter(nextFilter)
                  setPage(1)
                  setNotice('')
                }}
              />
            )}
            {compareItems.length >= 2 && (
              <ComparePanel
                items={compareItems}
                tool={tool}
                onRemove={(idx) => setCompareIds((prev) => prev.filter((item) => item !== idx))}
                onClear={() => setCompareIds([])}
              />
            )}
            <div className={styles.controls}>
              <label className="liquid-glass-control">
                <FacetedGlyph kind="search" size={15} />
                <input
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value)
                    setPage(1)
                    setNotice('')
                  }}
                  type="search"
                  placeholder={transcript ? 'Find in transcript…' : 'Filter results…'}
                  aria-label="Filter results"
                />
              </label>
              {(redditList || !!metrics.length) && rows.length > 1 && (
                <label className="liquid-glass-control">
                  <FacetedGlyph kind="sort" size={15} />
                  <select
                    aria-label="Sort results"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value)
                      setPage(1)
                      setNotice('')
                    }}
                  >
                    <option value="">Original order</option>
                    {hasEngagement && <option value="__engagement">Engagement rate · High to low</option>}
                    {redditList && <option value="title">Title · A–Z</option>}
                    {metrics.map((m) => (
                      <option key={m} value={m}>
                        {m} · High to low
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {!visible.length ? (
              <div role="status" className={styles.empty}>
                <FacetedGlyph kind="search-off" size={26} />
                <strong>No matches in these results</strong>
                <button className={control} onClick={() => setFilter('')}>
                  Clear filter
                </button>
              </div>
            ) : transcript ? (
              <Transcript
                rows={displayed}
                platform={platform}
                sourceUrl={entry.result.source}
                sourceInput={value}
                searchQuery={filter}
              />
            ) : (
              <div
                className={
                  platform === 'YouTube' && group === 'search'
                    ? styles.ytGrid
                    : platform === 'TikTok' && group === 'search'
                      ? styles.ttGrid
                      : group === 'profile' || group === 'metadata'
                        ? styles.detailStage
                        : styles.feed
                }
              >
                {displayed.map((row, displayIdx) => {
                  const sourceIdx = rows.indexOf(row)
                  const id = redditList ? missingPostId(row) : undefined
                  const loaded = id && entry.detailedPosts?.includes(id)
                  const isCompared = compareIds.includes(sourceIdx)
                  return (
                    <ResultCard
                      key={sourceIdx}
                      row={row}
                      tool={tool}
                      slug={slug}
                      sort={sort}
                      rank={group === 'search' ? (page - 1) * 10 + displayIdx + 1 : undefined}
                      avgPrimary={batchSummary?.avgPrimary}
                      primaryMetric={batchSummary?.primaryMetric}
                      sourceInput={value}
                      compared={isCompared}
                      compareDisabled={compareIds.length >= 3}
                      onToggleCompare={comparable ? () => toggleCompare(sourceIdx) : undefined}
                    >
                      {loaded &&
                        !row.creator &&
                        !row.published &&
                        !row.text &&
                        !Object.keys(row.metrics).length && (
                          <p role="status" className={styles.postAction}>
                            No further details are available for this post.
                          </p>
                        )}
                      {id && !loaded && (
                        <div className={styles.postAction}>
                          <button
                            type="button"
                            className={control}
                            title="Check Monid for the text, author, date and engagement of this post"
                            disabled={detail?.busy}
                            onClick={() => loadPost(id)}
                          >
                            <FacetedGlyph kind="file" size={14} />
                            {detail?.id === id && detail.busy
                              ? 'Loading details…'
                              : 'Load post details'}
                          </button>
                          {detail?.id === id && detail.message && (
                            <span role="alert">{detail.message}</span>
                          )}
                        </div>
                      )}
                    </ResultCard>
                  )
                })}
              </div>
            )}
            {pageCount > 1 && (
              <nav
                aria-label="Result pages"
                className="mt-4 flex items-center justify-center gap-4 text-xs"
              >
                <button
                  className={control}
                  disabled={page === 1}
                  onClick={() => changePage(page - 1)}
                >
                  Previous
                </button>
                <span aria-live="polite">
                  Page {page} of {pageCount}
                </span>
                <button
                  className={control}
                  disabled={page >= pageCount}
                  onClick={() => changePage(page + 1)}
                >
                  Next
                </button>
              </nav>
            )}
          </section>
        )}
        <details className={styles.info} id="lookup-info">
          <summary>
            <FacetedGlyph kind="info" size={14} />
            Online via Monid · How your data is used
            <FacetedGlyph kind="chevron-down" size={11} />
          </summary>
          <p>
            AIHubTools sends your input to Monid when you submit. Public results may be cached for
            up to seven days. Only reuse content you have permission to use.
          </p>
        </details>
      </div>
    </div>
  )
}
