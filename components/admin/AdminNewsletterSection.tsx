'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  buildNewsletterHtml,
  buildNewsletterMarkdown,
  type NewsletterItem,
  type NewsletterItemKind,
} from '@/lib/newsletter-template'
import { SITE_URL } from '@/lib/site'
import { cn, formatNumber } from '@/lib/utils'

type PickerTab = 'latest' | 'aiTools' | 'devTools' | 'editTools'
type PreviewMode = 'desktop' | 'mobile' | 'code'
type LatestCount = 10 | 15 | 20 | 30

type CatalogResponse = {
  ok: boolean
  buttondownConfigured: boolean
  counts: { aiTools: number; devTools: number; editTools: number }
  latestAdded?: NewsletterItem[]
  aiTools: NewsletterItem[]
  devTools: NewsletterItem[]
  editTools: NewsletterItem[]
}

const DEFAULT_MONTH = new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase()

export function AdminNewsletterSection() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [buttondownConfigured, setButtondownConfigured] = useState(false)
  const [counts, setCounts] = useState({ aiTools: 0, devTools: 0, editTools: 0 })

  const [latestCatalog, setLatestCatalog] = useState<NewsletterItem[]>([])
  const [aiCatalog, setAiCatalog] = useState<NewsletterItem[]>([])
  const [devCatalog, setDevCatalog] = useState<NewsletterItem[]>([])
  const [editCatalog, setEditCatalog] = useState<NewsletterItem[]>([])
  const [latestCount, setLatestCount] = useState<LatestCount>(15)
  const [pullingLatest, setPullingLatest] = useState(false)

  const [selectedMap, setSelectedMap] = useState<Map<string, NewsletterItem>>(() => new Map())
  const [pickerTab, setPickerTab] = useState<PickerTab>('latest')
  const [searchQuery, setSearchQuery] = useState('')
  const [previewMode, setPreviewMode] = useState<PreviewMode>('desktop')

  // Editable campaign copy
  const [subject, setSubject] = useState('New AI Tools, Dev Tools & Editing Tools, AIHubTools Drop')
  const [preheader, setPreheader] = useState(
    'Hand-picked AI tools, developer utilities, and editing tools freshly added to AIHubTools.'
  )
  const [issueLabel, setIssueLabel] = useState(`NEW TOOLS DROP · ${DEFAULT_MONTH}`)
  const [headline, setHeadline] = useState('Fresh AI, Dev & Editing Tools Worth Trying')
  const [intro, setIntro] = useState(
    'We hand-picked and verified the most useful new tools added to AIHubTools, no hype, no dead links, just practical tools you can use today.'
  )
  const [ctaLabel, setCtaLabel] = useState('Explore Full Directory on AIHubTools')
  const [ctaUrl, setCtaUrl] = useState(`${SITE_URL}/tools`)
  const [includeUnsubscribe, setIncludeUnsubscribe] = useState(true)

  const [copiedState, setCopiedState] = useState<'html' | 'md' | null>(null)
  const [sendBusy, setSendBusy] = useState<'draft' | 'send' | null>(null)
  const [sendNotice, setSendNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirmBroadcast, setConfirmBroadcast] = useState(false)

  const loadCatalog = useCallback(async (q = '', preselectDefault = false) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ limit: '80' })
      if (q.trim()) params.set('q', q.trim())
      const res = await fetch(`/api/admin/newsletter?${params.toString()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`Failed to load newsletter catalog (${res.status})`)
      const json = (await res.json()) as CatalogResponse
      setButtondownConfigured(Boolean(json.buttondownConfigured))
      setCounts(json.counts)
      setLatestCatalog(json.latestAdded ?? [])
      setAiCatalog(json.aiTools)
      setDevCatalog(json.devTools)
      setEditCatalog(json.editTools)

      if (preselectDefault) {
        const next = new Map<string, NewsletterItem>()
        for (const item of json.aiTools.slice(0, 8)) next.set(`tool:${item.id}`, item)
        for (const item of json.devTools.slice(0, 4)) next.set(`devtool:${item.id}`, item)
        for (const item of json.editTools.slice(0, 4)) next.set(`edittool:${item.id}`, item)
        setSelectedMap(next)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load catalog')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadCatalog('', true)
  }, [loadCatalog])

  // Debounced server search across all 2,700+ items
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchQuery.trim().length > 0) {
        void loadCatalog(searchQuery, false)
      } else if (aiCatalog.length > 0) {
        void loadCatalog('', false)
      }
    }, 280)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery])

  const keyFor = (item: NewsletterItem) => `${item.kind}:${item.id}`

  const toggleItem = useCallback((item: NewsletterItem) => {
    const k = `${item.kind}:${item.id}`
    setSelectedMap((prev) => {
      const next = new Map(prev)
      if (next.has(k)) next.delete(k)
      else next.set(k, item)
      return next
    })
  }, [])

  const bringLatestAdded = useCallback(
    async (count: LatestCount = latestCount) => {
      setPullingLatest(true)
      setSendNotice(null)
      try {
        const res = await fetch(`/api/admin/newsletter?limit=${Math.max(80, count)}`, {
          cache: 'no-store',
        })
        if (!res.ok) throw new Error(`Failed to fetch latest tools (${res.status})`)
        const json = (await res.json()) as CatalogResponse
        const latest = json.latestAdded ?? []
        setLatestCatalog(latest)
        setAiCatalog(json.aiTools)
        setDevCatalog(json.devTools)
        setEditCatalog(json.editTools)
        setCounts(json.counts)

        const picked = latest.slice(0, count)
        const next = new Map<string, NewsletterItem>()
        let aiN = 0
        let devN = 0
        let editN = 0
        for (const item of picked) {
          next.set(`${item.kind}:${item.id}`, item)
          if (item.kind === 'tool') aiN++
          else if (item.kind === 'devtool') devN++
          else editN++
        }
        setSelectedMap(next)
        setPickerTab('latest')
        setSearchQuery('')
        setSendNotice({
          ok: true,
          text: `Loaded the ${picked.length} latest tools added on AIHubTools (${aiN} AI Tools, ${devN} Dev Tools, ${editN} Editing Tools).`,
        })
      } catch (err) {
        setSendNotice({
          ok: false,
          text: err instanceof Error ? err.message : 'Could not load latest added tools.',
        })
      } finally {
        setPullingLatest(false)
      }
    },
    [latestCount]
  )

  const applyPreset = useCallback(
    (preset: 'balanced' | 'ai-heavy' | 'clear') => {
      if (preset === 'clear') {
        setSelectedMap(new Map())
        return
      }
      const next = new Map<string, NewsletterItem>()
      if (preset === 'balanced') {
        for (const item of aiCatalog.slice(0, 8)) next.set(keyFor(item), item)
        for (const item of devCatalog.slice(0, 4)) next.set(keyFor(item), item)
        for (const item of editCatalog.slice(0, 4)) next.set(keyFor(item), item)
      } else {
        for (const item of aiCatalog.slice(0, 15)) next.set(keyFor(item), item)
        for (const item of devCatalog.slice(0, 3)) next.set(keyFor(item), item)
        for (const item of editCatalog.slice(0, 2)) next.set(keyFor(item), item)
      }
      setSelectedMap(next)
    },
    [aiCatalog, devCatalog, editCatalog]
  )

  const selectedLists = useMemo(() => {
    const aiTools: NewsletterItem[] = []
    const devTools: NewsletterItem[] = []
    const editTools: NewsletterItem[] = []
    for (const item of selectedMap.values()) {
      if (item.kind === 'tool') aiTools.push(item)
      else if (item.kind === 'devtool') devTools.push(item)
      else editTools.push(item)
    }
    return { aiTools, devTools, editTools }
  }, [selectedMap])

  const totalSelected =
    selectedLists.aiTools.length + selectedLists.devTools.length + selectedLists.editTools.length

  const templateOptions = useMemo(
    () => ({
      subject,
      preheader,
      issueLabel,
      headline,
      intro,
      ctaLabel,
      ctaUrl,
      aiTools: selectedLists.aiTools,
      devTools: selectedLists.devTools,
      editTools: selectedLists.editTools,
      includeUnsubscribe,
    }),
    [subject, preheader, issueLabel, headline, intro, ctaLabel, ctaUrl, selectedLists, includeUnsubscribe]
  )

  const newsletterHtml = useMemo(() => buildNewsletterHtml(templateOptions), [templateOptions])
  const previewHtml = useMemo(
    () =>
      buildNewsletterHtml({
        ...templateOptions,
        assetBaseUrl: typeof window !== 'undefined' ? window.location.origin : SITE_URL,
      }),
    [templateOptions]
  )
  const newsletterMd = useMemo(() => buildNewsletterMarkdown(templateOptions), [templateOptions])

  const copyText = async (kind: 'html' | 'md') => {
    try {
      await navigator.clipboard.writeText(kind === 'html' ? newsletterHtml : newsletterMd)
      setCopiedState(kind)
      setTimeout(() => setCopiedState((prev) => (prev === kind ? null : prev)), 2200)
    } catch {
      setSendNotice({ ok: false, text: 'Clipboard blocked, use Download .html instead.' })
    }
  }

  const downloadHtml = () => {
    const blob = new Blob([newsletterHtml], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const slugDate = new Date().toISOString().slice(0, 10)
    a.download = `aihubtools-newsletter-${slugDate}.html`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const pushToButtondown = async (mode: 'draft' | 'send') => {
    setSendBusy(mode)
    setSendNotice(null)
    setConfirmBroadcast(false)
    try {
      const res = await fetch('/api/admin/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, html: newsletterHtml, mode }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        error?: string
        url?: string | null
      }
      if (!res.ok || !json.ok) {
        setSendNotice({ ok: false, text: json.error || 'Failed to send to Buttondown.' })
        return
      }
      setSendNotice({
        ok: true,
        text:
          mode === 'send'
            ? 'Newsletter queued for broadcast to all Buttondown subscribers!'
            : 'Draft saved in Buttondown, open your Buttondown dashboard to review & send.',
      })
    } catch {
      setSendNotice({ ok: false, text: 'Network error contacting Buttondown.' })
    } finally {
      setSendBusy(null)
    }
  }

  const activeCatalog: NewsletterItem[] =
    pickerTab === 'latest'
      ? latestCatalog
      : pickerTab === 'aiTools'
        ? aiCatalog
        : pickerTab === 'devTools'
          ? devCatalog
          : editCatalog

  const kindBadge = (kind: NewsletterItemKind) => {
    if (kind === 'tool') return 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
    if (kind === 'devtool') return 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
    return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
  }

  return (
    <div className="space-y-6">
      {/* Top Action / Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-card">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orange/15 text-brand-orange">
              <FacetedGlyph kind="mail" className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-base font-bold text-slate-900 dark:text-white">
              Subscriber Newsletter Studio
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
              {totalSelected} selected
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Build branded HTML emails with the AIHubTools logo, tool logos, pricing pills, and concise descriptions across AI Tools, Dev Tools, and Editing Tools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-brand-orange/35 bg-brand-orange/10 p-1">
            <select
              aria-label="Number of latest tools to load"
              value={latestCount}
              onChange={(e) => setLatestCount(Number(e.target.value) as LatestCount)}
              className="rounded-full border-0 bg-transparent py-1 pl-2.5 pr-1 text-xs font-semibold text-foreground outline-none"
            >
              <option value={10}>Latest 10</option>
              <option value={15}>Latest 15</option>
              <option value={20}>Latest 20</option>
              <option value={30}>Latest 30</option>
            </select>
            <button
              type="button"
              disabled={pullingLatest || loading}
              onClick={() => void bringLatestAdded(latestCount)}
              className="btn-primary rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              <FacetedGlyph kind="sparkles" onAccent className="h-3.5 w-3.5" />
              {pullingLatest ? 'Loading…' : 'Bring Latest Added'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => applyPreset('balanced')}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            Preset: 8 AI + 4 Dev + 4 Edit
          </button>
          <button
            type="button"
            onClick={() => applyPreset('ai-heavy')}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            Preset: 15 New AI + 5 Dev/Edit
          </button>
          <button
            type="button"
            onClick={() => applyPreset('clear')}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:border-white/10 dark:text-slate-400 dark:hover:bg-red-500/10"
          >
            Clear
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}

      {sendNotice && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            sendNotice.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
          )}
        >
          {sendNotice.text}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* LEFT: Copy Editor + Tool Picker */}
        <div className="space-y-5 xl:col-span-5">
          {/* Campaign Copy Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-card space-y-3.5">
            <h3 className="font-heading text-sm font-bold text-slate-900 dark:text-white">
              1. Header &amp; Copy
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Issue Badge</span>
                <input
                  value={issueLabel}
                  onChange={(e) => setIssueLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email Subject</span>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hero Headline</span>
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Intro Paragraph</span>
              <textarea
                rows={2}
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                className="w-full resize-none rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs leading-relaxed outline-none focus:border-brand-orange dark:border-white/10"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">CTA Button Text</span>
                <input
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">CTA Link</span>
                <input
                  value={ctaUrl}
                  onChange={(e) => setCtaUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange dark:border-white/10"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includeUnsubscribe}
                  onChange={(e) => setIncludeUnsubscribe(e.target.checked)}
                  className="rounded border-slate-300 text-brand-orange focus:ring-brand-orange"
                />
                Include Buttondown unsubscribe footer
              </label>
              <span className="text-[11px] text-slate-400">Preheader synced</span>
            </div>
            <input
              value={preheader}
              onChange={(e) => setPreheader(e.target.value)}
              placeholder="Inbox preview text (preheader)..."
              className="w-full rounded-lg border border-slate-200 bg-background px-3 py-1.5 text-[11px] text-slate-600 outline-none focus:border-brand-orange dark:border-white/10 dark:text-slate-300"
            />
          </div>

          {/* Tool Picker Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-card space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-sm font-bold text-slate-900 dark:text-white">
                2. Pick Tools to Feature
              </h3>
              <span className="text-[11px] text-slate-400">Sorted newest first</span>
            </div>

            {/* Category Tabs */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 sm:grid-cols-4 dark:bg-white/5">
              {(
                [
                  { id: 'latest', label: 'Latest', sel: totalSelected, total: counts.aiTools + counts.devTools + counts.editTools },
                  { id: 'aiTools', label: 'AI Tools', sel: selectedLists.aiTools.length, total: counts.aiTools },
                  { id: 'devTools', label: 'Dev Tools', sel: selectedLists.devTools.length, total: counts.devTools },
                  { id: 'editTools', label: 'Editing', sel: selectedLists.editTools.length, total: counts.editTools },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPickerTab(tab.id)}
                  className={cn(
                    'rounded-lg px-2.5 py-2 text-center text-xs font-semibold transition-all',
                    pickerTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-card dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  )}
                >
                  <div>{tab.label}</div>
                  <div className="mt-0.5 text-[10px] font-medium text-slate-400">
                    {tab.sel} picked · {formatNumber(tab.total)}
                  </div>
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative">
              <FacetedGlyph
                kind="search"
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any tool by name, category, or tagline..."
                className="w-full rounded-xl border border-slate-200 bg-background py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-orange dark:border-white/10"
              />
            </div>

            {/* Tool List */}
            <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
              {loading && activeCatalog.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">Loading latest tools…</div>
              ) : activeCatalog.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No matching tools found.</div>
              ) : (
                activeCatalog.map((item) => {
                  const checked = selectedMap.has(keyFor(item))
                  return (
                    <button
                      key={keyFor(item)}
                      type="button"
                      onClick={() => toggleItem(item)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors',
                        checked
                          ? 'border-brand-orange/60 bg-brand-orange/5'
                          : 'border-slate-200/70 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]',
                          checked
                            ? 'border-brand-orange bg-brand-orange text-white'
                            : 'border-slate-300 dark:border-white/20'
                        )}
                      >
                        {checked && '✓'}
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.logoUrl}
                        alt=""
                        width={28}
                        height={28}
                        loading="lazy"
                        className="h-7 w-7 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5 dark:border-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {item.name}
                          </span>
                          <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', kindBadge(item.kind))}>
                            {item.pricing}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {item.tagline}
                        </p>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: Live Preview + Export / Send */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-card overflow-hidden">
            {/* Preview Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-3.5 dark:border-white/10">
              <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-white/5">
                {(
                  [
                    { id: 'desktop', label: 'Desktop' },
                    { id: 'mobile', label: 'Mobile' },
                    { id: 'code', label: 'HTML Code' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMode(m.id)}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-semibold transition-colors',
                      previewMode === m.id
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-card dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText('html')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-orange px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-orange-600"
                >
                  <FacetedGlyph onAccent kind={copiedState === 'html' ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                  {copiedState === 'html' ? 'HTML Copied!' : 'Copy HTML'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText('md')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <FacetedGlyph kind={copiedState === 'md' ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                  {copiedState === 'md' ? 'Markdown Copied!' : 'Copy MD'}
                </button>
                <button
                  type="button"
                  onClick={downloadHtml}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                >
                  <FacetedGlyph kind="download" className="h-3.5 w-3.5" />
                  Download .html
                </button>
              </div>
            </div>

            {/* Buttondown Direct Export Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.02]">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    buttondownConfigured ? 'bg-emerald-500' : 'bg-slate-400'
                  )}
                />
                <span>
                  Buttondown API:{' '}
                  <strong>{buttondownConfigured ? 'Connected' : 'Not configured (Copy/Download works anytime)'}</strong>
                </span>
              </div>

              {buttondownConfigured && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sendBusy !== null || totalSelected === 0}
                    onClick={() => void pushToButtondown('draft')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  >
                    {sendBusy === 'draft' ? 'Saving…' : 'Save Draft to Buttondown'}
                  </button>
                  {!confirmBroadcast ? (
                    <button
                      type="button"
                      disabled={sendBusy !== null || totalSelected === 0}
                      onClick={() => setConfirmBroadcast(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900"
                    >
                      <FacetedGlyph kind="send" className="h-3 w-3" />
                      Send to Subscribers
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={sendBusy !== null}
                        onClick={() => void pushToButtondown('send')}
                        className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        {sendBusy === 'send' ? 'Sending…' : 'Confirm Send Now'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBroadcast(false)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-500"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Preview Viewport */}
            <div className="bg-slate-100 p-4 dark:bg-neutral-950">
              {previewMode === 'code' ? (
                <textarea
                  readOnly
                  value={newsletterHtml}
                  spellCheck={false}
                  className="h-[740px] w-full resize-none rounded-xl border border-slate-800 bg-neutral-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-300 outline-none"
                />
              ) : (
                <div className="flex justify-center">
                  <iframe
                    title="AIHubTools Newsletter Preview"
                    srcDoc={previewHtml}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    className={cn(
                      'h-[760px] rounded-xl border border-slate-200 bg-white shadow-md transition-all dark:border-white/10',
                      previewMode === 'mobile' ? 'w-[390px]' : 'w-full'
                    )}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
