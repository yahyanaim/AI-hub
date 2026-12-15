'use client'
/* eslint-disable @next/next/no-img-element -- Official public YouTube thumbnail URLs derived strictly from verified 11-char IDs. */
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import type { SocialRow, SocialSlug, SocialTool } from '@/lib/kits/social-media/catalog'
import {
  buildCrossToolLinks,
  computeTranscriptStats,
  engagementRate,
  formatCompact,
  formatDuration,
  formatTimestampLabel,
  parseTimestampSeconds,
  youtubeThumbnailUrl,
  youtubeVideoId,
} from '@/lib/kits/social-media/analytics'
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
  Karma: 'sparkles',
  'Post karma': 'file',
  'Comment karma': 'message',
  'Upvote ratio (%)': 'arrow-up',
}

export function Source({ url, platform }: { url: string; platform: string }) {
  return (
    <a className={styles.source} href={url} target="_blank" rel="noopener noreferrer nofollow">
      Open on {platform} <FacetedGlyph kind="external" size={13} />
    </a>
  )
}

function Body({ text, limit = 440 }: { text: string; limit?: number }) {
  const [expanded, setExpanded] = useState(false)
  const long = text.length > limit || text.split('\n', 7).length > 6
  return (
    <>
      <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">
        {long && !expanded ? text.split('\n', 6).join('\n').slice(0, limit).trimEnd() + '…' : text}
      </p>
      {long && (
        <button
          type="button"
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

function highlightMatch(text: string, query: string): ReactNode {
  const clean = query.trim()
  if (!clean) return text
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return parts.map((part, i) =>
    part.toLowerCase() === clean.toLowerCase() ? (
      <mark key={i} className={styles.mark}>
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

function InteractionMix({ metrics }: { metrics: Record<string, number> }) {
  const segments = [
    { label: 'Likes', val: metrics.Likes ?? 0, tone: 'likes' },
    { label: 'Comments', val: metrics.Comments ?? 0, tone: 'comments' },
    { label: 'Shares', val: metrics.Shares ?? 0, tone: 'shares' },
    { label: 'Saves', val: metrics.Saves ?? 0, tone: 'saves' },
  ].filter((s) => s.val > 0)
  const total = segments.reduce((sum, s) => sum + s.val, 0)
  if (segments.length < 2 || total <= 0) return null
  return (
    <div className={styles.mixWrap} aria-label="Engagement breakdown">
      <div className={styles.mixBar}>
        {segments.map((seg) => (
          <span
            key={seg.label}
            data-tone={seg.tone}
            style={{ width: `${Math.max(4, (seg.val / total) * 100)}%` }}
            title={`${seg.label}: ${seg.val.toLocaleString()} (${Math.round((seg.val / total) * 100)}%)`}
          />
        ))}
      </div>
      <div className={styles.mixLegend}>
        {segments.map((seg) => (
          <span key={seg.label} data-tone={seg.tone}>
            <i />
            {seg.label} {Math.round((seg.val / total) * 100)}%
          </span>
        ))}
      </div>
    </div>
  )
}

function CrossActions({
  row,
  slug,
  sourceInput,
  compared,
  compareDisabled,
  onToggleCompare,
}: {
  row: SocialRow
  slug?: SocialSlug
  sourceInput?: string
  compared?: boolean
  compareDisabled?: boolean
  onToggleCompare?: () => void
}) {
  const links = slug ? buildCrossToolLinks(row, slug, sourceInput) : []
  if (!links.length && !onToggleCompare) return null
  return (
    <div className={styles.cardFooter}>
      {onToggleCompare && (
        <button
          type="button"
          className={styles.compareBtn}
          data-active={compared || undefined}
          disabled={!compared && compareDisabled}
          onClick={onToggleCompare}
        >
          <FacetedGlyph kind={compared ? 'check' : 'grid'} size={12} />
          {compared ? 'Comparing' : 'Compare'}
        </button>
      )}
      {links.map((item) => (
        <Link key={item.slug} prefetch={false} href={item.href} className={styles.jumpPill}>
          {item.label}
          <FacetedGlyph kind="arrow" size={11} />
        </Link>
      ))}
    </div>
  )
}

export function ResultCard({
  row,
  tool,
  slug,
  sort,
  rank,
  avgPrimary,
  primaryMetric,
  sourceInput,
  compared,
  compareDisabled,
  onToggleCompare,
  children,
}: {
  row: SocialRow
  tool: SocialTool
  slug?: SocialSlug
  sort: string
  rank?: number
  avgPrimary?: number
  primaryMetric?: string | null
  sourceInput?: string
  compared?: boolean
  compareDisabled?: boolean
  onToggleCompare?: () => void
  children?: ReactNode
}) {
  const [thumbFailed, setThumbFailed] = useState(false)
  const [embedOpen, setEmbedOpen] = useState(false)

  const isProfile = tool.group === 'profile'
  const isMetadata = tool.group === 'metadata'
  const detail = isProfile || isMetadata
  const isYoutubeList = tool.platform === 'YouTube' && tool.group === 'search'
  const isTikTokList = tool.platform === 'TikTok' && tool.group === 'search'
  const redditList = tool.platform === 'Reddit' && tool.group === 'search'

  const counts = Object.entries(row.metrics)
  const eng = engagementRate(row.metrics)
  const duration = formatDuration(row.metrics['Duration (s)'])
  const ytId = tool.platform === 'YouTube' ? youtubeVideoId(row.url, sourceInput) : undefined
  const upvoteRatio = row.metrics['Upvote ratio (%)']

  const creator =
    redditList && row.creator && /^[a-zA-Z0-9_-]{3,20}$/.test(row.creator)
      ? 'u/' + row.creator
      : row.creator
  const date =
    (redditList || isYoutubeList || isTikTokList) && row.published?.match(/^\d{4}-\d{2}-\d{2}T/)
      ? row.published.slice(0, 10)
      : row.published

  const primaryVal = primaryMetric ? row.metrics[primaryMetric] : undefined
  const multiplier =
    avgPrimary && avgPrimary > 0 && typeof primaryVal === 'number' && primaryVal > 0
      ? Math.round((primaryVal / avgPrimary) * 10) / 10
      : null

  // Derived profile ratios (Social Blade style)
  const avgViewsPerVideo =
    isProfile && row.metrics.Views && row.metrics.Videos && row.metrics.Videos > 0
      ? Math.round(row.metrics.Views / row.metrics.Videos)
      : null
  const postKarma = row.metrics['Post karma']
  const commentKarma = row.metrics['Comment karma']
  const karmaTotal = (postKarma ?? 0) + (commentKarma ?? 0)

  // Specialized YouTube Video Card (vidIQ style)
  if (isYoutubeList) {
    return (
      <article className={styles.ytCard} data-compared={compared || undefined}>
        <div className={styles.ytMedia}>
          {ytId && !thumbFailed ? (
            <img
              src={youtubeThumbnailUrl(ytId)}
              alt={row.title || 'YouTube video thumbnail'}
              loading="lazy"
              className={styles.ytThumb}
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <div className={styles.ytThumbFallback}>
              <FacetedGlyph kind="play" size={28} />
            </div>
          )}
          <div className={styles.mediaBadgesTop}>
            {rank != null && <span className={styles.rankBadge}>#{rank}</span>}
            {eng && (
              <span className={styles.engBadge} data-tier={eng.tier}>
                {eng.rate}% · {eng.label}
              </span>
            )}
          </div>
          <div className={styles.mediaBadgesBottom}>
            {multiplier !== null && multiplier >= 1.2 && (
              <span className={styles.multBadge}>{multiplier}× avg</span>
            )}
            {duration && <span className={styles.durBadge}>{duration}</span>}
          </div>
        </div>
        <div className={styles.ytBody}>
          {(creator || date || row.url) && (
            <div className={styles.byline}>
              {creator && <strong dir="auto">{creator}</strong>}
              {date && <span title={row.published}>{date}</span>}
              {row.url && <Source url={row.url} platform={tool.platform} />}
            </div>
          )}
          {row.title && (
            <h3 dir="auto" className="font-heading text-base font-bold tracking-tight">
              {row.title}
            </h3>
          )}
          {row.text && <Body text={row.text} limit={180} />}
          {counts.length > 0 && (
            <dl className={styles.metrics}>
              {counts.map(([label, count]) => (
                <div key={label} data-highlight={label === sort || undefined}>
                  <dt>
                    <FacetedGlyph kind={metricIcons[label] ?? 'trending'} size={13} />
                    {label}
                  </dt>
                  <dd>{count.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          )}
          <InteractionMix metrics={row.metrics} />
          <CrossActions
            row={row}
            slug={slug}
            compared={compared}
            compareDisabled={compareDisabled}
            onToggleCompare={onToggleCompare}
          />
          {children}
        </div>
      </article>
    )
  }

  // Specialized TikTok Vertical Creator Card
  if (isTikTokList) {
    return (
      <article className={styles.ttCard} data-compared={compared || undefined}>
        <div className={styles.ttStage}>
          <div className={styles.mediaBadgesTop}>
            {rank != null && <span className={styles.rankBadge}>#{rank}</span>}
            {eng && (
              <span className={styles.engBadge} data-tier={eng.tier}>
                {eng.rate}% {eng.label}
              </span>
            )}
          </div>
          <div className={styles.ttCenter}>
            <span className={styles.ttPlayOrb}>
              <FacetedGlyph kind="play" size={20} onAccent />
            </span>
            {typeof row.metrics.Views === 'number' && (
              <strong className={styles.ttHeroViews}>
                {formatCompact(row.metrics.Views)} views
              </strong>
            )}
            {creator && (
              <span className={styles.ttHandle} dir="auto">
                {creator.startsWith('@') ? creator : '@' + creator}
              </span>
            )}
          </div>
          <div className={styles.mediaBadgesBottom}>
            {multiplier !== null && multiplier >= 1.2 && (
              <span className={styles.multBadge}>{multiplier}× avg</span>
            )}
            {duration && <span className={styles.durBadge}>{duration}</span>}
          </div>
        </div>
        <div className={styles.ttBody}>
          {(date || row.url) && (
            <div className={styles.byline}>
              {date && <span title={row.published}>{date}</span>}
              {row.url && <Source url={row.url} platform={tool.platform} />}
            </div>
          )}
          {row.title && (
            <h3 dir="auto" className="font-heading text-sm font-bold tracking-tight">
              {row.title}
            </h3>
          )}
          {row.text && <Body text={row.text} limit={150} />}
          {counts.length > 0 && (
            <dl className={styles.metrics}>
              {counts.map(([label, count]) => (
                <div key={label} data-highlight={label === sort || undefined}>
                  <dt>
                    <FacetedGlyph kind={metricIcons[label] ?? 'trending'} size={13} />
                    {label}
                  </dt>
                  <dd>{count.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          )}
          <InteractionMix metrics={row.metrics} />
          <CrossActions
            row={row}
            slug={slug}
            compared={compared}
            compareDisabled={compareDisabled}
            onToggleCompare={onToggleCompare}
          />
          {children}
        </div>
      </article>
    )
  }

  // Specialized Profile Analytics Dashboard (Social Blade style)
  if (isProfile) {
    const initial = (row.title || row.creator || tool.platform).replace(/^[@u/]+/, '').slice(0, 2).toUpperCase()
    return (
      <article className={styles.profileCard} data-detail="true">
        <div className={styles.profileHero}>
          <div className={styles.avatarOrb} aria-hidden="true">
            {initial}
          </div>
          <div className={styles.profileIdentity}>
            <div className={styles.byline}>
              <strong>{tool.platform} Profile</strong>
              {row.creator && <span dir="auto">{row.creator}</span>}
              {row.published && <span title={row.published}>Joined {row.published.slice(0, 10)}</span>}
              {row.url && <Source url={row.url} platform={tool.platform} />}
            </div>
            {row.title && (
              <h3 dir="auto" className="font-heading text-xl font-bold tracking-tight">
                {row.title}
              </h3>
            )}
            {row.text && <Body text={row.text} limit={320} />}
          </div>
        </div>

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

        {(avgViewsPerVideo !== null || karmaTotal > 0) && (
          <div className={styles.derivedStrip}>
            {avgViewsPerVideo !== null && (
              <div className={styles.derivedBox}>
                <span>Avg Views / Video</span>
                <strong>{formatCompact(avgViewsPerVideo)}</strong>
              </div>
            )}
            {karmaTotal > 0 && postKarma != null && commentKarma != null && (
              <div className={styles.derivedBox} style={{ flex: '2 1 16rem' }}>
                <span>
                  Karma Split: Post {Math.round((postKarma / karmaTotal) * 100)}% · Comment{' '}
                  {Math.round((commentKarma / karmaTotal) * 100)}%
                </span>
                <div className={styles.mixBar}>
                  <span
                    data-tone="likes"
                    style={{ width: `${Math.max(4, (postKarma / karmaTotal) * 100)}%` }}
                  />
                  <span
                    data-tone="comments"
                    style={{ width: `${Math.max(4, (commentKarma / karmaTotal) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <CrossActions row={row} slug={slug} sourceInput={sourceInput} />
        {children}
      </article>
    )
  }

  // Specialized Video / Post Deep-Dive Dashboard (vidIQ / Perplexity style)
  if (isMetadata) {
    return (
      <article className={styles.spotlightCard} data-detail="true">
        {ytId && (
          <div className={styles.spotlightMedia}>
            {embedOpen ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`}
                title={row.title || 'YouTube video preview'}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className={styles.ytIframe}
              />
            ) : (
              <>
                {!thumbFailed ? (
                  <img
                    src={youtubeThumbnailUrl(ytId)}
                    alt={row.title || 'YouTube video thumbnail'}
                    className={styles.ytThumb}
                    onError={() => setThumbFailed(true)}
                  />
                ) : (
                  <div className={styles.ytThumbFallback}>
                    <FacetedGlyph kind="play" size={32} />
                  </div>
                )}
                <button
                  type="button"
                  className={styles.playOverlayBtn}
                  onClick={() => setEmbedOpen(true)}
                >
                  <FacetedGlyph kind="play" size={18} onAccent />
                  Play preview
                </button>
                {duration && (
                  <div className={styles.mediaBadgesBottom}>
                    <span className={styles.durBadge}>{duration}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className={styles.spotlightBody}>
          {(row.creator || row.community || row.published || row.url) && (
            <div className={styles.byline}>
              {row.community && (
                <strong dir="auto">
                  {row.community.startsWith('r/') ? row.community : 'r/' + row.community}
                </strong>
              )}
              {row.creator && <span dir="auto">{row.creator}</span>}
              {row.published && <span title={row.published}>{row.published.slice(0, 10)}</span>}
              {eng && (
                <span className={styles.engBadge} data-tier={eng.tier}>
                  {eng.rate}% Engagement · {eng.label}
                </span>
              )}
              {row.url && <Source url={row.url} platform={tool.platform} />}
            </div>
          )}
          {row.title && (
            <h3 dir="auto" className="font-heading text-xl font-bold tracking-tight">
              {row.title}
            </h3>
          )}
          {row.text && <Body text={row.text} limit={600} />}

          {typeof upvoteRatio === 'number' && (
            <div className={styles.upvoteMeter}>
              <span>Upvote Ratio: {upvoteRatio}%</span>
              <div className={styles.upvoteTrack}>
                <div style={{ width: `${Math.min(100, Math.max(0, upvoteRatio))}%` }} />
              </div>
            </div>
          )}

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
          <InteractionMix metrics={row.metrics} />
          <CrossActions row={row} slug={slug} sourceInput={sourceInput} />
          {children}
        </div>
      </article>
    )
  }

  // Reddit Search, Subreddit Explorer, and Comments Intelligence Card
  return (
    <article
      className={styles.row}
      data-detail={detail || undefined}
      data-compared={compared || undefined}
    >
      {(row.creator || row.community || row.published || row.url || eng) && (
        <div className={styles.byline}>
          {rank != null && <span className={styles.inlineRank}>#{rank}</span>}
          {row.community && (
            <strong dir="auto" className={styles.communityPill}>
              {row.community.startsWith('r/') ? row.community : 'r/' + row.community}
            </strong>
          )}
          {creator && <span dir="auto">{creator}</span>}
          {date && <span title={row.published}>{date}</span>}
          {eng && (
            <span className={styles.engBadge} data-tier={eng.tier}>
              {eng.rate}% {eng.label}
            </span>
          )}
          {multiplier !== null && multiplier >= 1.5 && (
            <span className={styles.multPill}>{multiplier}× avg</span>
          )}
          {row.url && <Source url={row.url} platform={tool.platform} />}
        </div>
      )}
      {row.title && (
        <h3 dir="auto" className="font-heading text-base font-bold tracking-tight">
          {row.title}
        </h3>
      )}
      {row.text && <Body text={row.text} />}
      {typeof upvoteRatio === 'number' && (
        <div className={styles.upvoteMeter}>
          <span>{upvoteRatio}% upvoted</span>
          <div className={styles.upvoteTrack}>
            <div style={{ width: `${Math.min(100, Math.max(0, upvoteRatio))}%` }} />
          </div>
        </div>
      )}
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
      <CrossActions
        row={row}
        slug={slug}
        compared={compared}
        compareDisabled={compareDisabled}
        onToggleCompare={onToggleCompare}
      />
      {children}
    </article>
  )
}

export function Transcript({
  rows,
  platform,
  sourceUrl,
  sourceInput,
  searchQuery = '',
}: {
  rows: SocialRow[]
  platform?: SocialTool['platform']
  sourceUrl?: string
  sourceInput?: string
  searchQuery?: string
}) {
  const [mode, setMode] = useState<'timestamps' | 'article'>('timestamps')
  const [playerOpen, setPlayerOpen] = useState(false)
  const [seekStart, setSeekStart] = useState<number>(0)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const ytId = platform === 'YouTube' ? youtubeVideoId(sourceUrl, sourceInput) : undefined
  const stats = computeTranscriptStats(rows)

  function jumpTo(index: number, ts?: string) {
    setActiveIndex(index)
    const sec = parseTimestampSeconds(ts)
    if (ytId && sec != null) {
      setSeekStart(sec)
      setPlayerOpen(true)
    }
  }

  return (
    <div className={styles.transcriptStudio}>
      <div className={styles.transcriptBar}>
        <div className={styles.transcriptStats}>
          <span>
            <FacetedGlyph kind="file" size={13} />
            {stats.words.toLocaleString()} words
          </span>
          <span>
            <FacetedGlyph kind="clock" size={13} />
            ~{stats.readingMinutes} min read
          </span>
          <span>{stats.segments} segments</span>
          {stats.durationLabel && <span>{stats.durationLabel}</span>}
        </div>
        <div className={styles.transcriptModes}>
          <button
            type="button"
            className={styles.modeBtn}
            data-active={mode === 'timestamps' || undefined}
            onClick={() => setMode('timestamps')}
          >
            Timestamps
          </button>
          <button
            type="button"
            className={styles.modeBtn}
            data-active={mode === 'article' || undefined}
            onClick={() => setMode('article')}
          >
            Clean text
          </button>
          {ytId && (
            <button
              type="button"
              className={styles.modeBtn}
              data-active={playerOpen || undefined}
              onClick={() => setPlayerOpen((v) => !v)}
            >
              <FacetedGlyph kind="play" size={12} />
              {playerOpen ? 'Hide video' : 'Synced player'}
            </button>
          )}
        </div>
      </div>

      <div className={styles.transcriptSplit} data-player={playerOpen && !!ytId ? 'open' : undefined}>
        {playerOpen && ytId && (
          <div className={styles.stickyPlayer}>
            <div className={styles.playerFrame}>
              <iframe
                key={`${ytId}-${seekStart}`}
                src={`https://www.youtube-nocookie.com/embed/${ytId}?start=${seekStart}&autoplay=1`}
                title="Synced YouTube video player"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className={styles.ytIframe}
              />
            </div>
            <p className={styles.playerTip}>
              Click any timestamp on the right to jump straight to that moment.
            </p>
          </div>
        )}

        <article className={styles.transcript}>
          {mode === 'article' ? (
            <p dir="auto" className={styles.cleanParagraph}>
              {highlightMatch(
                rows
                  .map((r) => r.text?.trim())
                  .filter(Boolean)
                  .join(' '),
                searchQuery,
              )}
            </p>
          ) : (
            rows.map((row, i) => {
              const displayTs = formatTimestampLabel(row.timestamp)
              return (
                <p
                  key={i}
                  className={styles.transcriptLine}
                  data-active={activeIndex === i || undefined}
                >
                  {displayTs &&
                    (ytId ? (
                      <button
                        type="button"
                        className={styles.timeBtn}
                        title="Jump video to this moment"
                        onClick={() => jumpTo(i, row.timestamp)}
                      >
                        {displayTs}
                      </button>
                    ) : (
                      <span className={styles.time}>{displayTs}</span>
                    ))}
                  <span dir="auto" className="min-w-0 whitespace-pre-wrap">
                    {highlightMatch(row.text ?? '', searchQuery)}
                  </span>
                </p>
              )
            })
          )}
        </article>
      </div>
    </div>
  )
}
