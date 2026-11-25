import {
  ACTIVITY_CATEGORIES,
  CATEGORY_SPECS,
  DAYS_OF_WEEK,
  DAY_SHORT_LABELS,
  addDaysIso,
  formatDurationCompact,
  formatTime12h,
  parseTimeToMinutes,
  computeRoadmapStats,
  type ActivityCategory,
  type LearningSession,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'
import { isSafeHttpUrl } from '@/lib/roadmap/schema'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0
  return [r, g, b]
}

/**
 * Strips non-Latin1 glyphs unsupported by jsPDF's built-in Helvetica font
 * while preserving accented Latin characters (French, Spanish, etc.).
 */
function pdfSafeText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, ' | ')
    .replace(/[^\x20-\xFF]/g, '')
    .trim()
}

function formatHourAxis(hour24: number): string {
  if (hour24 === 0 || hour24 === 24) return '12 AM'
  if (hour24 === 12) return '12 PM'
  return hour24 < 12 ? `${hour24} AM` : `${hour24 - 12} PM`
}

function slugFilename(title: string, suffix: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'career-roadmap'
  return `aihubtools-${base}-${suffix}.pdf`
}

export interface PdfExportResult {
  bytes: Uint8Array
  filename: string
  pageCount: number
  linkCount: number
}

// Color constants harmonized with AIHubTools Brand Navy & Orange palette
const BG_CANVAS: [number, number, number] = [11, 18, 33] // #0B1221
const BG_EMPTY_CELL: [number, number, number] = [18, 28, 48] // #121C30
const BG_PANEL: [number, number, number] = [21, 32, 54] // #152036
const BORDER_SUBTLE: [number, number, number] = [44, 58, 86] // #2C3A56
const TEXT_WHITE: [number, number, number] = [248, 250, 252]
const TEXT_MUTED: [number, number, number] = [148, 163, 184]
const BRAND_ORANGE: [number, number, number] = [255, 107, 0]
const ACCENT_LAVENDER: [number, number, number] = [255, 154, 77] // Warm orange highlight

function paintDarkBackground(pdf: any, pageW: number, pageH: number) {
  pdf.setFillColor(...BG_CANVAS)
  pdf.rect(0, 0, pageW, pageH, 'F')
}

