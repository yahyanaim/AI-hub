import { NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { getActiveUserSessionFromRequest } from '@/lib/server/user-session'
import { detectAtsCvIntent } from '@/lib/chat/intent'
import { ChatOutputGuard, detectChatOutputIssue } from '@/lib/server/chat-output'
import { ATS_CV_SYSTEM_PROMPT, PROMPT_LEAK_INDEX, SYSTEM_PROMPT } from '@/lib/server/chat-prompts'
import { PromptLeakGuard, PROMPT_LEAK_REFUSAL, MODEL_IDENTITY_REPLY } from '@/lib/server/prompt-leak-guard'
import { buildModelConversation, signAssistantReply, stripLinks, type IncomingTurn } from '@/lib/server/chat-context'
import { isModelIdentityRequest, isPromptExtractionRequest } from '@/lib/server/prompt-extraction'
import { getBudgetConfig } from '@/lib/server/budget-config'
import { LATEX_EDITOR_SYSTEM_PROMPT } from '@/lib/server/latex-prompt'
import { readLatexAiContext } from '@/lib/latex/ai'
import { recordAdminMetric, recordAdminMetricWithActiveVisitor } from '@/lib/server/admin-metrics'
import { checkExpensiveAiBotGuard } from '@/lib/server/bot-guard'
import { isChatLocked } from '@/lib/server/chat-lock'
import {
  acquireAiExecutionBudget,
  secondsUntilNextUtcDay,
  secondsUntilNextUtcMonth,
  utcDayKey,
  utcHourKey,
  utcMinuteKey,
  utcMonthKey,
  type QuotaWindowSpec,
} from '@/lib/server/quota'
import { attachVisitorCookie, resolveVisitorIdentity, VisitorSecretError, type VisitorIdentity } from '@/lib/server/visitor'
import {
  CURATED_CHAT_FALLBACKS,
  DEFAULT_CHAT_MODEL,
  discoverFallbackChatModels,
  markModelCooldown,
  markModelDead,
  markModelHealthy,
  orderCandidateModels,
  supportsDisableThinkingKwargs,
} from '@/lib/server/nvidia-models'

const API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions'
const USER_BUSY_ERROR = 'The Career Advisor is temporarily busy. Please try again in a moment.'

// ---- Public-endpoint guards (tune after launch based on real usage) ----
const RATE_LIMIT_MAX_REQUESTS = 20 // requests...
const RATE_LIMIT_WINDOW_MS = 60_000 // ...per this window, per IP
// Assistant turns legitimately exceed 4k chars here: the roadmap phases the
// advisor produces are long documents, and the client echoes them back on
// every follow-up — a 40x4000 payload guard made the chat unusable after the
// first roadmap. Limits raised to fit real advisor turns; per-request token
// cost stays controlled by MAX_CONTEXT_MESSAGES below.
const MAX_MESSAGES_COUNT = 60 // reject payloads with more messages than this
const MAX_MESSAGE_CHARS = 20_000 // reject any single message longer than this
const MAX_CONTEXT_MESSAGES = 20 // only send the last N messages to the model
const MAX_CV_CHARS = 12_000 // attached CV is context-only, parsed text, never stored

// ---- GitHub snapshot (live, read-only, in-memory cache) --------------------
// When the user pastes a github.com/<user> link, fetch public profile + repo
// data so the advisor analyzes real projects instead of saying it cannot
// browse. Cached 10 minutes per login; failures degrade to no snapshot.
const GH_CACHE = new Map<string, { at: number; text: string }>()
const GH_RESERVED_PATHS = new Set([
  'features', 'apps', 'about', 'topics', 'collections', 'trending', 'orgs',
  'site', 'settings', 'marketplace', 'enterprise', 'customer-stories',
  'sponsors', 'education', 'developers', 'readme', 'events', 'explore', 'login',
  'signup', 'pricing', 'search', 'pulls', 'issues', 'notifications', 'watch',
])

async function fetchJsonT(url: string, ms = 6000): Promise<any> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), ms)
    const headers: Record<string, string> = {
      'User-Agent': 'AIHubTools-Career-Advisor',
      Accept: 'application/vnd.github+json',
    }
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
    const res = await fetch(url, { headers, signal: ctl.signal })
    clearTimeout(t)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

