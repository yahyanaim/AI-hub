import { sections, sentences, type Insights, type Segment } from './model'

export const maxSentences = 350
export const maxAnalysisChars = 16000

// A model can only rank and categorize the supplied lines, never add a claim.
export function selectedInsights(input: unknown, quotes: string[]): Insights {
  if (!input || typeof input !== 'object') throw new Error('Invalid analysis.')
  const values = input as Record<string, unknown>
  const result: Insights = { summary: [], actions: [], decisions: [], questions: [] }
  for (const section of sections) {
    const ids = values[section]
    if (!Array.isArray(ids) || ids.some((n) => !Number.isInteger(n) || n < 0 || n >= quotes.length))
      throw new Error('Invalid analysis references.')
    result[section] = [...new Set(ids.map((id) => quotes[id]!))]
  }
  if (!result.summary.length) throw new Error('No key points returned.')
  return result
}

export async function analyzeWithNvidia(transcript: Segment[], signal: AbortSignal) {
  const quotes = sentences(transcript).map((s) => s.quote)
  if (quotes.length > maxSentences || quotes.join('\n').length > maxAnalysisChars)
    throw new Error(
      'Cloud analysis accepts 350 sentences and 16,000 characters. Local insights remain available.',
    )
  const { getTurnstileHeaders } = await import('@/lib/client/turnstile')
  const headers = await getTurnstileHeaders({ signal, action: 'chat' })
  const response = await fetch('/api/meeting/analysis', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ consent: true, quotes }),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'AI unavailable. Use local insights.')
  return selectedInsights(result, quotes)
}