function drawWeekCalendarPage(
  pdf: any,
  roadmap: RoadmapCalendar,
  weekIndex: number
): number {
  const pageW = 297
  const pageH = 210
  paintDarkBackground(pdf, pageW, pageH)

  const weekMeta = roadmap.weeks[weekIndex] ?? {
    weekIndex,
    startDate: addDaysIso(roadmap.startDate, weekIndex * 7),
    endDate: addDaysIso(roadmap.startDate, weekIndex * 7 + 6),
    phaseId: roadmap.phases[0]?.id ?? 'phase-1',
    theme: roadmap.phases[0]?.title ?? 'Learning Schedule',
    plannedMinutes: 0,
  }
  const weekSessions = roadmap.sessions.filter((s) => s.weekIndex === weekIndex)

  // Determine compact adaptive hour window so cards are generous and legible without clipping
  let minHour = 8
  let maxHour = 20
  if (weekSessions.length > 0) {
    const starts = weekSessions.map((s) => Math.floor((parseTimeToMinutes(s.startTime) ?? 540) / 60))
    const ends = weekSessions.map((s) => Math.ceil((parseTimeToMinutes(s.endTime) ?? 600) / 60))
    minHour = Math.max(6, Math.min(...starts) - 1)
    maxHour = Math.min(23, Math.max(...ends) + 1)
    if (maxHour - minHour < 8) {
      maxHour = Math.min(23, minHour + 8)
    }
  }
  const hourSpan = Math.max(6, maxHour - minHour)

  // ---- Header Band ----
  const marginX = 10
  const headerTop = 9

  // AIHubTools brand pill
  pdf.setFillColor(...BRAND_ORANGE)
  pdf.roundedRect(marginX, headerTop - 3.5, 24, 5.2, 1.5, 1.5, 'F')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(7)
  pdf.setTextColor(12, 14, 22)
  pdf.text('AIHubTools', marginX + 12, headerTop, { align: 'center' })

  // Roadmap Title + Week Meta
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(11)
  pdf.setTextColor(...TEXT_WHITE)
  const titleStr = pdfSafeText(roadmap.title).slice(0, 72)
  pdf.text(titleStr, marginX + 27, headerTop)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(7.5)
  pdf.setTextColor(...TEXT_MUTED)
  const rightMeta = pdfSafeText(
    `Week ${weekIndex + 1} of ${roadmap.weeks.length}  |  ${weekMeta.startDate} to ${weekMeta.endDate}  |  ${roadmap.timezone}`
  )
  pdf.text(rightMeta, pageW - marginX, headerTop, { align: 'right' })

  // Phase subtitle
  pdf.setFontSize(7.5)
  pdf.setTextColor(...ACCENT_LAVENDER)
  pdf.text(
    pdfSafeText(`Phase: ${weekMeta.theme}  |  ${Math.round(weekMeta.plannedMinutes / 60 * 10) / 10}h planned`),
    marginX + 27,
    headerTop + 4.3
  )

  // ---- 7-Column Weekly Grid Geometry ----
  const axisW = 14
  const gridLeft = marginX + axisW
  const gridRight = pageW - marginX
  const colGap = 1.6
  const colW = (gridRight - gridLeft - colGap * 6) / 7
  const dayHeaderY = 21
  const gridTop = 29
  const legendY = pageH - 9
  const gridBottom = legendY - 5
  const gridH = gridBottom - gridTop
  const hourH = gridH / hourSpan

  // Day Headers (MON..SUN + lowercase dynamic theme underneath, exact reference style)
  DAYS_OF_WEEK.forEach((day, colIdx) => {
    const cx = gridLeft + colIdx * (colW + colGap)
    const dayDate = addDaysIso(weekMeta.startDate, colIdx)
    const dateShort = dayDate.slice(5) // MM-DD

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text(`${DAY_SHORT_LABELS[day]}`, cx + 1, dayHeaderY)

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(6.5)
    pdf.setTextColor(...TEXT_MUTED)
    pdf.text(dateShort, cx + colW - 1, dayHeaderY, { align: 'right' })

    const theme = pdfSafeText(roadmap.dayThemes[day] || '').slice(0, 22)
    pdf.setFontSize(6.5)
    pdf.setTextColor(...TEXT_MUTED)
    pdf.text(theme, cx + 1, dayHeaderY + 3.8)
  })

  // Hourly axis labels + subtle dark empty rounded hour tiles
  for (let h = 0; h <= hourSpan; h++) {
    const y = gridTop + h * hourH
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(6.5)
    pdf.setTextColor(...TEXT_MUTED)
    pdf.text(formatHourAxis(minHour + h), gridLeft - 2.2, y + 1.8, { align: 'right' })

    if (h < hourSpan) {
      pdf.setFillColor(...BG_EMPTY_CELL)
      for (let colIdx = 0; colIdx < 7; colIdx++) {
        const cx = gridLeft + colIdx * (colW + colGap)
        pdf.roundedRect(cx, y + 0.5, colW, Math.max(2, hourH - 1), 1.6, 1.6, 'F')
      }
    }
  }

  // ---- Event Cards (Proportional height, purple/lavender palette, clickable URLs) ----
  let linkCount = 0
  const usedCategories = new Set<ActivityCategory>()

  for (const session of weekSessions) {
    usedCategories.add(session.category)
    const colIdx = DAYS_OF_WEEK.indexOf(session.dayOfWeek)
    if (colIdx < 0) continue

    const sMin = parseTimeToMinutes(session.startTime) ?? minHour * 60
    const eMin = parseTimeToMinutes(session.endTime) ?? sMin + session.durationMinutes
    const clampedStart = Math.max(minHour * 60, sMin)
    const clampedEnd = Math.min(maxHour * 60, Math.max(clampedStart + 25, eMin))

    const x = gridLeft + colIdx * (colW + colGap)
    const y = gridTop + ((clampedStart - minHour * 60) / 60) * hourH + 0.5
    const h = Math.max(7.5, ((clampedEnd - clampedStart) / 60) * hourH - 1.0)

    const spec = CATEGORY_SPECS[session.category]
    const [br, bg, bb] = hexToRgb(spec.bgHex)
    const [tr, tg, tb] = hexToRgb(spec.textHex)
    const [mr, mg, mb] = hexToRgb(spec.mutedHex)

    pdf.setFillColor(br, bg, bb)
    pdf.roundedRect(x, y, colW, h, 2.0, 2.0, 'F')

    // Subtle completed indicator corner dot
    if (session.status === 'completed') {
      pdf.setFillColor(52, 211, 153) // emerald
      pdf.circle(x + colW - 2.4, y + 2.4, 1.1, 'F')
    }

    // Text inside card (clipped cleanly to card height)
    const padX = 2.0
    const maxTextW = colW - padX * 2 - (session.status === 'completed' ? 2.5 : 0)
    let ty = y + 3.5

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7)
    pdf.setTextColor(tr, tg, tb)
    const titleLines: string[] = pdf.splitTextToSize(pdfSafeText(session.title), maxTextW)
    const maxTitleLines = h >= 16 ? 2 : 1
    for (const line of titleLines.slice(0, maxTitleLines)) {
      if (ty > y + h - 1.2) break
      pdf.text(line, x + padX, ty)
      ty += 2.9
    }

    // Time & Duration line
    if (ty + 2.2 <= y + h - 1.0) {
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(6)
      pdf.setTextColor(mr, mg, mb)
      const timeStr = `${formatTime12h(session.startTime)}, ${formatDurationCompact(session.durationMinutes)}`
      pdf.text(pdfSafeText(timeStr), x + padX, ty)
      ty += 2.6
    }

    // Course / subtitle line when card is tall enough
    if (ty + 2.2 <= y + h - 1.2) {
      const sub = pdfSafeText(session.courseProvider || session.subtitle || spec.shortLabel)
      const subLines: string[] = pdf.splitTextToSize(sub, maxTextW)
      if (subLines[0]) {
        pdf.setFontSize(5.7)
        pdf.setTextColor(mr, mg, mb)
        pdf.text(subLines[0], x + padX, ty)
      }
    }

    // Clickable hyperlink covering the entire session card!
    const targetUrl =
      (session.courseUrl && isSafeHttpUrl(session.courseUrl) && session.courseUrl) ||
      (session.officialUrl && isSafeHttpUrl(session.officialUrl) && session.officialUrl) ||
      session.resources.find((r) => isSafeHttpUrl(r.url))?.url
    if (targetUrl) {
      try {
        pdf.link(x, y, colW, h, { url: targetUrl })
        linkCount++
      } catch {
        // ignore invalid link annotation
      }
    }
  }

  // ---- Bottom Minimal Legend (matching reference screenshot) ----
  const legendCats =
    usedCategories.size > 0
      ? ACTIVITY_CATEGORIES.filter((c) => usedCategories.has(c))
      : ACTIVITY_CATEGORIES.slice(0, 6)

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(6.5)
  pdf.setTextColor(...TEXT_MUTED)
  pdf.text(
    pdfSafeText(`${roadmap.careerObjective}  |  Click any session card to open its course`),
    marginX,
    legendY + 2
  )

  let lx = pageW / 2 - 40
  for (const cat of legendCats) {
    const spec = CATEGORY_SPECS[cat]
    const [r, g, b] = hexToRgb(spec.bgHex)
    pdf.setFillColor(r, g, b)
    pdf.roundedRect(lx, legendY - 0.8, 2.6, 2.6, 0.5, 0.5, 'F')
    pdf.setTextColor(...TEXT_MUTED)
    pdf.text(spec.shortLabel, lx + 3.6, legendY + 1.5)
    lx += 3.6 + pdf.getTextWidth(spec.shortLabel) + 4.5
    if (lx > pageW - 36) break
  }

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(6.8)
  pdf.setTextColor(...ACCENT_LAVENDER)
  pdf.text('aihubtools.ma', pageW - marginX, legendY + 2, { align: 'right' })

  return linkCount
}

