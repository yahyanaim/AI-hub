import type { SocialRow } from './catalog'

// Only canonical, normalized post links can identify a second lookup.
// Never pass a URL from a search response to an external fetch.
export function redditPostId(url?: string) {
  return url
    ?.match(
      /^https:\/\/www\.reddit\.com\/(?:r\/\w+\/)?comments\/([a-z0-9]{3,12})(?:\/[\w-]*){0,3}$/i,
    )?.[1]
    ?.toLowerCase()
}

export function missingPostId(row: SocialRow) {
  if (
    row.text &&
    row.creator &&
    row.published &&
    row.metrics.Score != null &&
    row.metrics.Comments != null
  )
    return undefined
  return redditPostId(row.url)
}

// Keep search order, title, permalink and any supplied counts (including zero).
export function fillPost(row: SocialRow, post: SocialRow) {
  const id = redditPostId(row.url)
  if (!id || redditPostId(post.url) !== id) return row
  return {
    ...row,
    title: row.title ?? post.title,
    text: row.text ?? post.text,
    creator: row.creator ?? post.creator,
    community: row.community ?? post.community,
    published: row.published ?? post.published,
    metrics: { ...post.metrics, ...row.metrics },
  }
}
