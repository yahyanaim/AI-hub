import type { SocialRow } from './catalog'

export function rowText(row: SocialRow) {
  return [
    row.title,
    row.creator,
    row.community,
    row.published,
    [row.timestamp, row.text].filter(Boolean).join(' '),
    Object.entries(row.metrics)
      .map(([name, value]) => name + ' ' + value)
      .join(' · '),
    row.url,
  ]
    .filter(Boolean)
    .join('\n')
}
function cell(v: string | number | undefined) {
  const s = String(v ?? '')
  const escaped = typeof v === 'string' && /^[\s\uFEFF]*[+=@-]/u.test(s) ? "'" + s : s
  return '"' + escaped.replaceAll('"', '""') + '"'
}
export function asCsv(rows: SocialRow[]) {
  const fields = ['title', 'creator', 'community', 'published', 'timestamp', 'text', 'url'] as const
  const labels = Array.from(new Set(rows.flatMap((row) => Object.keys(row.metrics))))
  return [
    [...fields, ...labels].map(cell).join(','),
    ...rows.map((row) =>
      [...fields.map((f) => row[f]), ...labels.map((k) => row.metrics[k])].map(cell).join(','),
    ),
  ].join('\r\n')
}
function parseSeconds(ts?: string): number | null {
  if (!ts) return null
  const trimmed = ts.trim()
  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)s$/i)
  if (secMatch) return Number(secMatch[1])
  const parts = trimmed.split(':').map(Number)
  if (parts.length >= 2 && parts.length <= 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts.length === 3 ? parts[0]! * 3600 + parts[1]! * 60 + parts[2]! : parts[0]! * 60 + parts[1]!
  }
  return null
}
function srtClock(totalSec: number): string {
  const safe = Math.max(0, totalSec)
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = Math.floor(safe % 60)
  const ms = Math.round((safe - Math.floor(safe)) * 1000)
  return (
    String(hrs).padStart(2, '0') +
    ':' +
    String(mins).padStart(2, '0') +
    ':' +
    String(secs).padStart(2, '0') +
    ',' +
    String(ms).padStart(3, '0')
  )
}
export function asSrt(rows: SocialRow[]): string {
  return rows
    .map((row, index) => {
      const start = parseSeconds(row.timestamp) ?? index * 4
      const nextStart = parseSeconds(rows[index + 1]?.timestamp)
      const end = nextStart != null && nextStart > start ? nextStart : start + 4
      return `${index + 1}\n${srtClock(start)} --> ${srtClock(end)}\n${(row.text ?? '').trim()}`
    })
    .join('\n\n')
}
export async function saveRows(
  rows: SocialRow[],
  name: string,
  ext: 'csv' | 'json' | 'txt' | 'pdf' | 'srt',
) {
  const { download, pdf } = await import('@/lib/kits/meeting/export')
  const blob =
    ext === 'pdf'
      ? await pdf(['# ' + name, ...rows.map(rowText)])
      : ext === 'srt'
        ? new Blob([asSrt(rows)], { type: 'text/plain;charset=utf-8' })
        : ext === 'txt'
          ? new Blob([rows.map(rowText).join('\n\n')], { type: 'text/plain;charset=utf-8' })
          : ext === 'csv'
            ? new Blob(['\ufeff', asCsv(rows)], { type: 'text/csv;charset=utf-8' })
            : new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' })
  download(blob, name, ext)
}
