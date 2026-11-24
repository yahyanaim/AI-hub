import type { Application, LearningTrack, Program } from '@/types/mentoring'
import { computeWeightedScore } from '@/lib/server/mentoring/validation'

export interface SmartEvaluationResult {
  applicationId: string
  suggestedScores: Record<string, number>
  suggestedWeightedScore: number
  tier: 'A' | 'B' | 'C'
  tierLabel: string
  confidencePct: number
  strengths: string[]
  flags: string[]
  factorBreakdown: {
    motivation: number
    readiness: number
    commitment: number
    impact: number
  }
}

const DOMAIN_KEYWORDS = [
  'network',
  'cisco',
  'ccna',
  'ccst',
  'cybersecurity',
  'security',
  'cloud',
  'azure',
  'aws',
  'python',
  'automation',
  'linux',
  'routing',
  'switching',
  'devops',
  'ai',
  'data',
  'certification',
  'engineer',
  'project',
  'lab',
  'morocco',
  'career',
  'community',
]

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10))
}

function scoreMotivation(text: string): { score: number; strengths: string[]; flags: string[] } {
  const strengths: string[] = []
  const flags: string[] = []
  const clean = text.trim()
  if (!clean) {
    flags.push('No motivation essay provided')
    return { score: 2, strengths, flags }
  }
  const words = clean.split(/\s+/).filter(Boolean)
  const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))).size
  const lexicalRatio = words.length > 0 ? uniqueWords / words.length : 0

  let score = 4.0
  // Word depth curve (ideal 40..250 words)
  if (words.length >= 60) {
    score += 2.5
    strengths.push(`Detailed motivation statement (${words.length} words)`)
  } else if (words.length >= 30) {
    score += 1.5
  } else {
    flags.push(`Brief motivation statement (${words.length} words)`)
  }

  // Domain relevance hits
  const lower = clean.toLowerCase()
  const domainHits = DOMAIN_KEYWORDS.filter((kw) => lower.includes(kw)).length
  if (domainHits >= 4) {
    score += 2.2
    strengths.push('Strong technical & career goal specificity')
  } else if (domainHits >= 2) {
    score += 1.2
  }

  // Lexical diversity (penalize repetitive copy-paste spam)
  if (lexicalRatio >= 0.55) {
    score += 1.3
  } else if (lexicalRatio < 0.35 && words.length > 15) {
    score -= 2.0
    flags.push('High word repetition detected in motivation text')
  }

  return { score: clamp(score, 1, 10), strengths, flags }
}

function scoreReadiness(
  app: Application,
  track?: LearningTrack | null
): { score: number; strengths: string[]; flags: string[] } {
  const strengths: string[] = []
  const flags: string[] = []
  let score = 5.0

  const applicantLevel = String(app.answers.skill_level ?? '').toLowerCase()
  const trackLevel = track?.skillLevel ?? 'all_levels'

  if (trackLevel === 'all_levels' || !applicantLevel) {
    score += 1.5
  } else if (applicantLevel === trackLevel) {
    score += 2.5
    strengths.push(`Skill level (${applicantLevel}) matches track target`)
  } else if (
    (trackLevel === 'beginner' && (applicantLevel === 'intermediate' || applicantLevel === 'advanced')) ||
    (trackLevel === 'intermediate' && applicantLevel === 'advanced')
  ) {
    score += 2.2
    strengths.push(`Exceeds baseline readiness (${applicantLevel} for ${trackLevel} track)`)
  } else if (trackLevel === 'advanced' && applicantLevel === 'beginner') {
    score -= 1.5
    flags.push('Beginner background applying for an advanced track')
  } else {
    score += 1.0
  }

  if (app.documentIds.length > 0 || Boolean(app.answers.cv_file)) {
    score += 1.5
    strengths.push('Supporting CV/resume attached')
  }
  if (typeof app.answers.linkedin_url === 'string' && app.answers.linkedin_url.trim()) {
    score += 1.0
    strengths.push('Portfolio or LinkedIn profile provided')
  }
  if (typeof app.answers.institution === 'string' && app.answers.institution.trim()) {
    score += 0.5
  }

  return { score: clamp(score, 1, 10), strengths, flags }
}

function scoreCommitment(app: Application): { score: number; strengths: string[]; flags: string[] } {
  const strengths: string[] = []
  const flags: string[] = []
  const rawHours = Number(app.answers.weekly_hours ?? 0)
  if (!Number.isFinite(rawHours) || rawHours <= 0) {
    flags.push('Weekly study hours not specified')
    return { score: 4.5, strengths, flags }
  }
  if (rawHours >= 8 && rawHours <= 25) {
    strengths.push(`Strong realistic study commitment (${rawHours}h/week)`)
    return { score: 9.2, strengths, flags }
  }
  if (rawHours >= 6 && rawHours < 8) {
    strengths.push(`Meets minimum recommended commitment (${rawHours}h/week)`)
    return { score: 7.5, strengths, flags }
  }
  if (rawHours > 25 && rawHours <= 40) {
    return { score: 8.0, strengths, flags }
  }
  if (rawHours > 40) {
    flags.push(`Unusually high weekly hours claimed (${rawHours}h/week)`)
    return { score: 6.5, strengths, flags }
  }
  flags.push(`Low weekly availability (${rawHours}h/week, recommended >= 6h)`)
  return { score: 4.0, strengths, flags }
}

