import { useState, type ReactNode } from 'react'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import type { SocialRow, SocialTool } from '@/lib/kits/social-media/catalog'
import styles from './social.module.css'

const metricIcons: Record<string, FacetedGlyphKind> = {
  Views: 'eye',
  Likes: 'heart',
  Comments: 'message',
  Shares: 'share',
  Saves: 'bookmark',
  Score: 'arrow-up',
  Replies: 'message',
  Videos: 'play',
  'Duration (s)': 'clock',
  Subscribers: 'user',
  Followers: 'user',
  Following: 'user',
  Posts: 'file',
}

export function Source({ url, platform }: { url: string; platform: string }) {
  return (
    <a className={styles.source} href={url} target="_blank" rel="noopener noreferrer nofollow">
      Open on {platform} <FacetedGlyph kind="external" size={13} />
    </a>
  )
}

function Body({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const long = text.length > 440 || text.split('\n', 7).length > 6
  return (
    <>
      <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">
        {long && !expanded ? text.split('\n', 6).join('\n').slice(0, 440).trimEnd() + '…' : text}
      </p>
      {long && (
        <button
          className={styles.textButton}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </>
  )
}

export function ResultCard({
  row,
  tool,
  sort,
  children,
}: {
  row: SocialRow
  tool: SocialTool
  sort: string
  children?: ReactNode
}) {
  const detail = tool.group === 'profile' || tool.group === 'metadata'
  const counts = Object.entries(row.metrics)
  const redditList = tool.platform === 'Reddit' && tool.group === 'search'
  const creator =
    redditList && row.creator && /^[a-zA-Z0-9_-]{3,20}$/.test(row.creator)
      ? 'u/' + row.creator
      : row.creator
  const date =
    redditList && row.published?.match(/^\d{4}-\d{2}-\d{2}T/)
      ? row.published.slice(0, 10)
      : row.published
  return (
    <article className={styles.row} data-detail={detail || undefined}>
      {(row.creator || row.community || row.published || row.url) && (
        <div className={styles.byline}>
          {row.community && (
            <strong dir="auto">
              {row.community.startsWith('r/') ? row.community : 'r/' + row.community}
            </strong>
          )}
          {creator && <span dir="auto">{creator}</span>}
          {date && <span title={row.published}>{date}</span>}
          {row.url && <Source url={row.url} platform={tool.platform} />}
        </div>
      )}
      {row.title && (
        <h3 dir="auto" className="font-heading text-base font-bold tracking-tight">
          {row.title}
        </h3>
      )}
      {row.text && <Body text={row.text} />}
      {counts.length > 0 && (
        <dl className={styles.metrics}>
          {counts.map(([label, count]) => (
            <div key={label} data-highlight={label === sort || undefined}>
              <dt>
                <FacetedGlyph kind={metricIcons[label] ?? 'trending'} size={14} />
                {label}
              </dt>
              <dd>{count.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </article>
  )
}

export function Transcript({ rows }: { rows: SocialRow[] }) {
  return (
    <article className={styles.transcript}>
      {rows.map((row, i) => (
        <p key={i}>
          {row.timestamp && <span className={styles.time}>{row.timestamp}</span>}
          <span dir="auto" className="min-w-0 whitespace-pre-wrap">
            {row.text}
          </span>
        </p>
      ))}
    </article>
  )
}