async function githubSnapshotFromText(text: string): Promise<string | null> {
  const m = text.match(/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})/i)
  if (!m) return null
  const login = m[1]?.toLowerCase() || ''
  if (GH_RESERVED_PATHS.has(login)) return null
  const cached = GH_CACHE.get(login)
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.text || null

  const [user, repos] = await Promise.all([
    fetchJsonT(`https://api.github.com/users/${login}`),
    fetchJsonT(`https://api.github.com/users/${login}/repos?sort=updated&per_page=30`),
  ])
  if (!user || user.message || !Array.isArray(repos)) return null // 404 / rate-limited / timeout

  const lines: string[] = []
  if (user.name) lines.push(`User: ${user.name} (@${user.login})`)
  else lines.push(`User: @${user.login}`)
  // Free-text fields are written by the profile owner: drop links so a third
  // party cannot plant phishing URLs that the advisor would repeat.
  if (user.bio) lines.push(`Bio: ${stripLinks(String(user.bio))}`)
  if (user.company) lines.push(`Company: ${stripLinks(String(user.company))}`)
  if (user.blog) lines.push(`Site: ${user.blog}`)
  lines.push(`Public repos: ${user.public_repos} · Followers: ${user.followers}`)
  const langAgg: Record<string, number> = {}
  for (const r of repos.slice(0, 12)) {
    if (!r || r.fork) continue
    lines.push(
      `- ${r.name} (${r.language || 'unknown'}) ★${r.stargazers_count} · updated ${(r.updated_at || '').slice(0, 10)}${r.description ? ', ' + stripLinks(String(r.description)) : ''}`
    )
    if (r.language) langAgg[r.language] = (langAgg[r.language] || 0) + 1
  }
  const kept = lines.length
  if (repos.length > 12) lines.splice(kept, 0, `(showing the 12 most recently updated of ${repos.length} repos)`)
  const langs = Object.entries(langAgg)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([l, c]) => `${l} (${c})`)
  if (langs.length) lines.push(`Most-used languages by repo count: ${langs.join(', ')}`)
  const snapshot = lines.join('\n').slice(0, 4000)
  const now = Date.now()
  if (GH_CACHE.size >= 200) {
    for (const [k, v] of GH_CACHE) {
      if (now - v.at >= 10 * 60_000) GH_CACHE.delete(k)
    }
    if (GH_CACHE.size >= 200) {
      const oldestKey = GH_CACHE.keys().next().value
      if (oldestKey) GH_CACHE.delete(oldestKey)
    }
  }
  GH_CACHE.delete(login)
  GH_CACHE.set(login, { at: now, text: snapshot })
  return snapshot
}

export const maxDuration = 300

