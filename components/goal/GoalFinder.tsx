'use client'

import { useEffect, useRef, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { GoalItemKind } from '@/lib/goal-finder'
import { CLIENT_TIMEOUT_MS } from '@/lib/goal-timeouts'
import { ToolCard } from '@/components/cards/ToolCard'
import { DevToolCard } from '@/components/cards/DevToolCard'
import { RepoCard } from '@/components/cards/RepoCard'
import type { Tool, DevTool, Repo } from '@/types'
import { getTurnstileHeaders } from '@/lib/client/turnstile'

interface ShownMatch {
  kind: GoalItemKind
  item: Tool | DevTool | Repo
  note: string
  pct: number
  ai: boolean
}

const STEPS = [
  { n: '01', title: 'Start with the outcome', text: 'Describe the work in your own words.' },
  { n: '02', title: 'Review what matched', text: 'See the relevant listing details.' },
  { n: '03', title: 'Explore the tradeoffs', text: 'Compare available facts, then inspect details.' },
]

const SUGGESTIONS = [
  'Turn YouTube videos into short clips',
  'Write cold emails that convert',
  'Build a landing page fast',
  'Transcribe my meetings with notes',
  'Remove backgrounds from photos',
  'Create a logo for my startup',
  'Download a folder from a GitHub repo',
  'Stay current with developer news',
]

export function GoalFinder() {
  const [goal, setGoal] = useState('')
  const [freeOnly, setFreeOnly] = useState(false)
  const [done, setDone] = useState(false)
  const [searching, setSearching] = useState(false)
  const [matches, setMatches] = useState<ShownMatch[]>([])
  const [aiUsed, setAiUsed] = useState(false)
  const [abstained, setAbstained] = useState(false)
  // Distinct result states — never collapsed into one another.
  const [retrievalEmpty, setRetrievalEmpty] = useState(false)
  const [aiFailed, setAiFailed] = useState(false)
  const [aiErrorDetail, setAiErrorDetail] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Monotonic run id: only the newest run may write result state, so a
  // cancelled in-flight response can never overwrite a newer search.
  const runId = useRef(0)
  // The query/filter values captured AT SUBMIT TIME. The results header
  // renders these (never the live input), so editing the textarea while
  // a search is in flight — or after it finishes — cannot relabel the
  // results as a different search, and Retry re-sends the same captured
  // search instead of whatever the textarea happens to contain now.
  const [searchedGoal, setSearchedGoal] = useState('')
  const [searchedFreeOnly, setSearchedFreeOnly] = useState(false)
  // Abort handle for an in-flight fetch: a newer submit cancels it so a
  // late response can never arrive after (and a disconnected user does
  // not keep the provider burning budget).
  const fetchRef = useRef<AbortController | null>(null)

  useEffect(() => () => {
    runId.current += 1
    if (timer.current) clearTimeout(timer.current)
    fetchRef.current?.abort()
  }, [])

  const submit = (nextGoal?: string) => {
    // Manual Retry passes the CAPTURED goal; normal submits use the
    // textarea's live value. Empty text (input unresolved) aborts.
    if (searching) return
    const q = (nextGoal ?? goal).trim()
    if (!q) return
    const freeFilter = nextGoal === undefined ? freeOnly : searchedFreeOnly
    runId.current += 1
    const currentRun = runId.current
    setSearchedGoal(q)
    setSearchedFreeOnly(freeFilter)
    setDone(true)
    setSearching(true)
    setMatches([])
    setAiUsed(false)
    setAbstained(false)
    setRetrievalEmpty(false)
    setAiFailed(false)
    setAiErrorDetail(null)
    if (timer.current) clearTimeout(timer.current)
    // Cancel any in-flight fetch from an older run BEFORE starting the
    // new one — its response (if it ever arrives) is stale by definition
    // and guarded below even if the abort is too late.
    fetchRef.current?.abort()
    // AI evaluation first (understands phrasing, honours constraints and
    // the structured freeOnly filter). On technical failure we show a
    // temporary-unavailability message with a visible retry — keyword
    // coverage is NEVER substituted for verified support, and an AI
    // abstention (empty list) is shown as-is, never refilled.
    const run = async () => {
      const controller = new AbortController()
      fetchRef.current = controller
      // Must stay above the server's full provider-chain budget so the
      // backend can still make its fallback-provider attempt.
      const timeout = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS)
      const stale = () => runId.current !== currentRun
      try {
        const turnstileHeaders = await getTurnstileHeaders({
          action: 'goal_match',
          signal: controller.signal,
        })
        if (stale()) return
        const res = await fetch('/api/goal-match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...turnstileHeaders },
          body: JSON.stringify({ goal: q, freeOnly: freeFilter }),
          signal: controller.signal,
        })
        if (stale()) return
        if (res.ok) {
          const data = await res.json()
          if (stale()) return
          // Candidate retrieval found nothing — distinct from both AI
          // abstention and technical failure.
          if (data.noCandidates) {
            setRetrievalEmpty(true)
            setSearching(false)
            return
          }
          if (Array.isArray(data.matches)) {
            setMatches(
              data.matches.map((m: { kind: GoalItemKind; item: Tool | DevTool | Repo; pct: number; reason: string }) => ({
                kind: m.kind,
                item: m.item,
                note: m.reason,
                pct: typeof m.pct === 'number' ? m.pct : 0,
                ai: true,
              }))
            )
            setAiUsed(true)
            setAbstained(data.matches.length === 0)
            setSearching(false)
            return
          }
        } else {
          const errData = (await res.json().catch(() => null)) as { error?: string } | null
          if (!stale() && errData?.error && (res.status === 429 || res.status === 400 || res.status === 403)) {
            setAiErrorDetail(errData.error)
          }
        }
      } catch {
        // network error / client timeout / superseded by a newer search
        // (the abort above) — stale runs must not stamp their failure
        // onto the newer search's state.
        if (stale()) return
      } finally {
        clearTimeout(timeout)
        if (fetchRef.current === controller) fetchRef.current = null
      }
      // Any non-validated outcome → temporary unavailability with retry.
      // No local keyword results, ever: a valid AI [] above returned
      // before this line and stays empty; keyword coverage is not
      // verified task support (see lib/goal-fallback-policy.ts).
      setAiFailed(true)
      setSearching(false)
    }
    timer.current = setTimeout(() => {
      // A newer submit may have superseded this run within the debounce
      // window; never start the stale fetch.
      if (runId.current !== currentRun) return
      void run()
    }, 650)
    setTimeout(() => {
      document.getElementById('finder-results')?.scrollIntoView({ behavior: 'smooth' })
    }, 50)
  }

  return (
    <div>
      {/* Story */}
      <section aria-label="How it works">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-orange">
          <span className="inline-block h-px w-5 bg-brand-orange" />
          Less scrolling. More signal.
        </div>
        <h2 className="mt-3 font-heading text-2xl font-bold tracking-tight sm:text-3xl">
          Because a tool list isn&apos;t the same as an answer.
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Tools can sound alike. Start with your goal, check which published
          listing details matched, and decide what fits.
        </p>
      <ol className="mt-6 grid gap-5 sm:grid-cols-3 sm:divide-x sm:divide-border">
        {STEPS.map((s) => (
          <li key={s.n} className="flex gap-3 sm:pl-6 sm:first:pl-0">
            <span className="font-heading text-sm font-bold text-brand-orange">{s.n}</span>
            <div>
              <p className="font-heading text-base font-bold">{s.title}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      </section>

      {/* Form */}
      <form
        className="mt-8 rounded-[13px] border border-border bg-card p-5 shadow-[0_14px_32px_rgb(0_0_0/8%)] sm:px-8"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-orange">
          <span>01</span> Describe your goal
        </div>
        <label
          htmlFor="goal-input"
          className="mt-2 block font-heading text-[22px] font-semibold tracking-tight"
        >
          What are you hoping to get done?
        </label>
        <p className="mt-1 text-xs text-muted-foreground">
          A task, workflow, or outcome is a good place to start.
        </p>
        <div className="relative mt-3">
          <textarea
            id="goal-input"
            value={goal}
            onChange={(e) => setGoal(e.target.value.slice(0, 500))}
            placeholder="For example, organize customer feedback and find recurring themes"
            rows={3}
            minLength={2}
            required
            aria-describedby="goal-help"
            className="input min-h-[92px] pb-8"
          />
          <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] text-muted-foreground">
            500 character limit
          </span>
        </div>
        <p id="goal-help" className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
          Matches come from published listing information. This finder does not
          generate or verify product claims.
        </p>

        {/* Suggestion chips */}
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Suggested goals">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setGoal(s)
                setDone(false)
              }}
              className="liquid-glass-btn-accent rounded-full px-3.5 py-1.5 text-xs font-semibold active:scale-[0.98]"
            >
              {s}
            </button>
          ))}
        </div>

        <label className="mt-4 inline-flex cursor-pointer items-start gap-2.5 text-xs text-foreground">
          <input
            type="checkbox"
            checked={freeOnly}
            onChange={(e) => setFreeOnly(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded border border-input bg-card transition-colors peer-checked:border-brand-orange peer-checked:bg-brand-orange peer-focus-visible:outline-2 peer-focus-visible:outline-brand-orange [&>svg]:hidden peer-checked:[&>svg]:block"
          >
            <FacetedGlyph kind="check" onAccent className="h-2.5 w-2.5" />
          </span>
          <span>
            Show only tools with a free plan
            <small className="mt-0.5 block text-[10px] leading-relaxed text-muted-foreground">
              Free-plan evidence is reviewed separately from whether the tool
              itself is verified.
            </small>
          </span>
        </label>

        <div className="mt-3 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-end sm:justify-between">
          <p className="max-w-md text-[10px] leading-relaxed text-muted-foreground">
            Your goal is used only to search directory listings. Nothing is
            saved or sent anywhere.
          </p>
          <button type="submit" className="btn-primary shrink-0">
            Find my options
          </button>
        </div>
      </form>

      {/* Results */}
      {done && (
        <div id="finder-results" className="mt-5 scroll-mt-24 rounded-[13px] border border-border bg-card p-5 shadow-[0_14px_32px_rgb(0_0_0/8%)] sm:px-7">
          {searching ? (
            <div role="status" aria-label="Searching tools">
              <div className="flex items-center justify-center gap-2 py-2">
                <FacetedGlyph kind="spinner" className="h-5 w-5 animate-spin text-brand-orange" />
                <p className="font-heading text-lg font-semibold">
                  Searching the catalogue…
                </p>
              </div>
              <ul className="mt-4 grid gap-5 sm:grid-cols-2" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <li
                    key={i}
                    className="h-48 animate-pulse rounded-2xl border border-border bg-muted/50"
                  />
                ))}
              </ul>
            </div>
          ) : (
          <>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-heading text-2xl font-semibold tracking-tight">
                {matches.length
                  ? `${matches.length} matches`
                  : retrievalEmpty
                    ? 'No catalogue candidates found'
                    : aiFailed
                      ? 'AI temporarily unavailable'
                      : 'AI could not confirm a suitable match'}
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Goal: <strong className="font-medium text-foreground">{searchedGoal.slice(0, 140)}</strong>
              </p>
            </div>
            <span className="liquid-glass-badge shrink-0 rounded-full border-border/70 bg-secondary/40 px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
              {matches.length} found
            </span>
          </div>
          <p className="mt-3 rounded-md border border-brand-orange/20 bg-brand-orange/[0.04] p-2.5 text-[10px] leading-relaxed text-muted-foreground">
            {aiUsed ? (
              matches.length ? (
                <>
                  <span className="inline-flex items-center gap-1 font-semibold text-brand-orange">
                    <FacetedGlyph kind="sparkles" className="h-3 w-3" /> AI-ranked
                  </span>{' '}
                  from real catalogue entries, every pick links to a published
                  detail page. No generated claims.
                </>
              ) : (
                <>
                  The AI checked the catalogue and found no sufficiently
                  supported match for this goal. This is not a
                  &ldquo;no product exists anywhere&rdquo; answer, please retry.
                </>
              )
            ) : aiFailed ? (
              <>
                AI matching is temporarily unavailable, so nothing could be
                evaluated or presented for this goal. This is not a
                &ldquo;no matches anywhere&rdquo; answer, please retry in a
                moment.
              </>
            ) : retrievalEmpty ? (
              <>
                Method: keyword retrieval against published names, tags,
                categories and descriptions found no candidates for these
                words. No generated claims.
              </>
            ) : (
              <>
                Method: keyword overlap against published names, tags,
                categories and descriptions. No generated claims.
              </>
            )}
          </p>
          {matches.length === 0 ? (
            <div className="mt-3">
              <p className="text-sm text-muted-foreground">
                {aiFailed
                  ? aiErrorDetail ||
                    'We could not verify any catalogue listing against your full goal right now. This is a temporary service issue, not proof that no tool exists.'
                  : retrievalEmpty
                    ? 'Nothing in the catalogue is close to those words yet. Try broader terms or one of the suggestions above.'
                    : abstained
                      ? 'No listing in the evaluated candidates is sufficiently supported for this goal yet. This does not prove that no suitable product exists elsewhere, please retry.'
                      : 'Nothing in the catalogue matches those words yet. Try broader terms or one of the suggestions above.'}
              </p>
              {(aiFailed || abstained) && (
                <button
                  type="button"
                  // Retry re-sends the CAPTURED query + filter — not the
                  // textarea's current text (which may have drifted and
                  // would relabel the results as a different search).
                  onClick={() => submit(searchedGoal)}
                  className="liquid-glass-btn-accent mt-3 rounded-full px-4 py-1.5 text-xs font-semibold active:scale-[0.98]"
                >
                  Retry AI matching
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="mt-4 grid gap-5 sm:grid-cols-2">
                {matches.map(({ kind, item, note, pct }) => (
                  <li key={`${kind}-${item.id}`} className="flex flex-col">
                    <div className="flex-1">
                      {kind === 'tool' ? (
                        <ToolCard tool={item as Tool} verifiedBadge />
                      ) : kind === 'devtool' ? (
                        <DevToolCard devtool={item as DevTool} />
                      ) : (
                        <RepoCard repo={item as Repo} />
                      )}
                    </div>
                    <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                      <span
                        className={`liquid-glass-badge inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          pct >= 20
                            ? 'border-green-500/35 bg-green-500/15 text-green-700 dark:text-green-400'
                            : 'border-red-500/35 bg-red-500/15 text-red-600 dark:text-red-400'
                        }`}
                        title="Keyword overlap with your goal, a rough relevance signal, not a quality score or guarantee"
                        aria-label={`Keyword overlap ${pct} percent`}
                      >
                        {pct}%
                        {pct >= 20 ? (
                          <FacetedGlyph kind="arrow-up" className="h-3 w-3" />
                        ) : (
                          <FacetedGlyph kind="arrow-down" className="h-3 w-3" />
                        )}
                      </span>
                      <span>{note}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[10px] text-muted-foreground">
                Showing top {matches.length} of catalogue matches.
              </p>
            </>
          )}
          </>
          )}
        </div>
      )}
    </div>
  )
}
