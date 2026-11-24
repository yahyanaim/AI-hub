import type {
  Application,
  Beneficiary,
  LearningTrack,
  MaskedVoucher,
  Program,
} from '@/types/mentoring'
import { evaluateApplicationSmart } from '@/lib/server/mentoring/evaluator'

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

/* ============================================================================
 * STAGE 1: OPERATIONS RESEARCH OPTIMAL FORMULAIRE APPLICANT SELECTOR
 * ============================================================================
 * Applies MCDA-TOPSIS + Logistic Completion Probability + Constrained 0-1
 * Track-Capacity Allocation directly on Application Form (Formulaire) answers.
 */

export type ApplicantORPhase =
  | 'fairness_quota'
  | 'max_utility'
  | 'waitlist'
  | 'ineligible'
  | 'already_decided'

export interface ORApplicantEvaluation {
  applicationId: string
  referenceCode: string
  applicantName: string
  applicantEmail: string
  country: string
  trackId: string
  trackName: string
  currentStatus: Application['status']
  tier: 'A' | 'B' | 'C'
  /** Multi-criteria TOPSIS closeness score from formulaire factors (0..100) */
  topsisScore: number
  /** Manual reviewer score if scored (0..100), otherwise null */
  manualScorePct: number | null
  /** Blended utility score (0..100) */
  blendedScore: number
  /** Logistic expected cohort completion & readiness probability (0..100%) */
  completionProbPct: number
  /** Expected Value = blendedScore * (completionProbPct / 100) */
  expectedValue: number
  eligible: boolean
  ineligibleReasons: string[]
  recommended: boolean
  allocationPhase: ApplicantORPhase
  rank: number
  strengths: string[]
  flags: string[]
}

export interface ORApplicantSelectionPlan {
  programId: string
  programTitle: string
  rankedApplicants: ORApplicantEvaluation[]
  selectedApplicationIds: string[]
  summary: {
    totalApplications: number
    pendingCount: number
    eligibleCount: number
    remainingSeats: number
    recommendedCount: number
    expectedCompletions: number
    avgCompletionProbPct: number
    avgTopsisScore: number
    tracksCovered: number
  }
}

const APPLICANT_TOPSIS_WEIGHTS = {
  motivation: 0.30,
  readiness: 0.30,
  commitment: 0.25,
  impact: 0.15,
} as const

/**
 * Logistic completion probability model from formulaire factor scores (0..100).
 * Weights commitment (40%), readiness (35%), and motivation (25%).
 */
export function estimateCohortCompletionProbability(
  commitmentPct: number,
  readinessPct: number,
  motivationPct: number
): number {
  const composite = 0.40 * commitmentPct + 0.35 * readinessPct + 0.25 * motivationPct
  const z = 0.075 * (composite - 58)
  const prob = 1 / (1 + Math.exp(-z))
  return Math.max(0.05, Math.min(0.98, prob))
}

function computeApplicantTopsisScores(
  rows: Array<{ id: string; vec: [number, number, number, number] }>
): Map<string, number> {
  const result = new Map<string, number>()
  if (rows.length === 0) return result

  const weights = [
    APPLICANT_TOPSIS_WEIGHTS.motivation,
    APPLICANT_TOPSIS_WEIGHTS.readiness,
    APPLICANT_TOPSIS_WEIGHTS.commitment,
    APPLICANT_TOPSIS_WEIGHTS.impact,
  ]
  const m = weights.length

  const norms = new Array<number>(m).fill(1)
  for (let j = 0; j < m; j++) {
    let sumSq = 100 * 100
    for (const r of rows) {
      const val = r.vec[j] ?? 0
      sumSq += val * val
    }
    norms[j] = Math.sqrt(sumSq) || 1
  }

  const idealBest = weights.map((w, j) => (w * 100) / (norms[j] ?? 1))

  for (const r of rows) {
    let dPlusSq = 0
    let dMinusSq = 0
    for (let j = 0; j < m; j++) {
      const w = weights[j] ?? 0
      const x = r.vec[j] ?? 0
      const norm = norms[j] ?? 1
      const vij = (w * x) / norm
      dPlusSq += (vij - (idealBest[j] ?? 0)) ** 2
      dMinusSq += vij * vij
    }
    const dPlus = Math.sqrt(dPlusSq)
    const dMinus = Math.sqrt(dMinusSq)
    const closeness = dPlus + dMinus > 0 ? dMinus / (dPlus + dMinus) : 0
    result.set(r.id, Math.round(closeness * 1000) / 10)
  }

  return result
}

const PENDING_APP_STATUSES = new Set<Application['status']>([
  'submitted',
  'under_review',
  'shortlisted',
  'waitlisted',
])

