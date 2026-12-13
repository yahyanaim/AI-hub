import 'server-only'
import type { SocialSlug } from '@/lib/kits/social-media/catalog'

// This is the complete set of destinations. Never accept paths or providers from the client.
export const endpoints = {
  'youtube-transcript-extractor': '/free/youtube/transcript',
  'youtube-video-search': '/free/youtube/search',
  'youtube-video-analytics': '/free/youtube/video',
  'youtube-comments-extractor': '/free/youtube/comments',
  'youtube-channel-analytics': '/free/youtube/channel',
  'youtube-channel-video-explorer': '/free/youtube/channel-videos',
  'tiktok-video-search': '/free/tiktok/search',
  'tiktok-profile-analytics': '/free/tiktok/profile',
  'tiktok-video-analytics': '/free/tiktok/video',
  'tiktok-transcript-extractor': '/free/tiktok/transcript',
  'tiktok-comments-extractor': '/free/tiktok/comments',
  'tiktok-profile-video-explorer': '/free/tiktok/videos',
  'reddit-search': '/free/reddit/search',
  'subreddit-explorer': '/free/reddit/subreddit-posts',
  'reddit-post-analyzer': '/free/reddit/post',
  'reddit-comments-extractor': '/free/reddit/comments',
  'reddit-profile-explorer': '/free/reddit/user',
} as const satisfies Record<SocialSlug, `/free/${string}`>
