export const ACTIVITY_CATEGORIES = [
  'theory',
  'video',
  'reading',
  'practice',
  'coding',
  'project',
  'assessment',
  'revision',
  'rest',
] as const

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]

export const SESSION_STATUSES = ['scheduled', 'in_progress', 'completed', 'skipped'] as const
export type SessionStatus = (typeof SESSION_STATUSES)[number]

export const SESSION_PRIORITIES = ['critical', 'high', 'medium', 'low'] as const
export type SessionPriority = (typeof SESSION_PRIORITIES)[number]

export const DAYS_OF_WEEK = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

export type DayOfWeek = (typeof DAYS_OF_WEEK)[number]

export const DAY_SHORT_LABELS: Record<DayOfWeek, string> = {
  monday: 'MON',
  tuesday: 'TUE',
  wednesday: 'WED',
  thursday: 'THU',
  friday: 'FRI',
  saturday: 'SAT',
  sunday: 'SUN',
}

export interface CategoryVisualSpec {
  id: ActivityCategory
  label: string
  shortLabel: string
  /** Fill background for vector PDF export and swatch fallbacks */
  bgHex: string
  /** Primary title color for PDF export ensuring WCAG AA+ contrast */
  textHex: string
  /** Secondary time/subtitle color for PDF export */
  mutedHex: string
  /** Border accent for active/selected states */
  borderHex: string
  /** Apple Liquid Glass tinted card classes (light + dark mode) */
  glassCard: string
  /** Apple Liquid Glass tinted badge/pill classes (light + dark mode) */
  glassBadge: string
  /** Solid left accent indicator bar / legend dot */
  accentBar: string
  /** Secondary muted caption color harmonized with glassCard */
  mutedTextClass: string
  /** Cognitive load weight (1 = low, 2 = medium, 3 = high) */
  cognitiveLoad: 1 | 2 | 3
  /** Short glyph tag for non-color accessibility */
  code: string
}

/**
 * AIHubTools Apple Liquid Glass category palette:
 * - Signature Brand Orange (#FF6B00) for flagship Personal Projects
 * - Warm Amber for Coding Challenges
 * - Emerald for Practical Exercises
 * - Ocean Sky for Video Courses
 * - Royal Indigo for Theoretical Learning
 * - Rose for Assessments & Checkpoints
 * - Cyan for Reading Sessions
 * - Soft Violet for Revision & Spaced Repetition
 * - Frosted Slate Glass for Rest & Reflection
 */