/**
 * Operations Research Optimal Formulaire Applicant Selector (Stage 1):
 * Ranks and selects the optimal subset of applicants directly from their
 * formulaire answers, respecting per-track seat caps, total program capacity,
 * track fairness quotas, and regional diversity tie-breaking.
 */
export function optimizeApplicantSelection(input: {
  program: Program
  tracks: LearningTrack[]
  applications: Application[]
  beneficiaries: Beneficiary[]
}): ORApplicantSelectionPlan {
  const { program, tracks, applications, beneficiaries } = input
  const programTracks = tracks.filter((t) => t.programId === program.id)
  const trackMap = new Map(programTracks.map((t) => [t.id, t]))

  const programApps = applications.filter((a) => a.programId === program.id)
  const programBens = beneficiaries.filter(
    (b) => b.programId === program.id && b.status !== 'dropped'
  )

  const enrolledEmails = new Set(programBens.map((b) => b.email.trim().toLowerCase()))
  const enrolledUserIds = new Set(
    programBens.map((b) => b.userId?.trim().toLowerCase()).filter(Boolean) as string[]
  )

  // Compute remaining seats per track and overall
  const acceptedByTrack = new Map<string, number>()
  let totalAccepted = 0
  for (const a of programApps) {
    if (a.status === 'accepted') {
      totalAccepted++
      acceptedByTrack.set(a.trackId, (acceptedByTrack.get(a.trackId) ?? 0) + 1)
    }
  }
  const remainingTrackSeats = new Map<string, number>()
  for (const t of programTracks) {
    const used = acceptedByTrack.get(t.id) ?? 0
    remainingTrackSeats.set(t.id, Math.max(0, t.availableSeats - used))
  }
  const remainingProgramSeats = Math.max(0, program.totalSeats - totalAccepted)

  // Evaluate smart formulaire factors for every application in this program
  const smartMap = new Map<string, ReturnType<typeof evaluateApplicationSmart>>()
  const topsisInput: Array<{ id: string; vec: [number, number, number, number] }> = []
  for (const app of programApps) {
    const track = trackMap.get(app.trackId) ?? null
    const smart = evaluateApplicationSmart(app, program, track)
    smartMap.set(app.id, smart)
    topsisInput.push({
      id: app.id,
      vec: [
        Math.max(0, Math.min(100, smart.factorBreakdown.motivation * 10)),
        Math.max(0, Math.min(100, smart.factorBreakdown.readiness * 10)),
        Math.max(0, Math.min(100, smart.factorBreakdown.commitment * 10)),
        Math.max(0, Math.min(100, smart.factorBreakdown.impact * 10)),
      ],
    })
  }

  const topsisMap = computeApplicantTopsisScores(topsisInput)

  const evaluated: ORApplicantEvaluation[] = programApps.map((app) => {
    const track = trackMap.get(app.trackId) ?? null
    const smart = smartMap.get(app.id)!
    const topsisScore = topsisMap.get(app.id) ?? 0
    const manualScorePct =
      typeof app.averageWeightedScore === 'number' && app.evaluationCount > 0
        ? Math.round(app.averageWeightedScore * 10) / 10
        : null
    const blendedScore =
      manualScorePct !== null
        ? Math.round((0.6 * topsisScore + 0.4 * manualScorePct) * 10) / 10
        : topsisScore

    const completionProb = estimateCohortCompletionProbability(
      smart.factorBreakdown.commitment * 10,
      smart.factorBreakdown.readiness * 10,
      smart.factorBreakdown.motivation * 10
    )
    const completionProbPct = Math.round(completionProb * 1000) / 10
    const expectedValue = Math.round(blendedScore * completionProb * 10) / 10

    const reasons: string[] = []
    const isPending = PENDING_APP_STATUSES.has(app.status)
    if (!isPending) reasons.push(`Status is already ${app.status}`)
    if (!track) reasons.push('Track not found in program')
    else if ((remainingTrackSeats.get(track.id) ?? 0) <= 0 && isPending) {
      reasons.push(`Track "${track.name}" has 0 seats left`)
    }
    if (!app.applicantEmail?.trim()) reasons.push('Missing applicant email')
    if (
      isPending &&
      (enrolledEmails.has(app.applicantEmail.trim().toLowerCase()) ||
        (app.userId && enrolledUserIds.has(app.userId.trim().toLowerCase())))
    ) {
      reasons.push('Already enrolled in this program')
    }

    const eligible = reasons.length === 0
    return {
      applicationId: app.id,
      referenceCode: app.referenceCode,
      applicantName: app.applicantName,
      applicantEmail: app.applicantEmail,
      country: app.applicantCountry || 'Unknown',
      trackId: app.trackId,
      trackName: track?.name ?? 'Unknown Track',
      currentStatus: app.status,
      tier: smart.tier,
      topsisScore,
      manualScorePct,
      blendedScore,
      completionProbPct,
      expectedValue,
      eligible,
      ineligibleReasons: reasons,
      recommended: false,
      allocationPhase: !isPending ? 'already_decided' : eligible ? 'waitlist' : 'ineligible',
      rank: 0,
      strengths: smart.strengths,
      flags: smart.flags,
    }
  })

  // Sort: eligible first by expectedValue desc, then topsisScore desc
  evaluated.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
    if (b.expectedValue !== a.expectedValue) return b.expectedValue - a.expectedValue
    return b.topsisScore - a.topsisScore
  })
  evaluated.forEach((c, idx) => {
    c.rank = idx + 1
  })

  const selectedIds: string[] = []
  const selectedSet = new Set<string>()
  const selectedByTrack = new Map<string, number>()
  const selectedByCountry = new Map<string, number>()
  let seatsLeft = remainingProgramSeats

  const commitSelection = (
    cand: ORApplicantEvaluation,
    phase: 'fairness_quota' | 'max_utility'
  ) => {
    selectedSet.add(cand.applicationId)
    selectedIds.push(cand.applicationId)
    cand.recommended = true
    cand.allocationPhase = phase
    seatsLeft--
    selectedByTrack.set(cand.trackId, (selectedByTrack.get(cand.trackId) ?? 0) + 1)
    remainingTrackSeats.set(cand.trackId, Math.max(0, (remainingTrackSeats.get(cand.trackId) ?? 0) - 1))
    const cKey = (cand.country || 'unknown').toLowerCase()
    selectedByCountry.set(cKey, (selectedByCountry.get(cKey) ?? 0) + 1)
  }

  // Phase 1: Track Fairness Quota (at least 1 seat per track that has open seats & eligible applicants)
  const tracksWithEligible = new Set(evaluated.filter((c) => c.eligible).map((c) => c.trackId))
  for (const trackId of tracksWithEligible) {
    if (seatsLeft <= 0) break
    if ((remainingTrackSeats.get(trackId) ?? 0) <= 0) continue
    const bestInTrack = evaluated.find(
      (c) => c.eligible && !selectedSet.has(c.applicationId) && c.trackId === trackId
    )
    if (bestInTrack) commitSelection(bestInTrack, 'fairness_quota')
  }

  // Phase 2: Constrained Global Maximization + bounded regional diversity tie-breaker (<= 2.0 pts)
  while (seatsLeft > 0) {
    let bestCand: ORApplicantEvaluation | null = null
    let bestObjective = -Infinity
    for (const c of evaluated) {
      if (!c.eligible || selectedSet.has(c.applicationId)) continue
      if ((remainingTrackSeats.get(c.trackId) ?? 0) <= 0) continue
      const cKey = (c.country || 'unknown').toLowerCase()
      const diversityBonus = 2.0 / (1 + (selectedByCountry.get(cKey) ?? 0))
      const objective = c.expectedValue + diversityBonus
      if (objective > bestObjective) {
        bestObjective = objective
        bestCand = c
      }
    }
    if (!bestCand) break
    commitSelection(bestCand, 'max_utility')
  }

  const chosen = evaluated.filter((c) => c.recommended)
  const expectedCompletions =
    Math.round(chosen.reduce((sum, c) => sum + c.completionProbPct / 100, 0) * 100) / 100
  const avgCompletionProbPct =
    chosen.length > 0
      ? Math.round((chosen.reduce((sum, c) => sum + c.completionProbPct, 0) / chosen.length) * 10) /
        10
      : 0
  const avgTopsisScore =
    chosen.length > 0
      ? Math.round((chosen.reduce((sum, c) => sum + c.topsisScore, 0) / chosen.length) * 10) / 10
      : 0

  return {
    programId: program.id,
    programTitle: program.title,
    rankedApplicants: evaluated,
    selectedApplicationIds: selectedIds,
    summary: {
      totalApplications: programApps.length,
      pendingCount: programApps.filter((a) => PENDING_APP_STATUSES.has(a.status)).length,
      eligibleCount: evaluated.filter((c) => c.eligible).length,
      remainingSeats: remainingProgramSeats,
      recommendedCount: selectedIds.length,
      expectedCompletions,
      avgCompletionProbPct,
      avgTopsisScore,
      tracksCovered: selectedByTrack.size,
    },
  }
}
