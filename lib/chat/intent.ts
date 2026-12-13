/**
 * Pure intent-classification & message-sanitization helpers shared between
 * the AI Career Advisor client (app/chat/page.tsx) and backend routes
 * (app/api/chat/route.ts).
 */

const NEGATION_RE =
  /\b(don['’]?t|do\s+not|never|no|not|stop|without)\s+(want|need|create|make|build|generate|give|show|a|any)?\s*(me\s+)?(a\s+|an\s+|my\s+)?(learning\s+path|roadmap|study\s+plan|learning\s+calendar|calendar|schedule|curriculum)\b/i

const FR_NEGATION_RE =
  /\b(ne\s+veux\s+pas|pas\s+de|sans|ne\s+fais\s+pas|ne\s+cr[eé]e\s+pas)\s+(un\s+|une\s+|de\s+|mon\s+)?(calendrier|plan\s+d['’]apprentissage|parcours|roadmap|emploi\s+du\s+temps)\b/i

const AR_NEGATION_RE = /(لا\s+أريد|لا\s+تعمل|بدون|مش\s+عايز)\s*(خطة\s+تعلم|مسار\s+تعليمي|مسار\s+تعلم|جدول\s+تعلم|خارطة\s+طريق)/i

const META_QUESTION_RE =
  /^\s*(why\s+did\s+you|what\s+is\s+(a|an|the)\s+(roadmap|learning\s+path|study\s+plan|calendar)|how\s+does\s+(the|a|this)\s+(roadmap|calendar|learning\s+path)|explain\s+what\s+(a|an)\s+(roadmap|learning\s+path)|comment\s+fonctionne|qu['’]est[- ]ce\s+qu)/i

const CV_OR_PORTFOLIO_ONLY_RE =
  /\b(ats|rewrite\s+(my\s+)?(cv|resume)|tailor\s+(my\s+)?(cv|resume)|make\s+(my\s+)?(cv|resume)\s+ats|generate\s+(my\s+)?portfolio|build\s+(my\s+)?portfolio)\b/i

const CALENDAR_NOUN_RE =
  /\b(cal(?:en|ne)d[ae]r|weekly\s+schedule|learning\s+schedule|study\s+schedule|learning\s+path|study\s+plan|career\s+roadmap|roadmap|curriculum|emploi\s+du\s+temps|calendrier|parcours\s+d['’]apprentissage|plan\s+d['’]apprentissage)\b/i

const ACTION_VERB_RE =
  /\b(create|make|build|generate|give|show|turn|convert|want|need|do\s+it|plan|design|prepare|start|get|cr[eé]e|cr[eé]er|fais|faire|donne|donner|g[eé]n[eè]re|g[eé]n[eé]rer|veux|besoin)\b/i

const AR_CALENDAR_RE = /(خطة\s+تعلم|مسار\s+تعليمي|مسار\s+تعلم|جدول\s+تعلم|خارطة\s+طريق)/i

/**
 * Detects whether a user message in Career Advisor is asking to create/generate
 * a learning path, roadmap, study plan, or interactive learning calendar.
 *
 * - Rejects negations ("I don't want a roadmap, explain Docker")
 * - Rejects meta/explanatory questions ("What is a learning path?", "Why did you create this roadmap?")
 * - Rejects explicit ATS CV / Portfolio generation requests
 * - Supports both explicit action-verb requests AND concise direct requests
 *   such as "Python learning path" or "Cybersecurity roadmap" (<= 10 words).
 */
export function detectLearningCalendarIntent(rawText: string): {
  matched: boolean
  careerObjective: string
} {
  const text = rawText.trim()
  if (!text || text.length < 4) return { matched: false, careerObjective: '' }

  if (NEGATION_RE.test(text) || FR_NEGATION_RE.test(text) || AR_NEGATION_RE.test(text)) {
    return { matched: false, careerObjective: '' }
  }
  if (META_QUESTION_RE.test(text)) {
    return { matched: false, careerObjective: '' }
  }
  if (CV_OR_PORTFOLIO_ONLY_RE.test(text)) {
    return { matched: false, careerObjective: '' }
  }

  const hasArabicIntent = AR_CALENDAR_RE.test(text)
  const hasCalendarNoun = CALENDAR_NOUN_RE.test(text)
  const hasActionVerb = ACTION_VERB_RE.test(text)
  const wordCount = text.split(/\s+/).filter(Boolean).length

  // Concise direct requests like "Python learning path" or "Full-Stack Developer roadmap"
  const isConciseDirectRequest = hasCalendarNoun && !text.endsWith('?') && wordCount <= 10
  // Explicit action requests like "Create a learning path to become an AI Engineer"
  const isActionRequest = hasCalendarNoun && hasActionVerb

  if (!hasArabicIntent && !isActionRequest && !isConciseDirectRequest) {
    return { matched: false, careerObjective: '' }
  }

  // Extract clean career objective / topic from the prompt
  let objective = text
    .replace(/^.*?\b(?:for|to\s+become|to\s+learn|about|on|in|pour\s+devenir|pour\s+apprendre|pour|en)\b\s*/i, '')
    .replace(/^.*?(?:خطة\s+تعلم|مسار\s+تعليمي|مسار\s+تعلم|جدول\s+تعلم|خارطة\s+طريق)\s*(?:في|لـ|لتعلم|عن)?\s*/i, '')

  // If the "for/to become" prefix wasn't present (e.g. "Python learning path"), strip the nouns & verbs directly
  if (objective === text) {
    objective = text
      .replace(ACTION_VERB_RE, ' ')
      .replace(/\b(a|an|the|me|my|some|un|une|le|la|mon|ma)\b/gi, ' ')
  }

  objective = objective
    .replace(
      /\b(please|for\s+me|based\s+on\s+my\s+cv|from\s+my\s+cv|calendar|weekly\s+schedule|learning\s+schedule|study\s+schedule|learning\s+path|study\s+plan|career\s+roadmap|roadmap|schedule|curriculum|emploi\s+du\s+temps|calendrier|parcours\s+d['’]apprentissage|plan\s+d['’]apprentissage|s['’]il\s+te\s+pla[iî]t|من\s+فضلك)\b/gi,
      ' '
    )
    .replace(/\b\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours)\s*(?:\/|per|a)?\s*day\b/gi, ' ')
    .replace(/\b\d+\s*[- ]?\s*(?:weeks?|months?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:—–\-?!.]+|[\s,:—–\-?!.]+$/g, '')
    .trim()

  return {
    matched: true,
    careerObjective: objective.length >= 2 ? objective.slice(0, 120) : '',
  }
}

/**
 * Accurately detects whether the user is asking for an ATS CV / executive resume
 * rewrite or generation, WITHOUT hijacking normal career questions that merely
 * mention the words "CV", "resume", or "curriculum" (e.g. "What projects should
 * I put on my CV?").
 */
export function detectAtsCvIntent(
  rawText: string,
  options?: { hasCv?: boolean; messageCount?: number }
): boolean {
  const text = rawText.trim()
  if (!text) return false

  // Direct ATS keyword always routes to ATS CV writer
  if (/\bats\b/i.test(text)) return true

  // Explicit rewrite/build/format/tailor CV or resume intent (EN / FR / AR)
  const explicitCvWrite =
    /\b(rewrite|reformat|format|make|build|create|generate|optimize|optimise|tailor|improve|convert|redesign|draft|write|polish|fix|update)\b[^.?!\n]{0,45}\b(cv|resume|curriculum\s+vitae)\b/i.test(
      text
    ) ||
    /\b(cv|resume|curriculum\s+vitae)\b[^.?!\n]{0,30}\b(rewrite|reformat|optimization|optimisation|tailor|template\s+rewrite|1-page)\b/i.test(
      text
    ) ||
    /\b(r[eé][eé]cri\w*|refai\w*|r[eé]dig\w*|optimis\w*|adapt\w*|am[eé]lior\w*|cr[eé]e\w*|g[eé]n[eè]r\w*)\b[^.?!\n]{0,45}\b(cv|curriculum\s+vitae)\b/i.test(
      text
    ) ||
    /(كتابة|إعادة\s+كتابة|تحسين|تعديل|إنشاء|تنظيم)\s*.{0,25}(سيرة\s+ذاتية|cv|سيفي)/i.test(text)

  if (explicitCvWrite) return true

  // When the user just attached a CV and asks to analyze/review/rewrite it directly
  if (
    options?.hasCv &&
    (options.messageCount ?? 0) <= 4 &&
    /\b(analyse|analyze|review|audit|check|fix|improve|rewrite|tailor|score)\b[^.?!\n]{0,35}\b(cv|resume|attached)\b/i.test(
      text
    )
  ) {
    return true
  }

  return false
}

/**
 * Extracts explicit study-schedule preferences from natural-language chat text
 * (e.g. "1.5h per day in 3month no weekend with free courses").
 */
export function parseSchedulePreferencesFromText(text: string): {
  hoursPerDay: number
  targetWeeks: number
  availableDays: Array<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>
  pricingPreference: 'free' | 'paid' | 'any'
} {
  const hrsMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\s*(?:\/|per|a)?\s*(?:day|jour)?/i)
  const minsMatch = !hrsMatch ? text.match(/(\d{2,3})\s*(?:min|mins|minutes?)\s*(?:\/|per|a)?\s*(?:day|jour)/i) : null
  const hoursPerDay = hrsMatch?.[1]
    ? Math.max(0.5, Math.min(8, Number.parseFloat(hrsMatch[1]) || 2))
    : minsMatch?.[1]
      ? Math.max(0.5, Math.min(8, Math.round((Number.parseInt(minsMatch[1], 10) / 60) * 2) / 2))
      : 2

  const monthsMatch = text.match(/(\d+)\s*[- ]?\s*(?:months?|mois)/i)
  const weeksMatch = text.match(/(\d+)\s*[- ]?\s*(?:weeks?|semaines?)/i)
  const targetWeeks = weeksMatch?.[1]
    ? Math.max(2, Math.min(24, Number.parseInt(weeksMatch[1], 10) || 8))
    : monthsMatch?.[1]
      ? Math.max(4, Math.min(24, (Number.parseInt(monthsMatch[1], 10) || 2) * 4))
      : 8

  const noWeekend =
    /\b(no\s+week[- ]?ends?|without\s+week[- ]?ends?|week\s*days?\s+only|mon(?:day)?\s*(?:to|-|–)\s*fri(?:day)?|pas\s+de\s+week[- ]?end|sans\s+week[- ]?end)\b|بدون\s+(?:نهاية\s+الأسبوع|ويك\s*اند)/i.test(
      text
    )
  const everyDay = /\b(every\s+day|7\s*days?|all\s+week|tous\s+les\s+jours)\b/i.test(text)
  const availableDays: Array<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'> =
    noWeekend
      ? ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
      : everyDay
        ? ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
        : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

  const wantsFree = /\b(free|gratuit|gratuits|no\s+cost)\b|مجاني|مجانية/i.test(text)
  const wantsPaid = /\b(paid|payant|payants)\b/i.test(text)
  const wantsMix = /\b(mix|both|free\s+and\s+paid)\b/i.test(text)
  const pricingPreference: 'free' | 'paid' | 'any' =
    wantsMix || (wantsFree && wantsPaid) ? 'any' : wantsPaid && !wantsFree ? 'paid' : 'free'

  return { hoursPerDay, targetWeeks, availableDays, pricingPreference }
}

/**
 * Strips client-only interactive artifact tokens ([[roadmap-calendar:...]] and
 * [[portfolio:...]]) before sending assistant history back to /api/chat so
 * server HMAC signatures (`sig`) remain 100% valid across follow-up turns.
 */
export function stripClientUiTokens(content: string): string {
  return content
    .replace(/\n*\[\[roadmap-calendar:[^\]]+\]\]/g, '')
    .replace(/\n*\[\[portfolio:[^\]]+\]\]/g, '')
    .trimEnd()
}
