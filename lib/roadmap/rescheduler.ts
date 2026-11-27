import {
  DAYS_OF_WEEK,
  addDaysIso,
  dateToDayOfWeek,
  formatMinutesToTime,
  parseTimeToMinutes,
  type DayOfWeek,
  type LearningSession,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'
import {
  courseToResourceLinks,
  findFreeCourseAlternative,
  getGroundedCourseById,
} from '@/lib/roadmap/course-grounding'
import {
  detectScheduleConflicts,
  scheduleRoadmapBlueprint,
  type BlueprintTask,
  type CurriculumBlueprint,
} from '@/lib/roadmap/scheduler'

export interface RescheduleDiffSummary {
  movedSessions: number
  addedSessions: number
  updatedSessions: number
  replacedCourses: number
  removedDays: DayOfWeek[]
  newHoursPerDay?: number
  newTargetWeeks?: number
}

export interface ReschedulePreview {
  matched: boolean
  intent:
    | 'move_today_to_tomorrow'
    | 'set_hours_per_day'
    | 'remove_weekday'
    | 'set_duration'
    | 'add_projects'
    | 'replace_free_course'
    | 'missed_sessions'
    | 'manual_session_move'
    | 'unrecognized'
  summary: string
  diff: RescheduleDiffSummary
  updatedRoadmap: RoadmapCalendar
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  half: 0.5,
}

function parseSpokenNumber(raw: string): number | null {
  const clean = raw.trim().toLowerCase()
  if (clean in WORD_NUMBERS) return WORD_NUMBERS[clean]!
  const n = Number.parseFloat(clean)
  return Number.isFinite(n) ? n : null
}

function roadmapToBlueprint(roadmap: RoadmapCalendar): CurriculumBlueprint {
  const tasks: BlueprintTask[] = roadmap.sessions
    .filter((s) => s.category !== 'rest')
    .map((s) => ({
      id: s.id,
      phaseId: s.phaseId,
      title: s.title,
      subtitle: s.subtitle,
      category: s.category,
      priority: s.priority,
      durationMinutes: s.durationMinutes,
      dependencies: s.dependencies,
      objectives: s.objectives,
      topics: s.topics,
      courseId: s.courseId,
      prerequisites: s.prerequisites,
      exercises: s.exercises,
      outcomes: s.outcomes,
      status: s.status,
      notes: s.notes,
      completedAt: s.completedAt,
    }))

  return {
    id: roadmap.id,
    version: roadmap.version + 1,
    title: roadmap.title,
    careerObjective: roadmap.careerObjective,
    currentLevel: roadmap.currentLevel,
    existingSkills: roadmap.existingSkills,
    startDate: roadmap.startDate,
    dayThemes: roadmap.dayThemes,
    phases: roadmap.phases.map((p) => ({
      id: p.id,
      title: p.title,
      summary: p.summary,
      focusSkills: p.focusSkills,
    })),
    milestones: roadmap.milestones.map((m) => ({
      id: m.id,
      phaseId: m.phaseId,
      title: m.title,
      description: m.description,
      deliverable: m.deliverable,
    })),
    tasks,
  }
}

function countMoved(before: LearningSession[], after: LearningSession[]): number {
  const beforeMap = new Map(before.map((s) => [s.id, `${s.date}|${s.startTime}`]))
  let moved = 0
  for (const s of after) {
    const prev = beforeMap.get(s.id)
    if (prev && prev !== `${s.date}|${s.startTime}`) moved++
  }
  return moved
}

function preserveCompletedAndMeta(original: RoadmapCalendar, rebuilt: RoadmapCalendar): RoadmapCalendar {
  const noteMap = new Map(original.sessions.map((s) => [s.id, s.notes]))
  const statusMap = new Map(
    original.sessions
      .filter((s) => s.status === 'completed' || s.status === 'skipped')
      .map((s) => [s.id, { status: s.status, completedAt: s.completedAt }])
  )
  const sessions = rebuilt.sessions.map((s) => {
    const prevStatus = statusMap.get(s.id)
    return {
      ...s,
      notes: s.notes || noteMap.get(s.id) || '',
      status: prevStatus ? prevStatus.status : s.status,
      completedAt: prevStatus ? prevStatus.completedAt : s.completedAt,
    }
  })
  return {
    ...rebuilt,
    id: original.id,
    version: original.version + 1,
    createdAt: original.createdAt,
    updatedAt: new Date().toISOString(),
    sessions,
  }
}

/**
 * Manual single-session reschedule with automatic conflict avoidance.
 */
export function rescheduleSingleSession(
  roadmap: RoadmapCalendar,
  sessionId: string,
  target: { date: string; startTime: string; durationMinutes?: number }
): ReschedulePreview {
  const existing = roadmap.sessions.find((s) => s.id === sessionId)
  if (!existing) {
    return {
      matched: false,
      intent: 'unrecognized',
      summary: 'Session not found.',
      diff: { movedSessions: 0, addedSessions: 0, updatedSessions: 0, replacedCourses: 0, removedDays: [] },
      updatedRoadmap: roadmap,
    }
  }

  const duration = Math.max(20, Math.min(360, target.durationMinutes ?? existing.durationMinutes))
  const requestedStart = parseTimeToMinutes(target.startTime) ?? parseTimeToMinutes(existing.startTime) ?? 540
  const defaultDayStart = Math.max(6, Math.min(20, roadmap.availability.preferredStartHour || 9)) * 60

  // Prevent overlap by shifting past occupied slots; if target day overflows 23:45, spill to next free day
  let resolvedDate = target.date
  let startMin = requestedStart
  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const candidateDate = dayOffset === 0 ? target.date : addDaysIso(target.date, dayOffset)
    const sameDayOthers = roadmap.sessions
      .filter((s) => s.id !== sessionId && s.date === candidateDate)
      .map((s) => [parseTimeToMinutes(s.startTime) ?? 0, parseTimeToMinutes(s.endTime) ?? 0] as const)
      .sort((a, b) => a[0] - b[0])

    let candidateStart = dayOffset === 0 ? requestedStart : defaultDayStart
    for (const [oStart, oEnd] of sameDayOthers) {
      if (candidateStart < oEnd && oStart < candidateStart + duration) {
        candidateStart = oEnd + 15
      }
    }
    if (candidateStart + duration <= 23 * 60 + 45) {
      resolvedDate = candidateDate
      startMin = candidateStart
      break
    }
  }

  const endMin = Math.min(23 * 60 + 55, startMin + duration)
  const startMs = Date.parse(`${roadmap.startDate}T00:00:00Z`)
  const targetMs = Date.parse(`${resolvedDate}T00:00:00Z`)
  const weekIndex = Math.max(0, Math.floor((targetMs - startMs) / (7 * 86_400_000)))

  const updatedSessions = roadmap.sessions
    .map((s) =>
      s.id === sessionId
        ? {
            ...s,
            date: resolvedDate,
            dayOfWeek: dateToDayOfWeek(resolvedDate),
            weekIndex,
            startTime: formatMinutesToTime(startMin),
            endTime: formatMinutesToTime(endMin),
            durationMinutes: Math.max(20, endMin - startMin),
          }
        : s
    )
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
    )

  const updatedRoadmap: RoadmapCalendar = {
    ...roadmap,
    version: roadmap.version + 1,
    updatedAt: new Date().toISOString(),
    sessions: updatedSessions,
  }

  return {
    matched: true,
    intent: 'manual_session_move',
    summary: `Moved "${existing.title}" to ${resolvedDate} at ${formatMinutesToTime(startMin)}.`,
    diff: {
      movedSessions: 1,
      addedSessions: 0,
      updatedSessions: 1,
      replacedCourses: 0,
      removedDays: [],
    },
    updatedRoadmap,
  }
}