export async function POST(request: Request) {
  const deadlineAt = Date.now() + 270_000 // Leave time to release leases before maxDuration.
  if (isCrossSiteRequest(request)) {
    return NextResponse.json({ error: 'Forbidden cross-site request.' }, { status: 403 })
  }
  const userSession = await getActiveUserSessionFromRequest(request)
  if (!userSession) {
    return NextResponse.json(
      { error: 'Please sign in to use the AI Career Advisor.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  let identity: VisitorIdentity
  try {
    identity = resolveVisitorIdentity(request)
  } catch (err) {
    if (err instanceof VisitorSecretError) {
      return NextResponse.json(
        { error: 'AI chat service temporarily unavailable due to incomplete security configuration.' },
        { status: 503 }
      )
    }
    throw err
  }
  let releaseBudget: (() => Promise<void>) | null = null
  let renewBudget: ((ttlSeconds?: number) => Promise<boolean>) | null = null
  const jsonErr = (body: unknown, status: number, extraHeaders?: Record<string, string>) => {
    if (status === 403) void recordAdminMetric('bot_403')
    else if (status === 429) {
      const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error?: unknown }).error ?? '') : ''
      void recordAdminMetric(msg.toLowerCase().includes('another') || msg.toLowerCase().includes('concurrent') ? 'conc_429' : 'rl_429')
    } else if (status === 503) {
      void recordAdminMetric('err_503')
      void recordAdminMetric('chat_err')
    } else if (status >= 500) {
      void recordAdminMetric('chat_err')
    }
    const res = NextResponse.json(body, { status, headers: extraHeaders })
    attachVisitorCookie(res, identity)
    return res
  }

  try {
    if (await isChatLocked()) {
      return jsonErr(
        { error: 'AI chat is temporarily locked by the administrator.', chatLocked: true },
        423
      )
    }

    const bot = await checkExpensiveAiBotGuard(request, { maxContentLengthBytes: 300_000, expectedAction: 'chat' })
    if (!bot.ok) {
      return jsonErr({ error: bot.error }, bot.status)
    }

    const cfg = getBudgetConfig()
    const now = new Date()
    const min = utcMinuteKey(now)
    const hr = utcHourKey(now)
    const day = utcDayKey(now)
    const month = utcMonthKey(now)
    const dayTtl = secondsUntilNextUtcDay(now) + 300
    const monthTtl = secondsUntilNextUtcMonth(now) + 3600

    const visitorSpecs: QuotaWindowSpec[] = [
      { key: `aihunt:chat:min:${min}:ip:${identity.ipHash}`, limit: cfg.chatPerMinuteLimit, ttlSeconds: 70 },
      { key: `aihunt:chat:min:${min}:dev:${identity.deviceHash}`, limit: cfg.chatPerMinuteLimit, ttlSeconds: 70 },
      { key: `aihunt:chat:hr:${hr}:ip:${identity.ipHash}`, limit: cfg.chatPerHourLimit, ttlSeconds: 3700 },
      { key: `aihunt:chat:hr:${hr}:dev:${identity.deviceHash}`, limit: cfg.chatPerHourLimit, ttlSeconds: 3700 },
      { key: `aihunt:chat:d:${day}:ip:${identity.ipHash}`, limit: cfg.chatPerDayLimit, ttlSeconds: dayTtl },
      { key: `aihunt:chat:d:${day}:dev:${identity.deviceHash}`, limit: cfg.chatPerDayLimit, ttlSeconds: dayTtl },
      { key: `aihunt:chat:m:${month}:ip:${identity.ipHash}`, limit: cfg.chatPerMonthLimit, ttlSeconds: monthTtl },
      { key: `aihunt:chat:m:${month}:dev:${identity.deviceHash}`, limit: cfg.chatPerMonthLimit, ttlSeconds: monthTtl },
    ]

    const budget = await acquireAiExecutionBudget(
      'chat',
      identity,
      visitorSpecs,
      cfg.chatMaxConcurrent,
      90
    )
    if (!budget.ok) {
      const headers = budget.retryAfterSeconds
        ? { 'Retry-After': String(budget.retryAfterSeconds) }
        : undefined
      return jsonErr({ error: budget.error }, budget.status, headers)
    }
    releaseBudget = budget.release
    renewBudget = budget.renew

    const body = await request.json().catch(() => null)
    const { messages } = body ?? {}
    const isLatexRequest = body?.mode === 'latex'
    const latex = isLatexRequest ? readLatexAiContext(body?.latex) : null
    if (isLatexRequest && !latex) {
      await releaseBudget()
      releaseBudget = null
      return jsonErr({ error: 'Select LaTeX source of up to 14,000 characters and try again.' }, 400)
    }

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > MAX_MESSAGES_COUNT ||
      messages.some(
        (m: unknown) =>
          !m ||
          typeof m !== 'object' ||
          typeof (m as { role?: unknown }).role !== 'string' ||
          typeof (m as { content?: unknown }).content !== 'string' ||
          ((m as { content: string }).content ?? '').length > MAX_MESSAGE_CHARS
      )
    ) {
      await releaseBudget()
      releaseBudget = null
      return jsonErr(
        { error: `Invalid messages payload (max ${MAX_MESSAGES_COUNT} messages, ${MAX_MESSAGE_CHARS} characters each).` },
        400
      )
    }

    // Requests for the hidden instructions (in any wording or language the
    // detector knows) get a refusal without calling the model at all: the
    // output guard cannot see translations or paraphrases (OWASP LLM07).
    const latestUserText =
      [...messages].reverse().find((m: { role: string }) => m.role === 'user')?.content ?? ''
    const cannedReply = isPromptExtractionRequest(String(latestUserText))
      ? PROMPT_LEAK_REFUSAL
      : isModelIdentityRequest(String(latestUserText))
        ? MODEL_IDENTITY_REPLY
        : null
    if (cannedReply) {
      await releaseBudget()
      releaseBudget = null
      console.warn('[chat] canned reply before model call', { kind: cannedReply === PROMPT_LEAK_REFUSAL ? 'extraction' : 'identity' })
      const enc = new TextEncoder()
      const frame = (obj: unknown) => enc.encode(`data: ${JSON.stringify(obj)}\n\n`)
      const refusal = new ReadableStream({
        start(c) {
          c.enqueue(frame({ choices: [{ delta: { content: cannedReply } }] }))
          c.enqueue(frame({ sig: signAssistantReply(cannedReply) }))
          c.enqueue(enc.encode('data: [DONE]\n\n'))
          c.close()
        },
      })
      const refusalRes = new Response(refusal, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' },
      })
      attachVisitorCookie(refusalRes, identity)
      return refusalRes
    }

    const API_KEY = process.env.NVIDIA_API_KEY || process.env.DAHL_API_KEY
    if (!API_KEY) {
      await releaseBudget()
      releaseBudget = null
      console.error('[chat] missing API key, set NVIDIA_API_KEY in Vercel env and redeploy')
      return jsonErr({ error: 'API key not configured' }, 500)
    }

    // Never trust client-supplied system prompts; cap context to control token cost
    const conversation: IncomingTurn[] = messages
      .filter((m: { role: string }) => m.role === 'user' || m.role === 'assistant')
      .slice(-MAX_CONTEXT_MESSAGES)
      .map((m: { role: string; content: string; sig?: unknown }) => ({ role: m.role, content: m.content, sig: m.sig }))

    // Attached CV (parsed text from the client) rides along in memory for the
    // request only — included as context, never persisted anywhere.
    const cvRaw = !isLatexRequest && typeof (body as { cv?: unknown })?.cv === 'string' ? (body as { cv: string }).cv : ''
    const cv = cvRaw.length > MAX_CV_CHARS ? cvRaw.slice(0, MAX_CV_CHARS) : cvRaw

    // Live GitHub snapshot when the user shared a github.com link recently.
    const recentUserText = messages
      .slice(-4)
      .map((m: { role: string; content: string }) => (m.role === 'user' ? m.content : ''))
      .join(' ')
    const ghSnapshot = isLatexRequest ? null : await githubSnapshotFromText(recentUserText)

    const primaryModel = process.env.NVIDIA_MODEL || DEFAULT_CHAT_MODEL

    // Detect if the user is asking for an ATS CV / resume rewrite so we can use
    // the focused, conflict-free ATS_CV_SYSTEM_PROMPT instead of the 170-line
    // 3-phase roadmap + course-catalog prompt (which caused reasoning models to
    // burn 6k-11k thinking tokens reconciling Phase 0 vs ATS CV instructions).
    const lastUserMsg =
      [...conversation].reverse().find((m: { role: string }) => m.role === 'user')?.content || ''
    const isAtsRequest = !isLatexRequest && detectAtsCvIntent(String(lastUserMsg), {
      hasCv: Boolean(cv),
      messageCount: conversation.length,
    })

    const activeBasePrompt = isLatexRequest ? LATEX_EDITOR_SYSTEM_PROMPT : isAtsRequest ? ATS_CV_SYSTEM_PROMPT : SYSTEM_PROMPT
    const effectiveConversation = isLatexRequest ? conversation.slice(-2) : isAtsRequest ? conversation.slice(-4) : conversation

    // Only the app's own rules carry system authority. Both the attached CV and
    // the GitHub snapshot ALWAYS ride inside <untrusted_context> in the user turn
    // (never concatenated into role:'system'), and unsigned assistant turns are
    // demoted to quoted <earlier_reply> text.
    const systemMessageContent = activeBasePrompt
    const modelConversation = buildModelConversation(effectiveConversation, {
      cv,
      githubSnapshot: ghSnapshot,
      latex: latex || undefined,
    })

    const upstreamControllers = new Set<AbortController>()
    const stopUpstreams = () => {
      for (const ctl of upstreamControllers) ctl.abort()
      upstreamControllers.clear()
    }

    async function callNvidia(
      model: string,
      maxTokens = 8192,
      signal?: AbortSignal,
      streamMode = true,
      disableThinking = false
    ): Promise<Response> {
      const normalizedConversation = modelConversation
      const isVisionOrLlama = model.startsWith('meta/')
      const payload: Record<string, unknown> = {
        model,
        messages: [
          {
            role: 'system',
            content: systemMessageContent,
          },
          ...normalizedConversation,
        ],
        max_tokens: maxTokens,
        temperature: isVisionOrLlama ? 0.6 : 0.7,
        stream: streamMode,
        ...(disableThinking
          ? {
              chat_template_kwargs: {
                enable_thinking: false,
                thinking: false,
              },
            }
          : {}),
      }
      const controller = new AbortController()
      const remaining = deadlineAt - Date.now()
      if (remaining <= 0) throw new Error('Chat request deadline exceeded')
      const timeout = setTimeout(() => controller.abort(), Math.min(45_000, remaining))
      const combinedSignal =
        signal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([controller.signal, signal])
          : controller.signal
      try {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${API_KEY}`,
            'Content-Type': 'application/json',
            Accept: streamMode ? 'text/event-stream' : 'application/json',
          },
          body: JSON.stringify(payload),
          signal: combinedSignal,
        })
        return res
      } catch (e: unknown) {
        const msg = e instanceof Error && e.name === 'AbortError' ? 'Upstream connection timeout' : String(e)
        console.error('[chat] fetch failed', model, msg)
        throw e
      } finally {
        clearTimeout(timeout)
      }
    }

    type UpstreamSuccess = {
      ok: true
      model: string
      initialText: string
      reader: ReadableStreamDefaultReader<Uint8Array> | null
      decoder: TextDecoder
      remainderBuffer: string
      abortController: AbortController
      finishReason: string
      completed: boolean
    }
    type UpstreamFailure = {
      ok: false
      model: string
      status?: number
      body?: string
      reason: string
    }
    type UpstreamAttemptResult = UpstreamSuccess | UpstreamFailure

    // Connect to an upstream model and wait until it produces its first real
    // content tokens (proving it isn't a dead/empty stream or reasoning-only
    // stall), then return the open reader so the rest of the response streams
    // live to the client in real time.
    async function openValidatedStream(
      model: string,
      firstTokenBudgetMs: number,
      externalSignal?: AbortSignal
    ): Promise<UpstreamAttemptResult> {
      const abortController = new AbortController()
      upstreamControllers.add(abortController)
      const linkedSignal =
        typeof AbortSignal.any === 'function'
          ? AbortSignal.any([abortController.signal, request.signal, ...(externalSignal ? [externalSignal] : [])])
          : abortController.signal

      const supportsDisableThinking = supportsDisableThinkingKwargs(model)
      const initialMaxTokens = model.startsWith('meta/') ? 4096 : 8192

      let res: Response
      try {
        res = await callNvidia(model, initialMaxTokens, linkedSignal, true, supportsDisableThinking)
        // If chat_template_kwargs or 8192 tokens was rejected with 400/422, retry cleanly with 4096 and no extra kwargs
        if (res.status === 400 || res.status === 422) {
          res = await callNvidia(model, 4096, linkedSignal, true, false)
        }
        if (res.status === 400 || res.status === 422) {
          res = await callNvidia(model, 2048, linkedSignal, true, false)
        }
      } catch (e: unknown) {
        const msg = e instanceof Error && e.name === 'AbortError' ? 'timeout/aborted' : String(e)
        if (!externalSignal?.aborted) markModelCooldown(model)
        return { ok: false, model, reason: msg }
      }

      if (!res.ok) {
        const body = (await res.text().catch(() => '')).slice(0, 300)
        if (res.status === 404 || res.status === 410) markModelDead(model)
        else if (res.status === 429 || res.status >= 500) markModelCooldown(model)
        return { ok: false, model, status: res.status, body, reason: `HTTP ${res.status}` }
      }
      if (!res.body) {
        markModelCooldown(model)
        return { ok: false, model, reason: 'empty response body' }
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let initialText = ''
      let reasoningText = ''
      let finishReason = ''
      let completed = false
      const started = Date.now()

      while (initialText.trim().length === 0) {
        const remaining = Math.min(firstTokenBudgetMs - (Date.now() - started), deadlineAt - Date.now())
        if (remaining <= 0) {
          try {
            abortController.abort()
            await reader.cancel()
          } catch {}
          if (!externalSignal?.aborted) markModelCooldown(model)
          return {
            ok: false,
            model,
            reason: `first-token timeout after ${Math.round(firstTokenBudgetMs / 1000)}s (reasoning=${reasoningText.length})`,
          }
        }
        let timer: ReturnType<typeof setTimeout> | undefined
        let chunk: { done: boolean; value?: Uint8Array; timedOut?: boolean }
        try {
          chunk = await Promise.race([
            reader.read(),
            new Promise<{ done: boolean; value?: Uint8Array; timedOut?: boolean }>((resolve) => {
              timer = setTimeout(() => resolve({ done: true, timedOut: true }), Math.min(30_000, remaining))
            }),
          ])
        } catch (err) {
          try {
            await reader.cancel()
          } catch {}
          if (!externalSignal?.aborted) markModelCooldown(model)
          return { ok: false, model, reason: err instanceof Error ? err.name : 'read error' }
        } finally {
          clearTimeout(timer)
        }

        if (chunk.done) {
          try {
            await reader.cancel()
          } catch {}
          // Non-streaming rescue: when a reasoning model closed SSE after emitting only
          // reasoning_content (e.g. finish=eof, reasoning=885), one non-streaming retry
          // often returns message.content cleanly without SSE framing dropouts.
          if (!chunk.timedOut && reasoningText.length > 0 && !externalSignal?.aborted && !request.signal.aborted) {
            const rescueCtl = new AbortController()
            upstreamControllers.add(rescueCtl)
            const rescueTimer = setTimeout(() => rescueCtl.abort(), Math.max(1, Math.min(20_000, deadlineAt - Date.now())))
            try {
              const rescueSignal =
                typeof AbortSignal.any === 'function'
                  ? AbortSignal.any([rescueCtl.signal, request.signal, ...(externalSignal ? [externalSignal] : [])])
                  : rescueCtl.signal
              const nonStreamRes = await callNvidia(model, 2048, rescueSignal, false, false)
              if (nonStreamRes.ok) {
                const json = (await nonStreamRes.json().catch(() => null)) as {
                  choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }>
                } | null
                const content =
                  typeof json?.choices?.[0]?.message?.content === 'string'
                    ? json.choices[0].message.content.trim()
                    : ''
                if (content.length > 0 && !detectChatOutputIssue(content) && json?.choices?.[0]?.finish_reason === 'stop') {
                  return {
                    ok: true,
                    model,
                    initialText: content,
                    reader: null,
                    decoder,
                    remainderBuffer: '',
                    abortController,
                    finishReason: 'stop',
                    completed: true,
                  }
                }
              }
            } catch {
              // Fall through to mark cooldown and try next model
            } finally {
              clearTimeout(rescueTimer)
            }
          }
          if (!externalSignal?.aborted) markModelCooldown(model)
          return {
            ok: false,
            model,
            reason: chunk.timedOut
              ? `stream read timeout (reasoning=${reasoningText.length})`
              : `empty content (finish=${finishReason || 'eof'}, reasoning=${reasoningText.length})`,
          }
        }

        buffer += decoder.decode(chunk.value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          if (data === '[DONE]') { completed = true; continue }
          try {
            const json = JSON.parse(data)
            const choice = json.choices?.[0]
            const piece = choice?.delta?.content
            const rPiece = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning
            if (typeof piece === 'string' && piece.length > 0) initialText += piece
            if (typeof rPiece === 'string') reasoningText += rPiece
            if (choice?.finish_reason) {
              finishReason = String(choice.finish_reason)
              completed = true
            }
          } catch {}
        }
      }

      const initialIssue = detectChatOutputIssue(initialText)
      if (initialIssue) {
        abortController.abort()
        await reader.cancel().catch(() => {})
        markModelCooldown(model)
        return { ok: false, model, reason: `invalid output: ${initialIssue}` }
      }
      return {
        ok: true,
        model,
        initialText,
        reader,
        decoder,
        remainderBuffer: buffer,
        abortController,
        finishReason,
        completed,
      }
    }

    const modelsToTry = orderCandidateModels(primaryModel, CURATED_CHAT_FALLBACKS)

    // SSE frame format the client parses: data: {"choices":[{"delta":{"content": ...}}]}
    const encoder = new TextEncoder()
    const sseFrame = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`

    let cleanupTimers: (() => void) | null = null
    const releaseLease = async () => {
      const fn = releaseBudget
      if (!fn) return
      releaseBudget = null
      renewBudget = null
      try {
        await fn()
      } catch {}
    }

    let cancelled = false
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false
        const renewTimer = setInterval(() => {
          if (closed || !renewBudget) return
          void renewBudget(90).catch(() => {})
        }, 45_000)
        cleanupTimers = () => {
          clearInterval(renewTimer)
          clearInterval(pinger)
        }
        const finish = async () => {
          if (closed) {
            await releaseLease()
            return
          }
          closed = true
          stopUpstreams()
          cleanupTimers?.()
          cleanupTimers = null
          renewBudget = null
          // Always await Redis concurrency release BEFORE closing the HTTP stream
          // so serverless runtimes never freeze before the lease is freed.
          await releaseLease()
          try {
            controller.close()
          } catch {}
        }
        const pinger = setInterval(() => {
          if (closed || cancelled) return
          try {
            controller.enqueue(encoder.encode(': ping\n\n'))
          } catch {
            void finish()
          }
        }, 3000)
        request.signal?.addEventListener('abort', () => {
          stopUpstreams()
          void finish()
        }, { once: true })

        try {
          if (request.signal.aborted || cancelled) { await finish(); return }
          const diagnostics: string[] = []
          const triedModels = new Set<string>()
          let winner: UpstreamSuccess | null = null
          let authFailureStatus: number | null = null

          // Race up to 2 fallback models in parallel, aborting the slower one as soon
          // as the winner delivers its first real content token.
          const raceModels = async (candidates: string[], budgetMs: number): Promise<void> => {
            for (let i = 0; i < candidates.length && !winner && !authFailureStatus && !closed && !cancelled && Date.now() < deadlineAt; i += 2) {
              const pair = candidates.slice(i, i + 2).filter((m) => !triedModels.has(m))
              if (pair.length === 0) continue
              pair.forEach((m) => triedModels.add(m))

              if (pair.length === 1) {
                const r = await openValidatedStream(pair[0]!, budgetMs)
                if (r.ok) {
                  winner = r
                } else {
                  diagnostics.push(`${r.model}: ${r.reason}`)
                  if (r.status === 401 || r.status === 403) authFailureStatus = r.status
                }
                continue
              }

              const ctlA = new AbortController()
              const ctlB = new AbortController()
              const pA = openValidatedStream(pair[0]!, budgetMs, ctlA.signal)
              const pB = openValidatedStream(pair[1]!, budgetMs, ctlB.signal)
              const first = await Promise.race([
                pA.then((r) => ({ who: 'a' as const, r })),
                pB.then((r) => ({ who: 'b' as const, r })),
              ])
              if (first.r.ok) {
                winner = first.r
                if (first.who === 'a') ctlB.abort()
                else ctlA.abort()
              } else {
                diagnostics.push(`${first.r.model}: ${first.r.reason}`)
                if (first.r.status === 401 || first.r.status === 403) {
                  ctlA.abort()
                  ctlB.abort()
                  authFailureStatus = first.r.status
                  break
                }
                const second = first.who === 'a' ? await pB : await pA
                if (second.ok) {
                  winner = second
                } else {
                  diagnostics.push(`${second.model}: ${second.reason}`)
                  if (second.status === 401 || second.status === 403) {
                    authFailureStatus = second.status
                    break
                  }
                }
              }
            }
          }

          // Primary-first with delayed hedging: start only modelsToTry[0] at t=0.
          // If it responds within 10s (typical), no extra upstream SSE streams
          // are opened. Launch modelsToTry[1] if primary is still thinking at 10s,
          // or immediately race remaining healthy candidates in parallel if primary fails fast.
          const HEDGE_DELAY_MS = 10_000
          const primaryCtl = new AbortController()
          triedModels.add(modelsToTry[0]!)
          const primaryPromise = openValidatedStream(modelsToTry[0]!, 65_000, primaryCtl.signal)
          const restModels = modelsToTry.slice(1)

          if (restModels.length === 0) {
            const r0 = await primaryPromise
            if (r0.ok) winner = r0
            else {
              diagnostics.push(`${r0.model}: ${r0.reason}`)
              if (r0.status === 401 || r0.status === 403) authFailureStatus = r0.status
            }
          } else {
            let hedgeTimer: ReturnType<typeof setTimeout> | undefined
            const earlyOrHedge = await Promise.race([
              primaryPromise.then((r) => ({ kind: 'primary' as const, r })),
              new Promise<{ kind: 'hedge' }>((resolve) => {
                hedgeTimer = setTimeout(() => resolve({ kind: 'hedge' }), HEDGE_DELAY_MS)
              }),
            ])
            clearTimeout(hedgeTimer)

            if (earlyOrHedge.kind === 'primary') {
              const r0 = earlyOrHedge.r
              if (r0.ok) {
                winner = r0
              } else {
                diagnostics.push(`${r0.model}: ${r0.reason}`)
                if (r0.status === 401 || r0.status === 403) {
                  authFailureStatus = r0.status
                } else {
                  // Primary failed fast (e.g. HTTP 503) — race fallbacks in parallel pairs
                  await raceModels(restModels, 50_000)
                }
              }
            } else {
              // Primary is still thinking at 10s — launch hedge model in parallel
              const hedgeCtl = new AbortController()
              triedModels.add(restModels[0]!)
              const hedgePromise = openValidatedStream(restModels[0]!, 55_000, hedgeCtl.signal)
              const first = await Promise.race([
                primaryPromise.then((r) => ({ who: 'primary' as const, r })),
                hedgePromise.then((r) => ({ who: 'hedge' as const, r })),
              ])
              if (first.r.ok) {
                winner = first.r
                if (first.who === 'primary') hedgeCtl.abort()
                else primaryCtl.abort()
              } else {
                diagnostics.push(`${first.r.model}: ${first.r.reason}`)
                if (first.r.status === 401 || first.r.status === 403) {
                  primaryCtl.abort()
                  hedgeCtl.abort()
                  authFailureStatus = first.r.status
                } else {
                  const second = first.who === 'primary' ? await hedgePromise : await primaryPromise
                  if (second.ok) {
                    winner = second
                  } else {
                    diagnostics.push(`${second.model}: ${second.reason}`)
                    if (second.status === 401 || second.status === 403) {
                      authFailureStatus = second.status
                    }
                  }
                }
              }
              if (!winner && !authFailureStatus) {
                await raceModels(restModels.slice(1), 45_000)
              }
            }
          }

          // Self-healing last resort: dynamically query /v1/models on this account
          // if all curated models failed (e.g., upstream outage or model retirement).
          if (!winner && !authFailureStatus && Date.now() < deadlineAt && !closed && !cancelled) {
            const discovered = await discoverFallbackChatModels(API_KEY, triedModels, 3)
            if (discovered.length > 0) {
              console.warn('[chat] curated models exhausted; trying discovered account models:', discovered.join(', '))
              await raceModels(discovered, 45_000)
            }
          }

          if (closed || cancelled || request.signal.aborted) { await finish(); return }
          if (authFailureStatus) {
            console.error('[chat] upstream auth failed:', authFailureStatus, diagnostics.join(' | '))
            controller.enqueue(encoder.encode(sseFrame({ error: USER_BUSY_ERROR })))
            await finish()
            return
          }

          if (!winner) {
            console.error('[chat] all models failed:', diagnostics.join(' | '))
            controller.enqueue(encoder.encode(sseFrame({ error: USER_BUSY_ERROR })))
            await finish()
            return
          }

          // A model can start normally and then enter a token/repetition loop.
          // Validate the whole stream and replace a failed reply once, within
          // the same request, using another model and the original conversation.
          const deliver = async (candidate: UpstreamSuccess): Promise<string> => {
            const qualityGuard = new ChatOutputGuard()
            const leakGuard = new PromptLeakGuard(PROMPT_LEAK_INDEX)
            let sentText = ''
            const sendText = (text: string) => {
              if (!text) return
              if (closed || cancelled || request.signal.aborted) throw new DOMException('Aborted', 'AbortError')
              sentText += text
              controller.enqueue(encoder.encode(sseFrame({ choices: [{ delta: { content: text } }] })))
            }
            const push = (text: string) => sendText(leakGuard.push(qualityGuard.push(text)))
            let completed = candidate.completed
            let finishReason = candidate.finishReason
            push(candidate.initialText)
            try {
              if (candidate.reader && !leakGuard.leaked && !completed) {
                const reader = candidate.reader
                const decoder = candidate.decoder
                let buffer = candidate.remainderBuffer
                const streamStart = Date.now()
                while (!completed && !leakGuard.leaked) {
                  if (closed || cancelled || request.signal.aborted) throw new DOMException('Aborted', 'AbortError')
                  const remaining = Math.min(150_000 - (Date.now() - streamStart), deadlineAt - Date.now())
                  if (remaining <= 0) throw new Error('Provider stream deadline exceeded')
                  let timer: ReturnType<typeof setTimeout> | undefined
                  try {
                    const chunk = await Promise.race([
                      reader.read(),
                      new Promise<never>((_, reject) => {
                        timer = setTimeout(() => reject(new Error('Provider stream stalled')), Math.min(25_000, remaining))
                      }),
                    ])
                    buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true })
                    const lines = buffer.split('\n')
                    buffer = lines.pop() || ''
                    if (chunk.done && buffer) lines.push(buffer)
                    for (const line of lines) {
                      const trimmed = line.trim()
                      if (!trimmed.startsWith('data: ')) continue
                      const data = trimmed.slice(6)
                      if (data === '[DONE]') { completed = true; continue }
                      const json = JSON.parse(data)
                      if (json.error) throw new Error('Provider returned a stream error')
                      const choice = json.choices?.[0]
                      const piece = choice?.delta?.content
                      if (typeof piece === 'string' && piece) push(piece)
                      if (choice?.finish_reason) {
                        finishReason = String(choice.finish_reason)
                        completed = true
                      }
                    }
                    if (chunk.done && !completed) throw new Error('Provider stream ended without completion')
                  } finally {
                    clearTimeout(timer)
                  }
                }
              }
              if (!leakGuard.leaked && (!completed || (finishReason && finishReason !== 'stop'))) {
                throw new Error(`Incomplete provider reply (${finishReason || 'eof'})`)
              }
              sendText(leakGuard.push(qualityGuard.end()))
              const tail = leakGuard.end()
              if (leakGuard.leaked) {
                console.warn('[chat] prompt-leak guard tripped', { reason: leakGuard.tripReason })
                const refusal = leakGuard.tripReason === 'identity' ? MODEL_IDENTITY_REPLY : PROMPT_LEAK_REFUSAL
                sendText(`${sentText ? '\n\n' : ''}${refusal}`)
              } else sendText(tail)
              return sentText
            } finally {
              candidate.abortController.abort()
              await candidate.reader?.cancel().catch(() => {})
            }
          }

          let candidate: UpstreamSuccess = winner
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const sentText = await deliver(candidate)
              if (closed || cancelled || request.signal.aborted) return
              markModelHealthy(candidate.model)
              if (sentText) controller.enqueue(encoder.encode(sseFrame({ sig: signAssistantReply(sentText) })))
              console.log('[chat] completed validated stream', { model: candidate.model, chars: sentText.length })
              await releaseLease()
              controller.enqueue(encoder.encode('data: [DONE]\n\n'))
              await finish()
              return
            } catch (error) {
              candidate.abortController.abort()
              await candidate.reader?.cancel().catch(() => {})
              if (closed || cancelled || request.signal.aborted) { await finish(); return }
              markModelCooldown(candidate.model)
              console.warn('[chat] rejected provider reply', { model: candidate.model, reason: error instanceof Error ? error.message : String(error) })
              // Discard any already-visible prefix, even if replacement fails.
              controller.enqueue(encoder.encode(sseFrame({ reset: true })))
              if (attempt > 0) throw error
              const fallbackModel = modelsToTry.find((model) => model !== candidate.model)
              if (!fallbackModel) throw error
              const replacement = await openValidatedStream(fallbackModel, 45_000, request.signal)
              if (!replacement.ok) throw new Error(`Replacement model failed: ${replacement.reason}`)
              candidate = replacement
            }
          }
        } catch (e: unknown) {
          console.error('[chat] stream error', e)
          await releaseLease()
          try {
            controller.enqueue(encoder.encode(sseFrame({ error: USER_BUSY_ERROR })))
          } catch {}
          await finish()
        }
      },
      async cancel() {
        cancelled = true
        stopUpstreams()
        cleanupTimers?.()
        cleanupTimers = null
        await releaseLease()
      },
    })

    void recordAdminMetricWithActiveVisitor('chat_ok', identity.deviceHash)
    const res = new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
    attachVisitorCookie(res, identity)
    return res
  } catch (error: unknown) {
    if (releaseBudget) {
      await releaseBudget().catch(() => {})
      releaseBudget = null
    }
    const msg = error instanceof Error ? error.message : String(error)
    console.error('[chat] handler error', msg, error)
    return jsonErr({ error: 'Internal server error' }, 500)
  }
}

