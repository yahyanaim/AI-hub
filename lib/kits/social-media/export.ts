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
export async function saveRows(
  rows: SocialRow[],
  name: string,
  ext: 'csv' | 'json' | 'txt' | 'pdf',
) {
  const { download, pdf } = await import('@/lib/kits/meeting/export')
  const blob =
    ext === 'pdf'
      ? await pdf(['# ' + name, ...rows.map(rowText)])
      : ext === 'txt'
        ? new Blob([rows.map(rowText).join('\n\n')], { type: 'text/plain;charset=utf-8' })
        : ext === 'csv'
          ? new Blob(['\ufeff', asCsv(rows)], { type: 'text/csv;charset=utf-8' })
          : new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' })
  download(blob, name, ext)
}
