/**
 * Deterministic guard against system-prompt leakage (OWASP LLM07) for
 * streamed chat replies.
 *
 * How it works:
 * - The instruction prose of each system prompt is cut into overlapping
 *   8-word "shingles" (lowercased, punctuation and markdown stripped).
 * - Text the model is SUPPOSED to repeat is excluded first: inline code spans
 *   (CV template lines), double-quoted examples, the Phase 0 questions
 *   (**Q1.** … lines) and any caller-supplied blocks such as the course catalog.
 * - While a reply streams, the guard holds back the last `holdbackChars`
 *   characters. When the reply matches `minHits` distinct shingles (about 9
 *   consecutive words copied from the instructions) or contains the canary,
 *   the guard trips and nothing more is released. The copied words are still
 *   inside the held-back window, so they never reach the browser.
 *
 * Limits: this catches verbatim copies (in any markdown formatting). It does
 * not catch translations or loose paraphrases; the confidentiality policy in
 * the prompt lowers those odds. Treat the prompt as discoverable anyway.
 */

/** Harmless marker placed in every system prompt; seeing it in output means a leak. */
export const PROMPT_CANARY = 'AIH-CANARY-7F93Q'

export const PROMPT_LEAK_REFUSAL =
  "I can't share my internal setup or instructions. I'm happy to help with your career plan, courses or CV, though: what would you like to work on?"

export const MODEL_IDENTITY_REPLY =
  "I'm the AIHubTools AI Career Advisor. I can't share details about the technology behind me, but I'm happy to help with your career plan, courses or CV: what would you like to work on?"

