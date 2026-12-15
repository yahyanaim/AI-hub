export type Segment = {
  start: number | null
  end: number | null
  speaker: string
  text: string
}
export const sections = ['summary', 'actions', 'decisions', 'questions'] as const
export type Section = (typeof sections)[number]
export type Insights = Record<Section, string[]>
export type Meeting = {
  id: string
  name: string
  created: number
  duration: number | null
  transcript: Segment[]
  bookmarks: number[]
  checked: string[]
  cloud?: Insights
  audio?: Blob
}
export const textLimit = 120000
export function newMeeting(): Meeting {
  const created = Date.now()
  return {
    id: crypto.randomUUID(),
    created,
    duration: null,
    name: 'Meeting — ' + new Date(created).toLocaleDateString('en', { dateStyle: 'medium' }),
    transcript: [],
    bookmarks: [],
    checked: [],
  }
}
export function time(seconds: number) {
  const s = Math.floor(seconds)
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}
export function lineText(segment: Segment) {
  return (segment.speaker.trim() ? segment.speaker.trim() + ': ' : '') + segment.text.trim()
}
export function transcriptText(segments: Segment[]) {
  return segments
    .filter((s) => s.text.trim())
    .map((s) => (s.start === null ? '' : '[' + time(s.start) + '] ') + lineText(s))
    .join('\n')
}
function seconds(value: string) {
  return value
    .replace(',', '.')
    .split(':')
    .reduce((sum, n) => sum * 60 + Number(n), 0)
}
export function parseTranscript(raw: string): Segment[] {
  if (raw.length > textLimit)
    throw new Error('Split the transcript into sections of up to 120,000 characters.')
  const lines = raw.replace(/\r/g, '').trim()
  const cues = /^(?:\d{1,3}:)?\d\d:\d\d[.,]\d+\s+-->/m.test(lines)
  const result: Segment[] = []
  for (const block of lines.split(cues ? /\n\s*\n/ : /\n/)) {
    let text = block.trim()
    if (!text) continue
    let start = null,
      end = null
    if (cues) {
      const stamp = text.match(/^([\d:.,]+)\s+-->\s+([\d:.,]+).*\n/m)
      if (!stamp) continue
      start = seconds(stamp[1]!)
      end = seconds(stamp[2]!)
      if (!(end > start && end < 360000)) throw new Error('Invalid subtitle timing.')
      text = text
        .slice(stamp.index! + stamp[0].length)
        .replace(/\n/g, ' ')
        .replace(/^<v ([^>]+)>/, '$1: ')
        .replace(/<[^>]+>/g, '')
        .trim()
    } else {
      const stamp = text.match(/^\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d+)?)\]?\s+/)
      if (stamp) {
        start = seconds(stamp[1]!)
        text = text.slice(stamp[0].length)
      }
    }
    const speaker = text.match(/^([\p{L}\p{N} ._'-]{1,40}):\s+/u)
    if (speaker) text = text.slice(speaker[0].length)
    if (cues) text = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    if (text) result.push({ start, end, speaker: speaker?.[1]?.trim() || '', text })
  }
  if (!result.length) throw new Error('Add transcript text or choose a valid TXT, SRT or VTT file.')
  if (result.length > 2000)
    throw new Error('Split the transcript into sections of up to 2,000 lines.')
  return result
}

const question = /[?؟]/
const decision =
  /\b(?:we (?:have )?(?:agreed|decided|approved|chose)|decision|approved|it was decided|décision|nous avons décidé|on a décidé|validé)\b|قررنا|تقرر|اتفقنا|تمت الموافقة/iu
const action =
  /\b(?:i['’]ll|we['’]ll|will|shall|must|need(?:s)? to|assigned to|action items?|todo|please|je vais|devra|doit|il faut|à faire)\b|سوف |سأ|يجب |مطلوب |على .+ أن /iu
export function sentences(segments: Segment[]) {
  return segments.flatMap((s) =>
    s.text
      .trim()
      .split(/(?<=[.!?؟])\s+/u)
      .filter(Boolean)
      .map((text) => ({
        text,
        quote: lineText({ ...s, text }),
      })),
  )
}
// Both providers select source sentences. Names and deadlines stay in their original wording.
export function localInsights(segments: Segment[]): Insights {
  const items = sentences(segments)
  const result: Insights = { summary: [], actions: [], decisions: [], questions: [] }
  const seen = new Set<string>()
  const frequency = new Map<string, number>()
  const ranked = items.map(({ text, quote }, index) => {
    const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [])
    for (const word of words) frequency.set(word, (frequency.get(word) || 0) + 1)
    if (!seen.has(quote)) {
      if (question.test(text)) result.questions.push(quote)
      else {
        if (decision.test(text)) result.decisions.push(quote)
        if (action.test(text)) result.actions.push(quote)
      }
      seen.add(quote)
    }
    return { words, index, quote, text }
  })
  const scored = ranked
    .map(({ words, index, quote, text }) => {
      let score = decision.test(text) ? 5 : action.test(text) ? 2 : 0
      for (const word of words) score += (frequency.get(word)! - 1) / Math.sqrt(words.size)
      return { score, index, quote }
    })
    .sort((a, b) => b.score - a.score)
  const selected = new Map<string, number>()
  for (const item of scored) {
    if (!selected.has(item.quote)) selected.set(item.quote, item.index)
    if (selected.size === 5) break
  }
  result.summary = [...selected].sort((a, b) => a[1] - b[1]).map(([quote]) => quote)
  return result
}

export function metrics(segments: Segment[]) {
  const speech = segments.filter((s) => s.text.trim())
  const labelled = speech.length > 0 && speech.every((s) => s.speaker.trim())
  const speakers = labelled ? new Set(speech.map((s) => s.speaker.trim().toLowerCase())).size : null
  let total = 0,
    own = 0,
    words = 0,
    previous = 0
  const timed = speech.every((s) => {
    if (s.start === null || s.end === null || s.start < previous || s.end <= s.start) return false
    const duration = s.end - s.start
    previous = s.end
    total += duration
    words += s.text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length || 0
    if (/^(you|me|moi|أنا|أنت)$/iu.test(s.speaker.trim())) own += duration
    return true
  })
  return {
    speakers,
    talk: timed && labelled && own > 0 ? Math.round((100 * own) / total) : null,
    pace: timed && total && words ? Math.round((words * 60) / total) : null,
    questions: speech.length
      ? speech.reduce((n, s) => n + (s.text.match(/[?؟]+/g)?.length || 0), 0)
      : null,
  }
}

export function canSubtitle(lines: Segment[]) {
  return (
    !!lines.length &&
    lines.every(
      (s, i) =>
        !!s.text.trim() &&
        s.start !== null &&
        s.end !== null &&
        s.end > s.start &&
        (!i || s.start >= lines[i - 1]!.start!),
    )
  )
}