function drawCoverOverviewPage(pdf: any, roadmap: RoadmapCalendar): number {
  const pageW = 297
  const pageH = 210
  paintDarkBackground(pdf, pageW, pageH)

  const stats = computeRoadmapStats(roadmap)
  const marginX = 16
  let y = 20

  // Brand badge
  pdf.setFillColor(...BRAND_ORANGE)
  pdf.roundedRect(marginX, y - 4.5, 32, 6.5, 2, 2, 'F')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8.5)
  pdf.setTextColor(12, 14, 22)
  pdf.text('AIHubTools', marginX + 16, y, { align: 'center' })

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.setTextColor(...TEXT_MUTED)
  pdf.text('Interactive Career Roadmap Calendar · Complete Edition', marginX + 36, y)

  y += 14
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(22)
  pdf.setTextColor(...TEXT_WHITE)
  const titleLines: string[] = pdf.splitTextToSize(pdfSafeText(roadmap.title), pageW - marginX * 2)
  for (const line of titleLines.slice(0, 2)) {
    pdf.text(line, marginX, y)
    y += 9
  }

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.setTextColor(...ACCENT_LAVENDER)
  pdf.text(
    pdfSafeText(
      `Target Career: ${roadmap.careerObjective}  |  ${roadmap.startDate} to ${roadmap.endDate}  |  Timezone: ${roadmap.timezone}`
    ),
    marginX,
    y + 1
  )

  // KPI Strip (4 dark rounded cards)
  y += 10
  const kpis = [
    { label: 'TOTAL DURATION', value: `${roadmap.weeks.length} Weeks` },
    { label: 'WEEKLY PACE', value: `${stats.weeklyHoursAvg}h / week` },
    { label: 'STUDY SESSIONS', value: `${stats.studySessions} sessions (${stats.totalPlannedHours}h)` },
    { label: 'PROGRESS', value: `${stats.completionPct}% (${stats.completedSessions}/${stats.studySessions})` },
  ]
  const cardGap = 4
  const cardW = (pageW - marginX * 2 - cardGap * 3) / 4
  kpis.forEach((k, idx) => {
    const cx = marginX + idx * (cardW + cardGap)
    pdf.setFillColor(...BG_PANEL)
    pdf.setDrawColor(...BORDER_SUBTLE)
    pdf.roundedRect(cx, y, cardW, 18, 2.5, 2.5, 'FD')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(6.5)
    pdf.setTextColor(...TEXT_MUTED)
    pdf.text(k.label, cx + 4, y + 6)
    pdf.setFontSize(11)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text(pdfSafeText(k.value), cx + 4, y + 13.5)
  })

  // Phases & Milestones Grid (2 columns)
  y += 26
  const halfW = (pageW - marginX * 2 - 6) / 2

  // Left: Phases
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10)
  pdf.setTextColor(...TEXT_WHITE)
  pdf.text('Learning Phases', marginX, y)

  let py = y + 6
  for (const phase of roadmap.phases.slice(0, 5)) {
    pdf.setFillColor(...BG_PANEL)
    pdf.roundedRect(marginX, py, halfW, 21, 2.5, 2.5, 'F')
    pdf.setFillColor(...BRAND_ORANGE)
    pdf.roundedRect(marginX, py, 2.2, 21, 1, 1, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text(pdfSafeText(`Phase ${phase.order}: ${phase.title}`), marginX + 5.5, py + 6)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(...ACCENT_LAVENDER)
    pdf.text(`Weeks ${phase.startWeek + 1}-${phase.endWeek + 1}`, marginX + halfW - 4, py + 6, { align: 'right' })
    pdf.setTextColor(...TEXT_MUTED)
    const sumLines: string[] = pdf.splitTextToSize(pdfSafeText(phase.summary), halfW - 10)
    pdf.text(sumLines.slice(0, 2), marginX + 5.5, py + 11.5)
    py += 24
  }

  // Right: Milestones
  const rightX = marginX + halfW + 6
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10)
  pdf.setTextColor(...TEXT_WHITE)
  pdf.text('Key Milestones & Deliverables', rightX, y)

  let my = y + 6
  for (const ms of roadmap.milestones.slice(0, 5)) {
    pdf.setFillColor(...BG_PANEL)
    pdf.roundedRect(rightX, my, halfW, 21, 2.5, 2.5, 'F')
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text(pdfSafeText(ms.title), rightX + 4.5, my + 6)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(...BRAND_ORANGE)
    pdf.text(`Week ${ms.weekIndex + 1}`, rightX + halfW - 4, my + 6, { align: 'right' })
    pdf.setTextColor(...TEXT_MUTED)
    const delLines: string[] = pdf.splitTextToSize(
      pdfSafeText(`Deliverable: ${ms.deliverable || ms.description}`),
      halfW - 9
    )
    pdf.text(delLines.slice(0, 2), rightX + 4.5, my + 11.5)
    my += 24
  }

  // Footer
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(7)
  pdf.setTextColor(...TEXT_MUTED)
  pdf.text('Generated by AIHubTools Career Advisor · https://www.aihubtools.ma/chat', marginX, pageH - 8)
  try {
    pdf.link(marginX, pageH - 12, 95, 6, { url: 'https://www.aihubtools.ma/chat' })
    return 1
  } catch {
    return 0
  }
}

