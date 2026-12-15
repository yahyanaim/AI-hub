import type { SocialRow, SocialSlug, SocialTool } from './catalog'
import { redditPostId } from './reddit'

export function youtubeVideoId(url?: string, fallback?: string): string | undefined {
  for (const candidate of [url, fallback]) {
    if (!candidate) continue
    const trimmed = candidate.trim()
    if (/^[\w-]{11}$/.test(trimmed)) return trimmed
    try {
      const parsed = new URL(trimmed)
      const host = parsed.hostname.replace(/^(www|m)\./, '')
      if (host === 'youtu.be') {
        const id = parsed.pathname.slice(1).split('/')[0]
        if (id && /^[\w-]{11}$/.test(id)) return id
      }
      if (host === 'youtube.com') {
        const v = parsed.searchParams.get('v')
        if (v && /^[\w-]{11}$/.test(v)) return v
        const m = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)
        if (m?.[1]) return m[1]
      }
    } catch {
      /* ignore non-URL */
    }
  }
  return undefined
}

export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

export function formatCompact(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return value.toLocaleString()
}

export function formatDuration(seconds?: number): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined
  const total = Math.round(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function parseTimestampSeconds(ts?: string): number | null {
  if (!ts) return null
  const trimmed = ts.trim()
  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)s$/i)
  if (secMatch) return Math.floor(Number(secMatch[1]))
  const parts = trimmed.split(':').map(Number)
  if (parts.length >= 2 && parts.length <= 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return Math.floor(
      parts.length === 3 ? parts[0]! * 3600 + parts[1]! * 60 + parts[2]! : parts[0]! * 60 + parts[1]!,
    )
  }
  return null
}