export const CATEGORY_SPECS: Record<ActivityCategory, CategoryVisualSpec> = {
  project: {
    id: 'project',
    label: 'Personal Project',
    shortLabel: 'Project',
    bgHex: '#E05A00',
    textHex: '#FFFFFF',
    mutedHex: '#FFE6D4',
    borderHex: '#FF8A3D',
    glassCard:
      'border-brand-orange/45 bg-gradient-to-br from-brand-orange/[0.22] via-brand-orange/[0.14] to-amber-500/[0.10] text-orange-950 dark:border-brand-orange/45 dark:from-brand-orange/[0.30] dark:via-brand-orange/[0.20] dark:to-orange-600/[0.14] dark:text-orange-50',
    glassBadge:
      'border-brand-orange/40 bg-brand-orange/15 text-orange-700 dark:border-brand-orange/40 dark:bg-brand-orange/22 dark:text-orange-200',
    accentBar: 'bg-brand-orange',
    mutedTextClass: 'text-orange-900/75 dark:text-orange-200/85',
    cognitiveLoad: 3,
    code: 'PRJ',
  },
  coding: {
    id: 'coding',
    label: 'Coding Challenge',
    shortLabel: 'Coding',
    bgHex: '#C96D00',
    textHex: '#FFFFFF',
    mutedHex: '#FDECC8',
    borderHex: '#F59E0B',
    glassCard:
      'border-amber-500/45 bg-gradient-to-br from-amber-500/[0.20] via-amber-500/[0.12] to-orange-500/[0.08] text-amber-950 dark:border-amber-400/40 dark:from-amber-500/[0.26] dark:via-amber-500/[0.18] dark:to-orange-500/[0.12] dark:text-amber-50',
    glassBadge:
      'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/20 dark:text-amber-200',
    accentBar: 'bg-amber-500',
    mutedTextClass: 'text-amber-900/75 dark:text-amber-200/85',
    cognitiveLoad: 3,
    code: 'COD',
  },
  practice: {
    id: 'practice',
    label: 'Practical Exercise',
    shortLabel: 'Practice',
    bgHex: '#0F8A5F',
    textHex: '#FFFFFF',
    mutedHex: '#D1FAE5',
    borderHex: '#34D399',
    glassCard:
      'border-emerald-500/40 bg-gradient-to-br from-emerald-500/[0.18] via-emerald-500/[0.11] to-teal-500/[0.09] text-emerald-950 dark:border-emerald-400/35 dark:from-emerald-500/[0.25] dark:via-emerald-500/[0.16] dark:to-teal-500/[0.12] dark:text-emerald-50',
    glassBadge:
      'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-200',
    accentBar: 'bg-emerald-500',
    mutedTextClass: 'text-emerald-900/75 dark:text-emerald-200/85',
    cognitiveLoad: 2,
    code: 'PRC',
  },
  video: {
    id: 'video',
    label: 'Video Course',
    shortLabel: 'Video',
    bgHex: '#1D6FB8',
    textHex: '#FFFFFF',
    mutedHex: '#D8EEFF',
    borderHex: '#38BDF8',
    glassCard:
      'border-sky-500/40 bg-gradient-to-br from-sky-500/[0.18] via-sky-500/[0.11] to-blue-500/[0.09] text-sky-950 dark:border-sky-400/35 dark:from-sky-500/[0.25] dark:via-sky-500/[0.16] dark:to-blue-500/[0.12] dark:text-sky-50',
    glassBadge:
      'border-sky-500/35 bg-sky-500/15 text-sky-700 dark:border-sky-400/35 dark:bg-sky-500/20 dark:text-sky-200',
    accentBar: 'bg-sky-500',
    mutedTextClass: 'text-sky-900/75 dark:text-sky-200/85',
    cognitiveLoad: 2,
    code: 'VID',
  },
  theory: {
    id: 'theory',
    label: 'Theoretical Learning',
    shortLabel: 'Theory',
    bgHex: '#37429C',
    textHex: '#FFFFFF',
    mutedHex: '#E0E7FF',
    borderHex: '#818CF8',
    glassCard:
      'border-indigo-500/40 bg-gradient-to-br from-indigo-500/[0.18] via-indigo-500/[0.11] to-blue-600/[0.09] text-indigo-950 dark:border-indigo-400/35 dark:from-indigo-500/[0.26] dark:via-indigo-500/[0.16] dark:to-blue-600/[0.12] dark:text-indigo-50',
    glassBadge:
      'border-indigo-500/35 bg-indigo-500/15 text-indigo-700 dark:border-indigo-400/35 dark:bg-indigo-500/20 dark:text-indigo-200',
    accentBar: 'bg-indigo-500',
    mutedTextClass: 'text-indigo-900/75 dark:text-indigo-200/85',
    cognitiveLoad: 2,
    code: 'THY',
  },
  assessment: {
    id: 'assessment',
    label: 'Assessment',
    shortLabel: 'Quiz',
    bgHex: '#B8325A',
    textHex: '#FFFFFF',
    mutedHex: '#FFE4EC',
    borderHex: '#FB7185',
    glassCard:
      'border-rose-500/40 bg-gradient-to-br from-rose-500/[0.18] via-rose-500/[0.11] to-pink-500/[0.09] text-rose-950 dark:border-rose-400/35 dark:from-rose-500/[0.24] dark:via-rose-500/[0.16] dark:to-pink-500/[0.12] dark:text-rose-50',
    glassBadge:
      'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/20 dark:text-rose-200',
    accentBar: 'bg-rose-500',
    mutedTextClass: 'text-rose-900/75 dark:text-rose-200/85',
    cognitiveLoad: 3,
    code: 'ASM',
  },
  reading: {
    id: 'reading',
    label: 'Reading Session',
    shortLabel: 'Reading',
    bgHex: '#147A8F',
    textHex: '#FFFFFF',
    mutedHex: '#CFFAFE',
    borderHex: '#22D3EE',
    glassCard:
      'border-cyan-500/40 bg-gradient-to-br from-cyan-500/[0.18] via-cyan-500/[0.10] to-teal-500/[0.09] text-cyan-950 dark:border-cyan-400/35 dark:from-cyan-500/[0.22] dark:via-cyan-500/[0.14] dark:to-teal-500/[0.12] dark:text-cyan-50',
    glassBadge:
      'border-cyan-500/35 bg-cyan-500/15 text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-500/20 dark:text-cyan-200',
    accentBar: 'bg-cyan-500',
    mutedTextClass: 'text-cyan-900/75 dark:text-cyan-200/85',
    cognitiveLoad: 1,
    code: 'RDG',
  },
  revision: {
    id: 'revision',
    label: 'Revision',
    shortLabel: 'Review',
    bgHex: '#6A4FB3',
    textHex: '#FFFFFF',
    mutedHex: '#EDE9FE',
    borderHex: '#A78BFA',
    glassCard:
      'border-violet-500/40 bg-gradient-to-br from-violet-500/[0.18] via-violet-500/[0.11] to-purple-500/[0.09] text-violet-950 dark:border-violet-400/35 dark:from-violet-500/[0.24] dark:via-violet-500/[0.16] dark:to-purple-500/[0.12] dark:text-violet-50',
    glassBadge:
      'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:border-violet-400/35 dark:bg-violet-500/20 dark:text-violet-200',
    accentBar: 'bg-violet-500',
    mutedTextClass: 'text-violet-900/75 dark:text-violet-200/85',
    cognitiveLoad: 1,
    code: 'REV',
  },
  rest: {
    id: 'rest',
    label: 'Rest & Reflection',
    shortLabel: 'Rest',
    bgHex: '#2B3345',
    textHex: '#E2E8F0',
    mutedHex: '#94A3B8',
    borderHex: '#475569',
    glassCard:
      'border-slate-400/35 bg-white/60 text-slate-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200',
    glassBadge:
      'border-slate-400/35 bg-slate-500/10 text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-300',
    accentBar: 'bg-slate-400 dark:bg-slate-500',
    mutedTextClass: 'text-slate-600 dark:text-slate-400',
    cognitiveLoad: 1,
    code: 'RST',
  },
}

