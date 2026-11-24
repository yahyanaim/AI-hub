import type {
  Beneficiary,
  LearningTrack,
  MaskedVoucher,
  Program,
} from '@/types/mentoring'

export type AllocationPhase =
  | 'track_dedicated'
  | 'fairness_quota'
  | 'max_utility'
  | 'waitlist'
  | 'ineligible'
  | 'already_assigned'

export interface ORCandidateEvaluation {
  beneficiaryId: string
  fullName: string
  email: string
  country: string
  trackId: string
  trackName: string
  progressPct: number
  attendancePct: number
  assessmentScore: number
  mentorApprovedForVoucher: boolean
  /** Multi-criteria TOPSIS closeness score (0..100) */
  topsisScore: number
  /** Logistic expected certification exam pass probability (0..100%) */
  expectedPassProbPct: number
  /** Operations Research objective contribution = TOPSIS * P(pass) (0..100) */
  expectedValue: number
  eligible: boolean
  ineligibleReasons: string[]
  orRank: number
  recommended: boolean
  recommendedVoucherId?: string
  recommendedVoucherMasked?: string
  allocationPhase: AllocationPhase
}

export interface OptimalVoucherAssignment {
  beneficiaryId: string
  beneficiaryName: string
  voucherId: string
  maskedCode: string
  trackId: string
  topsisScore: number
  expectedPassProbPct: number
  expectedValue: number
  phase: 'track_dedicated' | 'fairness_quota' | 'max_utility'
}

export interface ORVoucherOptimizationResult {
  programId: string
  programTitle: string
  rankedCandidates: ORCandidateEvaluation[]
  assignments: OptimalVoucherAssignment[]
  summary: {
    totalBeneficiaries: number
    eligibleCount: number
    availableVouchers: number
    recommendedCount: number
    expectedCertifiedGraduates: number
    avgPassProbPct: number
    avgTopsisScore: number
    tracksCovered: number
  }
}

/**
 * Operations Research Weights for MCDA-TOPSIS Voucher Prioritization:
 * Sum = 1.00 across 5 normalized decision criteria.
 */
const TOPSIS_WEIGHTS = {
  progress: 0.3,
  attendance: 0.2,
  assessment: 0.3,
  mentorApproval: 0.15,
  readinessSignal: 0.05,
} as const

/**
 * Logistic pass-probability curve P(pass_i) in [0, 1] estimated from
 * assessment score (50%), course progress (35%), and mentoring attendance (15%).
 * Calibrated so a 62 composite yields ~50% pass odds, 85 yields ~86%, 95 yields ~93%.
 */
export function estimateExamPassProbability(
  progressPct: number,
  attendancePct: number,
  assessmentScore: number
): number {
  const composite = 0.5 * assessmentScore + 0.35 * progressPct + 0.15 * attendancePct
  const z = 0.08 * (composite - 62)
  const prob = 1 / (1 + Math.exp(-z))
  return Math.max(0.01, Math.min(0.99, prob))
}

function checkHardEligibility(
  b: Beneficiary,
  program: Program
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = []
  const rules = program.voucherEligibilityRules
  if (b.status === 'dropped') reasons.push('Dropped from cohort')
  if (b.voucherId) reasons.push('Already holds an assigned voucher')
  if (b.progressPct < rules.minCompletionPct) {
    reasons.push(`Progress ${b.progressPct}% < min ${rules.minCompletionPct}%`)
  }
  if (b.attendancePct < rules.minAttendancePct) {
    reasons.push(`Attendance ${b.attendancePct}% < min ${rules.minAttendancePct}%`)
  }
  if (b.assessmentScore < rules.minAssessmentScore) {
    reasons.push(`Assessment ${b.assessmentScore}% < min ${rules.minAssessmentScore}%`)
  }
  if (rules.requireMentorApproval && !b.mentorApprovedForVoucher) {
    reasons.push('Awaiting mentor voucher approval')
  }
  return { eligible: reasons.length === 0, reasons }
}

/**
 * Computes TOPSIS closeness coefficients C_i* in [0, 1] across the cohort.
 * Uses Euclidean L2 normalization against both ideal best (A+) and ideal worst (A-).
 */