export function formatTimestampLabel(ts?: string): string | undefined {
  if (!ts) return undefined
  const sec = parseTimestampSeconds(ts)
  if (sec == null) return ts
  const hrs = Math.floor(sec / 3600)
  const mins = Math.floor((sec % 3600) / 60)
  const rem = sec % 60
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export type EngagementInfo = {
  rate: number
  tier: 'viral' | 'high' | 'solid' | 'low'
  label: string
  interactions: number
}

export function engagementRate(metrics: Record<string, number>): EngagementInfo | null {
  const views = metrics.Views
  if (typeof views !== 'number' || views <= 0) return null
  const likes = metrics.Likes ?? 0
  const comments = metrics.Comments ?? 0
  const shares = metrics.Shares ?? 0
  const saves = metrics.Saves ?? 0
  const interactions = likes + comments + shares + saves
  if (interactions <= 0 && metrics.Likes == null && metrics.Comments == null) return null
  const rate = Math.round((interactions / views) * 10000) / 100
  const tier: EngagementInfo['tier'] =
    rate >= 8 ? 'viral' : rate >= 4 ? 'high' : rate >= 1.5 ? 'solid' : 'low'
  const label =
    tier === 'viral' ? 'Viral' : tier === 'high' ? 'High' : tier === 'solid' ? 'Solid' : 'Low'
  return { rate, tier, label, interactions }
}

export type ChartBar = {
  index: number
  label: string
  value: number
  pct: number
  sublabel?: string
}

export type BatchSummary = {
  primaryMetric: string | null
  totalPrimary: number
  avgPrimary: number
  maxPrimary: number
  avgEngagement: number | null
  topRowIndex: number
  avgDuration: number | null
  avgUpvoteRatio: number | null
  topTags: { label: string; count: number; query: string }[]
  bars: ChartBar[]
}

export function computeBatchSummary(rows: SocialRow[], tool: SocialTool): BatchSummary {
  const preferredOrder =
    tool.platform === 'Reddit'
      ? ['Score', 'Comments', 'Views']
      : ['Views', 'Likes', 'Comments', 'Shares', 'Subscribers', 'Followers']
  const presentKeys = new Set(rows.flatMap((r) => Object.keys(r.metrics)))
  const primaryMetric =
    preferredOrder.find((key) => presentKeys.has(key)) ?? Array.from(presentKeys)[0] ?? null

  let totalPrimary = 0
  let primaryCount = 0
  let maxPrimary = -Infinity
  let topRowIndex = 0
  let engSum = 0
  let engCount = 0
  let durSum = 0
  let durCount = 0
  let upvoteSum = 0
  let upvoteCount = 0
  const tagCounts = new Map<string, { label: string; count: number; query: string }>()

  rows.forEach((row, idx) => {
    if (primaryMetric && typeof row.metrics[primaryMetric] === 'number') {
      const val = row.metrics[primaryMetric]!
      totalPrimary += val
      primaryCount++
      if (val > maxPrimary) {
        maxPrimary = val
        topRowIndex = idx
      }
    }
    const eng = engagementRate(row.metrics)
    if (eng) {
      engSum += eng.rate
      engCount++
    }
    if (typeof row.metrics['Duration (s)'] === 'number' && row.metrics['Duration (s)']! > 0) {
      durSum += row.metrics['Duration (s)']!
      durCount++
    }
    if (typeof row.metrics['Upvote ratio (%)'] === 'number') {
      upvoteSum += row.metrics['Upvote ratio (%)']!
      upvoteCount++
    }
    if (tool.platform === 'Reddit' && row.community) {
      const cleanName = row.community.replace(/^r\//i, '')
      const key = cleanName.toLowerCase()
      const existing = tagCounts.get(key)
      if (existing) existing.count++
      else tagCounts.set(key, { label: 'r/' + cleanName, count: 1, query: cleanName })
    } else if (tool.platform !== 'Reddit' && row.creator) {
      const key = row.creator.toLowerCase()
      const existing = tagCounts.get(key)
      if (existing) existing.count++
      else tagCounts.set(key, { label: row.creator, count: 1, query: row.creator })
    }
  })

  const safeMax = Number.isFinite(maxPrimary) && maxPrimary > 0 ? maxPrimary : 1
  const bars: ChartBar[] = primaryMetric
    ? rows
        .map((row, index) => ({
          index,
          label: (row.title || row.creator || row.text || `#${index + 1}`).slice(0, 44),
          value: row.metrics[primaryMetric] ?? 0,
          sublabel: row.creator || (row.community ? 'r/' + row.community.replace(/^r\//i, '') : undefined),
        }))
        .filter((b) => b.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 7)
        .map((b) => ({
          ...b,
          pct: Math.max(6, Math.round((b.value / safeMax) * 100)),
        }))
    : []

  const topTags = Array.from(tagCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  return {
    primaryMetric,
    totalPrimary,
    avgPrimary: primaryCount > 0 ? Math.round(totalPrimary / primaryCount) : 0,
    maxPrimary: Number.isFinite(maxPrimary) ? maxPrimary : 0,
    avgEngagement: engCount > 0 ? Math.round((engSum / engCount) * 100) / 100 : null,
    topRowIndex,
    avgDuration: durCount > 0 ? Math.round(durSum / durCount) : null,
    avgUpvoteRatio: upvoteCount > 0 ? Math.round((upvoteSum / upvoteCount) * 10) / 10 : null,
    topTags,
    bars,
  }
}

export type TranscriptStats = {
  words: number
  readingMinutes: number
  segments: number
  durationLabel?: string
}

export function computeTranscriptStats(rows: SocialRow[]): TranscriptStats {
  let words = 0
  let lastSec = 0
  for (const row of rows) {
    if (row.text) {
      words += row.text.trim().split(/\s+/).filter(Boolean).length
    }
    const sec = parseTimestampSeconds(row.timestamp)
    if (sec != null && sec > lastSec) lastSec = sec
  }
  return {
    words,
    readingMinutes: Math.max(1, Math.ceil(words / 200)),
    segments: rows.length,
    durationLabel: lastSec > 0 ? formatDuration(lastSec) : undefined,
  }
}

export type CrossToolLink = {
  slug: SocialSlug
  label: string
  href: string
}

export function buildCrossToolLinks(
  row: SocialRow,
  currentSlug: SocialSlug,
  sourceInput?: string,
): CrossToolLink[] {
  const links: CrossToolLink[] = []
  const target = row.url || sourceInput
  const add = (slug: SocialSlug, label: string, query: string | undefined) => {
    if (!query || slug === currentSlug) return
    links.push({
      slug,
      label,
      href: `/kits/social-media/${slug}?q=${encodeURIComponent(query)}`,
    })
  }

  if (currentSlug.startsWith('youtube-')) {
    const vid = youtubeVideoId(row.url, sourceInput)
    if (vid) {
      add('youtube-video-analytics', 'Analytics', `https://www.youtube.com/watch?v=${vid}`)
      add('youtube-transcript-extractor', 'Transcript', `https://www.youtube.com/watch?v=${vid}`)
      add('youtube-comments-extractor', 'Comments', `https://www.youtube.com/watch?v=${vid}`)
    } else if (currentSlug === 'youtube-channel-analytics') {
      add('youtube-channel-video-explorer', 'Explore channel videos', target || row.creator)
    }
  } else if (currentSlug.startsWith('tiktok-')) {
    if (row.url && /\/video\/\d+/.test(row.url)) {
      add('tiktok-video-analytics', 'Analytics', row.url)
      add('tiktok-transcript-extractor', 'Transcript', row.url)
      add('tiktok-comments-extractor', 'Comments', row.url)
    } else if (currentSlug === 'tiktok-profile-analytics') {
      add('tiktok-profile-video-explorer', 'Explore creator videos', sourceInput || row.creator)
    }
  } else if (currentSlug.startsWith('reddit-') || currentSlug === 'subreddit-explorer') {
    const postId = redditPostId(row.url)
    if (postId) {
      add('reddit-post-analyzer', 'Deep analysis', row.url)
      add('reddit-comments-extractor', 'Comments', row.url)
    } else if (currentSlug === 'reddit-post-analyzer' && target) {
      add('reddit-comments-extractor', 'Extract comments', target)
    }
  }

  return links
}