export interface LearningResourceLink {
  title: string
  url: string
  provider: string
  kind: 'course' | 'docs' | 'practice' | 'article' | 'video'
  isFree?: boolean
}

export interface AvailabilityWindow {
  day: DayOfWeek
  enabled: boolean
  /** 24h HH:MM format, e.g. "09:00" */
  startTime: string
  /** 24h HH:MM format, e.g. "12:00" */
  endTime: string
}

export interface UserSchedulingPreferences {
  hoursPerDay: number
  daysPerWeek: number
  availableDays: DayOfWeek[]
  /** Preferred study start hour (0-23), e.g. 9 or 18 */
  preferredStartHour: number
  /** Optional secondary window start hour (0-23) for split study schedules */
  secondaryStartHour?: number
  timezone: string
  targetWeeks: number
  language: string
  pricingPreference: 'free' | 'paid' | 'any'
  constraints?: string[]
  windows?: AvailabilityWindow[]
}

export interface RoadmapPhase {
  id: string
  order: number
  title: string
  summary: string
  startWeek: number
  endWeek: number
  focusSkills: string[]
}

export interface RoadmapMilestone {
  id: string
  phaseId: string
  weekIndex: number
  title: string
  description: string
  deliverable: string
  completed?: boolean
}

export interface LearningSession {
  id: string
  phaseId: string
  weekIndex: number
  dayOfWeek: DayOfWeek
  /** ISO YYYY-MM-DD in the user's schedule calendar */
  date: string
  /** 24h HH:MM */
  startTime: string
  /** 24h HH:MM */
  endTime: string
  durationMinutes: number
  title: string
  subtitle: string
  category: ActivityCategory
  priority: SessionPriority
  cognitiveLoad: 1 | 2 | 3
  dependencies: string[]
  objectives: string[]
  topics: string[]
  courseId?: string
  courseTitle?: string
  courseProvider?: string
  /** Verified AIHubTools catalog page or official course URL */
  courseUrl?: string
  /** Official external URL when courseUrl points to AIHubTools catalog */
  officialUrl?: string
  resources: LearningResourceLink[]
  prerequisites: string[]
  exercises: string[]
  outcomes: string[]
  status: SessionStatus
  notes: string
  completedAt?: string
}