function drawResourcesDirectoryPages(pdf: any, roadmap: RoadmapCalendar): number {
  const pageW = 297
  const pageH = 210
  const marginX = 16

  // Deduplicate all verified course & resource URLs
  const resourceMap = new Map<string, { title: string; provider: string; url: string; sessionsCount: number }>()
  for (const s of roadmap.sessions) {
    if (s.courseUrl && isSafeHttpUrl(s.courseUrl)) {
      const prev = resourceMap.get(s.courseUrl)
      resourceMap.set(s.courseUrl, {
        title: s.courseTitle || s.title,
        provider: s.courseProvider || 'AIHubTools Courses',
        url: s.courseUrl,
        sessionsCount: (prev?.sessionsCount ?? 0) + 1,
      })
    }
    for (const r of s.resources) {
      if (!isSafeHttpUrl(r.url)) continue
      const prev = resourceMap.get(r.url)
      if (!prev) {
        resourceMap.set(r.url, {
          title: r.title,
          provider: r.provider,
          url: r.url,
          sessionsCount: 1,
        })
      }
    }
  }

  const rows = Array.from(resourceMap.values())
  if (rows.length === 0) return 0

  let linkCount = 0
  let y = 0

  const startNewPage = (pageSubtitle: string) => {
    pdf.addPage('a4', 'landscape')
    paintDarkBackground(pdf, pageW, pageH)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(13)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text('Verified Course & Learning Resource Directory', marginX, 18)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(...ACCENT_LAVENDER)
    pdf.text(pdfSafeText(pageSubtitle), marginX, 23.5)
    y = 31
  }

  startNewPage(`${roadmap.title}  |  All links below are clickable in your PDF reader`)

  for (const row of rows) {
    if (y > pageH - 22) {
      startNewPage(`${roadmap.title}  |  Continued`)
    }
    pdf.setFillColor(...BG_PANEL)
    pdf.roundedRect(marginX, y, pageW - marginX * 2, 11.5, 2, 2, 'F')

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(...TEXT_WHITE)
    pdf.text(pdfSafeText(row.title).slice(0, 74), marginX + 4, y + 5)

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.setTextColor(...ACCENT_LAVENDER)
    pdf.text(pdfSafeText(row.url).slice(0, 96), marginX + 4, y + 9.2)

    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(7.5)
    pdf.setTextColor(...BRAND_ORANGE)
    pdf.text(`${pdfSafeText(row.provider)}  |  Open ->`, pageW - marginX - 4, y + 6.5, { align: 'right' })

    try {
      pdf.link(marginX, y, pageW - marginX * 2, 11.5, { url: row.url })
      linkCount++
    } catch {
      // ignore
    }

    y += 14
  }

  return linkCount
}