function computeTopsisScores(beneficiaries: Beneficiary[]): Map<string, number> {
  const result = new Map<string, number>()
  if (beneficiaries.length === 0) return result

  // Include theoretical anchor bounds (0 and 100) so single-scholar or
  // uniform cohorts still produce calibrated absolute TOPSIS scores.
  const rows = beneficiaries.map((b) => {
    const readinessSignal = (b.email ? 50 : 0) + (b.userId ? 50 : 0)
    return {
      id: b.id,
      vec: [
        Math.max(0, Math.min(100, b.progressPct)),
        Math.max(0, Math.min(100, b.attendancePct)),
        Math.max(0, Math.min(100, b.assessmentScore)),
        b.mentorApprovedForVoucher ? 100 : 0,
        readinessSignal,
      ],
    }
  })

  const weights = [
    TOPSIS_WEIGHTS.progress,
    TOPSIS_WEIGHTS.attendance,
    TOPSIS_WEIGHTS.assessment,
    TOPSIS_WEIGHTS.mentorApproval,
    TOPSIS_WEIGHTS.readinessSignal,
  ]
  const m = weights.length

  // L2 norm per criterion (anchored with ideal 100 to avoid divide-by-zero)
  const norms = new Array<number>(m).fill(1)
  for (let j = 0; j < m; j++) {
    let sumSq = 100 * 100 // ideal anchor
    for (const r of rows) {
      const val = r.vec[j] ?? 0
      sumSq += val * val
    }
    norms[j] = Math.sqrt(sumSq) || 1
  }

  // Weighted normalized ideal best A+ (at 100) and ideal worst A- (at 0)
  const idealBest = weights.map((w, j) => (w * 100) / (norms[j] ?? 1))
  const idealWorst = new Array<number>(m).fill(0)

  for (const r of rows) {
    let dPlusSq = 0
    let dMinusSq = 0
    for (let j = 0; j < m; j++) {
      const w = weights[j] ?? 0
      const x = r.vec[j] ?? 0
      const norm = norms[j] ?? 1
      const vij = (w * x) / norm
      dPlusSq += (vij - (idealBest[j] ?? 0)) ** 2
      dMinusSq += (vij - (idealWorst[j] ?? 0)) ** 2
    }
    const dPlus = Math.sqrt(dPlusSq)
    const dMinus = Math.sqrt(dMinusSq)
    const closeness = dPlus + dMinus > 0 ? dMinus / (dPlus + dMinus) : 0
    result.set(r.id, Math.round(closeness * 1000) / 10) // 0..100 with 0.1 precision
  }

  return result
}

/**
 * Operations Research Optimal Voucher Allocator:
 * Combines MCDA-TOPSIS ranking, Logistic Expected Exam Pass Probability,
 * Hard Eligibility Constraints, Track-Dedicated Matching, and Fairness Quotas
 * to maximize expected certified graduates under voucher scarcity.
 */