export interface RoadmapWeekSummary {
  weekIndex: number
  startDate: string
  endDate: string
  phaseId: string
  theme: string
  plannedMinutes: number
}

export interface RoadmapCalendar {
  id: string
  version: number
  title: string
  careerObjective: string
  currentLevel: string
  existingSkills: string[]
  startDate: string
  endDate: string
  timezone: string
  language: string
  pricingPreference: 'free' | 'paid' | 'any'
  availability: UserSchedulingPreferences
  dayThemes: Record<DayOfWeek, string>
  phases: RoadmapPhase[]
  milestones: RoadmapMilestone[]
  weeks: RoadmapWeekSummary[]
  sessions: LearningSession[]
  createdAt: string
  updatedAt: string
}

export interface RoadmapStats {
  totalSessions: number
  studySessions: number
  completedSessions: number
  skippedSessions: number
  remainingSessions: number
  completionPct: number
  completedHours: number
  totalPlannedHours: number
  weeklyHoursAvg: number
  completedMilestones: number
  totalMilestones: number
  currentPhaseTitle: string
  estimatedCompletionDate: string
}

/** Strict safety bounds (Sections 16 & 17) */
export const ROADMAP_LIMITS = {
  maxWeeks: 52,
  maxSessions: 600,
  maxPhases: 12,
  maxMilestones: 40,
  maxResourcesPerSession: 6,
  maxNotesChars: 2000,
  maxTitleChars: 140,
  maxSavedPerUser: 5,
  maxPayloadBytes: 260_000,
} as const

export function sanitizePlainText(input: unknown, maxLen = 240): string {
  if (typeof input !== 'string') return ''
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function sanitizeMultilineText(input: unknown, maxLen = 2000): string {
  if (typeof input !== 'string') return ''
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\/?script[^>]*>/gi, '')
    .trim()
    .slice(0, maxLen)
}

export function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m) return null
  const h = Number.parseInt(m[1]!, 10)
  const mins = Number.parseInt(m[2]!, 10)
  if (h < 0 || h > 23 || mins < 0 || mins > 59) return null
  return h * 60 + mins
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 55, Math.round(totalMinutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function formatTime12h(hhmm: string): string {
  const mins = parseTimeToMinutes(hhmm)
  if (mins === null) return hhmm
  const h24 = Math.floor(mins / 60)
  const m = mins % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return m === 0 ? `${h12} ${period}` : `${h12}:${String(m).padStart(2, '0')} ${period}`
}

export function formatDurationCompact(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const hrs = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (rem === 0) return `${hrs}h`
  return `${hrs}h ${rem}m`
}

export function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const ms = Date.parse(`${s}T00:00:00Z`)
  return !Number.isNaN(ms)
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const base = Date.parse(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(base)) return isoDate
  const d = new Date(base + deltaDays * 86_400_000)
  return d.toISOString().slice(0, 10)
}

export function getMondayIso(referenceDate = new Date()): string {
  const d = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate()))
  const day = d.getUTCDay() // 0=Sun, 1=Mon
  const diffToMon = day === 0 ? -6 : 1 - day
  d.setUTCDate(d.getUTCDate() + diffToMon)
  return d.toISOString().slice(0, 10)
}

export function dayOfWeekIndex(day: DayOfWeek): number {
  return DAYS_OF_WEEK.indexOf(day)
}

export function dateToDayOfWeek(isoDate: string): DayOfWeek {
  const ms = Date.parse(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(ms)) return 'monday'
  const jsDay = new Date(ms).getUTCDay() // 0=Sun .. 6=Sat
  const idx = jsDay === 0 ? 6 : jsDay - 1
  return DAYS_OF_WEEK[idx] ?? 'monday'
}

export function sanitizeTimezone(tz: unknown): string {
  const raw = sanitizePlainText(tz, 64)
  if (!raw) return 'UTC'
  try {
    Intl.DateTimeFormat(undefined, { timeZone: raw })
    return raw
  } catch {
    return 'UTC'
  }
}

