import 'server-only'
import { socialTools, type SocialResult, type SocialRow } from '@/lib/kits/social-media/catalog'
import { redditPostId } from '@/lib/kits/social-media/reddit'
import { record, SocialError, type Lookup } from './input'
import { endpoints } from './endpoints'
import { ensureFree } from './schema'

function malformed(): never {
  throw new SocialError('provider', 502)
}
type Item = Record<string, unknown>
function get(source: Item, keys: string) {
  for (const key of keys.split(' ')) {
    let result: unknown = source
    for (const part of key.split('.'))
      result = record(result) && Object.hasOwn(result, part) ? result[part] : undefined
    if (result != null && result !== '') return result
  }
}
function clean(value: unknown, max = 1000) {
  if (typeof value !== 'string') return undefined
  const text = value
    .trim()
    .replace(/<[^<>]{0,500}>/gu, '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/gu, '')
    .trim()
  if (text.length > max) return text.slice(0, max - 1) + '…'
  return text || undefined
}

const metricFields = {
  Views: 'views viewCount view_count playCount play_count videoViewCount',
  Likes: 'likes likeCount like_count diggCount digg_count',
  Comments: 'commentCount comment_count commentsCount num_comments comments',
  Shares: 'shareCount share_count shares',
  Followers: 'followers followerCount follower_count followers_count',
  Subscribers: 'subscribers subscriberCount subscriber_count',
  Videos: 'videoCount video_count videos_count',
  Score: 'score',
  Replies: 'replies replyCount reply_count replies_count',
  Following: 'following',
  Posts: 'posts',
  'Duration (s)': 'durationSeconds',
  Karma: 'total_karma totalKarma karma',
  'Post karma': 'postKarma link_karma',
  'Comment karma': 'commentKarma comment_karma',
  Saves: 'collectCount save_count',
}
function measures(source: Item, lookup: Lookup) {
  const platform = socialTools[lookup.slug].platform
  const metrics: Record<string, number> = {}
  for (const [field, names] of Object.entries(metricFields)) {
    let label = field
    if (platform === 'Reddit' && field === 'Likes') label = 'Score'
    if (platform === 'Reddit' && field === 'Followers') label = 'Karma'
    if (platform === 'YouTube' && field === 'Followers') label = 'Subscribers'
    if (platform !== 'Reddit' && field === 'Posts') label = 'Videos'
    for (const item of [source, source.stats, source.statistics, source.metrics]) {
      if (!record(item)) continue
      const raw = get(item, names)
      const n = typeof raw === 'string' && /^-?\d{1,15}$/.test(raw) ? Number(raw) : raw
      if (
        typeof n === 'number' &&
        Number.isSafeInteger(n) &&
        (n >= 0 || /karma|score/i.test(label))
      ) {
        metrics[label] = n
        break
      }
    }
  }
  if (
    platform === 'Reddit' &&
    typeof source.upvoteRatio === 'number' &&
    source.upvoteRatio >= 0 &&
    source.upvoteRatio <= 1
  )
    metrics['Upvote ratio (%)'] = Math.round(source.upvoteRatio * 10000) / 100
  return metrics
}

// Links are reconstructed or restricted to content paths. Never load returned media/HTML.
function original(item: Item, lookup: Lookup) {
  const { platform, group } = socialTools[lookup.slug]
  const raw = get(
    item,
    'permalink webVideoUrl share_url shareUrl video_url videoUrl post_url url link',
  )
  if (typeof raw === 'string' && raw.length <= 1024 && !/[\\\s%]/.test(raw.split('?')[0]!)) {
    try {
      const link = platform === 'Reddit' ? new URL(raw, 'https://www.reddit.com') : new URL(raw)
      const host = link.hostname.replace(/^(www|m)\./, '')
      if (link.protocol === 'https:' && !link.port && !link.username && !link.password) {
        const path = link.pathname
        if (
          platform === 'Reddit' &&
          host === 'reddit.com' &&
          /^\/(?:(?:r\/\w+\/)?comments\/[a-z0-9]+(?:\/[\w-]*){0,3}|(?:user|r)\/[\w-]+\/?)$/i.test(
            path,
          )
        )
          return 'https://www.reddit.com' + path
        if (
          platform === 'TikTok' &&
          host === 'tiktok.com' &&
          /^\/@[\w.]+(?:\/video\/\d+)?\/?$/.test(path)
        )
          return 'https://www.tiktok.com' + path
        if (platform === 'YouTube') {
          const id =
            host === 'youtu.be'
              ? path.slice(1)
              : host === 'youtube.com'
                ? path === '/watch'
                  ? link.searchParams.get('v')
                  : path.match(/^\/shorts\/([\w-]+)/)?.[1]
                : ''
          if (id && /^[\w-]{11}$/.test(id)) return 'https://www.youtube.com/watch?v=' + id
          if (host === 'youtube.com' && /^\/(?:channel\/UC[\w-]{22}|@[\w.-]+)\/?$/.test(path))
            return 'https://www.youtube.com' + path
        }
      }
    } catch {
      /* Do not forward malformed links. */
    }
  }
  if (group !== 'search') return lookup.url
  const id = get(item, 'video_id videoId post_id postId id')
  if (typeof id !== 'string') return undefined
  if (platform === 'YouTube' && /^[\w-]{11}$/.test(id))
    return 'https://www.youtube.com/watch?v=' + id
  if (platform === 'Reddit' && /^(?:t3_)?[a-z0-9]{3,12}$/i.test(id))
    return 'https://www.reddit.com/comments/' + id.replace(/^t3_/i, '') + '/'
  const creator = get(item, 'author.uniqueId author.unique_id username')
  if (
    platform === 'TikTok' &&
    typeof creator === 'string' &&
    /^[\w.]{1,24}$/.test(creator) &&
    /^\d{15,22}$/.test(id)
  )
    return 'https://www.tiktok.com/@' + creator + '/video/' + id
}
function date(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value < 1e14)
    return new Date(value < 1e11 ? value * 1000 : value).toISOString()
  return clean(value, 60)
}
function normalize(item: unknown, lookup: Lookup): SocialRow {
  const transcript = socialTools[lookup.slug].group === 'transcript'
  if (transcript && typeof item === 'string') item = { text: item }
  if (!record(item)) return malformed()
  if (item.kind === 't3' || item.kind === 't1') item = item.data
  if (!record(item)) return malformed()
  if (lookup.slug === 'reddit-post-analyzer') {
    const id = get(item, 'id postId post_id')
    if (
      id != null &&
      (typeof id !== 'string' || id.replace(/^t3_/i, '').toLowerCase() !== lookup.value)
    )
      return malformed()
  }
  const text = clean(
    get(
      item,
      'text transcript content body selftext description desc bio signature snippet caption full_text',
    ),
    transcript ? 80000 : 8000,
  )
  if (transcript && !text) return malformed()
  const title = clean(
    get(item, 'title videoTitle display_name displayName name nickname channelTitle channel_name'),
    350,
  )
  const creator = clean(
    get(
      item,
      'author.uniqueId author.username author.name author.nickname channel.title channel.name uploader.name username uniqueId unique_id channelTitle channel_name authorName author channel uploader handle',
    ),
    160,
  )
  const metrics = transcript ? {} : measures(item, lookup)
  if (!text && !title && !creator && !Object.keys(metrics).length) return malformed()
  const start =
    typeof item.startMs === 'number' && item.startMs >= 0
      ? item.startMs / 1000
      : get(item, 'start startTime start_time offset')
  const timestamp = transcript
    ? typeof start === 'number' && Number.isFinite(start)
      ? String(start) + 's'
      : clean(start, 35)
    : undefined
  return {
    title,
    text,
    creator,
    community: clean(item.subreddit, 64),
    published: date(
      get(
        item,
        'postedAt joinedAt publishedAt published_at createTime create_time created_utc published date',
      ),
    ),
    timestamp,
    metrics,
    url: transcript ? undefined : original(item, lookup),
  }
}
export function readRun(body: unknown, lookup: Lookup): SocialResult {
  if (
    !record(body) ||
    body.provider !== 'sft' ||
    body.endpoint !== endpoints[lookup.slug] ||
    body.status !== 'COMPLETED' ||
    !record(body.providerResponse)
  )
    return malformed()
  const response = body.providerResponse
  const status = response.httpStatus
  if (status === 429) throw new SocialError('quota', 429)
  if (
    typeof status !== 'number' ||
    !Number.isInteger(status) ||
    (status !== 404 && (status < 200 || status >= 300 || response.error)) ||
    body.error
  )
    return malformed()
  ensureFree(body.price, true)
  if (
    record(body.billing) &&
    [body.billing.totalCost, body.billing.charged, body.billing.amount].some(
      (n) => n != null && n !== 0,
    )
  )
    throw new SocialError('unverified')
  if (record(body.billing)) {
    for (const cost of [
      body.billing.actualCost,
      body.billing.calculatedCost,
      body.billing.reportedCost,
    ]) {
      if (cost != null && (!record(cost) || cost.value !== 0)) throw new SocialError('unverified')
    }
  }
  if (status === 404) return { rows: [], source: lookup.url, fetchedAt: new Date().toISOString() }
  const output = body.output ?? response.body
  const { group } = socialTools[lookup.slug]
  const fields = {
    transcript: 'segments transcript captions lines subtitles text',
    comments: 'comments replies',
    profile: 'profile user channel author',
    metadata: 'video post item',
    search: 'videos posts children',
  }[group]
  let data = output
  for (let i = 0; i < 4 && record(data); i++) {
    if (data.error || data.success === false) return malformed()
    const inner = get(data, fields + ' items results data result')
    if (
      inner === undefined ||
      (group === 'profile' && !record(inner)) ||
      (group === 'metadata' && !record(inner)) ||
      (group === 'transcript' && typeof inner === 'string' && data.text === inner)
    )
      break
    if (
      (group === 'profile' || group === 'metadata') &&
      record(inner) &&
      record(data.stats) &&
      !inner.stats
    ) {
      data = { ...inner, stats: data.stats }
    } else data = inner
  }
  const list = Array.isArray(data) ? data : [data]
  if ((group === 'comments' || group === 'search') && !Array.isArray(data)) return malformed()
  if (list.length > (group === 'transcript' ? 3000 : 100)) return malformed()
  const rows = list.map((row) => normalize(row, lookup))
  if (lookup.slug === 'reddit-post-analyzer' && rows.length) {
    if (rows.length !== 1 || redditPostId(rows[0]?.url) !== lookup.value) return malformed()
  }
  const result = {
    rows,
    source: lookup.url,
    fetchedAt: new Date().toISOString(),
  }
  if (Buffer.byteLength(JSON.stringify(result)) > 240000) return malformed()
  return result
}
