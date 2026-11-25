import {
  CATEGORY_SPECS,
  isSafeHttpUrl,
  type LearningSession,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .trim()
}

/** Formats YYYY-MM-DD + HH:MM into ICS local datetime YYYYMMDDTHHMMSS */
function toIcsLocalDateTime(isoDate: string, hhmm: string): string {
  const cleanDate = isoDate.replace(/-/g, '')
  const [hh = '09', mm = '00'] = hhmm.split(':')
  return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`
}

function toIcsUtcStamp(date: Date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

/** RFC 5545 line folding at 74 octets */
function foldIcsLine(line: string): string {
  if (line.length <= 74) return line
  const parts: string[] = []
  let i = 0
  while (i < line.length) {
    const chunkLen = i === 0 ? 74 : 73
    parts.push((i === 0 ? '' : ' ') + line.slice(i, i + chunkLen))
    i += chunkLen
  }
  return parts.join('\r\n')
}

export function buildGoogleCalendarEventUrl(
  session: LearningSession,
  roadmap: RoadmapCalendar,
  appBaseUrl = 'https://www.aihubtools.ma'
): string {
  const startDt = toIcsLocalDateTime(session.date, session.startTime)
  const endDt = toIcsLocalDateTime(session.date, session.endTime)
  const spec = CATEGORY_SPECS[session.category]

  const detailLines = [
    `AIHubTools Career Roadmap: ${roadmap.title}`,
    `Category: ${spec.label}`,
    session.courseTitle ? `Course: ${session.courseTitle}${session.courseProvider ? ` (${session.courseProvider})` : ''}` : '',
    session.courseUrl && isSafeHttpUrl(session.courseUrl) ? `Course Link: ${session.courseUrl}` : '',
    session.objectives.length > 0 ? `Objectives:\n- ${session.objectives.join('\n- ')}` : '',
    `Open Interactive Calendar: ${appBaseUrl.replace(/\/$/, '')}/chat`,
  ].filter(Boolean)

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${session.title} — AIHubTools`,
    dates: `${startDt}/${endDt}`,
    details: detailLines.join('\n\n'),
    location:
      (session.courseUrl && isSafeHttpUrl(session.courseUrl) && session.courseUrl) ||
      `${appBaseUrl.replace(/\/$/, '')}/chat`,
    ctz: roadmap.timezone || 'UTC',
  })

  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/**
 * Generates an RFC 5545 `.ics` calendar file containing study sessions from the roadmap,
 * complete with 15-minute VALARM reminder triggers compatible with Google Calendar,
 * Apple Calendar, and Outlook.
 */
export function buildRoadmapIcs(
  roadmap: RoadmapCalendar,
  opts?: {
    reminderMinutes?: number
    maxEvents?: number
    appBaseUrl?: string
  }
): { content: string; filename: string; eventCount: number } {
  const reminderMinutes = Math.max(5, Math.min(120, Math.round(opts?.reminderMinutes ?? 15)))
  const maxEvents = Math.max(1, Math.min(120, Math.round(opts?.maxEvents ?? 60)))
  const baseUrl = (opts?.appBaseUrl || 'https://www.aihubtools.ma').replace(/\/$/, '')
  const tz = roadmap.timezone || 'UTC'
  const dtStamp = toIcsUtcStamp()

  const studySessions = roadmap.sessions
    .filter((s) => s.category !== 'rest' && s.status !== 'skipped')
    .slice(0, maxEvents)

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AIHubTools//Career Roadmap Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${roadmap.title} — AIHubTools`)}`,
    `X-WR-TIMEZONE:${escapeIcsText(tz)}`,
  ]

  for (const s of studySessions) {
    const spec = CATEGORY_SPECS[s.category]
    const dtStart = toIcsLocalDateTime(s.date, s.startTime)
    const dtEnd = toIcsLocalDateTime(s.date, s.endTime)
    const courseUrl =
      (s.courseUrl && isSafeHttpUrl(s.courseUrl) && s.courseUrl) ||
      (s.officialUrl && isSafeHttpUrl(s.officialUrl) && s.officialUrl) ||
      `${baseUrl}/chat`

    const descParts = [
      `Roadmap: ${roadmap.title} (${roadmap.careerObjective})`,
      `Activity: ${spec.label}`,
      s.courseTitle ? `Course: ${s.courseTitle}${s.courseProvider ? ` (${s.courseProvider})` : ''}` : '',
      `Link: ${courseUrl}`,
      s.objectives.length > 0 ? `Objectives: ${s.objectives.join(' | ')}` : '',
      s.exercises.length > 0 ? `Practice: ${s.exercises.join(' | ')}` : '',
      `Manage schedule: ${baseUrl}/chat`,
    ].filter(Boolean)

    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}-${roadmap.id}@aihubtools.ma`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=${escapeIcsText(tz)}:${dtStart}`,
      `DTEND;TZID=${escapeIcsText(tz)}:${dtEnd}`,
      `SUMMARY:${escapeIcsText(`${s.title} (${spec.shortLabel})`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      `LOCATION:${escapeIcsText(courseUrl)}`,
      `URL:${courseUrl}`,
      `CATEGORIES:${escapeIcsText(spec.label)}`,
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      `TRIGGER:-PT${reminderMinutes}M`,
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`Starts in ${reminderMinutes} min: ${s.title}`)}`,
      'END:VALARM',
      'END:VEVENT'
    )
  }

  lines.push('END:VCALENDAR')

  const slug =
    roadmap.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'learning-schedule'

  return {
    content: lines.map(foldIcsLine).join('\r\n') + '\r\n',
    filename: `aihubtools-${slug}.ics`,
    eventCount: studySessions.length,
  }
}

export function downloadRoadmapIcs(roadmap: RoadmapCalendar): { filename: string; eventCount: number } {
  const { content, filename, eventCount } = buildRoadmapIcs(roadmap)
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return { filename, eventCount }
}