function sanitizeStringArray(arr: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(arr)) return []
  const out: string[] = []
  for (const item of arr) {
    const clean = sanitizePlainText(item, maxItemLen)
    if (clean && !out.includes(clean)) out.push(clean)
    if (out.length >= maxItems) break
  }
  return out
}

export function validateAndSanitizeRoadmap(raw: unknown): { ok: true; roadmap: RoadmapCalendar } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Roadmap payload must be a JSON object.' }
  }
  const obj = raw as Record<string, unknown>

  const id = sanitizePlainText(obj.id, 64).replace(/[^a-zA-Z0-9_-]/g, '')
  if (!id || id.length < 3) {
    return { ok: false, error: 'Missing or invalid roadmap id.' }
  }

  const title = sanitizePlainText(obj.title, ROADMAP_LIMITS.maxTitleChars)
  const careerObjective = sanitizePlainText(obj.careerObjective, 180)
  if (!title || !careerObjective) {
    return { ok: false, error: 'Roadmap title and careerObjective are required.' }
  }

  const startDate = isValidIsoDate(obj.startDate) ? obj.startDate : getMondayIso()
  const endDate = isValidIsoDate(obj.endDate) ? obj.endDate : addDaysIso(startDate, 83)
  const timezone = sanitizeTimezone(obj.timezone)
  const language = sanitizePlainText(obj.language, 32) || 'English'
  const pricingPreference =
    obj.pricingPreference === 'free' || obj.pricingPreference === 'paid' || obj.pricingPreference === 'any'
      ? obj.pricingPreference
      : 'free'

  const rawAvail = (obj.availability && typeof obj.availability === 'object' ? obj.availability : {}) as Record<string, unknown>
  const availableDaysRaw = Array.isArray(rawAvail.availableDays)
    ? rawAvail.availableDays.filter((d): d is DayOfWeek => typeof d === 'string' && (DAYS_OF_WEEK as readonly string[]).includes(d))
    : []
  const availableDays: DayOfWeek[] =
    availableDaysRaw.length > 0 ? Array.from(new Set(availableDaysRaw)) : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

  const hoursPerDay = Math.max(0.5, Math.min(10, Number(rawAvail.hoursPerDay) || 2))
  const preferredStartHour = Math.max(5, Math.min(21, Math.round(Number(rawAvail.preferredStartHour) || 9)))
  const targetWeeks = Math.max(1, Math.min(ROADMAP_LIMITS.maxWeeks, Math.round(Number(rawAvail.targetWeeks) || 12)))

  const availability: UserSchedulingPreferences = {
    hoursPerDay,
    daysPerWeek: availableDays.length,
    availableDays,
    preferredStartHour,
    secondaryStartHour:
      typeof rawAvail.secondaryStartHour === 'number' &&
      rawAvail.secondaryStartHour >= 6 &&
      rawAvail.secondaryStartHour <= 22
        ? Math.round(rawAvail.secondaryStartHour)
        : undefined,
    timezone,
    targetWeeks,
    language,
    pricingPreference,
    constraints: sanitizeStringArray(rawAvail.constraints, 8, 120),
  }

  const rawThemes = (obj.dayThemes && typeof obj.dayThemes === 'object' ? obj.dayThemes : {}) as Record<string, unknown>
  const dayThemes: Record<DayOfWeek, string> = {
    monday: sanitizePlainText(rawThemes.monday, 48) || 'foundations',
    tuesday: sanitizePlainText(rawThemes.tuesday, 48) || 'core concepts',
    wednesday: sanitizePlainText(rawThemes.wednesday, 48) || 'applied practice',
    thursday: sanitizePlainText(rawThemes.thursday, 48) || 'deep dive',
    friday: sanitizePlainText(rawThemes.friday, 48) || 'hands-on projects',
    saturday: sanitizePlainText(rawThemes.saturday, 48) || 'revision & labs',
    sunday: sanitizePlainText(rawThemes.sunday, 48) || 'rest & reflection',
  }

  if (!Array.isArray(obj.phases) || obj.phases.length === 0) {
    return { ok: false, error: 'Roadmap must include at least one phase.' }
  }

  const phases: RoadmapPhase[] = []
  for (let i = 0; i < Math.min(obj.phases.length, ROADMAP_LIMITS.maxPhases); i++) {
    const p = obj.phases[i] as Record<string, unknown>
    if (!p || typeof p !== 'object') continue
    const pid = sanitizePlainText(p.id, 48) || `phase-${i + 1}`
    const pTitle = sanitizePlainText(p.title, 100) || `Phase ${i + 1}`
    phases.push({
      id: pid,
      order: i + 1,
      title: pTitle,
      summary: sanitizePlainText(p.summary, 280),
      startWeek: Math.max(0, Math.round(Number(p.startWeek) || 0)),
      endWeek: Math.max(0, Math.round(Number(p.endWeek) || 0)),
      focusSkills: sanitizeStringArray(p.focusSkills, 10, 48),
    })
  }
  if (phases.length === 0) {
    return { ok: false, error: 'No valid phases found.' }
  }

  const milestones: RoadmapMilestone[] = []
  if (Array.isArray(obj.milestones)) {
    for (let i = 0; i < Math.min(obj.milestones.length, ROADMAP_LIMITS.maxMilestones); i++) {
      const m = obj.milestones[i] as Record<string, unknown>
      if (!m || typeof m !== 'object') continue
      milestones.push({
        id: sanitizePlainText(m.id, 48) || `ms-${i + 1}`,
        phaseId: sanitizePlainText(m.phaseId, 48) || phases[0]!.id,
        weekIndex: Math.max(0, Math.min(ROADMAP_LIMITS.maxWeeks - 1, Math.round(Number(m.weekIndex) || 0))),
        title: sanitizePlainText(m.title, 120) || `Milestone ${i + 1}`,
        description: sanitizePlainText(m.description, 260),
        deliverable: sanitizePlainText(m.deliverable, 180),
        completed: Boolean(m.completed),
      })
    }
  }

  if (!Array.isArray(obj.sessions) || obj.sessions.length === 0) {
    return { ok: false, error: 'Roadmap must include scheduled sessions.' }
  }
  if (obj.sessions.length > ROADMAP_LIMITS.maxSessions) {
    return { ok: false, error: `Roadmap exceeds maximum allowed sessions (${ROADMAP_LIMITS.maxSessions}).` }
  }

  const seenSessionIds = new Set<string>()
  const sessions: LearningSession[] = []
  for (let i = 0; i < obj.sessions.length; i++) {
    const s = obj.sessions[i] as Record<string, unknown>
    if (!s || typeof s !== 'object') continue
    let sid = sanitizePlainText(s.id, 64).replace(/[^a-zA-Z0-9_-]/g, '')
    if (!sid || seenSessionIds.has(sid)) sid = `sess-${i + 1}`
    seenSessionIds.add(sid)

    const category: ActivityCategory =
      typeof s.category === 'string' && (ACTIVITY_CATEGORIES as readonly string[]).includes(s.category)
        ? (s.category as ActivityCategory)
        : 'theory'
    const priority: SessionPriority =
      typeof s.priority === 'string' && (SESSION_PRIORITIES as readonly string[]).includes(s.priority)
        ? (s.priority as SessionPriority)
        : 'medium'
    const status: SessionStatus =
      typeof s.status === 'string' && (SESSION_STATUSES as readonly string[]).includes(s.status)
        ? (s.status as SessionStatus)
        : 'scheduled'

    const startMin = parseTimeToMinutes(typeof s.startTime === 'string' ? s.startTime : '09:00') ?? 540
    const rawDuration = Math.max(20, Math.min(360, Math.round(Number(s.durationMinutes) || 60)))
    const endMin = Math.min(23 * 60 + 55, startMin + rawDuration)
    const durationMinutes = Math.max(20, endMin - startMin)
    const weekIndex = Math.max(0, Math.min(ROADMAP_LIMITS.maxWeeks - 1, Math.round(Number(s.weekIndex) || 0)))
    const date = isValidIsoDate(s.date) ? s.date : addDaysIso(startDate, weekIndex * 7)
    const dayOfWeek: DayOfWeek =
      typeof s.dayOfWeek === 'string' && (DAYS_OF_WEEK as readonly string[]).includes(s.dayOfWeek)
        ? (s.dayOfWeek as DayOfWeek)
        : dateToDayOfWeek(date)

    const resources: LearningResourceLink[] = []
    if (Array.isArray(s.resources)) {
      for (const r of s.resources.slice(0, ROADMAP_LIMITS.maxResourcesPerSession)) {
        if (!r || typeof r !== 'object') continue
        const rObj = r as Record<string, unknown>
        if (!isSafeHttpUrl(rObj.url)) continue
        const rTitle = sanitizePlainText(rObj.title, 120)
        if (!rTitle) continue
        resources.push({
          title: rTitle,
          url: rObj.url.trim(),
          provider: sanitizePlainText(rObj.provider, 60) || 'AIHubTools',
          kind:
            rObj.kind === 'course' ||
            rObj.kind === 'docs' ||
            rObj.kind === 'practice' ||
            rObj.kind === 'article' ||
            rObj.kind === 'video'
              ? rObj.kind
              : 'course',
          isFree: typeof rObj.isFree === 'boolean' ? rObj.isFree : undefined,
        })
      }
    }

    const cogRaw = Number(s.cognitiveLoad)
    const cognitiveLoad: 1 | 2 | 3 =
      cogRaw === 1 || cogRaw === 2 || cogRaw === 3 ? cogRaw : CATEGORY_SPECS[category].cognitiveLoad

    sessions.push({
      id: sid,
      phaseId: sanitizePlainText(s.phaseId, 48) || phases[0]!.id,
      weekIndex,
      dayOfWeek,
      date,
      startTime: formatMinutesToTime(startMin),
      endTime: formatMinutesToTime(endMin),
      durationMinutes,
      title: sanitizePlainText(s.title, 120) || `Session ${i + 1}`,
      subtitle: sanitizePlainText(s.subtitle, 100),
      category,
      priority,
      cognitiveLoad,
      dependencies: sanitizeStringArray(s.dependencies, 8, 64),
      objectives: sanitizeStringArray(s.objectives, 6, 160),
      topics: sanitizeStringArray(s.topics, 8, 64),
      courseId: sanitizePlainText(s.courseId, 32) || undefined,
      courseTitle: sanitizePlainText(s.courseTitle, 120) || undefined,
      courseProvider: sanitizePlainText(s.courseProvider, 64) || undefined,
      courseUrl: isSafeHttpUrl(s.courseUrl) ? s.courseUrl.trim() : undefined,
      officialUrl: isSafeHttpUrl(s.officialUrl) ? s.officialUrl.trim() : undefined,
      resources,
      prerequisites: sanitizeStringArray(s.prerequisites, 6, 100),
      exercises: sanitizeStringArray(s.exercises, 5, 180),
      outcomes: sanitizeStringArray(s.outcomes, 5, 160),
      status,
      notes: sanitizeMultilineText(s.notes, ROADMAP_LIMITS.maxNotesChars),
      completedAt: typeof s.completedAt === 'string' && !Number.isNaN(Date.parse(s.completedAt)) ? s.completedAt : undefined,
    })
  }

  // Build week summaries deterministically from sessions + phases
  const maxWeekIdx = Math.max(
    targetWeeks - 1,
    ...sessions.map((s) => s.weekIndex),
    0
  )
  const weeks: RoadmapWeekSummary[] = []
  for (let w = 0; w <= Math.min(maxWeekIdx, ROADMAP_LIMITS.maxWeeks - 1); w++) {
    const weekSessions = sessions.filter((s) => s.weekIndex === w)
    const phase =
      phases.find((p) => w >= p.startWeek && w <= p.endWeek) ??
      phases[Math.min(phases.length - 1, Math.floor((w / Math.max(1, maxWeekIdx + 1)) * phases.length))] ??
      phases[0]!
    const existingWeek = Array.isArray(obj.weeks)
      ? (obj.weeks.find((wk) => wk && typeof wk === 'object' && (wk as { weekIndex?: number }).weekIndex === w) as
          | Record<string, unknown>
          | undefined)
      : undefined
    weeks.push({
      weekIndex: w,
      startDate: addDaysIso(startDate, w * 7),
      endDate: addDaysIso(startDate, w * 7 + 6),
      phaseId: phase.id,
      theme: sanitizePlainText(existingWeek?.theme, 80) || phase.title,
      plannedMinutes: weekSessions
        .filter((s) => s.category !== 'rest')
        .reduce((acc, s) => acc + s.durationMinutes, 0),
    })
  }

  const nowIso = new Date().toISOString()
  const roadmap: RoadmapCalendar = {
    id,
    version: Math.max(1, Math.round(Number(obj.version) || 1)),
    title,
    careerObjective,
    currentLevel: sanitizePlainText(obj.currentLevel, 64) || 'Beginner to Intermediate',
    existingSkills: sanitizeStringArray(obj.existingSkills, 20, 48),
    startDate,
    endDate: weeks.length > 0 ? weeks[weeks.length - 1]!.endDate : endDate,
    timezone,
    language,
    pricingPreference,
    availability,
    dayThemes,
    phases,
    milestones,
    weeks,
    sessions,
    createdAt: typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt)) ? obj.createdAt : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt)) ? obj.updatedAt : nowIso,
  }

  const bytes = new TextEncoder().encode(JSON.stringify(roadmap)).length
  if (bytes > ROADMAP_LIMITS.maxPayloadBytes) {
    return { ok: false, error: 'Roadmap payload exceeds size limit.' }
  }

  return { ok: true, roadmap }
}