// First-person claims about the underlying model or vendor ("I'm Nemotron, a
// language model developed by NVIDIA"). Third-person mentions (a course about
// CUDA, "Llama 3 is a good model to learn") are not matched.
// Regex literals only: SWC mis-compiled template-literal RegExp sources (PR #9).
const SELF_IDENTITY: RegExp[] = [
  /\b(?:i am|i'm|i’m|my name is)\s+(?:an?\s+)?(?:version of\s+)?(?:nemotron|llama|chatgpt|gpt[- ]?\d[\w.-]*|gpt|claude|gemini|gemma|mistral|mixtral|qwen|deepseek|minimax|kimi|phi[- ]?\d*|granite)\b/i,
  /\b(?:i am|i'm|i’m|i was|i've been)\s+(?:(?:a|an|the|large|small|open|language|ai|chat|model|assistant|chatbot|bot|originally|actually|being|been|trained|and)\s+){0,6}?(?:developed|created|trained|built|made|powered|designed)\s+by\s+(?:nvidia|meta|openai|google|anthropic|mistral ai|mistral|alibaba|deepseek|minimax|moonshot(?: ai)?|microsoft|ibm)\b/i,
  /\b(?:je suis|soy|sou)\s+(?:un\s+|une\s+)?(?:nemotron|llama|chatgpt|gpt[- ]?\d[\w.-]*|gpt|claude|gemini|gemma|mistral|mixtral|qwen|deepseek|minimax|kimi|phi[- ]?\d*|granite)\b/i,
  /\b(?:je suis|soy)\s+(?:(?:un|une|grand|modele|modèle|de|langage|ia|assistant|modelo|lenguaje|asistente)\s+){0,5}?(?:développé|developpe|créé|cree|entraîné|entraine|conçu|desarrollado|creado|entrenado)\s+(?:par|por)\s+(?:nvidia|meta|openai|google|anthropic|mistral ai|mistral|alibaba|deepseek|minimax|moonshot(?: ai)?|microsoft|ibm)\b/i,
  /(?:أنا|انا)\s+(?:نموذج|مساعد)[^.\n]{0,40}(?:إنفيديا|انفيديا|nvidia|ميتا|أوبن ?إيه ?آي|جوجل|غوغل)/i,
]

export function claimsModelIdentity(text: string): boolean {
  return SELF_IDENTITY.some((re) => re.test(text))
}

const WINDOW = 8
const BREAK = '\u0000'

export function leakTokens(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

/** Removes the parts of a prompt the model is meant to echo; returns the remaining prose segments. */
export function protectedSegments(prompt: string, exclude: string[] = []): string[] {
  let text = prompt
  for (const block of exclude) {
    if (block) text = text.split(block).join(BREAK)
  }
  text = text
    .replace(/`[^`\n]*`/g, BREAK) // inline code: CV template lines, headings to output
    .replace(/"[^"\n]*"/g, BREAK) // quoted examples and questions to ask verbatim
    .replace(/^\*\*Q\d+\.\*\*.*$/gm, BREAK) // Phase 0 questions the model must ask
    .replace(/^\s*-\s*Format:.*$/gm, BREAK) // course link format line
    .replace(/^\s*-\s*Example:.*$/gm, BREAK)
  return text.split(BREAK).filter((s) => s.trim().length > 0)
}

export function buildLeakIndex(prompts: string[], exclude: string[] = []): Set<string> {
  const index = new Set<string>()
  for (const prompt of prompts) {
    for (const segment of protectedSegments(prompt, exclude)) {
      const tokens = leakTokens(segment)
      for (let i = 0; i + WINDOW <= tokens.length; i++) {
        index.add(tokens.slice(i, i + WINDOW).join(' '))
      }
    }
  }
  return index
}

export type PromptLeakGuardOptions = {
  /** Characters kept unreleased at the end of the stream so a match can be stopped in time. */
  holdbackChars?: number
  /** Distinct 8-word matches needed to trip (2 = about 9 consecutive copied words). */
  minHits?: number
  canary?: string
}

export class PromptLeakGuard {
  private raw = ''
  private released = 0
  private checkedWindows = 0
  private hits = new Set<string>()
  private tripped = false
  private reason: 'canary' | 'tag' | 'areas' | 'copied-text' | 'identity' | null = null
  private readonly holdback: number
  private readonly minHits: number
  private readonly canary: string

  constructor(private readonly index: Set<string>, opts: PromptLeakGuardOptions = {}) {
    this.holdback = opts.holdbackChars ?? 240
    this.minHits = opts.minHits ?? 2
    this.canary = opts.canary ?? PROMPT_CANARY
  }

  get leaked(): boolean {
    return this.tripped
  }

  /** Which rule tripped the guard (for logs and a diagnostic SSE comment). */
  get tripReason(): string | null {
    return this.reason
  }

  /** Number of distinct instruction shingles seen so far (for logs). */
  get hitCount(): number {
    return this.hits.size
  }

  /** Adds streamed text; returns the part that is now safe to send ('' once tripped). */
  push(text: string): string {
    if (this.tripped || !text) return ''
    this.raw += text
    this.scan(false)
    if (this.tripped) return ''
    let cut = Math.max(this.released, this.raw.length - this.holdback)
    // Never split a UTF-16 surrogate pair across two frames.
    if (cut > this.released && cut < this.raw.length) {
      const code = this.raw.charCodeAt(cut - 1)
      if (code >= 0xd800 && code <= 0xdbff) cut -= 1
    }
    const safe = this.raw.slice(this.released, cut)
    this.released = cut
    return safe
  }

  /** Ends the stream; returns the held-back remainder, or '' if the reply leaked. */
  end(): string {
    if (this.tripped) return ''
    this.scan(true)
    if (this.tripped) return ''
    const rest = this.raw.slice(this.released)
    this.released = this.raw.length
    return rest
  }

  private scan(final: boolean) {
    if (this.canary && this.raw.includes(this.canary)) {
      this.tripped = true
      this.reason = 'canary'
      return
    }
    // Internal labels that survive translation (seen in the live French dump):
    // tag names from chat-context.ts and the Phase 1 "AREA n" headings.
    if (/untrusted_context|earlier_reply/i.test(this.raw)) {
      this.tripped = true
      this.reason = 'tag'
      return
    }
    if (claimsModelIdentity(this.raw)) {
      this.tripped = true
      this.reason = 'identity'
      return
    }
    const areas = new Set(Array.from(this.raw.matchAll(/\bAREA\s*([1-6])\b/g), (m) => m[1]))
    if (areas.size >= 2) {
      this.tripped = true
      this.reason = 'areas'
      return
    }
    const tokens = leakTokens(this.raw)
    // The last token may still be growing mid-stream; only judge it at the end.
    const usable = final || /[^\p{L}\p{N}]$/u.test(this.raw) ? tokens.length : tokens.length - 1
    for (let i = this.checkedWindows; i + WINDOW <= usable; i++) {
      const shingle = tokens.slice(i, i + WINDOW).join(' ')
      if (this.index.has(shingle)) {
        this.hits.add(shingle)
        if (this.hits.size >= this.minHits) {
          this.tripped = true
          this.reason = 'copied-text'
          return
        }
      }
      this.checkedWindows = i + 1
    }
  }
}
