import {
  canSubtitle,
  lineText,
  sections,
  time,
  transcriptText,
  type Insights,
  type Meeting,
  type Segment,
} from './model'
import { strToU8, zipSync } from 'fflate'

export type Format = 'md' | 'json' | 'srt' | 'vtt' | 'docx' | 'pdf' | 'txt'
const labels = {
  summary: 'Summary',
  actions: 'Action items',
  decisions: 'Decisions',
  questions: 'Questions',
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const rtl = /[\u0600-\u06ff]/
function subtitles(rows: Segment[], vtt: boolean) {
  if (!canSubtitle(rows))
    throw new Error('Subtitle export requires valid start and end times for every line.')
  function stamp(t: number) {
    const ms = Math.round(t * 1000)
    return time(ms / 1000) + (vtt ? '.' : ',') + String(ms % 1000).padStart(3, '0')
  }
  return (
    (vtt ? 'WEBVTT\n\n' : '') +
    rows
      .map((row, index) =>
        [
          String(index + 1),
          stamp(row.start!) + ' --> ' + stamp(row.end!),
          escape(lineText(row)).replace(/\n+/g, ' '),
        ].join('\n'),
      )
      .join('\n\n') +
    '\n'
  )
}

function word(lines: string[]) {
  const paragraphs = lines.map((line) => {
    const direction = rtl.test(line)
    const heading = line.startsWith('#')
    const props =
      '<w:rPr>' +
      (heading ? '<w:b/><w:sz w:val="32"/>' : '') +
      (direction ? '<w:rtl/>' : '') +
      '</w:rPr>'
    const text = escape(line.replace(/^#+ /, '').replace(/[\u0000-\u001f]/g, ' '))
    return (
      '<w:p>' +
      (direction ? '<w:pPr><w:bidi/></w:pPr>' : '') +
      '<w:r>' +
      props +
      '<w:t xml:space="preserve">' +
      text +
      '</w:t></w:r></w:p>'
    )
  })
  const data = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        paragraphs.join('') +
        '</w:body></w:document>',
    ),
  })
  return new Blob([data], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

export async function pdf(lines: string[]) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  const fonts = ['PlusJakartaSans-Regular', 'PlusJakartaSans-Bold']
  if (lines.some((line) => rtl.test(line))) fonts.push('Amiri-Regular')
  await Promise.all(
    fonts.map(async (name) => {
      const response = await fetch('/fonts/' + name + '.ttf')
      if (!response.ok) throw new Error('Could not load PDF fonts. Try Word instead.')
      const data = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (let i = 0; i < data.length; i += 8192)
        binary += String.fromCharCode(...data.subarray(i, i + 8192))
      doc.addFileToVFS(name + '.ttf', btoa(binary))
      doc.addFont(name + '.ttf', name, 'normal')
    }),
  )
  let y = 52
  for (const line of lines) {
    const heading = line.startsWith('#'),
      direction = rtl.test(line)
    doc.setFont(direction ? 'Amiri-Regular' : fonts[heading ? 1 : 0]!, 'normal')
    doc.setFontSize(heading ? 16 : direction ? 14 : 11)
    doc.setTextColor(heading ? '#C04A00' : '#172032')
    if (heading) y += 10
    for (const row of doc.splitTextToSize(line.replace(/^#+ /, ''), 495) as string[]) {
      if (y > 786) {
        doc.addPage()
        y = 52
      }
      doc.text(row, direction ? 548 : 47, y, { align: direction ? 'right' : 'left' })
      y += heading ? 26 : 19
    }
    y += 4
  }
  return doc.output('blob')
}

export async function exportMeeting(meeting: Meeting, insights: Insights, format: Format) {
  const text = transcriptText(meeting.transcript)
  if (format === 'txt') return new Blob([text], { type: 'text/plain;charset=utf-8' })
  if (format === 'json') {
    const data = {
      ...meeting,
      audio: undefined,
      cloud: undefined,
      insights,
      provider: meeting.cloud ? 'NVIDIA' : 'local',
    }
    return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  }
  if (format === 'vtt' || format === 'srt')
    return new Blob([subtitles(meeting.transcript, format === 'vtt')], {
      type: format === 'vtt' ? 'text/vtt' : 'application/x-subrip',
    })
  const lines = ['# ' + meeting.name]
  if (meeting.duration != null) lines.push('Duration · ' + time(meeting.duration))
  for (const section of sections) {
    if (!insights[section].length) continue
    lines.push('## ' + labels[section])
    for (const value of insights[section]) {
      const box = section === 'actions' ? (meeting.checked.includes(value) ? '[x] ' : '[ ] ') : ''
      lines.push('- ' + box + value)
    }
  }
  if (meeting.bookmarks.length) lines.push('## Bookmarks', ...meeting.bookmarks.map(time))
  if (text) lines.push('## Transcript', ...text.split('\n'))
  if (format === 'docx') return word(lines)
  if (format === 'pdf') return pdf(lines)
  return new Blob([lines.join('\n\n')], { type: 'text/markdown;charset=utf-8' })
}

export function download(blob: Blob, name: string, ext?: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const suffix =
    ext || (blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm')
  a.download = (name.replace(/[^\p{L}\p{N}.-]+/gu, '-').slice(0, 90) || 'meeting') + '.' + suffix
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
