import { NextResponse } from 'next/server'
import { isCrossSiteRequest } from '@/lib/server/auth'
import { recordAdminMetric, recordAdminMetricWithActiveVisitor } from '@/lib/server/admin-metrics'
import { checkExpensiveAiBotGuard } from '@/lib/server/bot-guard'
import { isChatLocked } from '@/lib/server/chat-lock'
import {
  acquireAiExecutionBudget,
  secondsUntilNextUtcDay,
  secondsUntilNextUtcMonth,
  utcDayKey,
  utcMinuteKey,
  utcMonthKey,
  type QuotaWindowSpec,
} from '@/lib/server/quota'
import { attachVisitorCookie, resolveVisitorIdentity, VisitorSecretError, type VisitorIdentity } from '@/lib/server/visitor'
import {
  CURATED_CHAT_FALLBACKS,
  discoverFallbackChatModels,
  markModelCooldown,
  markModelDead,
  markModelHealthy,
  orderCandidateModels,
  supportsDisableThinkingKwargs,
} from '@/lib/server/nvidia-models'

export const dynamic = 'force-dynamic'
export const maxDuration = 90

const NVIDIA_API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions'
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions'

type CodeAiAction = 'chat' | 'explain' | 'fix' | 'refactor' | 'tests' | 'generate'
type ModelPreference = 'deepseek' | 'glm' | 'auto'

interface HistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

const VALID_ACTIONS = new Set<CodeAiAction>(['chat', 'explain', 'fix', 'refactor', 'tests', 'generate'])
const VALID_PREFS = new Set<ModelPreference>(['deepseek', 'glm', 'auto'])

const DEEPSEEK_NVIDIA_MODELS = [
  'deepseek-ai/deepseek-v3.2',
  'deepseek-ai/deepseek-v3.1',
  'deepseek-ai/deepseek-r1',
  'qwen/qwen2.5-coder-32b-instruct',
] as const

const GLM_NVIDIA_MODELS = [
  'z-ai/glm4.7',
  'z-ai/glm-4.7',
  'thudm/glm-4-9b-chat',
  'deepseek-ai/deepseek-v3.2',
] as const

const OPENROUTER_FREE_BY_PREF: Record<ModelPreference, readonly string[]> = {
  deepseek: ['deepseek/deepseek-r1:free', 'openrouter/free'],
  glm: ['z-ai/glm-4.5-air:free', 'openrouter/free'],
  auto: ['deepseek/deepseek-r1:free', 'z-ai/glm-4.5-air:free', 'openrouter/free'],
}

const SYSTEM_PROMPT = `You are AIHubTools Code Copilot inside a browser VS Code IDE.
Rules:
1. Give concise, accurate, production-ready coding help.
2. When proposing code changes or generating code, include a single clean fenced markdown code block (\`\`\`<lang> ... \`\`\`) containing the COMPLETE updated file (or self-contained snippet when the user asked for a small snippet) so the user can apply it with one click.
3. Keep explanations crisp and structured (short bullets, no fluff).
4. Never invent nonexistent APIs or expose secrets. Reply in the same language the user writes in (English, Arabic, or French).`

function getNvidiaKey(): string {
  return (process.env.NVIDIA_API_KEY || process.env.DAHL_API_KEY || '').trim()
}

function getOpenRouterKey(): string {
  return (process.env.OPENROUTER_API_KEY || '').trim()
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\0/g, '').slice(0, maxLen)
}

function buildActionInstruction(action: CodeAiAction, prompt: string, filename: string, language: string): string {
  const custom = prompt.trim()
  switch (action) {
    case 'explain':
      return custom || `Explain clearly what ${filename || `this ${language} code`} does, highlight edge cases, and note time/space complexity where relevant.`
    case 'fix':
      return custom || `Find any bugs, logic errors, or security/runtime issues in ${filename || `this ${language} code`} and provide the complete fixed code in a single fenced code block.`
    case 'refactor':
      return custom || `Refactor ${filename || `this ${language} code`} for readability, clean typing, and performance while preserving behavior. Return the complete refactored file in a single fenced code block.`
    case 'tests':
      return custom || `Write practical unit tests covering happy paths and edge cases for ${filename || `this ${language} code`} in a single fenced code block.`
    case 'generate':
      return custom || `Generate clean, well-structured ${language} code for ${filename || 'this file'}.`
    case 'chat':
    default:
      return custom
  }
}