/**
 * Deterministic natural-language rescheduling engine (Section 12).
 * Handles all common scheduling adjustments locally with zero AI cost,
 * preserving completed sessions, personal notes, and prerequisite order.
 */
export function parseAndPreviewReschedule(
  roadmap: RoadmapCalendar,
  command: string,
  options?: { todayIso?: string; activeSessionId?: string }
): ReschedulePreview {
  const text = command.trim()
  const lower = text.toLowerCase()
  const todayIso = options?.todayIso ?? new Date().toISOString().slice(0, 10)
  const completedSessions = roadmap.sessions.filter((s) => s.status === 'completed')

  // 1. "Move today's lessons to tomorrow"
  if (/(move|shift|push).*(today|today'?s).*(tomorrow)/i.test(lower)) {
    const tomorrowIso = addDaysIso(todayIso, 1)
    let moved = 0
    // If no sessions are literally on todayIso, shift the earliest pending date's sessions forward 1 day
    const hasToday = roadmap.sessions.some((s) => s.date === todayIso && s.status !== 'completed' && s.category !== 'rest')
    const anchorDate = hasToday
      ? todayIso
      : roadmap.sessions.find((s) => s.status !== 'completed' && s.category !== 'rest')?.date ?? todayIso
    const targetDate = hasToday ? tomorrowIso : addDaysIso(anchorDate, 1)

    const occupiedByDate = new Map<string, Array<[number, number]>>()
    for (const s of roadmap.sessions) {
      if (s.date === anchorDate && s.status !== 'completed' && s.category !== 'rest') continue
      const list = occupiedByDate.get(s.date) ?? []
      list.push([parseTimeToMinutes(s.startTime) ?? 0, parseTimeToMinutes(s.endTime) ?? 0])
      occupiedByDate.set(s.date, list)
    }
    for (const list of occupiedByDate.values()) list.sort((a, b) => a[0] - b[0])

    const startMs = Date.parse(`${roadmap.startDate}T00:00:00Z`)
    const defaultStart = Math.max(6, Math.min(20, roadmap.availability.preferredStartHour || 9)) * 60

    const nextSessions = roadmap.sessions.map((s) => {
      if (s.date !== anchorDate || s.status === 'completed' || s.category === 'rest') return s
      moved++
      let destDate = targetDate
      let st = parseTimeToMinutes(s.startTime) ?? defaultStart
      for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
        const candidateDate = dayOffset === 0 ? targetDate : addDaysIso(targetDate, dayOffset)
        const occ = occupiedByDate.get(candidateDate) ?? []
        let candidateStart = dayOffset === 0 ? (parseTimeToMinutes(s.startTime) ?? defaultStart) : defaultStart
        for (const [os, oe] of occ) {
          if (candidateStart < oe && os < candidateStart + s.durationMinutes) {
            candidateStart = oe + 15
          }
        }
        if (candidateStart + s.durationMinutes <= 23 * 60 + 45) {
          destDate = candidateDate
          st = candidateStart
          break
        }
      }
      const en = Math.min(23 * 60 + 45, st + s.durationMinutes)
      const destOcc = occupiedByDate.get(destDate) ?? []
      destOcc.push([st, en])
      destOcc.sort((a, b) => a[0] - b[0])
      occupiedByDate.set(destDate, destOcc)
      const destMs = Date.parse(`${destDate}T00:00:00Z`)
      const destWeekIdx = Math.max(0, Math.floor((destMs - startMs) / (7 * 86_400_000)))
      return {
        ...s,
        date: destDate,
        dayOfWeek: dateToDayOfWeek(destDate),
        weekIndex: destWeekIdx,
        startTime: formatMinutesToTime(st),
        endTime: formatMinutesToTime(en),
      }
    })

    const updatedRoadmap: RoadmapCalendar = {
      ...roadmap,
      version: roadmap.version + 1,
      updatedAt: new Date().toISOString(),
      sessions: nextSessions.sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
      ),
    }

    return {
      matched: true,
      intent: 'move_today_to_tomorrow',
      summary:
        moved > 0
          ? `Shifted ${moved} session${moved === 1 ? '' : 's'} from ${anchorDate} to ${targetDate} with zero conflicts.`
          : `No incomplete sessions found on ${anchorDate} to move.`,
      diff: { movedSessions: moved, addedSessions: 0, updatedSessions: moved, replacedCourses: 0, removedDays: [] },
      updatedRoadmap,
    }
  }

  // 2. "I only have X hours per day"
  const hoursMatch = lower.match(/(?:only\s+have|limit\s+to|change\s+to|set\s+to|max)\s+(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|half)\s*(?:h|hr|hrs|hour|hours)\s*(?:per\s*day|a\s*day|daily)?/i)
  if (hoursMatch?.[1]) {
    const parsedHrs = parseSpokenNumber(hoursMatch[1])
    if (parsedHrs && parsedHrs >= 0.5 && parsedHrs <= 10) {
      const bp = roadmapToBlueprint(roadmap)
      const maxMin = Math.max(45, Math.round(parsedHrs * 60))
      bp.tasks = bp.tasks.map((t) =>
        t.status === 'completed' ? t : { ...t, durationMinutes: Math.min(t.durationMinutes, maxMin) }
      )
      const nextPrefs = { ...roadmap.availability, hoursPerDay: parsedHrs }
      const rebuilt = preserveCompletedAndMeta(
        roadmap,
        scheduleRoadmapBlueprint(bp, nextPrefs, { preservedCompleted: completedSessions })
      )
      return {
        matched: true,
        intent: 'set_hours_per_day',
        summary: `Rebalanced your schedule to ${parsedHrs}h/day while preserving ${completedSessions.length} completed session(s) and all prerequisites.`,
        diff: {
          movedSessions: countMoved(roadmap.sessions, rebuilt.sessions),
          addedSessions: 0,
          updatedSessions: rebuilt.sessions.length,
          replacedCourses: 0,
          removedDays: [],
          newHoursPerDay: parsedHrs,
        },
        updatedRoadmap: rebuilt,
      }
    }
  }

  // 3. "Remove learning sessions on Sunday / Saturday / ..."
  const removeDayMatch = lower.match(/(?:remove|clear|no\s+sessions?|no\s+study|free\s+up|off\s+on)\b.*\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)
  if (removeDayMatch?.[1]) {
    const targetDay = removeDayMatch[1].toLowerCase() as DayOfWeek
    const remainingDays = roadmap.availability.availableDays.filter((d) => d !== targetDay)
    if (remainingDays.length >= 1) {
      const bp = roadmapToBlueprint(roadmap)
      bp.dayThemes = { ...roadmap.dayThemes, [targetDay]: targetDay === 'sunday' ? 'rest & reflection' : 'off · recharge' }
      const nextPrefs = {
        ...roadmap.availability,
        availableDays: remainingDays,
        daysPerWeek: remainingDays.length,
      }
      const rebuilt = preserveCompletedAndMeta(
        roadmap,
        scheduleRoadmapBlueprint(bp, nextPrefs, { preservedCompleted: completedSessions })
      )
      return {
        matched: true,
        intent: 'remove_weekday',
        summary: `Removed study sessions from ${targetDay.charAt(0).toUpperCase() + targetDay.slice(1)} and redistributed them across ${remainingDays.length} active days.`,
        diff: {
          movedSessions: countMoved(roadmap.sessions, rebuilt.sessions),
          addedSessions: 0,
          updatedSessions: rebuilt.sessions.length,
          replacedCourses: 0,
          removedDays: [targetDay],
        },
        updatedRoadmap: rebuilt,
      }
    }
  }

  // 4. "I want to finish this roadmap in X months / weeks"
  const durationMatch = lower.match(/(?:finish|complete|compress|extend|fit).*?\bin\s+(\d+|one|two|three|four|five|six|eight|ten|twelve)\s*(month|months|week|weeks)\b/i)
  if (durationMatch?.[1] && durationMatch[2]) {
    const qty = parseSpokenNumber(durationMatch[1])
    if (qty && qty > 0) {
      const targetWeeks = Math.max(
        2,
        Math.min(52, durationMatch[2].startsWith('month') ? Math.round(qty * 4) : Math.round(qty))
      )
      const bp = roadmapToBlueprint(roadmap)
      const uncompletedStudyMin = bp.tasks
        .filter((t) => t.status !== 'completed')
        .reduce((acc, t) => acc + t.durationMinutes, 0)
      const activeDaysCount = Math.max(1, roadmap.availability.availableDays.length)
      const requiredHoursPerDay = Math.max(
        1,
        Math.min(6, Math.ceil((uncompletedStudyMin / (targetWeeks * activeDaysCount * 60)) * 2) / 2)
      )
      const nextPrefs = {
        ...roadmap.availability,
        targetWeeks,
        hoursPerDay: Math.max(roadmap.availability.hoursPerDay, requiredHoursPerDay),
      }
      const rebuilt = preserveCompletedAndMeta(
        roadmap,
        scheduleRoadmapBlueprint(bp, nextPrefs, { preservedCompleted: completedSessions })
      )
      return {
        matched: true,
        intent: 'set_duration',
        summary: `Rescaled your roadmap target to ${targetWeeks} weeks (~${nextPrefs.hoursPerDay}h/day across ${activeDaysCount} days/week).`,
        diff: {
          movedSessions: countMoved(roadmap.sessions, rebuilt.sessions),
          addedSessions: 0,
          updatedSessions: rebuilt.sessions.length,
          replacedCourses: 0,
          removedDays: [],
          newTargetWeeks: targetWeeks,
          newHoursPerDay: nextPrefs.hoursPerDay,
        },
        updatedRoadmap: rebuilt,
      }
    }
  }

  // 5. "Add more practical projects"
  if (/(add|more|include|increase).*(project|projects|hands-on|practical)/i.test(lower)) {
    const bp = roadmapToBlueprint(roadmap)
    const addedTasks: BlueprintTask[] = roadmap.phases.map((phase, idx) => ({
      id: `proj-extra-${Date.now().toString(36)}-${idx + 1}`,
      phaseId: phase.id,
      title: `Applied Build: ${phase.focusSkills[0] || phase.title} Mini-Project`,
      subtitle: `Hands-on portfolio deliverable · ${phase.title}`,
      category: 'project',
      priority: 'high',
      durationMinutes: Math.min(150, Math.max(60, Math.round(roadmap.availability.hoursPerDay * 60))),
      dependencies: [],
      objectives: [
        `Design and ship a working project applying ${phase.focusSkills.slice(0, 2).join(' & ') || phase.title}`,
        'Write clean documentation and push to GitHub',
      ],
      topics: phase.focusSkills.slice(0, 4),
      prerequisites: [`Core lessons in ${phase.title}`],
      exercises: ['Implement core feature end-to-end, add tests, and deploy a live demo link.'],
      outcomes: ['Portfolio-ready project proving hands-on mastery'],
    }))
    bp.tasks.push(...addedTasks)
    const rebuilt = preserveCompletedAndMeta(
      roadmap,
      scheduleRoadmapBlueprint(bp, roadmap.availability, { preservedCompleted: completedSessions })
    )
    return {
      matched: true,
      intent: 'add_projects',
      summary: `Added ${addedTasks.length} hands-on practical project session(s) across your roadmap phases.`,
      diff: {
        movedSessions: countMoved(roadmap.sessions, rebuilt.sessions),
        addedSessions: addedTasks.length,
        updatedSessions: addedTasks.length,
        replacedCourses: 0,
        removedDays: [],
      },
      updatedRoadmap: rebuilt,
    }
  }

  // 6. "Replace this course with a free alternative"
  if (/(replace|swap|switch|change).*(free|open.?source)/i.test(lower)) {
    let replaced = 0
    const nextSessions = roadmap.sessions.map((s) => {
      if (s.category === 'rest') return s
      const isTargeted = options?.activeSessionId ? s.id === options.activeSessionId : true
      const currentCourse = getGroundedCourseById(s.courseId)
      const needsSwap = isTargeted && (!currentCourse || !currentCourse.isFree)
      if (!needsSwap && !options?.activeSessionId) return s
      if (!isTargeted) return s

      const freeAlt = findFreeCourseAlternative(s.courseId, `${roadmap.careerObjective} ${s.title} ${s.topics.join(' ')}`)
      if (!freeAlt) return s
      replaced++
      return {
        ...s,
        courseId: freeAlt.id,
        courseTitle: freeAlt.name,
        courseProvider: freeAlt.provider,
        courseUrl: freeAlt.catalogUrl,
        officialUrl: freeAlt.officialUrl,
        resources: courseToResourceLinks(freeAlt),
        subtitle: `${freeAlt.provider} (Free) · ${s.topics.slice(0, 2).join(', ') || freeAlt.category}`,
      }
    })

    const updatedRoadmap: RoadmapCalendar = {
      ...roadmap,
      version: roadmap.version + 1,
      pricingPreference: 'free',
      availability: { ...roadmap.availability, pricingPreference: 'free' },
      updatedAt: new Date().toISOString(),
      sessions: nextSessions,
    }

    return {
      matched: true,
      intent: 'replace_free_course',
      summary:
        replaced > 0
          ? `Replaced ${replaced} session course link(s) with verified free courses from the AIHubTools catalog.`
          : 'All targeted sessions already use verified free courses from the AIHubTools catalog.',
      diff: {
        movedSessions: 0,
        addedSessions: 0,
        updatedSessions: replaced,
        replacedCourses: replaced,
        removedDays: [],
      },
      updatedRoadmap,
    }
  }

  // 7. "I missed X sessions. Update my schedule."
  const missedMatch = lower.match(/missed\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)?\s*(?:session|sessions|lesson|lessons|day|days)/i)
  if (missedMatch) {
    const count = Math.max(1, Math.min(20, Math.round(parseSpokenNumber(missedMatch[1] ?? '3') ?? 3)))
    const bp = roadmapToBlueprint(roadmap)
    // Shift start date forward so pending sessions start fresh from tomorrow without dropping any missed material
    const nextStart = addDaysIso(todayIso, 1)
    const pendingTasks = bp.tasks.filter((t) => t.status !== 'completed')
    const shiftedBp: CurriculumBlueprint = {
      ...bp,
      startDate: nextStart,
      tasks: pendingTasks,
    }
    const rebuiltPending = scheduleRoadmapBlueprint(shiftedBp, roadmap.availability)
    // Merge preserved completed sessions + freshly scheduled remaining sessions
    const combinedSessions = [...completedSessions, ...rebuiltPending.sessions].sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
    )
    // Guarantee zero conflicts
    const conflicts = detectScheduleConflicts(combinedSessions)
    const safeSessions =
      conflicts.length === 0
        ? combinedSessions
        : preserveCompletedAndMeta(
            roadmap,
            scheduleRoadmapBlueprint(bp, roadmap.availability, { preservedCompleted: completedSessions })
          ).sessions

    const updatedRoadmap: RoadmapCalendar = {
      ...rebuiltPending,
      id: roadmap.id,
      version: roadmap.version + 1,
      startDate: roadmap.startDate,
      createdAt: roadmap.createdAt,
      updatedAt: new Date().toISOString(),
      sessions: safeSessions,
    }

    return {
      matched: true,
      intent: 'missed_sessions',
      summary: `Recovered from ${count} missed session(s): kept ${completedSessions.length} completed session(s) intact and cleanly rescheduled all ${pendingTasks.length} remaining lessons starting ${nextStart}.`,
      diff: {
        movedSessions: pendingTasks.length,
        addedSessions: 0,
        updatedSessions: pendingTasks.length,
        replacedCourses: 0,
        removedDays: [],
      },
      updatedRoadmap,
    }
  }

  return {
    matched: false,
    intent: 'unrecognized',
    summary:
      'Try a schedule command like: "Move today\'s lessons to tomorrow", "I only have 2 hours per day", "Remove sessions on Sunday", "Finish in 3 months", "Add more practical projects", "Replace with a free alternative", or "I missed 3 sessions".',
    diff: { movedSessions: 0, addedSessions: 0, updatedSessions: 0, replacedCourses: 0, removedDays: [] },
    updatedRoadmap: roadmap,
  }
}

export function isLikelyRescheduleCommand(text: string): boolean {
  const lower = text.toLowerCase()
  return (
    /(move|shift|push).*(today|today'?s).*(tomorrow)/i.test(lower) ||
    /(?:only\s+have|limit\s+to|change\s+to|set\s+to|max)\s+(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|half)\s*(?:h|hr|hrs|hour|hours)/i.test(lower) ||
    /(?:remove|clear|no\s+sessions?|no\s+study|free\s+up|off\s+on)\b.*\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(lower) ||
    /(?:finish|complete|compress|extend|fit).*?\bin\s+(\d+|one|two|three|four|five|six|eight|ten|twelve)\s*(month|months|week|weeks)\b/i.test(lower) ||
    /(add|more|include|increase).*(project|projects|hands-on|practical)/i.test(lower) ||
    /(replace|swap|switch|change).*(free|open.?source)/i.test(lower) ||
    /missed\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)?\s*(?:session|sessions|lesson|lessons|day|days)/i.test(lower)
  )
}
