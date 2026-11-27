import {
  CATEGORY_SPECS,
  DAYS_OF_WEEK,
  ROADMAP_LIMITS,
  addDaysIso,
  dateToDayOfWeek,
  dayOfWeekIndex,
  formatMinutesToTime,
  getMondayIso,
  parseTimeToMinutes,
  sanitizePlainText,
  sanitizeTimezone,
  type ActivityCategory,
  type DayOfWeek,
  type LearningSession,
  type RoadmapCalendar,
  type RoadmapMilestone,
  type RoadmapPhase,
  type RoadmapWeekSummary,
  type SessionPriority,
  type UserSchedulingPreferences,
} from '@/lib/roadmap/schema'
import {
  courseToResourceLinks,
  getGroundedCourseById,
  getGroundedCourseBySlugOrPath,
  matchCatalogCourses,
  type GroundedCourse,
} from '@/lib/roadmap/course-grounding'

export interface BlueprintTask {
  id: string
  phaseId: string
  title: string
  subtitle?: string
  category: ActivityCategory
  priority: SessionPriority
  durationMinutes: number
  dependencies: string[]
  objectives: string[]
  topics: string[]
  courseId?: string
  prerequisites: string[]
  exercises: string[]
  outcomes: string[]
  /** Optional preserved status & notes during rescheduling */
  status?: LearningSession['status']
  notes?: string
  completedAt?: string
}

export interface CurriculumBlueprint {
  id?: string
  version?: number
  title: string
  careerObjective: string
  currentLevel: string
  existingSkills: string[]
  startDate?: string
  dayThemes?: Partial<Record<DayOfWeek, string>>
  phases: Array<{
    id: string
    title: string
    summary: string
    focusSkills: string[]
  }>
  milestones: Array<{
    id: string
    phaseId: string
    title: string
    description: string
    deliverable: string
  }>
  tasks: BlueprintTask[]
}

const PRIORITY_WEIGHT: Record<SessionPriority, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

/**
 * Kahn's topological sort with deterministic priority + phase tie-breaking.
 * Guarantees every dependency is scheduled before any dependent task.
 */