export function computeRoadmapStats(roadmap: RoadmapCalendar): RoadmapStats {
  const studySessions = roadmap.sessions.filter((s) => s.category !== 'rest')
  const completed = studySessions.filter((s) => s.status === 'completed')
  const skipped = studySessions.filter((s) => s.status === 'skipped')
  const remaining = studySessions.filter((s) => s.status === 'scheduled' || s.status === 'in_progress')

  const totalPlannedMinutes = studySessions.reduce((acc, s) => acc + s.durationMinutes, 0)
  const completedMinutes = completed.reduce((acc, s) => acc + s.durationMinutes, 0)
  const totalWeeks = Math.max(1, roadmap.weeks.length)

  // Determine milestone completion dynamically based on week sessions or explicit flag
  let completedMilestones = 0
  for (const m of roadmap.milestones) {
    if (m.completed) {
      completedMilestones++
      continue
    }
    const upToWeek = studySessions.filter((s) => s.weekIndex <= m.weekIndex && s.phaseId === m.phaseId)
    if (upToWeek.length > 0 && upToWeek.every((s) => s.status === 'completed' || s.status === 'skipped')) {
      completedMilestones++
    }
  }

  const firstPending = remaining[0]
  const currentPhase =
    (firstPending ? roadmap.phases.find((p) => p.id === firstPending.phaseId) : undefined) ??
    roadmap.phases[roadmap.phases.length - 1] ??
    roadmap.phases[0]

  const lastSessionDate =
    roadmap.sessions.reduce((latest, s) => (s.date > latest ? s.date : latest), roadmap.startDate) ||
    roadmap.endDate

  return {
    totalSessions: roadmap.sessions.length,
    studySessions: studySessions.length,
    completedSessions: completed.length,
    skippedSessions: skipped.length,
    remainingSessions: remaining.length,
    completionPct:
      studySessions.length > 0 ? Math.round((completed.length / studySessions.length) * 100) : 0,
    completedHours: Math.round((completedMinutes / 60) * 10) / 10,
    totalPlannedHours: Math.round((totalPlannedMinutes / 60) * 10) / 10,
    weeklyHoursAvg: Math.round((totalPlannedMinutes / 60 / totalWeeks) * 10) / 10,
    completedMilestones,
    totalMilestones: roadmap.milestones.length,
    currentPhaseTitle: currentPhase?.title || 'Foundations',
    estimatedCompletionDate: lastSessionDate,
  }
}

export function computeWeekCompletionPct(roadmap: RoadmapCalendar, weekIndex: number): number {
  const weekStudy = roadmap.sessions.filter((s) => s.weekIndex === weekIndex && s.category !== 'rest')
  if (weekStudy.length === 0) return 0
  const done = weekStudy.filter((s) => s.status === 'completed').length
  return Math.round((done / weekStudy.length) * 100)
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