function scoreImpact(
  app: Application,
  program: Program
): { score: number; strengths: string[]; flags: string[] } {
  const strengths: string[] = []
  const flags: string[] = []
  let score = 5.5

  const eligibleCountries = (program.eligibleCountries || []).map((c) => c.toLowerCase())
  const appCountry = (app.applicantCountry || '').toLowerCase()
  if (
    eligibleCountries.length === 0 ||
    eligibleCountries.includes('global') ||
    eligibleCountries.some((c) => appCountry.includes(c) || c.includes(appCountry))
  ) {
    score += 2.0
    strengths.push(`Eligible country match (${app.applicantCountry})`)
  } else {
    score -= 2.0
    flags.push(`Country "${app.applicantCountry}" is outside target list (${program.eligibleCountries.join(', ')})`)
  }

  const status = String(app.answers.current_status ?? '').toLowerCase()
  if (status === 'student' || status === 'graduate' || status === 'job_seeker') {
    score += 1.5
    strengths.push(`High-impact beneficiary profile (${status.replace(/_/g, ' ')})`)
  } else if (status) {
    score += 0.8
  }

  if (app.userId) {
    score += 0.8
    strengths.push('Verified AIHubTools member account')
  }

  return { score: clamp(score, 1, 10), strengths, flags }
}

/**
 * Deterministic, transparent, zero-cost Multi-Factor Candidate Evaluation Engine.
 * Assists human reviewers with pre-scored rubric suggestions — NEVER auto-rejects.
 */
export function evaluateApplicationSmart(
  app: Application,
  program: Program,
  track?: LearningTrack | null
): SmartEvaluationResult {
  const mot = scoreMotivation(String(app.answers.motivation ?? ''))
  const rdy = scoreReadiness(app, track)
  const cmt = scoreCommitment(app)
  const imp = scoreImpact(app, program)

  const strengths = [...mot.strengths, ...rdy.strengths, ...cmt.strengths, ...imp.strengths]
  const flags = [...mot.flags, ...rdy.flags, ...cmt.flags, ...imp.flags]

  const suggestedScores: Record<string, number> = {}
  for (const crit of program.evaluationCriteria) {
    const key = `${crit.id} ${crit.name}`.toLowerCase()
    let base10 = 7.0
    if (key.includes('motiv') || key.includes('goal') || key.includes('career')) {
      base10 = mot.score
    } else if (key.includes('readi') || key.includes('tech') || key.includes('academ') || key.includes('skill')) {
      base10 = rdy.score
    } else if (key.includes('commit') || key.includes('avail') || key.includes('hour')) {
      base10 = cmt.score
    } else if (key.includes('impact') || key.includes('commun') || key.includes('eligib')) {
      base10 = imp.score
    } else {
      base10 = (mot.score + rdy.score + cmt.score + imp.score) / 4
    }
    const scaled = clamp((base10 / 10) * crit.maxScore, 0, crit.maxScore)
    suggestedScores[crit.id] = Math.round(scaled * 2) / 2 // clean 0.5 increments
  }

  const computed = computeWeightedScore(program.evaluationCriteria, suggestedScores)
  const suggestedWeightedScore = computed.ok ? computed.weightedScore : 0

  const tier: 'A' | 'B' | 'C' =
    suggestedWeightedScore >= 80 ? 'A' : suggestedWeightedScore >= 60 ? 'B' : 'C'
  const tierLabel =
    tier === 'A'
      ? 'Tier A — Strong Fit'
      : tier === 'B'
      ? 'Tier B — Solid Fit'
      : 'Tier C — Needs Careful Review'

  // Confidence based on how many informative signals were provided
  let signals = 0
  if (String(app.answers.motivation ?? '').trim().length >= 30) signals += 30
  if (app.answers.skill_level) signals += 20
  if (Number(app.answers.weekly_hours ?? 0) > 0) signals += 20
  if (app.applicantCountry) signals += 15
  if (app.documentIds.length > 0 || app.answers.linkedin_url) signals += 15

  return {
    applicationId: app.id,
    suggestedScores,
    suggestedWeightedScore,
    tier,
    tierLabel,
    confidencePct: Math.min(100, signals),
    strengths: strengths.slice(0, 5),
    flags: flags.slice(0, 4),
    factorBreakdown: {
      motivation: mot.score,
      readiness: rdy.score,
      commitment: cmt.score,
      impact: imp.score,
    },
  }
}
