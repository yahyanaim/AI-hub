export const socialTools = {
  'youtube-transcript-extractor': {
    platform: 'YouTube',
    field: 'video',
    group: 'transcript',
    description: 'Read a public video transcript and export it as TXT or PDF.',
  },
  'youtube-video-search': {
    platform: 'YouTube',
    field: 'query',
    group: 'search',
    description: 'Find videos by topic and compare available engagement counts.',
  },
  'youtube-video-analytics': {
    platform: 'YouTube',
    field: 'video',
    group: 'metadata',
    description: 'Inspect a video’s public details, channel and engagement.',
  },
  'youtube-comments-extractor': {
    platform: 'YouTube',
    field: 'video',
    group: 'comments',
    description: 'Read, filter and export public comments on a video.',
  },
  'youtube-channel-analytics': {
    platform: 'YouTube',
    field: 'channel',
    group: 'profile',
    description: 'Explore a channel’s public profile and audience counts.',
  },
  'youtube-channel-video-explorer': {
    platform: 'YouTube',
    field: 'channel',
    group: 'search',
    description: 'Browse a channel’s videos and open the originals on YouTube.',
  },
  'tiktok-video-search': {
    platform: 'TikTok',
    field: 'query',
    group: 'search',
    description: 'Search public TikTok videos by keyword and compare results.',
  },
  'tiktok-profile-analytics': {
    platform: 'TikTok',
    field: 'creator',
    group: 'profile',
    description: 'Inspect a creator’s bio, audience and public activity.',
  },
  'tiktok-video-analytics': {
    platform: 'TikTok',
    field: 'clip',
    group: 'metadata',
    description: 'Review a clip’s description, creator and engagement counts.',
  },
  'tiktok-transcript-extractor': {
    platform: 'TikTok',
    field: 'clip',
    group: 'transcript',
    description: 'Read a clip’s available captions and save them as TXT or PDF.',
  },
  'tiktok-comments-extractor': {
    platform: 'TikTok',
    field: 'clip',
    group: 'comments',
    description: 'Find and export public comments on a TikTok video.',
  },
  'tiktok-profile-video-explorer': {
    platform: 'TikTok',
    field: 'creator',
    group: 'search',
    description: 'Browse public clips from a TikTok creator and compare views.',
  },
  'reddit-search': {
    platform: 'Reddit',
    field: 'query',
    group: 'search',
    description: 'Find discussions by keyword and filter the returned posts.',
  },
  'subreddit-explorer': {
    platform: 'Reddit',
    field: 'community',
    group: 'search',
    description: 'Browse posts in a public community and compare discussion activity.',
  },
  'reddit-post-analyzer': {
    platform: 'Reddit',
    field: 'post',
    group: 'metadata',
    description: 'Review a post’s text, author, score and discussion details.',
  },
  'reddit-comments-extractor': {
    platform: 'Reddit',
    field: 'post',
    group: 'comments',
    description: 'Browse and export the public replies to a Reddit post.',
  },
  'reddit-profile-explorer': {
    platform: 'Reddit',
    field: 'user',
    group: 'profile',
    description: 'Look up a public Reddit profile and its available karma counts.',
  },
} as const

export type SocialSlug = keyof typeof socialTools
export type SocialTool = (typeof socialTools)[SocialSlug]
export type SocialField = SocialTool['field']
export function isSocialSlug(value: unknown): value is SocialSlug {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(socialTools, value)
}
export type SocialRow = {
  title?: string
  text?: string
  creator?: string
  community?: string
  published?: string
  url?: string
  timestamp?: string
  metrics: Record<string, number>
}
export type SocialResult = {
  rows: SocialRow[]
  source?: string
  fetchedAt: string
}
