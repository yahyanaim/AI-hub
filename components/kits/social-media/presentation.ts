import type { FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import type { SocialField, SocialSlug, SocialTool } from '@/lib/kits/social-media/catalog'

export const tools: Record<SocialSlug, [string, FacetedGlyphKind, string]> = {
  'youtube-transcript-extractor': ['Transcript', 'file', 'Get a video transcript'],
  'youtube-video-search': ['Video search', 'search', 'Search YouTube videos'],
  'youtube-video-analytics': ['Video analytics', 'bar-chart', 'Explore video performance'],
  'youtube-comments-extractor': ['Comments', 'message', 'Read video comments'],
  'youtube-channel-analytics': ['Channel analytics', 'trending', 'Explore a YouTube channel'],
  'youtube-channel-video-explorer': ['Channel videos', 'play', 'Browse channel videos'],
  'tiktok-video-search': ['Video search', 'search', 'Search TikTok videos'],
  'tiktok-profile-analytics': ['Profile analytics', 'user', 'Explore a TikTok profile'],
  'tiktok-video-analytics': ['Video analytics', 'bar-chart', 'Explore video performance'],
  'tiktok-transcript-extractor': ['Transcript', 'file', 'Get a video transcript'],
  'tiktok-comments-extractor': ['Comments', 'message', 'Read video comments'],
  'tiktok-profile-video-explorer': ['Creator videos', 'play', 'Browse a creator’s videos'],
  'reddit-search': ['Post search', 'search', 'Find Reddit discussions'],
  'subreddit-explorer': ['Subreddits', 'grid', 'Explore a subreddit'],
  'reddit-post-analyzer': ['Post analysis', 'bar-chart', 'Analyze a Reddit post'],
  'reddit-comments-extractor': ['Comments', 'message', 'Read Reddit comments'],
  'reddit-profile-explorer': ['Profiles', 'user', 'Explore a Reddit profile'],
}

export const hints: Record<SocialField, string> = {
  query: 'Search by topic or keyword',
  video: 'Paste a YouTube link or video ID',
  channel: 'Channel URL, @handle or ID',
  creator: 'Profile link or @username',
  clip: 'Paste a TikTok link or video ID',
  post: 'Paste a Reddit link or post ID',
  community: 'Subreddit name or link',
  user: 'Username or profile link',
}

export function suggestions({ field, platform }: SocialTool) {
  if (field === 'community') return ['r/technology', 'r/design', 'r/startups']
  if (field === 'channel') return ['@TED', '@NASA', '@Google']
  if (field === 'creator') return ['@tiktok', '@nba', '@natgeo']
  if (field !== 'query') return []
  if (platform === 'YouTube') return ['Film editing', 'Python tutorials', '3D design']
  if (platform === 'TikTok') return ['Travel tips', 'Home studio', 'Food photography']
  return ['AI tools', 'Web design', 'Productivity']
}

export const formats: Partial<Record<SocialField, string>> = {
  video: 'Use a public video, Short or livestream link, or an 11-character video ID.',
  clip: 'Use the full tiktok.com/@creator/video/… link or its numeric ID.',
  post: 'Use the full link to a public post, a redd.it link or the post ID.',
  user: 'Enter a username such as u/reddit or the full profile link.',
}
