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
    const date = addDaysIso(startDate, weekIndex * 7 + dayOfWeekIndex(day))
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
        const fitsMinutes = ds.studyMinutes + duration <= dailyBudgetMin + 15
        const fitsCog = cogLoad < 3 || ds.highLoadCount < maxHighLoadPerDay || ds.studyMinutes === 0

        if (fitsMinutes && fitsCog) {
          const slot = findNextFreeSlot(ds, duration, preferredStartMin, secondaryStartMin)
          if (slot) {
            ds.occupied.push([slot.startMin, slot.endMin])
            ds.studyMinutes += duration
            if (cogLoad === 3) ds.highLoadCount += 1

            const grounded = resolveCourseForTask(task, blueprint.careerObjective, prefs.pricingPreference)
            const resources = courseToResourceLinks(grounded)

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
                sanitizePlainText(task.subtitle, 90) ||
                `${grounded.provider} · ${task.topics.slice(0, 2).join(', ') || grounded.category}`,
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

/**
 * Deterministic catalog-grounded blueprint synthesizer.
 * Creates a complete, rich, multi-phase curriculum blueprint from real SEED_COURSES
 * matched to the user's career objective and preferences — used both as an instant
 * reliable fallback when LLM JSON fails and for direct roadmap-to-calendar conversion.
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

  let prevTaskId: string | null = null
  for (let i = 0; i < totalTasksTarget; i++) {
    const phaseIdx = Math.min(phaseDefs.length - 1, Math.floor((i / totalTasksTarget) * phaseDefs.length))
    const phase = phaseDefs[phaseIdx]!
    const course = matchedCourses[phaseIdx % Math.max(1, matchedCourses.length)] ?? matchedCourses[0]!
    const mod =
      course.modules.length > 0
        ? course.modules[i % course.modules.length]!
        : { title: `${course.name} — Module ${(i % 4) + 1}`, topics: course.topics.slice(0, 3), duration: '1 week', url: course.officialUrl }

    const cat: ActivityCategory =
      i === totalTasksTarget - 1
        ? 'project'
        : i > 0 && i % 6 === 5
          ? 'revision'
          : i > 0 && i % 8 === 7
            ? 'assessment'
            : categoryCycle[i % categoryCycle.length]!

    const isCapstone = phaseIdx === 2 && (cat === 'project' || cat === 'coding')
    const taskId = `task-${i + 1}`
    const titlePrefix =
      cat === 'revision'
        ? `Spaced Revision: ${mod.title}`
        : cat === 'assessment'
          ? `Checkpoint Quiz: ${mod.title}`
          : cat === 'project'
            ? isCapstone
              ? `Portfolio Build: ${mod.title}`
              : `Mini Project: ${mod.title}`
            : cat === 'coding'
              ? `Coding Lab: ${mod.title}`
              : cat === 'reading'
                ? `Docs & Reading: ${mod.title}`
                : mod.title

    tasks.push({
      id: taskId,
      phaseId: phase.id,
      title: titlePrefix.slice(0, 100),
      subtitle: `${course.provider} · ${mod.topics.slice(0, 2).join(', ') || course.category}`,
      category: cat,
      priority: cat === 'project' || cat === 'assessment' ? 'high' : phaseIdx === 0 && i < 3 ? 'critical' : 'medium',
      durationMinutes: cat === 'revision' ? Math.min(60, sessionBlockMin) : cat === 'project' ? Math.min(150, sessionBlockMin + 30) : sessionBlockMin,
      dependencies: prevTaskId && i % 3 !== 0 ? [prevTaskId] : [],
      objectives: [
        `Understand and apply ${mod.topics.slice(0, 3).join(', ') || mod.title}`,
        `Complete ${course.name} milestones with practical notes`,
      ],
      topics: mod.topics.length > 0 ? mod.topics : course.topics.slice(0, 4),
      courseId: course.id,
      prerequisites: prevTaskId ? [`Complete previous module in ${phase.title}`] : ['Basic computer literacy'],
      exercises: [
        cat === 'project'
          ? `Build and push a working feature covering ${mod.topics.slice(0, 2).join(' & ') || mod.title} to GitHub.`
          : `Solve 3 guided exercises on ${mod.topics[0] || mod.title} without copying solutions.`,
      ],
      outcomes: [
        `Demonstrable skill in ${mod.topics[0] || mod.title} ready for portfolio or interviews.`,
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
