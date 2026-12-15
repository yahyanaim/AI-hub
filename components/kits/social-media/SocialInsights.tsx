'use client'
/* eslint-disable @next/next/no-img-element -- Official public YouTube thumbnail URLs derived strictly from verified 11-char IDs. */
import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { SocialRow, SocialTool } from '@/lib/kits/social-media/catalog'
import {
  computeBatchSummary,
  engagementRate,
  formatCompact,
  formatDuration,
  youtubeThumbnailUrl,
  youtubeVideoId,
} from '@/lib/kits/social-media/analytics'
import styles from './social.module.css'

export function BatchInsights({
  rows,
  tool,
  activeFilter,
  onSelectFilter,
}: {
  rows: SocialRow[]
  tool: SocialTool
  activeFilter: string
  onSelectFilter: (query: string) => void
}) {
  const [chartOpen, setChartOpen] = useState(true)
  if (rows.length < 2) return null

  const summary = computeBatchSummary(rows, tool)
  const hasKpis =
    summary.primaryMetric !== null ||
    summary.avgEngagement !== null ||
    summary.avgDuration !== null ||
    summary.avgUpvoteRatio !== null

  if (!hasKpis && !summary.topTags.length) return null

  const topRow = rows[summary.topRowIndex]

  return (
    <section className={styles.insights} aria-label="Batch analytics overview">
      {hasKpis && (
        <div className={styles.kpiGrid}>
          {summary.primaryMetric && (
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>
                <FacetedGlyph kind="bar-chart" size={14} />
                Total {summary.primaryMetric}
              </span>
              <strong className={styles.kpiValue}>{formatCompact(summary.totalPrimary)}</strong>
              <span className={styles.kpiSub}>
                Avg {formatCompact(summary.avgPrimary)} across {rows.length} items
              </span>
            </div>
          )}
          {summary.avgEngagement !== null ? (
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>
                <FacetedGlyph kind="trending" size={14} />
                Avg Engagement
              </span>
              <strong className={styles.kpiValue}>{summary.avgEngagement}%</strong>
              <span className={styles.kpiSub}>
                {summary.avgEngagement >= 4
                  ? 'Strong audience interaction'
                  : summary.avgEngagement >= 1.5
                    ? 'Healthy benchmark rate'
                    : 'View-heavy audience'}
              </span>
            </div>
          ) : summary.avgUpvoteRatio !== null ? (
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>
                <FacetedGlyph kind="arrow-up" size={14} />
                Avg Upvote Ratio
              </span>
              <strong className={styles.kpiValue}>{summary.avgUpvoteRatio}%</strong>
              <span className={styles.kpiSub}>Community consensus score</span>
            </div>
          ) : null}
          {summary.primaryMetric && topRow && (
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>
                <FacetedGlyph kind="sparkles" size={14} />
                Top Performer
              </span>
              <strong className={styles.kpiValue}>{formatCompact(summary.maxPrimary)}</strong>
              <span className={styles.kpiSub} title={topRow.title || topRow.creator || ''}>
                {(topRow.title || topRow.creator || 'Top result').slice(0, 38)}
              </span>
            </div>
          )}
          {summary.avgDuration !== null && (
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>
                <FacetedGlyph kind="clock" size={14} />
                Avg Duration
              </span>
              <strong className={styles.kpiValue}>
                {formatDuration(summary.avgDuration) ?? `${summary.avgDuration}s`}
              </strong>
              <span className={styles.kpiSub}>Typical video length</span>
            </div>
          )}
        </div>
      )}

      {summary.bars.length >= 2 && summary.primaryMetric && (
        <div className={styles.chartCard}>
          <div className={styles.chartHead}>
            <span className={styles.chartTitle}>
              <FacetedGlyph kind="bar-chart" size={15} />
              Top {summary.bars.length} by {summary.primaryMetric}
            </span>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setChartOpen((open) => !open)}
            >
              {chartOpen ? 'Hide chart' : 'Show chart'}
            </button>
          </div>
          {chartOpen && (
            <div className={styles.chartBars} role="list" aria-label="Performance bar chart">
              {summary.bars.map((bar, rank) => (
                <button
                  key={bar.index}
                  type="button"
                  role="listitem"
                  className={styles.chartRow}
                  title={`Filter to: ${bar.label}`}
                  onClick={() => onSelectFilter(bar.label.slice(0, 24))}
                >
                  <span className={styles.chartRank}>#{rank + 1}</span>
                  <span className={styles.chartMeta}>
                    <span className={styles.chartLabel} dir="auto">
                      {bar.label}
                    </span>
                    <span className={styles.chartTrack}>
                      <span
                        className={styles.chartFill}
                        style={{ width: `${bar.pct}%` }}
                        data-top={rank === 0 || undefined}
                      />
                    </span>
                  </span>
                  <strong className={styles.chartNum}>{formatCompact(bar.value)}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {summary.topTags.length >= 2 && (
        <div className={styles.tagBar} role="group" aria-label="Quick topic filter">
          <span className={styles.tagBarLabel}>
            {tool.platform === 'Reddit' ? 'Top communities' : 'Top creators'}
          </span>
          {summary.topTags.map((tag) => {
            const active = activeFilter.trim().toLowerCase() === tag.query.toLowerCase()
            return (
              <button
                key={tag.label}
                type="button"
                className={styles.tagPill}
                data-active={active || undefined}
                onClick={() => onSelectFilter(active ? '' : tag.query)}
              >
                <span>{tag.label}</span>
                <b>{tag.count}</b>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function ComparePanel({
  items,
  tool,
  onRemove,
  onClear,
}: {
  items: { index: number; row: SocialRow }[]
  tool: SocialTool
  onRemove: (index: number) => void
  onClear: () => void
}) {
  if (items.length < 2) return null

  const metricKeys = Array.from(
    new Set(items.flatMap(({ row }) => Object.keys(row.metrics))),
  ).filter((k) => k !== 'Duration (s)')

  const engValues = items.map(({ row }) => engagementRate(row.metrics)?.rate ?? null)
  const hasEng = engValues.some((v) => v !== null)
  const bestEng = hasEng ? Math.max(...engValues.map((v) => v ?? -Infinity)) : -Infinity

  return (
    <section className={styles.comparePanel} aria-label="Side-by-side comparison">
      <div className={styles.compareHead}>
        <div className={styles.compareTitle}>
          <FacetedGlyph kind="grid" size={16} />
          <span>Comparing {items.length} results side-by-side</span>
        </div>
        <button type="button" className={styles.textButton} onClick={onClear}>
          Clear comparison
        </button>
      </div>
      <div className={styles.compareScroll}>
        <table className={styles.compareTable}>
          <thead>
            <tr>
              <th>Metric</th>
              {items.map(({ index, row }) => {
                const vid = tool.platform === 'YouTube' ? youtubeVideoId(row.url) : undefined
                return (
                  <th key={index}>
                    <div className={styles.compareColHead}>
                      {vid && (
                        <img
                          src={youtubeThumbnailUrl(vid)}
                          alt=""
                          loading="lazy"
                          className={styles.compareThumb}
                        />
                      )}
                      <span dir="auto" className={styles.compareColTitle}>
                        {row.title || row.creator || `Item #${index + 1}`}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${row.title || 'item'} from comparison`}
                        className={styles.compareRemove}
                        onClick={() => onRemove(index)}
                      >
                        <FacetedGlyph kind="close" size={11} />
                      </button>
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {hasEng && (
              <tr>
                <td>Engagement Rate</td>
                {items.map(({ index }, colIdx) => {
                  const val = engValues[colIdx] ?? null
                  const isBest = val !== null && val === bestEng && bestEng > 0
                  return (
                    <td key={index} data-best={isBest || undefined}>
                      {val !== null ? `${val}%` : '—'}
                      {isBest && <em className={styles.bestTag}>Best</em>}
                    </td>
                  )
                })}
              </tr>
            )}
            {metricKeys.map((key) => {
              const vals = items.map(({ row }) =>
                typeof row.metrics[key] === 'number' ? row.metrics[key]! : null,
              )
              const max = Math.max(...vals.map((v) => v ?? -Infinity))
              return (
                <tr key={key}>
                  <td>{key}</td>
                  {items.map(({ index }, colIdx) => {
                    const val = vals[colIdx] ?? null
                    const isBest = val !== null && val === max && vals.filter((v) => v === max).length < vals.length
                    return (
                      <td key={index} data-best={isBest || undefined}>
                        {val !== null ? val.toLocaleString() : '—'}
                        {isBest && <em className={styles.bestTag}>Top</em>}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
            {items.some(({ row }) => typeof row.metrics['Duration (s)'] === 'number') && (
              <tr>
                <td>Duration</td>
                {items.map(({ index, row }) => (
                  <td key={index}>
                    {formatDuration(row.metrics['Duration (s)']) ?? '—'}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