function extractPrimaryCodeBlock(markdown: string): { language: string; code: string } | null {
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let best: { language: string; code: string } | null = null
  let match: RegExpExecArray | null
  while ((match = regex.exec(markdown)) !== null) {
    const lang = (match[1] || 'plaintext').trim().toLowerCase()
    const code = (match[2] || '').replace(/\n$/, '')
    if (!code.trim()) continue
    if (!best || code.length > best.code.length) {
      best = { language: lang, code }
    }
  }
  return best
}

function formatModelLabel(model: string): string {
  const clean = model.split('/').pop() || model
  return clean.replace(/:free$/i, '')
}

async function callOpenAiCompatible(args: {
  url: string
  apiKey: string
  model: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  extraHeaders?: Record<string, string>
  timeoutMs?: number
  disableThinking?: boolean
}): Promise<{ ok: true; text: string } | { ok: false; status: number; retryable: boolean; dead: boolean; detail: string }> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), args.timeoutMs ?? 24_000)
  try {
    const payload: Record<string, unknown> = {
      model: args.model,
      messages: args.messages,
      temperature: 0.2,
      max_tokens: 2048,
      stream: false,
    }
    if (args.disableThinking) {
      payload.chat_template_kwargs = { thinking: false, enable_thinking: false }
    }
    const res = await fetch(args.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${args.apiKey}`,
        ...(args.extraHeaders ?? {}),
      },
      body: JSON.stringify(payload),
      signal: ctl.signal,
    })

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 240)
      const dead = res.status === 404 || res.status === 410
      const retryable = res.status === 429 || res.status >= 500 || dead || res.status === 400
      return { ok: false, status: res.status, retryable, dead, detail }
    }

    const data = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string | null; reasoning_content?: string | null } }>
    } | null
    const raw = data?.choices?.[0]?.message?.content?.trim() || ''
    if (!raw) {
      return { ok: false, status: 502, retryable: true, dead: false, detail: 'Empty completion' }
    }
    // Strip <think>...</think> tags if emitted inline by reasoning variants.
    const cleaned = raw.replace(/<think>[\s\S]*?<\/think>\s*/gi, '').trim()
    return { ok: true, text: cleaned || raw }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError'
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      retryable: true,
      dead: false,
      detail: isAbort ? 'Upstream timeout' : 'Network error',
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function GET() {
  const providers: string[] = []
  if (getNvidiaKey()) providers.push('nvidia-nim')
  if (getOpenRouterKey()) providers.push('openrouter')
  return NextResponse.json(
    {
      serverReady: providers.length > 0,
      providers,
      defaultPreference: 'deepseek',
      models: {
        deepseek: 'DeepSeek V3.2 / R1 (Free)',
        glm: 'GLM-4.7 (Free)',
        auto: 'Auto Best Free',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function POST(request: Request) {
  if (isCrossSiteRequest(request)) {
    return NextResponse.json({ error: 'Forbidden cross-site request.' }, { status: 403 })
  }

  let identity: VisitorIdentity
  try {
    identity = resolveVisitorIdentity(request)
  } catch (err) {
    if (err instanceof VisitorSecretError) {
      return NextResponse.json(
        { error: 'Code AI service is temporarily unavailable due to incomplete security configuration.' },
        { status: 503 }
      )
    }
    throw err
  }

  const jsonRes = (body: unknown, status = 200, extraHeaders?: Record<string, string>) => {
    if (status === 403) void recordAdminMetric('bot_403')
    else if (status === 429) {
      const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error?: unknown }).error ?? '') : ''
      void recordAdminMetric(msg.toLowerCase().includes('another') || msg.toLowerCase().includes('progress') ? 'conc_429' : 'rl_429')
    } else if (status === 503) {
      void recordAdminMetric('err_503')
      void recordAdminMetric('chat_err')
    } else if (status >= 500) {
      void recordAdminMetric('chat_err')
    } else if (status === 200) {
      void recordAdminMetricWithActiveVisitor('chat_ok', identity.deviceHash)
    }
    const res = NextResponse.json(body, {
      status,
      headers: {
        'Cache-Control': 'private, no-store',
        ...(extraHeaders ?? {}),
      },
    })
    attachVisitorCookie(res, identity)
    return res
  }

  if (await isChatLocked()) {
    return jsonRes({ error: 'AI features are temporarily paused by the administrator.' }, 423)
  }

  const bot = await checkExpensiveAiBotGuard(request, {
    maxContentLengthBytes: 90_000,
    expectedAction: 'chat',
  })
  if (!bot.ok) {
    return jsonRes({ error: bot.error }, bot.status)
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') {
    return jsonRes({ error: 'Invalid JSON request body.' }, 400)
  }

  const rawAction = sanitizeText(body.action, 20) as CodeAiAction
  const action: CodeAiAction = VALID_ACTIONS.has(rawAction) ? rawAction : 'chat'
  const rawPref = sanitizeText(body.modelPreference, 20) as ModelPreference
  const modelPreference: ModelPreference = VALID_PREFS.has(rawPref) ? rawPref : 'deepseek'
  const prompt = sanitizeText(body.prompt, 2_500).trim()
  const filename = sanitizeText(body.filename, 120).trim() || 'untitled.ts'
  const language = sanitizeText(body.language, 40).trim() || 'typescript'
  const code = sanitizeText(body.code, 24_000)
  const selection = sanitizeText(body.selection, 12_000).trim()

  if ((action === 'chat' || action === 'generate') && prompt.length < 2) {
    return jsonRes({ error: 'Enter a coding question or instruction first.' }, 400)
  }
  if (action !== 'chat' && action !== 'generate' && !code.trim() && !selection) {
    return jsonRes({ error: 'Add some code in the editor first.' }, 400)
  }

  const rawHistory = Array.isArray(body.history) ? body.history : []
  const history: HistoryTurn[] = rawHistory
    .slice(-6)
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        ((item as { role?: unknown }).role === 'user' || (item as { role?: unknown }).role === 'assistant') &&
        typeof (item as { content?: unknown }).content === 'string'
    )
    .map((item) => ({
      role: item.role,
      content: sanitizeText(item.content, 4_000).trim(),
    }))
    .filter((item) => item.content.length > 0)

  const nvidiaKey = getNvidiaKey()
  const openRouterKey = getOpenRouterKey()
  if (!nvidiaKey && !openRouterKey) {
    return jsonRes(
      {
        error:
          'Server AI key is not configured in this environment. You can add your own free OpenRouter API key in Settings (⚙) inside the editor.',
        needsByok: true,
      },
      503
    )
  }

  const now = new Date()
  const min = utcMinuteKey(now)
  const day = utcDayKey(now)
  const month = utcMonthKey(now)
  const dayTtl = secondsUntilNextUtcDay(now) + 300
  const monthTtl = secondsUntilNextUtcMonth(now) + 3600

  const visitorSpecs: QuotaWindowSpec[] = [
    { key: `aihunt:codeai:min:${min}:ip:${identity.ipHash}`, limit: 6, ttlSeconds: 70 },
    { key: `aihunt:codeai:min:${min}:dev:${identity.deviceHash}`, limit: 6, ttlSeconds: 70 },
    { key: `aihunt:codeai:d:${day}:ip:${identity.ipHash}`, limit: 35, ttlSeconds: dayTtl },
    { key: `aihunt:codeai:d:${day}:dev:${identity.deviceHash}`, limit: 35, ttlSeconds: dayTtl },
    { key: `aihunt:codeai:m:${month}:ip:${identity.ipHash}`, limit: 250, ttlSeconds: monthTtl },
    { key: `aihunt:codeai:m:${month}:dev:${identity.deviceHash}`, limit: 250, ttlSeconds: monthTtl },
  ]

  const budget = await acquireAiExecutionBudget('chat', identity, visitorSpecs, 2, 75)
  if (!budget.ok) {
    const headers = budget.retryAfterSeconds
      ? { 'Retry-After': String(budget.retryAfterSeconds) }
      : undefined
    return jsonRes({ error: budget.error }, budget.status, headers)
  }

  try {
    const instruction = buildActionInstruction(action, prompt, filename, language)
    const contextParts: string[] = [
      `Active file: ${filename} (language: ${language})`,
    ]
    if (selection) {
      contextParts.push(`Selected snippet:\n\`\`\`${language}\n${selection}\n\`\`\``)
    }
    if (code.trim()) {
      contextParts.push(`Full file content:\n\`\`\`${language}\n${code}\n\`\`\``)
    }
    contextParts.push(`Task:\n${instruction}`)

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...history,
      { role: 'user', content: contextParts.join('\n\n') },
    ]

    const triedNvidia = new Set<string>()

    // 1. Primary: NVIDIA NIM (free serverless developer tier — DeepSeek & GLM prioritized)
    if (nvidiaKey) {
      const preferred =
        modelPreference === 'glm'
          ? [...GLM_NVIDIA_MODELS, ...CURATED_CHAT_FALLBACKS]
          : modelPreference === 'auto'
            ? [
                DEEPSEEK_NVIDIA_MODELS[0],
                GLM_NVIDIA_MODELS[0],
                'qwen/qwen2.5-coder-32b-instruct',
                ...CURATED_CHAT_FALLBACKS,
              ]
            : [...DEEPSEEK_NVIDIA_MODELS, ...CURATED_CHAT_FALLBACKS]

      const primaryModel = preferred[0] ?? DEEPSEEK_NVIDIA_MODELS[0]
      const ordered = orderCandidateModels(primaryModel, preferred.slice(1)).slice(0, 5)
      for (const model of ordered) {
        triedNvidia.add(model)
        const result = await callOpenAiCompatible({
          url: NVIDIA_API_URL,
          apiKey: nvidiaKey,
          model,
          messages,
          timeoutMs: 22_000,
          disableThinking: supportsDisableThinkingKwargs(model),
        })
        if (result.ok) {
          markModelHealthy(model)
          return jsonRes({
            reply: result.text,
            codeBlock: extractPrimaryCodeBlock(result.text),
            model,
            modelLabel: formatModelLabel(model),
            provider: 'NVIDIA NIM (Free)',
          })
        }
        if (result.dead) markModelDead(model)
        else if (result.retryable) markModelCooldown(model)
      }

      // Live model discovery self-healing if curated IDs rotated
      const discovered = await discoverFallbackChatModels(nvidiaKey, triedNvidia, 3)
      for (const model of discovered) {
        const result = await callOpenAiCompatible({
          url: NVIDIA_API_URL,
          apiKey: nvidiaKey,
          model,
          messages,
          timeoutMs: 20_000,
          disableThinking: supportsDisableThinkingKwargs(model),
        })
        if (result.ok) {
          markModelHealthy(model)
          return jsonRes({
            reply: result.text,
            codeBlock: extractPrimaryCodeBlock(result.text),
            model,
            modelLabel: formatModelLabel(model),
            provider: 'NVIDIA NIM (Free)',
          })
        }
        if (result.dead) markModelDead(model)
      }
    }

    // 2. Fallback: OpenRouter Free Tier (if configured)
    if (openRouterKey) {
      const orModels = OPENROUTER_FREE_BY_PREF[modelPreference]
      for (const model of orModels) {
        const result = await callOpenAiCompatible({
          url: OPENROUTER_API_URL,
          apiKey: openRouterKey,
          model,
          messages,
          extraHeaders: {
            'HTTP-Referer': 'https://www.aihubtools.ma/kits/developer/code-editor',
            'X-Title': 'AIHubTools VS Code Studio',
          },
          timeoutMs: 24_000,
        })
        if (result.ok) {
          return jsonRes({
            reply: result.text,
            codeBlock: extractPrimaryCodeBlock(result.text),
            model,
            modelLabel: formatModelLabel(model),
            provider: 'OpenRouter (Free)',
          })
        }
      }
    }

    return jsonRes(
      {
        error: 'The free AI coding models are temporarily busy. Please retry in a few seconds, or switch model preference.',
      },
      503
    )
  } finally {
    await budget.release()
  }
}
