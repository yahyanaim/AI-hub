/**
 * Self-healing NVIDIA NIM model selection, circuit-breaker health cache,
 * and live `/v1/models` auto-discovery for AIHubTools chat endpoints.
 */

const MODELS_LIST_URL = 'https://integrate.api.nvidia.com/v1/models'

export const DEFAULT_CHAT_MODEL = 'minimaxai/minimax-m3.1-flash'

// Ordered curated chat models (retired 410 models like meta/llama-3.2-90b-vision-instruct removed).
export const CURATED_CHAT_FALLBACKS = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'mistralai/mistral-large-4-1t-a52b',
  'meta/llama-3.3-70b-instruct',
  'qwen/qwen2.5-72b-instruct',
  'meta/llama-3.1-70b-instruct',
  'mistralai/mistral-small-3.1-24b-instruct-2503',
  'nvidia/llama-3.3-nemotron-super-49b-v1.5',
] as const

const DEAD_TTL_MS = 60 * 60_000 // 60 min blacklist for HTTP 404 / 410 retired models
const COOLDOWN_TTL_MS = 90_000 // 90s deprioritization for HTTP 503 / 429 / timeout
const DISCOVERY_TTL_MS = 15 * 60_000 // 15 min cache for GET /v1/models

const deadModels = new Map<string, number>()
const cooldownModels = new Map<string, number>()
let discoveredCache: { at: number; ids: string[] } | null = null

export function markModelDead(model: string): void {
  deadModels.set(model, Date.now() + DEAD_TTL_MS)
  cooldownModels.delete(model)
}

export function markModelCooldown(model: string): void {
  cooldownModels.set(model, Date.now() + COOLDOWN_TTL_MS)
}

export function markModelHealthy(model: string): void {
  deadModels.delete(model)
  cooldownModels.delete(model)
}

export function isModelDead(model: string, now = Date.now()): boolean {
  const until = deadModels.get(model)
  if (!until) return false
  if (now >= until) {
    deadModels.delete(model)
    return false
  }
  return true
}

export function isModelCoolingDown(model: string, now = Date.now()): boolean {
  const until = cooldownModels.get(model)
  if (!until) return false
  if (now >= until) {
    cooldownModels.delete(model)
    return false
  }
  return true
}

/**
 * Returns models ordered with healthy candidates first and temporarily
 * cooled-down candidates last; permanently 404/410 dead models are skipped.
 */
export function orderCandidateModels(primary: string, fallbacks: readonly string[]): string[] {
  const now = Date.now()
  const unique = [primary, ...fallbacks.filter((m) => m !== primary)]
  const healthy: string[] = []
  const cooled: string[] = []

  for (const m of unique) {
    if (!m || isModelDead(m, now)) continue
    if (isModelCoolingDown(m, now)) cooled.push(m)
    else healthy.push(m)
  }

  const ordered = [...healthy, ...cooled]
  // If every single model was marked dead (e.g. transient account glitch), fall back to full list
  return ordered.length > 0 ? ordered : unique
}

/**
 * Only send Qwen/Nemotron/MiniMax thinking-disable template kwargs to models
 * known to honor them cleanly. Sending `enable_thinking: false` to Mistral Large 4
 * caused empty-content SSE completions (`finish=eof, reasoning=...`).
 */
export function supportsDisableThinkingKwargs(model: string): boolean {
  return model.startsWith('nvidia/nemotron') || model.startsWith('minimaxai/')
}

const NON_CHAT_MODEL_RE =
  /embed|rerank|guard|shield|safety|parse|ocr|deplot|clip|flux|sdxl|stable-diffusion|cosmos|whisper|tts|asr|audio|speech|voice|bionemo|esm|molmim|diffdock|reward|steerlm|kosmos|fuyu|paligemma|neva|vila|nvclip|riva|canary|parakeet|vision|vl\b|vlm|coder-fim|gliner|corrdiff|fourcastnet|alphafold/i

function scoreChatModelId(id: string): number {
  const lower = id.toLowerCase()
  let score = 0
  if (lower.includes('instruct') || lower.includes('chat')) score += 40
  if (lower.includes('llama-3.3-70b') || lower.includes('llama-4')) score += 50
  else if (lower.includes('llama-3.1-70b') || lower.includes('qwen2.5-72b')) score += 45
  else if (lower.includes('mistral-large') || lower.includes('mistral-medium') || lower.includes('mistral-small')) score += 42
  else if (lower.includes('nemotron') && !lower.includes('reward')) score += 38
  else if (lower.includes('minimax') || lower.includes('deepseek') || lower.includes('qwen3')) score += 35
  else if (lower.includes('gemma') || lower.includes('kimi') || lower.includes('glm')) score += 30
  if (lower.includes('flash') || lower.includes('lightning') || lower.includes('small') || lower.includes('mini')) score += 10
  if (lower.includes('405b') || lower.includes('1t')) score -= 8 // slower giant models ranked slightly lower for rescue
  return score
}

/**
 * Dynamically discovers live chat models enabled on this NVIDIA API account
 * when all curated models fail (e.g., due to provider rotation or 503 outages).
 */
export async function discoverFallbackChatModels(
  apiKey: string,
  alreadyTried: ReadonlySet<string>,
  limit = 3
): Promise<string[]> {
  const now = Date.now()
  let ids: string[] = []

  if (discoveredCache && now - discoveredCache.at < DISCOVERY_TTL_MS) {
    ids = discoveredCache.ids
  } else {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 6_000)
    try {
      const res = await fetch(MODELS_LIST_URL, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: ctl.signal,
      })
      if (res.ok) {
        const json = (await res.json()) as { data?: Array<{ id?: unknown }> }
        ids = Array.isArray(json.data)
          ? json.data
              .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
              .filter((id) => id.length > 0 && !NON_CHAT_MODEL_RE.test(id))
          : []
        discoveredCache = { at: now, ids }
      }
    } catch {
      // Non-fatal: caller will handle empty discovery gracefully
    } finally {
      clearTimeout(timer)
    }
  }

  return ids
    .filter((id) => !alreadyTried.has(id) && !isModelDead(id, now))
    .map((id) => ({ id, score: scoreChatModelId(id) }))
    .filter((x) => x.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.id)
}