export function optimizeVoucherAllocation(input: {
  program: Program
  tracks: LearningTrack[]
  beneficiaries: Beneficiary[]
  vouchers: MaskedVoucher[]
}): ORVoucherOptimizationResult {
  const { program, tracks, beneficiaries, vouchers } = input
  const programBeneficiaries = beneficiaries.filter((b) => b.programId === program.id)
  const availableVouchers = vouchers.filter(
    (v) => v.programId === program.id && v.status === 'available' && !v.beneficiaryId
  )
  const trackNameMap = new Map(tracks.map((t) => [t.id, t.name]))
  const topsisMap = computeTopsisScores(programBeneficiaries)

  // Step 1: Score every scholar with TOPSIS + Expected Exam Pass Probability
  const evaluated: ORCandidateEvaluation[] = programBeneficiaries.map((b) => {
    const elig = checkHardEligibility(b, program)
    const topsisScore = topsisMap.get(b.id) ?? 0
    const passProb = estimateExamPassProbability(
      b.progressPct,
      b.attendancePct,
      b.assessmentScore
    )
    const expectedPassProbPct = Math.round(passProb * 1000) / 10
    const expectedValue = Math.round((topsisScore / 100) * passProb * 1000) / 10
    return {
      beneficiaryId: b.id,
      fullName: b.fullName,
      email: b.email,
      country: b.country,
      trackId: b.trackId,
      trackName: trackNameMap.get(b.trackId) || b.trackId,
      progressPct: b.progressPct,
      attendancePct: b.attendancePct,
      assessmentScore: b.assessmentScore,
      mentorApprovedForVoucher: b.mentorApprovedForVoucher,
      topsisScore,
      expectedPassProbPct,
      expectedValue,
      eligible: elig.eligible,
      ineligibleReasons: elig.reasons,
      orRank: 0,
      recommended: false,
      allocationPhase: b.voucherId
        ? 'already_assigned'
        : elig.eligible
          ? 'waitlist'
          : 'ineligible',
    }
  })

  // Sort eligible candidates first by Expected Value (desc), then TOPSIS (desc)
  evaluated.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
    if (b.expectedValue !== a.expectedValue) return b.expectedValue - a.expectedValue
    return b.topsisScore - a.topsisScore
  })
  evaluated.forEach((c, idx) => {
    c.orRank = idx + 1
  })

  // Step 2: Constrained 0-1 Allocation (Track-Dedicated -> Fairness Quota -> Max Expected Value)
  const assignments: OptimalVoucherAssignment[] = []
  const assignedBeneficiaries = new Set<string>()
  const usedVouchers = new Set<string>()
  const assignedByTrack = new Map<string, number>()
  const assignedByCountry = new Map<string, number>()

  const trackScopedVouchers = availableVouchers.filter((v) => Boolean(v.trackId))
  const generalVouchers = availableVouchers.filter((v) => !v.trackId)

  const commitAssignment = (
    cand: ORCandidateEvaluation,
    voucher: MaskedVoucher,
    phase: OptimalVoucherAssignment['phase']
  ) => {
    assignedBeneficiaries.add(cand.beneficiaryId)
    usedVouchers.add(voucher.id)
    cand.recommended = true
    cand.recommendedVoucherId = voucher.id
    cand.recommendedVoucherMasked = voucher.maskedCode
    cand.allocationPhase = phase
    assignedByTrack.set(cand.trackId, (assignedByTrack.get(cand.trackId) ?? 0) + 1)
    const cKey = (cand.country || 'unknown').toLowerCase()
    assignedByCountry.set(cKey, (assignedByCountry.get(cKey) ?? 0) + 1)
    assignments.push({
      beneficiaryId: cand.beneficiaryId,
      beneficiaryName: cand.fullName,
      voucherId: voucher.id,
      maskedCode: voucher.maskedCode,
      trackId: cand.trackId,
      topsisScore: cand.topsisScore,
      expectedPassProbPct: cand.expectedPassProbPct,
      expectedValue: cand.expectedValue,
      phase,
    })
  }

  // Phase 1: Match track-dedicated vouchers to the highest expected-value eligible scholars in that track
  for (const v of trackScopedVouchers) {
    const best = evaluated.find(
      (c) => c.eligible && !assignedBeneficiaries.has(c.beneficiaryId) && c.trackId === v.trackId
    )
    if (best) commitAssignment(best, v, 'track_dedicated')
  }

  // Phase 2: Track Fairness Quota — ensure every track with eligible scholars receives at least 1
  // voucher before allocating surplus general vouchers purely globally.
  const distinctEligibleTracks = Array.from(
    new Set(evaluated.filter((c) => c.eligible).map((c) => c.trackId))
  )
  for (const trackId of distinctEligibleTracks) {
    if ((assignedByTrack.get(trackId) ?? 0) > 0) continue
    const nextGeneral = generalVouchers.find((v) => !usedVouchers.has(v.id))
    if (!nextGeneral) break
    const bestInTrack = evaluated.find(
      (c) => c.eligible && !assignedBeneficiaries.has(c.beneficiaryId) && c.trackId === trackId
    )
    if (bestInTrack) commitAssignment(bestInTrack, nextGeneral, 'fairness_quota')
  }

  // Phase 3: Allocate remaining general vouchers by maximizing Expected Value + bounded diversity tie-breaker
  for (const v of generalVouchers) {
    if (usedVouchers.has(v.id)) continue
    let bestCand: ORCandidateEvaluation | null = null
    let bestObjective = -Infinity
    for (const c of evaluated) {
      if (!c.eligible || assignedBeneficiaries.has(c.beneficiaryId)) continue
      const cKey = (c.country || 'unknown').toLowerCase()
      const diversityBonus = 2.0 / (1 + (assignedByCountry.get(cKey) ?? 0)) // <= 2.0 pts tie-breaker
      const objective = c.expectedValue + diversityBonus
      if (objective > bestObjective) {
        bestObjective = objective
        bestCand = c
      }
    }
    if (!bestCand) break
    commitAssignment(bestCand, v, 'max_utility')
  }

  const expectedCertifiedGraduates =
    Math.round(
      assignments.reduce((sum, a) => sum + a.expectedPassProbPct / 100, 0) * 100
    ) / 100
  const avgPassProbPct =
    assignments.length > 0
      ? Math.round(
          (assignments.reduce((sum, a) => sum + a.expectedPassProbPct, 0) / assignments.length) *
            10
        ) / 10
      : 0
  const avgTopsisScore =
    assignments.length > 0
      ? Math.round(
          (assignments.reduce((sum, a) => sum + a.topsisScore, 0) / assignments.length) * 10
        ) / 10
      : 0

  return {
    programId: program.id,
    programTitle: program.title,
    rankedCandidates: evaluated,
    assignments,
    summary: {
      totalBeneficiaries: programBeneficiaries.length,
      eligibleCount: evaluated.filter((c) => c.eligible).length,
      availableVouchers: availableVouchers.length,
      recommendedCount: assignments.length,
      expectedCertifiedGraduates,
      avgPassProbPct,
      avgTopsisScore,
      tracksCovered: assignedByTrack.size,
    },
  }
}