/**
 * Generates a single landscape A4 Weekly Calendar PDF matching the dark
 * purple/lavender reference design with selectable text & clickable course links.
 */
export async function generateWeeklyCalendarPdf(
  roadmap: RoadmapCalendar,
  weekIndex: number
): Promise<PdfExportResult> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: false })
  const safeWeek = Math.max(0, Math.min(roadmap.weeks.length - 1, weekIndex))
  const linkCount = drawWeekCalendarPage(pdf, roadmap, safeWeek)
  const buf = pdf.output('arraybuffer')
  return {
    bytes: new Uint8Array(buf),
    filename: slugFilename(roadmap.title, `week-${safeWeek + 1}`),
    pageCount: pdf.getNumberOfPages(),
    linkCount,
  }
}

/**
 * Generates the Complete Roadmap PDF:
 * Cover & Milestones + All Weekly Calendar Spreads + Clickable Resource Directory.
 */
export async function generateCompleteRoadmapPdf(
  roadmap: RoadmapCalendar
): Promise<PdfExportResult> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: false })
  let linkCount = drawCoverOverviewPage(pdf, roadmap)

  const maxExportWeeks = Math.min(roadmap.weeks.length, 26)
  for (let w = 0; w < maxExportWeeks; w++) {
    pdf.addPage('a4', 'landscape')
    linkCount += drawWeekCalendarPage(pdf, roadmap, w)
  }

  linkCount += drawResourcesDirectoryPages(pdf, roadmap)

  const buf = pdf.output('arraybuffer')
  return {
    bytes: new Uint8Array(buf),
    filename: slugFilename(roadmap.title, 'complete-roadmap'),
    pageCount: pdf.getNumberOfPages(),
    linkCount,
  }
}

export function downloadPdfResult(result: PdfExportResult): void {
  const copy = new Uint8Array(result.bytes.byteLength)
  copy.set(result.bytes)
  const blob = new Blob([copy], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = result.filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
