/** Reject malformed provider output before it is displayed or signed. */
export type ChatOutputIssue = 'provider-markup' | 'repetition' | 'too-long'

// These are provider control tokens, not ordinary mentions of a model name.
const PROVIDER_MARKUP = /\]<\]minimax\[>\[/i
const MAX_REPLY_CHARS = 80_000

export function detectChatOutputIssue(text: string): ChatOutputIssue | null {
  if (PROVIDER_MARKUP.test(text)) return 'provider-markup'
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  for (let end = 8; end <= words.length; end++) {
    // Four consecutive copies of a phrase (or twelve of one word) indicate a
    // generation loop. Varying lesson numbers and normal prose remain allowed.
    for (let size = 1; size <= 32 && size * (size === 1 ? 12 : 4) <= end; size++) {
      const repeats = size === 1 ? 12 : 4
      let repeated = true
      for (let offset = size; offset < size * repeats; offset++) {
        if (words[end - 1 - offset] !== words[end - 1 - (offset % size)]) {
          repeated = false
          break
        }
      }
      if (repeated) return 'repetition'
    }
  }
  return null
}

export class ChatOutputError extends Error {
  constructor(readonly issue: ChatOutputIssue) {
    super(`Invalid AI output: ${issue}`)
    this.name = 'ChatOutputError'
  }
}

export class ChatOutputGuard {
  private recent = ''
  private pending = ''
  private totalChars = 0

  push(text: string): string {
    this.totalChars += text.length
    if (this.totalChars > MAX_REPLY_CHARS) throw new ChatOutputError('too-long')
    const scan = this.recent + text
    const issue = detectChatOutputIssue(scan)
    if (issue) throw new ChatOutputError(issue)
    this.recent = scan.slice(-4096)
    this.pending += text
    let cut = Math.max(0, this.pending.length - 512)
    if (cut > 0 && /[\uD800-\uDBFF]/.test(this.pending[cut - 1]!)) cut--
    const safe = this.pending.slice(0, cut)
    this.pending = this.pending.slice(cut)
    return safe
  }

  end(): string {
    const tail = this.pending
    this.pending = ''
    return tail
  }
}
