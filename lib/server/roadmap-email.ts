import 'server-only'
import { isRedisConfigured, redisCommand } from '@/lib/server/redis'
import {
  CATEGORY_SPECS,
  computeRoadmapStats,
  formatDurationCompact,
  formatTime12h,
  isSafeHttpUrl,
  type LearningSession,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'
import { buildGoogleCalendarEventUrl, buildRoadmapIcs } from '@/lib/roadmap/ics-export'

export interface RoadmapEmailDispatchResult {
  sent: boolean
  status: 'sent' | 'queued_no_provider' | 'no_email' | 'failed' | 'idempotent_skip'
  recipientEmail?: string
  provider?: string
  eventCount?: number
  error?: string
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatIsoDateParts(isoDate: string): {
  monthShort: string
  dayNum: string
  weekdayShort: string
  fullDate: string
} {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(ms)) {
    return { monthShort: 'CAL', dayNum: '01', weekdayShort: 'MON', fullDate: isoDate }
  }
  const d = new Date(ms)
  return {
    monthShort: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
    dayNum: String(d.getUTCDate()),
    weekdayShort: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase(),
    fullDate: d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  }
}

/**
 * Renders a clean Google Calendar–inspired reminder & invitation email template
 * (white rounded card on #f1f3f4 surface, date tile badge, structured When/Calendar/Reminder/Organizer
 * metadata rows, Google Calendar CTA buttons, and Week 1 agenda with direct course links),
 * paired with an RFC 5545 `.ics` attachment containing 15-minute VALARM triggers.
 */
export function renderGoogleCalendarStyleEmail(
  roadmap: RoadmapCalendar,
  opts: {
    recipientName?: string
    recipientEmail: string
    appBaseUrl?: string
    reminderMinutes?: number
  }
): {
  subject: string
  html: string
  text: string
  icsContent: string
  icsFilename: string
  eventCount: number
} {
  const baseUrl = (opts.appBaseUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.aihubtools.ma').replace(/\/$/, '')
  const reminderMinutes = Math.max(5, Math.min(120, Math.round(opts.reminderMinutes ?? 15)))
  const stats = computeRoadmapStats(roadmap)

  const upcomingSessions = roadmap.sessions.filter(
    (s) => s.category !== 'rest' && s.status !== 'completed' && s.status !== 'skipped'
  )
  const firstSession: LearningSession | undefined = upcomingSessions[0] ?? roadmap.sessions[0]
  const weekOneSessions = upcomingSessions.slice(0, 7)

  const dateInfo = formatIsoDateParts(firstSession?.date || roadmap.startDate)
  const firstTimeRange = firstSession
    ? `${formatTime12h(firstSession.startTime)} – ${formatTime12h(firstSession.endTime)}`
    : `${stats.weeklyHoursAvg}h / week`

  const addFirstToGoogleUrl = firstSession
    ? buildGoogleCalendarEventUrl(firstSession, roadmap, baseUrl)
    : `${baseUrl}/chat`
  const openAppUrl = `${baseUrl}/chat`

  const ics = buildRoadmapIcs(roadmap, {
    reminderMinutes,
    maxEvents: 60,
    appBaseUrl: baseUrl,
  })

  const subject = `Reminder: ${roadmap.title} @ ${dateInfo.fullDate} ${firstSession ? formatTime12h(firstSession.startTime) : ''} (${roadmap.timezone})`

  const agendaRowsHtml = weekOneSessions
    .map((s) => {
      const spec = CATEGORY_SPECS[s.category]
      const sDate = formatIsoDateParts(s.date)
      const gcalUrl = buildGoogleCalendarEventUrl(s, roadmap, baseUrl)
      const courseUrl =
        (s.courseUrl && isSafeHttpUrl(s.courseUrl) && s.courseUrl) ||
        (s.officialUrl && isSafeHttpUrl(s.officialUrl) && s.officialUrl) ||
        ''

      return `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #e8eaed;vertical-align:top;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="10" style="vertical-align:top;padding-top:5px;">
                  <span style="display:inline-block;width:10px;height:10px;border-radius:999px;background-color:${escapeHtml(spec.bgHex)};"></span>
                </td>
                <td style="padding-left:10px;vertical-align:top;">
                  <div style="font-size:13.5px;font-weight:600;color:#202124;line-height:1.35;">
                    ${escapeHtml(s.title)}
                  </div>
                  <div style="margin-top:2px;font-size:12px;color:#5f6368;line-height:1.4;">
                    ${escapeHtml(sDate.weekdayShort)}, ${escapeHtml(sDate.monthShort)} ${escapeHtml(sDate.dayNum)} &middot; ${escapeHtml(formatTime12h(s.startTime))} – ${escapeHtml(formatTime12h(s.endTime))} (${escapeHtml(formatDurationCompact(s.durationMinutes))}) &middot; <span style="color:${escapeHtml(spec.bgHex)};font-weight:600;">${escapeHtml(spec.shortLabel)}</span>
                  </div>
                  ${
                    courseUrl && s.courseTitle
                      ? `<div style="margin-top:3px;font-size:12px;line-height:1.4;">
                          <a href="${escapeHtml(courseUrl)}" style="color:#1a73e8;text-decoration:none;font-weight:500;">${escapeHtml(s.courseTitle)}</a>
                         </div>`
                      : ''
                  }
                </td>
                <td width="98" align="right" style="vertical-align:middle;padding-left:8px;">
                  <a href="${escapeHtml(gcalUrl)}" style="display:inline-block;padding:5px 10px;border-radius:999px;border:1px solid #dadce0;background:#ffffff;color:#1a73e8;font-size:11px;font-weight:600;text-decoration:none;white-space:nowrap;">+ Google Cal</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
    })
    .join('')

  const greetingName = opts.recipientName ? escapeHtml(opts.recipientName) : 'Learner'

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f3f4;font-family:Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif;color:#202124;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f3f4;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #dadce0;border-radius:12px;overflow:hidden;">
          <!-- Google Calendar-style Top Notification Header -->
          <tr>
            <td style="padding:14px 24px;border-bottom:1px solid #e8eaed;background-color:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:13px;font-weight:600;color:#5f6368;">
                    <span style="display:inline-block;width:9px;height:9px;border-radius:999px;background-color:#FF6B00;margin-right:8px;vertical-align:middle;"></span>
                    AIHubTools Learning Calendar &middot; Reminder
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:#e8f0fe;color:#1967d2;font-size:11px;font-weight:600;">
                      ${ics.eventCount} sessions scheduled
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Date Tile + Event Summary (Exact Google Calendar Invite Layout) -->
          <tr>
            <td style="padding:24px 24px 18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="76" valign="top" style="padding-right:18px;">
                    <table role="presentation" width="72" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #dadce0;border-radius:10px;overflow:hidden;text-align:center;">
                      <tr>
                        <td style="background-color:#1a73e8;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.08em;padding:5px 0;">
                          ${escapeHtml(dateInfo.monthShort)}
                        </td>
                      </tr>
                      <tr>
                        <td style="background-color:#ffffff;padding:6px 0 2px 0;font-size:26px;font-weight:700;color:#202124;line-height:1;">
                          ${escapeHtml(dateInfo.dayNum)}
                        </td>
                      </tr>
                      <tr>
                        <td style="background-color:#ffffff;padding:0 0 6px 0;font-size:10.5px;font-weight:600;color:#5f6368;letter-spacing:0.06em;">
                          ${escapeHtml(dateInfo.weekdayShort)}
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td valign="top">
                    <div style="font-size:20px;font-weight:700;color:#202124;line-height:1.25;">
                      ${escapeHtml(roadmap.title)}
                    </div>
                    <div style="margin-top:4px;font-size:13.5px;color:#5f6368;line-height:1.45;">
                      ${escapeHtml(roadmap.careerObjective)}
                    </div>
                    <div style="margin-top:14px;">
                      <a href="${escapeHtml(addFirstToGoogleUrl)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background-color:#1a73e8;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;margin-right:8px;margin-bottom:6px;">
                        Add to Google Calendar
                      </a>
                      <a href="${escapeHtml(openAppUrl)}" style="display:inline-block;padding:9px 18px;border-radius:999px;border:1px solid #dadce0;background-color:#ffffff;color:#3c4043;font-size:13px;font-weight:600;text-decoration:none;margin-bottom:6px;">
                        Open Interactive Schedule
                      </a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Structured Google Calendar Metadata Table (When / Pace / Reminders / Calendar / Organizer) -->
          <tr>
            <td style="padding:0 24px 20px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8f9fa;border:1px solid #e8eaed;border-radius:10px;padding:14px 16px;">
                <tr>
                  <td width="108" style="padding:4px 8px 4px 0;font-size:12.5px;font-weight:600;color:#5f6368;vertical-align:top;">When</td>
                  <td style="padding:4px 0;font-size:12.5px;color:#202124;">
                    ${escapeHtml(dateInfo.fullDate)} &middot; ${escapeHtml(firstTimeRange)} (${escapeHtml(roadmap.timezone)})
                  </td>
                </tr>
                <tr>
                  <td width="108" style="padding:4px 8px 4px 0;font-size:12.5px;font-weight:600;color:#5f6368;vertical-align:top;">Program</td>
                  <td style="padding:4px 0;font-size:12.5px;color:#202124;">
                    ${roadmap.weeks.length} weeks &middot; ${stats.weeklyHoursAvg}h/week &middot; ${stats.studySessions} study sessions (${stats.totalPlannedHours}h total)
                  </td>
                </tr>
                <tr>
                  <td width="108" style="padding:4px 8px 4px 0;font-size:12.5px;font-weight:600;color:#5f6368;vertical-align:top;">Notification</td>
                  <td style="padding:4px 0;font-size:12.5px;color:#202124;">
                    ${reminderMinutes} minutes before each session (included in attached <code>.ics</code> invite)
                  </td>
                </tr>
                <tr>
                  <td width="108" style="padding:4px 8px 4px 0;font-size:12.5px;font-weight:600;color:#5f6368;vertical-align:top;">Calendar</td>
                  <td style="padding:4px 0;font-size:12.5px;color:#202124;">${escapeHtml(opts.recipientEmail)}</td>
                </tr>
                <tr>
                  <td width="108" style="padding:4px 8px 4px 0;font-size:12.5px;font-weight:600;color:#5f6368;vertical-align:top;">Organizer</td>
                  <td style="padding:4px 0;font-size:12.5px;color:#202124;">AIHubTools Career Advisor</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Upcoming Sessions Agenda -->
          ${
            weekOneSessions.length > 0
              ? `<tr>
            <td style="padding:4px 24px 20px 24px;">
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#5f6368;margin-bottom:6px;">
                Upcoming Study Sessions (Hi ${greetingName})
              </div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${agendaRowsHtml}
              </table>
            </td>
          </tr>`
              : ''
          }

          <!-- ICS Attachment Callout + Footer -->
          <tr>
            <td style="padding:16px 24px;background-color:#f8f9fa;border-top:1px solid #e8eaed;font-size:12px;color:#5f6368;line-height:1.5;">
              <strong style="color:#202124;">Tip:</strong> Open the attached <strong>${escapeHtml(ics.filename)}</strong> file to import all ${ics.eventCount} study sessions with automatic ${reminderMinutes}-minute reminders straight into Google Calendar, Apple Calendar, or Outlook.
              <div style="margin-top:10px;font-size:11px;color:#80868b;">
                Sent by AIHubTools Career Advisor &middot; <a href="${escapeHtml(openAppUrl)}" style="color:#FF6B00;text-decoration:none;font-weight:600;">aihubtools.ma/chat</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

  const textLines = [
    `AIHubTools Learning Calendar — Reminder`,
    `=======================================`,
    `${roadmap.title} (${roadmap.careerObjective})`,
    ``,
    `When: ${dateInfo.fullDate} · ${firstTimeRange} (${roadmap.timezone})`,
    `Program: ${roadmap.weeks.length} weeks · ${stats.weeklyHoursAvg}h/week · ${stats.studySessions} sessions`,
    `Reminder: ${reminderMinutes} minutes before each session (attached ${ics.filename})`,
    `Calendar: ${opts.recipientEmail}`,
    ``,
    `Add first session to Google Calendar: ${addFirstToGoogleUrl}`,
    `Open Interactive Calendar: ${openAppUrl}`,
    ``,
    `Upcoming Sessions:`,
    ...weekOneSessions.map((s) => {
      const sDate = formatIsoDateParts(s.date)
      return `- ${sDate.weekdayShort} ${sDate.monthShort} ${sDate.dayNum} ${formatTime12h(s.startTime)}-${formatTime12h(s.endTime)}: ${s.title}${s.courseUrl ? ` (${s.courseUrl})` : ''}`
    }),
  ]

  return {
    subject,
    html,
    text: textLines.join('\n'),
    icsContent: ics.content,
    icsFilename: ics.filename,
    eventCount: ics.eventCount,
  }
}

const memSentIds = new Set<string>()

/**
 * Dispatches the Google Calendar–style reminder email + `.ics` calendar invite via Resend.
 * Fail-soft: never throws or blocks roadmap creation when RESEND_API_KEY or user email is absent.
 */
export async function sendRoadmapCalendarEmail(
  roadmap: RoadmapCalendar,
  opts: {
    username: string
    displayName?: string
    recipientEmail?: string | null
    reminderMinutes?: number
    forceResend?: boolean
  }
): Promise<RoadmapEmailDispatchResult> {
  const email = opts.recipientEmail?.trim().toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { sent: false, status: 'no_email' }
  }

  const idempotencyKey = `aihunt:roadmap:email:v1:${roadmap.id}:v${roadmap.version}`
  if (!opts.forceResend) {
    if (isRedisConfigured()) {
      const existing = await redisCommand<string>(['get', idempotencyKey])
      if (existing) {
        return { sent: true, status: 'idempotent_skip', recipientEmail: email }
      }
    } else if (memSentIds.has(idempotencyKey)) {
      return { sent: true, status: 'idempotent_skip', recipientEmail: email }
    }
  }

  const rendered = renderGoogleCalendarStyleEmail(roadmap, {
    recipientName: opts.displayName || opts.username,
    recipientEmail: email,
    reminderMinutes: opts.reminderMinutes ?? 15,
  })

  const resendKey = process.env.RESEND_API_KEY?.trim()
  const fromAddress =
    process.env.ROADMAP_EMAIL_FROM?.trim() ||
    process.env.MENTORING_EMAIL_FROM?.trim() ||
    'AIHubTools Calendar <calendar@aihubtools.ma>'

  if (!resendKey) {
    return {
      sent: false,
      status: 'queued_no_provider',
      recipientEmail: email,
      eventCount: rendered.eventCount,
    }
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [email],
        reply_to: 'support@aihubtools.ma',
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        attachments: [
          {
            filename: rendered.icsFilename,
            content: Buffer.from(rendered.icsContent, 'utf8').toString('base64'),
            content_type: 'text/calendar; charset=utf-8; method=PUBLISH',
          },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    })

    if (!res.ok) {
      return {
        sent: false,
        status: 'failed',
        recipientEmail: email,
        provider: 'resend',
        eventCount: rendered.eventCount,
        error: `Resend HTTP ${res.status}`,
      }
    }

    if (isRedisConfigured()) {
      await redisCommand(['set', idempotencyKey, '1', 'EX', String(60 * 60 * 24 * 30)]).catch(() => null)
    } else {
      memSentIds.add(idempotencyKey)
    }

    return {
      sent: true,
      status: 'sent',
      recipientEmail: email,
      provider: 'resend',
      eventCount: rendered.eventCount,
    }
  } catch (err) {
    return {
      sent: false,
      status: 'failed',
      recipientEmail: email,
      provider: 'resend',
      eventCount: rendered.eventCount,
      error: err instanceof Error ? err.message : 'Network error',
    }
  }
}