export function topologicalOrderTasks(
  tasks: BlueprintTask[],
  phaseOrderMap: Map<string, number>
): BlueprintTask[] {
  const byId = new Map<string, BlueprintTask>()
  for (const t of tasks) byId.set(t.id, t)

  const inDegree = new Map<string, number>()
  const dependents = new Map<string, string[]>()
  for (const t of tasks) {
    inDegree.set(t.id, 0)
    dependents.set(t.id, [])
  }

  for (const t of tasks) {
    for (const depId of t.dependencies) {
      if (depId !== t.id && byId.has(depId)) {
        inDegree.set(t.id, (inDegree.get(t.id) ?? 0) + 1)
        dependents.get(depId)!.push(t.id)
      }
    }
  }

  const compareTasks = (a: BlueprintTask, b: BlueprintTask) => {
    const pA = phaseOrderMap.get(a.phaseId) ?? 99
    const pB = phaseOrderMap.get(b.phaseId) ?? 99
    if (pA !== pB) return pA - pB
    const wDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
    if (wDiff !== 0) return wDiff
    // Within same phase & priority, schedule theory/video before coding/project/assessment
    const catRank = (c: ActivityCategory) =>
      c === 'theory' || c === 'video' || c === 'reading'
        ? 0
        : c === 'practice' || c === 'coding'
          ? 1
          : c === 'project'
            ? 2
            : c === 'assessment'
              ? 3
              : 4
    return catRank(a.category) - catRank(b.category)
  }

  const ready: BlueprintTask[] = tasks.filter((t) => (inDegree.get(t.id) ?? 0) === 0)
  ready.sort(compareTasks)

  const ordered: BlueprintTask[] = []
  const visited = new Set<string>()

  while (ready.length > 0) {
    const cur = ready.shift()!
    if (visited.has(cur.id)) continue
    visited.add(cur.id)
    ordered.push(cur)

    for (const nextId of dependents.get(cur.id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1
      inDegree.set(nextId, nextDeg)
      if (nextDeg === 0) {
        const nextTask = byId.get(nextId)
        if (nextTask) {
          ready.push(nextTask)
          ready.sort(compareTasks)
        }
      }
    }
  }

  // Break any remaining cycles gracefully without dropping tasks
  if (ordered.length < tasks.length) {
    const remaining = tasks.filter((t) => !visited.has(t.id)).sort(compareTasks)
    ordered.push(...remaining)
  }

  return ordered
}

interface DaySlotState {
  weekIndex: number
  day: DayOfWeek
  date: string
  /** Occupied [startMin, endMin] intervals */
  occupied: Array<[number, number]>
  /** Total study minutes (excluding rest) */
  studyMinutes: number
  /** Count of high cognitive load blocks */
  highLoadCount: number
}

function hasOverlap(occupied: Array<[number, number]>, startMin: number, endMin: number): boolean {
  for (const [s, e] of occupied) {
    if (startMin < e && s < endMin) return true
  }
  return false
}

function findNextFreeSlot(
  dayState: DaySlotState,
  durationMinutes: number,
  preferredStartMin: number,
  secondaryStartMin?: number
): { startMin: number; endMin: number } | null {
  const candidates = [preferredStartMin]
  if (typeof secondaryStartMin === 'number' && secondaryStartMin !== preferredStartMin) {
    candidates.push(secondaryStartMin)
  }

  // Try starting at preferred anchor, then step in 15-min increments with 15-min break gap after existing sessions
  for (const anchor of candidates) {
    const sorted = [...dayState.occupied].sort((a, b) => a[0] - b[0])
    let cursor = anchor
    for (const [s, e] of sorted) {
      if (cursor + durationMinutes <= s) {
        return { startMin: cursor, endMin: cursor + durationMinutes }
      }
      if (cursor < e + 15) {
        cursor = e + 15
      }
    }
    if (cursor + durationMinutes <= 23 * 60) {
      return { startMin: cursor, endMin: cursor + durationMinutes }
    }
  }

  // Fallback sweep from 07:00 to 22:00
  for (let start = 7 * 60; start + durationMinutes <= 22 * 60 + 30; start += 15) {
    if (!hasOverlap(dayState.occupied, start, start + durationMinutes)) {
      return { startMin: start, endMin: start + durationMinutes }
    }
  }
  return null
}

/**
 * Verifies zero overlapping intervals on any date across an entire roadmap.
 */
export function detectScheduleConflicts(sessions: LearningSession[]): Array<{ date: string; a: string; b: string }> {
  const byDate = new Map<string, LearningSession[]>()
  for (const s of sessions) {
    const arr = byDate.get(s.date) ?? []
    arr.push(s)
    byDate.set(s.date, arr)
  }

  const conflicts: Array<{ date: string; a: string; b: string }> = []
  for (const [date, list] of byDate.entries()) {
    const sorted = [...list].sort(
      (x, y) => (parseTimeToMinutes(x.startTime) ?? 0) - (parseTimeToMinutes(y.startTime) ?? 0)
    )
    for (let i = 0; i < sorted.length - 1; i++) {
      const cur = sorted[i]!
      const next = sorted[i + 1]!
      const curEnd = parseTimeToMinutes(cur.endTime) ?? 0
      const nextStart = parseTimeToMinutes(next.startTime) ?? 0
      if (curEnd > nextStart) {
        conflicts.push({ date, a: cur.id, b: next.id })
      }
    }
  }
  return conflicts
}

function resolveCourseForTask(
  task: BlueprintTask,
  careerObjective: string,
  pricingPreference: UserSchedulingPreferences['pricingPreference']
): GroundedCourse {
  const direct =
    getGroundedCourseById(task.courseId) ?? getGroundedCourseBySlugOrPath(task.courseId)
  if (direct && (pricingPreference !== 'free' || direct.isFree || direct.pricing === 'freemium')) {
    return direct
  }
  const query = `${careerObjective} ${task.title} ${task.topics.join(' ')}`
  const matched = matchCatalogCourses(query, { pricingPreference, limit: 1 })
  return matched[0] ?? direct ?? matchCatalogCourses(careerObjective, { limit: 1 })[0]!
}

function buildDynamicDayThemes(
  blueprint: CurriculumBlueprint,
  availableDays: DayOfWeek[]
): Record<DayOfWeek, string> {
  const enabledSet = new Set(availableDays)
  const skills = blueprint.phases.flatMap((p) => p.focusSkills).filter(Boolean)
  const fallbackPool = [
    skills[0]?.toLowerCase() || 'foundations',
    skills[1]?.toLowerCase() || 'core architecture',
    skills[2]?.toLowerCase() || 'applied practice',
    skills[3]?.toLowerCase() || 'deep dive & labs',
    'hands-on projects',
    'revision & quizzes',
    'rest & reflection',
  ]

  const result = {} as Record<DayOfWeek, string>
  DAYS_OF_WEEK.forEach((day, idx) => {
    const custom = sanitizePlainText(blueprint.dayThemes?.[day], 44).toLowerCase()
    if (custom) {
      result[day] = custom
    } else if (!enabledSet.has(day)) {
      result[day] = day === 'sunday' ? 'rest & reflection' : 'off · recharge'
    } else {
      result[day] = fallbackPool[idx] ?? 'focused study'
    }
  })
  return result
}

/**
 * Operations Research constraint-based scheduling engine.
 * Converts a curriculum blueprint + user availability constraints into a
 * conflict-free, cognitive-load-balanced, prerequisite-ordered RoadmapCalendar.
 */
export function scheduleRoadmapBlueprint(
  blueprint: CurriculumBlueprint,
  prefs: UserSchedulingPreferences,
  options?: {
    preservedCompleted?: LearningSession[]
  }
): RoadmapCalendar {
  const startDate = blueprint.startDate && /^\d{4}-\d{2}-\d{2}$/.test(blueprint.startDate)
    ? blueprint.startDate
    : getMondayIso()
  // Anchor week grids to the Monday of startDate's week so `date` and `dayOfWeek` always match
  const gridMonday = getMondayIso(new Date(`${startDate}T00:00:00Z`))
  const timezone = sanitizeTimezone(prefs.timezone)
  const availableDays: DayOfWeek[] =
    prefs.availableDays.length > 0
      ? [...prefs.availableDays].sort((a, b) => dayOfWeekIndex(a) - dayOfWeekIndex(b))
      : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']

  const dailyBudgetMin = Math.max(45, Math.min(600, Math.round(prefs.hoursPerDay * 60)))
  const preferredStartMin = Math.max(6, Math.min(20, Math.round(prefs.preferredStartHour))) * 60
  const secondaryStartMin =
    typeof prefs.secondaryStartHour === 'number'
      ? Math.max(7, Math.min(21, Math.round(prefs.secondaryStartHour))) * 60
      : prefs.hoursPerDay >= 4 && prefs.preferredStartHour <= 11
        ? (prefs.preferredStartHour + 4) * 60
        : undefined
  const maxHighLoadPerDay = prefs.hoursPerDay >= 4 ? 2 : 1
  const targetWeeks = Math.max(1, Math.min(ROADMAP_LIMITS.maxWeeks, Math.round(prefs.targetWeeks || 8)))

  const phaseOrderMap = new Map<string, number>()
  blueprint.phases.forEach((p, idx) => phaseOrderMap.set(p.id, idx))

  // Preserve any already-completed sessions on their original dates/times
  const preserved = (options?.preservedCompleted ?? []).filter((s) => s.status === 'completed')
  const preservedIds = new Set(preserved.map((s) => s.id))

  const dayStates = new Map<string, DaySlotState>()
  const getDayState = (weekIndex: number, day: DayOfWeek): DaySlotState => {
    const date = addDaysIso(gridMonday, weekIndex * 7 + dayOfWeekIndex(day))
    const existing = dayStates.get(date)
    if (existing) return existing
    const created: DaySlotState = {
      weekIndex,
      day,
      date,
      occupied: [],
      studyMinutes: 0,
      highLoadCount: 0,
    }
    dayStates.set(date, created)
    return created
  }

  const sessions: LearningSession[] = []
  const scheduledEndByTaskId = new Map<string, { weekIndex: number; dayIdx: number; endMin: number }>()

  for (const ps of preserved) {
    const sMin = parseTimeToMinutes(ps.startTime) ?? preferredStartMin
    const eMin = parseTimeToMinutes(ps.endTime) ?? sMin + ps.durationMinutes
    const ds = getDayState(ps.weekIndex, ps.dayOfWeek)
    ds.occupied.push([sMin, eMin])
    if (ps.category !== 'rest') {
      ds.studyMinutes += ps.durationMinutes
      if (ps.cognitiveLoad === 3) ds.highLoadCount += 1
    }
    sessions.push({ ...ps })
    scheduledEndByTaskId.set(ps.id, {
      weekIndex: ps.weekIndex,
      dayIdx: dayOfWeekIndex(ps.dayOfWeek),
      endMin: eMin,
    })
  }

  // Order remaining uncompleted tasks topologically
  const pendingTasks = topologicalOrderTasks(
    blueprint.tasks.filter((t) => !preservedIds.has(t.id)),
    phaseOrderMap
  )

  // Pack each task respecting:
  // 1. All dependencies finished strictly earlier
  // 2. Daily time budget (hoursPerDay)
  // 3. Cognitive load cap (avoid stacking heavy blocks)
  // 4. Zero time overlap
  let cursorWeek = 0
  let cursorDayPos = 0

  for (let i = 0; i < pendingTasks.length && sessions.length < ROADMAP_LIMITS.maxSessions - 24; i++) {
    const task = pendingTasks[i]!
    const cogLoad = CATEGORY_SPECS[task.category].cognitiveLoad
    const duration = Math.max(30, Math.min(dailyBudgetMin, Math.round(task.durationMinutes / 15) * 15 || 60))

    // Earliest allowed (weekIndex, dayOfWeekIdx) from prerequisites
    let minWeek = 0
    let minDayIdx = 0
    for (const depId of task.dependencies) {
      const depEnd = scheduledEndByTaskId.get(depId)
      if (depEnd) {
        if (depEnd.weekIndex > minWeek || (depEnd.weekIndex === minWeek && depEnd.dayIdx > minDayIdx)) {
          minWeek = depEnd.weekIndex
          minDayIdx = depEnd.dayIdx
        }
      }
    }

    let placed = false
    let searchWeek = Math.max(cursorWeek, minWeek)
    let searchPos = searchWeek === cursorWeek ? cursorDayPos : 0

    for (let guard = 0; guard < ROADMAP_LIMITS.maxWeeks * 7 && !placed; guard++) {
      if (searchWeek >= ROADMAP_LIMITS.maxWeeks) break
      const day = availableDays[searchPos]!
      const dayIdx = dayOfWeekIndex(day)

      const satisfiesDepDate =
        searchWeek > minWeek || (searchWeek === minWeek && dayIdx >= minDayIdx)

      if (satisfiesDepDate) {
        const ds = getDayState(searchWeek, day)
        // Never schedule pending tasks before the requested startDate when startDate is mid-week
        const fitsStart = ds.date >= startDate
        const fitsMinutes = fitsStart && ds.studyMinutes + duration <= dailyBudgetMin + 15
        const fitsCog = cogLoad < 3 || ds.highLoadCount < maxHighLoadPerDay || ds.studyMinutes === 0

        if (fitsMinutes && fitsCog) {
          const slot = findNextFreeSlot(ds, duration, preferredStartMin, secondaryStartMin)
          if (slot) {
            ds.occupied.push([slot.startMin, slot.endMin])
            ds.studyMinutes += duration
            if (cogLoad === 3) ds.highLoadCount += 1

            const grounded = resolveCourseForTask(task, blueprint.careerObjective, prefs.pricingPreference)
            const resources = courseToResourceLinks(grounded)

            const rawSubtitle = sanitizePlainText(task.subtitle, 90)
            const cleanSubtitle = rawSubtitle
              .replace(new RegExp(`^${grounded.provider.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[·•\\-:]\\s*`, 'i'), '')
              .trim()

            const session: LearningSession = {
              id: task.id,
              phaseId: task.phaseId,
              weekIndex: searchWeek,
              dayOfWeek: day,
              date: ds.date,
              startTime: formatMinutesToTime(slot.startMin),
              endTime: formatMinutesToTime(slot.endMin),
              durationMinutes: duration,
              title: sanitizePlainText(task.title, 110),
              subtitle:
                cleanSubtitle ||
                task.topics.slice(0, 2).join(', ') ||
                grounded.name,
              category: task.category,
              priority: task.priority,
              cognitiveLoad: cogLoad,
              dependencies: task.dependencies,
              objectives:
                task.objectives.length > 0
                  ? task.objectives
                  : [`Master ${task.topics.slice(0, 3).join(', ') || task.title}`],
              topics: task.topics.length > 0 ? task.topics : grounded.topics.slice(0, 4),
              courseId: grounded.id,
              courseTitle: grounded.name,
              courseProvider: grounded.provider,
              courseUrl: grounded.catalogUrl,
              officialUrl: grounded.officialUrl,
              resources,
              prerequisites: task.prerequisites,
              exercises:
                task.exercises.length > 0
                  ? task.exercises
                  : [`Complete hands-on lab for ${task.title} and document key takeaways in GitHub.`],
              outcomes:
                task.outcomes.length > 0
                  ? task.outcomes
                  : [`Confidently apply ${task.topics[0] || task.title} in real projects.`],
              status: task.status ?? 'scheduled',
              notes: task.notes ?? '',
              completedAt: task.completedAt,
            }

            sessions.push(session)
            scheduledEndByTaskId.set(task.id, {
              weekIndex: searchWeek,
              dayIdx,
              endMin: slot.endMin,
            })

            // Advance cursor naturally to distribute workload across the week
            if (ds.studyMinutes >= dailyBudgetMin - 15) {
              cursorDayPos = (searchPos + 1) % availableDays.length
              cursorWeek = searchPos + 1 >= availableDays.length ? searchWeek + 1 : searchWeek
            } else {
              cursorWeek = searchWeek
              cursorDayPos = searchPos
            }
            placed = true
            break
          }
        }
      }

      searchPos += 1
      if (searchPos >= availableDays.length) {
        searchPos = 0
        searchWeek += 1
      }
    }
  }

  // Compute total scheduled weeks
  const maxScheduledWeek = Math.max(
    0,
    Math.min(
      ROADMAP_LIMITS.maxWeeks - 1,
      Math.max(...sessions.map((s) => s.weekIndex), Math.min(targetWeeks - 1, 11))
    )
  )

  // Add gentle Rest & Reflection anchor on off-days (e.g. Sunday) if user has an off-day
  // so the 7-column calendar mirrors the balanced rhythm of the reference layout
  const offDays = DAYS_OF_WEEK.filter((d) => !availableDays.includes(d))
  const restDay: DayOfWeek | null = offDays.includes('sunday')
    ? 'sunday'
    : offDays[0] ?? null

  if (restDay) {
    for (let w = 0; w <= maxScheduledWeek && sessions.length < ROADMAP_LIMITS.maxSessions; w++) {
      const ds = getDayState(w, restDay)
      const restStart = Math.max(9 * 60, Math.min(11 * 60, preferredStartMin))
      const restDur = 60
      if (!hasOverlap(ds.occupied, restStart, restStart + restDur)) {
        ds.occupied.push([restStart, restStart + restDur])
        const phase =
          blueprint.phases[Math.min(blueprint.phases.length - 1, Math.floor((w / (maxScheduledWeek + 1)) * blueprint.phases.length))] ??
          blueprint.phases[0]!
        sessions.push({
          id: `rest-w${w + 1}-${restDay}`,
          phaseId: phase.id,
          weekIndex: w,
          dayOfWeek: restDay,
          date: ds.date,
          startTime: formatMinutesToTime(restStart),
          endTime: formatMinutesToTime(restStart + restDur),
          durationMinutes: restDur,
          title: 'Rest & Weekly Reflection',
          subtitle: 'Recharge · review wins & plan next week',
          category: 'rest',
          priority: 'low',
          cognitiveLoad: 1,
          dependencies: [],
          objectives: [
            'Consolidate knowledge through cognitive rest',
            'Review completed sessions and adjust next week priorities',
          ],
          topics: ['Reflection', 'Recovery', 'Goal Alignment'],
          resources: [],
          prerequisites: [],
          exercises: ['Write a 3-bullet reflection on what clicked this week and 1 blocker to resolve.'],
          outcomes: ['Sustained long-term consistency without burnout'],
          status: 'scheduled',
          notes: '',
        })
      }
    }
  }

  // Sort all sessions chronologically
  sessions.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    return (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
  })

  // Compute exact phase startWeek/endWeek boundaries from scheduled sessions
  const phases: RoadmapPhase[] = blueprint.phases.map((p, idx) => {
    const phaseWeeks = sessions
      .filter((s) => s.phaseId === p.id && s.category !== 'rest')
      .map((s) => s.weekIndex)
    const fallbackStart = Math.floor((idx / Math.max(1, blueprint.phases.length)) * (maxScheduledWeek + 1))
    const fallbackEnd = Math.max(
      fallbackStart,
      Math.floor(((idx + 1) / Math.max(1, blueprint.phases.length)) * (maxScheduledWeek + 1)) - 1
    )
    return {
      id: p.id,
      order: idx + 1,
      title: sanitizePlainText(p.title, 100),
      summary: sanitizePlainText(p.summary, 280),
      startWeek: phaseWeeks.length > 0 ? Math.min(...phaseWeeks) : fallbackStart,
      endWeek: phaseWeeks.length > 0 ? Math.max(...phaseWeeks) : fallbackEnd,
      focusSkills: p.focusSkills.slice(0, 8),
    }
  })

  // Place milestones at the end week of their respective phase
  const milestones: RoadmapMilestone[] = blueprint.milestones.map((m, idx) => {
    const phase = phases.find((p) => p.id === m.phaseId) ?? phases[Math.min(idx, phases.length - 1)] ?? phases[0]!
    return {
      id: m.id || `ms-${idx + 1}`,
      phaseId: phase.id,
      weekIndex: phase.endWeek,
      title: sanitizePlainText(m.title, 120),
      description: sanitizePlainText(m.description, 240),
      deliverable: sanitizePlainText(m.deliverable, 160),
      completed: false,
    }
  })

  // Build week summaries
  const weeks: RoadmapWeekSummary[] = []
  for (let w = 0; w <= maxScheduledWeek; w++) {
    const wkSessions = sessions.filter((s) => s.weekIndex === w && s.category !== 'rest')
    const dominantPhaseId =
      wkSessions[0]?.phaseId ??
      phases.find((p) => w >= p.startWeek && w <= p.endWeek)?.id ??
      phases[0]!.id
    const phaseObj = phases.find((p) => p.id === dominantPhaseId) ?? phases[0]!
    weeks.push({
      weekIndex: w,
      startDate: addDaysIso(startDate, w * 7),
      endDate: addDaysIso(startDate, w * 7 + 6),
      phaseId: phaseObj.id,
      theme: phaseObj.title,
      plannedMinutes: wkSessions.reduce((acc, s) => acc + s.durationMinutes, 0),
    })
  }

  const nowIso = new Date().toISOString()
  const dayThemes = buildDynamicDayThemes(blueprint, availableDays)

  return {
    id: blueprint.id || `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    version: blueprint.version ?? 1,
    title: sanitizePlainText(blueprint.title, 120) || `${blueprint.careerObjective} Learning Calendar`,
    careerObjective: sanitizePlainText(blueprint.careerObjective, 160),
    currentLevel: sanitizePlainText(blueprint.currentLevel, 64) || 'Beginner',
    existingSkills: blueprint.existingSkills.slice(0, 16),
    startDate,
    endDate: weeks.length > 0 ? weeks[weeks.length - 1]!.endDate : addDaysIso(startDate, targetWeeks * 7 - 1),
    timezone,
    language: sanitizePlainText(prefs.language, 32) || 'English',
    pricingPreference: prefs.pricingPreference,
    availability: {
      ...prefs,
      availableDays,
      daysPerWeek: availableDays.length,
      timezone,
      targetWeeks: weeks.length,
    },
    dayThemes,
    phases,
    milestones,
    weeks,
    sessions,
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

interface ParsedRoadmapLesson {
  phaseTitle: string
  title: string
  subtitle?: string
  courseHint?: string
  category?: ActivityCategory
}

/**
 * Extracts structured phases and concrete lesson titles from an AI-generated
 * markdown roadmap so the scheduled calendar mirrors the actual lessons the AI
 * wrote instead of falling back to generic course names.
 */
export function extractLessonsFromRoadmapMarkdown(markdown?: string): ParsedRoadmapLesson[] {
  if (!markdown || markdown.trim().length < 40) return []
  const lines = markdown.split(/\r?\n/)
  const lessons: ParsedRoadmapLesson[] = []
  let currentPhase = 'Foundations & Core Mental Models'
  const seenTitles = new Set<string>()

  const cleanMd = (raw: string) =>
    raw
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .replace(/\s+/g, ' ')
      .trim()

  const extractCourseRef = (raw: string): string | undefined => {
    const slugMatch = raw.match(/\/courses\/[a-z0-9-]+\/([a-z0-9-]+)/i)
    if (slugMatch?.[1]) return slugMatch[1]
    const linkTitle = raw.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
    if (linkTitle?.[1]) return linkTitle[1]
    return undefined
  }

  const inferCategory = (text: string): ActivityCategory | undefined => {
    const lower = text.toLowerCase()
    if (/\b(quiz|exam|test|checkpoint|assessment|eval)\b/.test(lower)) return 'assessment'
    if (/\b(review|revise|revision|recap|spaced)\b/.test(lower)) return 'revision'
    if (/\b(project|capstone|portfolio|deploy|ship|build\s+a)\b/.test(lower)) return 'project'
    if (/\b(lab|code|coding|implement|script|api|algorithm|debug)\b/.test(lower)) return 'coding'
    if (/\b(practice|exercise|drill|challenge|hands-on|workshop)\b/.test(lower)) return 'practice'
    if (/\b(read|docs|documentation|article|guide|book)\b/.test(lower)) return 'reading'
    if (/\b(video|watch|lecture|talk)\b/.test(lower)) return 'video'
    return undefined
  }

  // Skip meta/non-lesson sections like Current State Analysis or Community links
  let skipSection = false
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    const h2 = line.match(/^##\s+(.+)$/)
    if (h2?.[1]) {
      const heading = cleanMd(h2[1]).replace(/^\d+\.\s*/, '')
      skipSection = /current state|community|networking|readiness|contact|summary|overview/i.test(heading)
      if (!skipSection && /phase|stage|month|week|module|foundation|core|advanced|project|skill|curriculum|learning/i.test(heading)) {
        currentPhase = heading.slice(0, 85)
      }
      continue
    }

    const h3 = line.match(/^###\s+(.+)$/)
    if (h3?.[1]) {
      const sub = cleanMd(h3[1]).replace(/^\d+\.\s*/, '')
      if (/phase|stage|month|week\s+\d+/i.test(sub)) {
        currentPhase = sub.slice(0, 85)
        skipSection = false
      } else if (!skipSection && sub.length >= 6 && sub.length <= 105) {
        const key = sub.toLowerCase()
        if (!seenTitles.has(key)) {
          seenTitles.add(key)
          lessons.push({
            phaseTitle: currentPhase,
            title: sub,
            courseHint: extractCourseRef(h3[1]),
            category: inferCategory(sub),
          })
        }
      }
      continue
    }

    if (skipSection) continue

    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/)
    if (!bullet?.[1]) continue
    const rawItem = bullet[1].trim()
    if (rawItem.length < 8) continue

    const courseHint = extractCourseRef(rawItem)
    // Prefer bold prefix as crisp lesson title + remainder as subtitle
    const boldMatch = rawItem.match(/^\*\*([^*]{4,95})\*\*\s*(?:[:—–-]\s*(.*))?$/)
    let title = ''
    let subtitle: string | undefined
    if (boldMatch?.[1]) {
      title = cleanMd(boldMatch[1])
      const rest = boldMatch[2] ? cleanMd(boldMatch[2]) : ''
      if (rest.length >= 4) subtitle = rest.slice(0, 80)
    } else {
      const cleaned = cleanMd(rawItem)
      const splitIdx = cleaned.search(/\s+[:—–-]\s+/)
      if (splitIdx >= 6 && splitIdx <= 80) {
        title = cleaned.slice(0, splitIdx).trim()
        subtitle = cleaned.slice(splitIdx + 3).trim().slice(0, 80)
      } else {
        title = cleaned.slice(0, 96)
      }
    }

    // Filter out non-lesson metadata bullets (e.g. "Duration: 4 weeks", "Goal: ...")
    if (
      title.length < 5 ||
      /^(duration|timeline|goal|level|hours|budget|pricing|note|tip|deliverable|prerequisite|platform)\s*:/i.test(title)
    ) {
      continue
    }

    const key = title.toLowerCase()
    if (seenTitles.has(key)) continue
    seenTitles.add(key)
    lessons.push({
      phaseTitle: currentPhase,
      title,
      subtitle,
      courseHint,
      category: inferCategory(`${title} ${subtitle ?? ''}`),
    })

    if (lessons.length >= 48) break
  }

  return lessons
}

/**
 * Deterministic catalog-grounded blueprint synthesizer.
 * Creates a complete, rich, multi-phase curriculum blueprint from real SEED_COURSES
 * matched to the user's career objective and preferences — preserving concrete
 * lesson titles from an AI-generated roadmap when provided, or expanding real
 * course modules & topics into unique lesson-by-lesson sessions.
 */
export function synthesizeCatalogBlueprint(input: {
  careerObjective: string
  currentLevel?: string
  existingSkills?: string[]
  prefs: UserSchedulingPreferences
  roadmapTextHint?: string
}): CurriculumBlueprint {
  const { careerObjective, prefs } = input
  const query = `${careerObjective} ${(input.existingSkills ?? []).join(' ')} ${(input.roadmapTextHint ?? '').slice(0, 600)}`
  const matchedCourses = matchCatalogCourses(query, {
    pricingPreference: prefs.pricingPreference,
    limit: 6,
  })

  const targetWeeks = Math.max(2, Math.min(24, prefs.targetWeeks || 8))
  const weeklyBudgetMin = Math.max(120, Math.round(prefs.hoursPerDay * Math.max(1, prefs.availableDays.length) * 60))
  const totalBudgetMin = weeklyBudgetMin * targetWeeks
  const sessionsPerWeek = Math.max(3, Math.min(12, Math.round(weeklyBudgetMin / 75)))
  const totalTasksTarget = Math.max(12, Math.min(96, Math.round(targetWeeks * Math.min(sessionsPerWeek, 7))))

  const phaseDefs = [
    {
      id: 'phase-1',
      title: 'Foundations & Core Mental Models',
      summary: `Build a rock-solid baseline for ${careerObjective} through guided lessons and structured exercises.`,
      focusSkills: matchedCourses[0]?.topics.slice(0, 4) ?? ['Fundamentals', 'Problem Solving', 'Git'],
    },
    {
      id: 'phase-2',
      title: 'Core Stack & Applied Engineering',
      summary: `Deepen practical mastery with real-world modules, coding challenges, and architecture patterns.`,
      focusSkills: matchedCourses[1]?.topics.slice(0, 4) ?? ['Core Stack', 'APIs', 'Testing'],
    },
    {
      id: 'phase-3',
      title: 'Projects, Deployment & Portfolio',
      summary: `Ship portfolio-grade projects, practice system design, and prepare for technical interviews.`,
      focusSkills: matchedCourses[2]?.topics.slice(0, 4) ?? ['Capstone Project', 'Deployment', 'Interview Prep'],
    },
  ]

  const tasks: BlueprintTask[] = []
  const sessionBlockMin = Math.max(45, Math.min(120, Math.round((totalBudgetMin / totalTasksTarget) / 15) * 15 || 60))
  const categoryCycle: ActivityCategory[] = [
    'video',
    'theory',
    'practice',
    'coding',
    'reading',
    'project',
    'revision',
    'assessment',
  ]

  // Build an expanded pool of UNIQUE lesson items from matched catalog courses
  // (combining module titles + individual module topics so sessions never repeat raw course names)
  interface LessonSeed {
    title: string
    subtitle: string
    topics: string[]
    course: GroundedCourse
    preferredCat?: ActivityCategory
  }
  const parsedMarkdownLessons = extractLessonsFromRoadmapMarkdown(input.roadmapTextHint)
  const lessonPool: LessonSeed[] = []

  if (parsedMarkdownLessons.length >= 4) {
    for (let idx = 0; idx < parsedMarkdownLessons.length; idx++) {
      const ml = parsedMarkdownLessons[idx]!
      const hintedCourse =
        (ml.courseHint ? getGroundedCourseBySlugOrPath(ml.courseHint) : null) ??
        matchCatalogCourses(`${ml.title} ${ml.courseHint ?? ''} ${careerObjective}`, {
          pricingPreference: prefs.pricingPreference,
          limit: 1,
        })[0] ??
        matchedCourses[idx % Math.max(1, matchedCourses.length)] ??
        matchedCourses[0]!
      const hasLessonPrefix = /^(lesson|module|unit|lab|coding lab|quiz|checkpoint|project|mini project|portfolio|revision|docs|reading)\b/i.test(ml.title)
      const numberedTitle = hasLessonPrefix ? ml.title : `Lesson ${idx + 1}: ${ml.title}`
      lessonPool.push({
        title: numberedTitle.slice(0, 100),
        subtitle: ml.subtitle || hintedCourse.name,
        topics: hintedCourse.topics.slice(0, 3),
        course: hintedCourse,
        preferredCat: ml.category,
      })
    }
  } else {
    let lessonNum = 1
    for (const course of matchedCourses) {
      if (course.modules.length > 0) {
        for (const mod of course.modules) {
          const cleanModTitle = mod.title.replace(/^Module\s+\d+\s*[:—–-]\s*/i, '').trim()
          // Primary module lesson
          lessonPool.push({
            title: `Lesson ${lessonNum++}: ${cleanModTitle}`,
            subtitle: mod.topics.slice(0, 2).join(', ') || course.name,
            topics: mod.topics.length > 0 ? mod.topics : course.topics.slice(0, 3),
            course,
          })
          // Add distinct hands-on drill lessons for key topics within each module
          for (const topic of mod.topics.slice(0, 2)) {
            if (topic.toLowerCase() === cleanModTitle.toLowerCase()) continue
            lessonPool.push({
              title: `Lab ${lessonNum++}: ${topic} (${cleanModTitle.split(/[:—–-]/)[0]?.trim() || course.category})`,
              subtitle: `Hands-on practice in ${topic}`,
              topics: [topic, ...mod.topics.filter((t) => t !== topic).slice(0, 2)],
              course,
              preferredCat: 'coding',
            })
          }
        }
      } else {
        for (const topic of course.topics.slice(0, 4)) {
          lessonPool.push({
            title: `Lesson ${lessonNum++}: ${topic}`,
            subtitle: course.name,
            topics: [topic, ...course.topics.filter((t) => t !== topic).slice(0, 2)],
            course,
          })
        }
      }
    }
  }

  const effectiveTotalTasks =
    parsedMarkdownLessons.length >= 4
      ? Math.max(parsedMarkdownLessons.length, Math.min(totalTasksTarget, parsedMarkdownLessons.length + Math.ceil(parsedMarkdownLessons.length / 4)))
      : totalTasksTarget

  let prevTaskId: string | null = null
  for (let i = 0; i < effectiveTotalTasks; i++) {
    const phaseIdx = Math.min(phaseDefs.length - 1, Math.floor((i / effectiveTotalTasks) * phaseDefs.length))
    const phase = phaseDefs[phaseIdx]!
    const seed =
      lessonPool[i % Math.max(1, lessonPool.length)] ?? {
        title: `Lesson ${i + 1}: Core ${careerObjective} Concepts`,
        subtitle: matchedCourses[0]?.name || careerObjective,
        topics: matchedCourses[0]?.topics.slice(0, 3) ?? [careerObjective],
        course: matchedCourses[0]!,
      }
    const course = seed.course
    const cycleNum = Math.floor(i / Math.max(1, lessonPool.length))

    const cat: ActivityCategory =
      i === effectiveTotalTasks - 1
        ? 'project'
        : i > 0 && i % 6 === 5
          ? 'revision'
          : i > 0 && i % 8 === 7
            ? 'assessment'
            : seed.preferredCat ?? categoryCycle[i % categoryCycle.length]!

    const isCapstone = phaseIdx === 2 && (cat === 'project' || cat === 'coding')
    const taskId = `task-${i + 1}`
    const baseLessonTitle = seed.title.replace(/^(Lesson|Lab)\s+\d+:\s*/i, '').trim()
    const titlePrefix =
      cat === 'revision'
        ? `Revision: ${baseLessonTitle}`
        : cat === 'assessment'
          ? `Checkpoint Quiz: ${baseLessonTitle}`
          : cat === 'project'
            ? isCapstone
              ? `Portfolio Build: ${baseLessonTitle}`
              : `Mini Project: ${baseLessonTitle}`
            : cat === 'reading'
              ? `Docs & Guide: ${baseLessonTitle}`
              : cycleNum > 0
                ? `Applied Drill: ${baseLessonTitle}`
                : seed.title

    tasks.push({
      id: taskId,
      phaseId: phase.id,
      title: titlePrefix.slice(0, 100),
      subtitle: seed.subtitle.slice(0, 85),
      category: cat,
      priority: cat === 'project' || cat === 'assessment' ? 'high' : phaseIdx === 0 && i < 3 ? 'critical' : 'medium',
      durationMinutes: cat === 'revision' ? Math.min(60, sessionBlockMin) : cat === 'project' ? Math.min(150, sessionBlockMin + 30) : sessionBlockMin,
      dependencies: prevTaskId && i % 3 !== 0 ? [prevTaskId] : [],
      objectives: [
        `Complete lesson "${baseLessonTitle}" and practice ${seed.topics.slice(0, 3).join(', ') || baseLessonTitle}`,
        `Follow along with ${course.name} and record concise notes`,
      ],
      topics: seed.topics.length > 0 ? seed.topics : course.topics.slice(0, 4),
      courseId: course.id,
      prerequisites: prevTaskId ? [`Complete previous lesson in ${phase.title}`] : ['Basic computer literacy'],
      exercises: [
        cat === 'project'
          ? `Build and push a working feature covering ${seed.topics.slice(0, 2).join(' & ') || baseLessonTitle} to GitHub.`
          : `Solve 3 guided exercises on ${seed.topics[0] || baseLessonTitle} without copying solutions.`,
      ],
      outcomes: [
        `Demonstrable skill in ${seed.topics[0] || baseLessonTitle} ready for portfolio or interviews.`,
      ],
    })
    prevTaskId = taskId
  }

  return {
    title: `${careerObjective} — ${targetWeeks}-Week Learning Calendar`,
    careerObjective,
    currentLevel: input.currentLevel || 'Beginner to Intermediate',
    existingSkills: input.existingSkills ?? [],
    phases: phaseDefs,
    milestones: phaseDefs.map((p, idx) => ({
      id: `ms-${idx + 1}`,
      phaseId: p.id,
      title: `Complete ${p.title}`,
      description: p.summary,
      deliverable:
        idx === 0
          ? 'Foundational exercises & clean GitHub repository'
          : idx === 1
            ? 'Working full-feature application with automated tests'
            : 'Deployed capstone project + interview-ready portfolio',
    })),
    tasks,
  }
}
