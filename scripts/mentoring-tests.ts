import assert from 'node:assert/strict'
import {
  __resetMentoringMemoryStoreForTests,
  __setMentoringPersistFailureForTests,
  assignVoucherToBeneficiary,
  createMentor,
  createPartner,
  createProgram,
  createTrack,
  createVoucher,
  getMentorByUserId,
  listApplications,
  listBeneficiaries,
  listMaskedVouchers,
  listPartners,
  listPublicProgramsByPartnerSlug,
  listTracks,
  revealVoucherCodeAuthorized,
  scoreApplication,
  sendApplicationInviteLink,
  submitApplication,
  updateApplicationStatus,
  updateBeneficiary,
  updatePartner,
  updateProgram,
} from '@/lib/server/mentoring/store'
import {
  decryptSensitiveString,
  encryptSensitiveString,
  signDocumentDownloadToken,
  verifyDocumentDownloadToken,
} from '@/lib/server/mentoring/crypto'
import {
  sanitizeCsvCell,
  validateDynamicAnswers,
  validateEvaluationCriteria,
  verifyFileMagicBytes,
} from '@/lib/server/mentoring/validation'
import { getMentoringAnalytics } from '@/lib/server/mentoring/analytics'
import { evaluateApplicationSmart } from '@/lib/server/mentoring/evaluator'
import { storePrivateMentoringDocument } from '@/lib/server/mentoring/documents'
import { DEFAULT_ENGLISHCAMP_INVITE_URL } from '@/lib/server/mentoring/seed'
import { listVoucherDrops } from '@/lib/server/mentoring/voucher-drops'
import type { FormField } from '@/types/mentoring'

let passed = 0
let failed = 0

async function run(name: string, fn: () => Promise<void> | void) {
  try {
    await fn()
    passed++
    console.log(`  PASS  ${name}`)
  } catch (err) {
    failed++
    console.error(`  FAIL  ${name}`)
    console.error(err)
  }
}

async function main() {
  console.log('\nRunning AIHubTools Mentoring & Certification Scholarship Tests...\n')

  await run('1. Seed includes unpublished Cisco 200-learner draft with 4 tracks (80/60/40/20)', async () => {
    __resetMentoringMemoryStoreForTests()
    const partners = await listPartners()
    const cisco = partners.find((p) => p.slug === 'cisco')
    assert.ok(cisco, 'Cisco seed partner should exist')
    assert.equal(cisco.status, 'prospect')
    assert.equal(cisco.isPublic, false)

    const tracks = await listTracks({ partnerId: cisco.id })
    assert.equal(tracks.length, 4)
    const totalSeats = tracks.reduce((s, t) => s + t.availableSeats, 0)
    assert.equal(totalSeats, 200, 'Cisco example tracks must sum to 200 seats')
    assert.deepEqual(
      tracks.map((t) => [t.name, t.availableSeats]).sort((a, b) => Number(b[1]) - Number(a[1])),
      [
        ['CCNA Networking', 80],
        ['CCST Cybersecurity', 60],
        ['CCST Networking', 40],
        ['Cisco Network Automation', 20],
      ]
    )
  })

  await run('2. Unpublished / prospect partner is NEVER exposed on public endpoints', async () => {
    const pub = await listPublicProgramsByPartnerSlug('cisco')
    assert.equal(pub.partner, null)
    assert.equal(pub.programs.length, 0)

    // Even attempting to mark a contacted partner public must fail closed
    const created = await createPartner(
      {
        name: 'Oracle Draft',
        logoUrl: '/logos/oracle.png',
        description: 'Contacted only',
        officialWebsite: 'https://oracle.com',
        country: 'Global',
        partnershipType: 'certification_vouchers',
        status: 'contacted',
        availableCertifications: [],
        isPublic: true,
        internalNotes: 'SECRET INTERNAL NOTE',
      },
      'admin'
    )
    assert.ok(created.ok)
    assert.equal(created.partner.isPublic, false, 'Contacted partner cannot be public')
    const pubOracle = await listPublicProgramsByPartnerSlug('oracle-draft')
    assert.equal(pubOracle.partner, null)
  })

  await run('3. Partner CRUD, approval, publishing, program & track creation (Microsoft)', async () => {
    const pRes = await createPartner(
      {
        name: 'Microsoft',
        logoUrl: '/logos/microsoft.png',
        description: 'Official Microsoft Cloud & AI Scholarship Partner',
        officialWebsite: 'https://learn.microsoft.com',
        country: 'Morocco',
        partnershipType: 'scholarship',
        status: 'active',
        availableCertifications: ['AZ-900', 'AI-900'],
        isPublic: true,
        internalNotes: 'CONFIDENTIAL CONTRACT TERMS',
      },
      'admin'
    )
    assert.ok(pRes.ok)

    const progRes = await createProgram(
      {
        partnerId: pRes.partner.id,
        title: 'Microsoft Morocco Cloud Scholarship',
        description: 'Sponsored Azure and AI mentoring cohort.',
        totalSeats: 2,
        confirmedSeats: true,
        voucherConfirmed: true,
        voucherCoverageLabel: '100% Exam Voucher',
        status: 'open',
        isPublic: true,
        applicationDeadline: new Date(Date.now() + 86_400_000 * 10).toISOString(),
      },
      'admin'
    )
    assert.ok(progRes.ok)

    const tRes = await createTrack(
      {
        programId: progRes.program.id,
        name: 'Azure Fundamentals',
        description: 'AZ-900 track',
        availableSeats: 2,
        status: 'active',
      },
      'admin'
    )
    assert.ok(tRes.ok)

    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    assert.ok(pub.partner)
    assert.equal(pub.programs.length, 1)
    assert.equal('internalNotes' in pub.partner, false, 'Internal notes must never leak publicly')
  })

  await run('4. Dynamic form validation + conditional visibility enforcement', () => {
    const fields: FormField[] = [
      { id: '1', key: 'is_student', type: 'checkbox', label: 'Are you a student?', order: 1 },
      {
        id: '2',
        key: 'university',
        type: 'short_text',
        label: 'University Name',
        required: true,
        order: 2,
        condition: { fieldKey: 'is_student', operator: 'is_checked' },
      },
    ]
    const nonStudent = validateDynamicAnswers(fields, { is_student: false })
    assert.equal(nonStudent.ok, true, 'Hidden conditional field should not be required')

    const studentMissingUni = validateDynamicAnswers(fields, { is_student: true })
    assert.equal(studentMissingUni.ok, false, 'Visible conditional required field must fail when empty')
    assert.ok(studentMissingUni.errors.university)
  })

  await run('5. Evaluation criteria weight validation (must sum to 100%)', () => {
    const bad = validateEvaluationCriteria([
      { id: 'c1', name: 'A', weight: 60, maxScore: 10 },
      { id: 'c2', name: 'B', weight: 30, maxScore: 10 },
    ])
    assert.equal(bad.ok, false)

    const good = validateEvaluationCriteria([
      { id: 'c1', name: 'A', weight: 60, maxScore: 10 },
      { id: 'c2', name: 'B', weight: 40, maxScore: 10 },
    ])
    assert.equal(good.ok, true)
  })

  await run('6. Application submission, duplicate prevention, and concurrent race protection', async () => {
    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const prog = pub.programs[0]!.program
    const track = pub.programs[0]!.tracks[0]!

    const validAnswers = (email: string, name: string) => ({
      full_name: name,
      email,
      phone: '+212600000001',
      country: 'Morocco',
      city: 'Rabat',
      current_status: 'student',
      skill_level: 'beginner',
      weekly_hours: 10,
      motivation:
        'I am deeply motivated to learn cloud architecture and earn my Microsoft Azure certification to contribute to Morocco digital transformation.',
      data_consent: true,
    })

    // Concurrent duplicate submission race with identical email
    const [r1, r2] = await Promise.all([
      submitApplication({
        programId: prog.id,
        trackId: track.id,
        answers: validAnswers('amina@example.com', 'Amina El Idrissi'),
        userId: 'amina_dev',
      }),
      submitApplication({
        programId: prog.id,
        trackId: track.id,
        answers: validAnswers('amina@example.com', 'Amina El Idrissi'),
        userId: 'amina_dev',
      }),
    ])
    const successes = [r1, r2].filter((r) => r.ok)
    const conflicts = [r1, r2].filter((r) => !r.ok && r.status === 409)
    assert.equal(successes.length, 1, 'Exactly one concurrent submission should succeed')
    assert.equal(conflicts.length, 1, 'Second concurrent duplicate should return 409')

    // Submit 2 more distinct applicants for capacity testing
    const r3 = await submitApplication({
      programId: prog.id,
      trackId: track.id,
      answers: validAnswers('karim@example.com', 'Karim Tazi'),
      userId: 'karim_dev',
    })
    assert.ok(r3.ok)
    const r4 = await submitApplication({
      programId: prog.id,
      trackId: track.id,
      answers: validAnswers('salma@example.com', 'Salma Bennani'),
      userId: 'salma_dev',
    })
    assert.ok(r4.ok)
  })

  await run('7. Application deadline enforcement (expired program rejected server-side)', async () => {
    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const pId = pub.partner!.id
    const expired = await createProgram(
      {
        partnerId: pId,
        title: 'Closed Past Program',
        description: 'Already expired',
        totalSeats: 10,
        status: 'open',
        isPublic: true,
        applicationDeadline: '2020-01-01T00:00:00.000Z',
      },
      'admin'
    )
    assert.ok(expired.ok)
    const t = await createTrack({ programId: expired.program.id, name: 'Track 1', status: 'active' }, 'admin')
    assert.ok(t.ok)
    const res = await submitApplication({
      programId: expired.program.id,
      trackId: t.track.id,
      answers: {
        full_name: 'Late Applicant',
        email: 'late@example.com',
        phone: '+212600000099',
        country: 'Morocco',
        city: 'Fes',
        current_status: 'student',
        skill_level: 'beginner',
        weekly_hours: 8,
        motivation:
          'This is a long enough motivation text to pass field validation but should fail deadline validation.',
        data_consent: true,
      },
    })
    assert.equal(res.ok, false)
    if (!res.ok) assert.match(res.error, /deadline/i)
  })

  await run('8. Weighted manual scoring & atomic seat capacity enforcement on selection', async () => {
    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const prog = pub.programs.find((b) => b.program.slug === 'microsoft-morocco-cloud-scholarship')!.program
    const apps = await listApplications({ programId: prog.id })
    assert.equal(apps.length, 3)

    // Score first candidate
    const scoreRes = await scoreApplication({
      applicationId: apps[0]!.id,
      reviewerId: 'yahia-naim',
      reviewerName: 'Yahia Naim',
      scores: {
        crit_motivation: 9,
        crit_readiness: 8,
        crit_commitment: 10,
        crit_impact: 8,
      },
      notes: 'Strong candidate',
    })
    assert.ok(scoreRes.ok)
    assert.equal(scoreRes.evaluation.weightedScore, 88)

    // Program has totalSeats = 2. Accept 1st and 2nd -> ok; 3rd must fail with 409 capacity error!
    const a1 = await updateApplicationStatus({
      applicationId: apps[0]!.id,
      newStatus: 'accepted',
      actorId: 'yahia-naim',
    })
    assert.ok(a1.ok && a1.beneficiary)

    const a2 = await updateApplicationStatus({
      applicationId: apps[1]!.id,
      newStatus: 'accepted',
      actorId: 'yahia-naim',
    })
    assert.ok(a2.ok && a2.beneficiary)

    const a3 = await updateApplicationStatus({
      applicationId: apps[2]!.id,
      newStatus: 'accepted',
      actorId: 'yahia-naim',
    })
    assert.equal(a3.ok, false, '3rd acceptance must be blocked by 2-seat atomic capacity limit')
    if (!a3.ok) assert.equal(a3.status, 409)
  })

  await run('9. Voucher AES-256-GCM encryption, masking, eligibility rules, single-assignment & RBAC', async () => {
    const cipher = encryptSensitiveString('CISCO-SECRET-9988-7766')
    assert.notEqual(cipher, 'CISCO-SECRET-9988-7766')
    assert.equal(decryptSensitiveString(cipher), 'CISCO-SECRET-9988-7766')

    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const prog = pub.programs.find((b) => b.program.slug === 'microsoft-morocco-cloud-scholarship')!.program
    const bens = await listBeneficiaries({ programId: prog.id })
    assert.equal(bens.length, 2)
    const ben1 = bens[0]!
    const ben2 = bens[1]!

    const vRes = await createVoucher(
      {
        programId: prog.id,
        certificationName: 'AZ-900 Exam Voucher',
        code: 'MSFT-AZ900-XY12-9876',
      },
      'admin'
    )
    assert.ok(vRes.ok)
    assert.equal(vRes.voucher.maskedCode, '****-****-9876')

    // List must NEVER include plaintext
    const list = await listMaskedVouchers({ programId: prog.id })
    assert.equal(JSON.stringify(list).includes('MSFT-AZ900-XY12-9876'), false)

    // Eligibility check blocks premature assignment
    const ineligible = await assignVoucherToBeneficiary({
      voucherId: vRes.voucher.id,
      beneficiaryId: ben1.id,
      actorId: 'admin',
    })
    assert.equal(ineligible.ok, false)

    // Update ben1 & ben2 to meet eligibility
    await updateBeneficiary(
      ben1.id,
      { attendancePct: 90, progressPct: 95, assessmentScore: 85, mentorApprovedForVoucher: true },
      'admin'
    )
    await updateBeneficiary(
      ben2.id,
      { attendancePct: 90, progressPct: 95, assessmentScore: 85, mentorApprovedForVoucher: true },
      'admin'
    )

    // Concurrent assignment of the same voucher to 2 beneficiaries -> exactly 1 succeeds!
    const [as1, as2] = await Promise.all([
      assignVoucherToBeneficiary({
        voucherId: vRes.voucher.id,
        beneficiaryId: ben1.id,
        actorId: 'admin',
      }),
      assignVoucherToBeneficiary({
        voucherId: vRes.voucher.id,
        beneficiaryId: ben2.id,
        actorId: 'admin',
      }),
    ])
    assert.equal([as1, as2].filter((r) => r.ok).length, 1, 'Voucher can only be assigned once')

    // Authorized reveal for owner succeeds; another learner is rejected (403)
    const winnerBen = as1.ok ? ben1 : ben2
    const loserBen = as1.ok ? ben2 : ben1
    const ownerReveal = await revealVoucherCodeAuthorized({
      voucherId: vRes.voucher.id,
      actorId: winnerBen.userId!,
      actorRole: 'learner',
    })
    assert.ok(ownerReveal.ok)
    assert.equal(ownerReveal.code, 'MSFT-AZ900-XY12-9876')

    const unauthorizedReveal = await revealVoucherCodeAuthorized({
      voucherId: vRes.voucher.id,
      actorId: loserBen.userId!,
      actorRole: 'learner',
    })
    assert.equal(unauthorizedReveal.ok, false)
    if (!unauthorizedReveal.ok) assert.equal(unauthorizedReveal.status, 403)
  })

  await run('10. Mentor assignment, private document magic-byte/token checks, CSV safety & analytics', async () => {
    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const prog = pub.programs.find((b) => b.program.slug === 'microsoft-morocco-cloud-scholarship')!.program
    const mRes = await createMentor(
      {
        fullName: 'Dr. Omar Mansouri',
        email: 'omar@mentor.ma',
        userId: 'omar_mentor',
        assignedProgramIds: [prog.id],
      },
      'admin'
    )
    assert.ok(mRes.ok)
    const found = await getMentorByUserId('omar_mentor')
    assert.ok(found && found.id === mRes.mentor.id)

    // Magic byte spoof rejection
    assert.equal(verifyFileMagicBytes(Buffer.from('not a pdf'), 'application/pdf'), false)
    assert.equal(verifyFileMagicBytes(Buffer.from('%PDF-1.7 sample'), 'application/pdf'), true)

    // Private encrypted document store + signed download token
    const stored = await storePrivateMentoringDocument({
      buffer: Buffer.from('%PDF-1.7 test cv'),
      filename: 'cv.pdf',
      mimeType: 'application/pdf',
      programId: prog.id,
      uploaderEmail: 'amina@example.com',
      uploaderUserId: 'amina_dev',
    })
    assert.ok(stored.ok)
    const { token } = signDocumentDownloadToken(stored.document.id, 60)
    assert.equal(verifyDocumentDownloadToken(stored.document.id, token), true)
    assert.equal(verifyDocumentDownloadToken('other_doc', token), false)

    // CSV formula-injection neutralization
    assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`)

    // Analytics aggregation
    const analytics = await getMentoringAnalytics({ partnerId: pub.partner!.id })
    assert.equal(analytics.totals.applications, 3)
    assert.equal(analytics.totals.beneficiaries, 2)
    assert.equal(analytics.totals.vouchersAssigned, 1)

    // Cross-partner isolation: Cisco still has 0 public programs while Microsoft is active
    const ciscoPub = await listPublicProgramsByPartnerSlug('cisco')
    assert.equal(ciscoPub.programs.length, 0)

    // Ensure updatePartner to suspended automatically hides partner publicly
    const susp = await updatePartner(pub.partner!.id, { status: 'suspended' }, 'admin')
    assert.ok(susp.ok)
    assert.equal(susp.partner.isPublic, false)
    const afterSuspend = await listPublicProgramsByPartnerSlug('microsoft')
    assert.equal(afterSuspend.partner, null)

    // Restore updateProgram check
    const progPatch = await updateProgram(prog.id, { status: 'completed' }, 'admin')
    assert.ok(progPatch.ok)
  })

  await run('11. Multi-factor Smart Candidate Evaluation algorithm ranks strong fit above weak fit', async () => {
    const pub = await listPublicProgramsByPartnerSlug('microsoft')
    const allApps = await listApplications()
    assert.ok(allApps.length > 0)
    const sampleApp = allApps[0]!
    const programs = await (await import('@/lib/server/mentoring/store')).listPrograms()
    const prog = programs.find((p) => p.id === sampleApp.programId)!
    const tracks = await listTracks({ programId: prog.id })
    const strong = evaluateApplicationSmart(sampleApp, prog, tracks[0] ?? null)
    assert.ok(strong.suggestedWeightedScore >= 60, `Expected strong candidate >= 60, got ${strong.suggestedWeightedScore}`)
    assert.ok(strong.strengths.length > 0)

    const weak = evaluateApplicationSmart(
      {
        ...sampleApp,
        applicantCountry: 'Antarctica',
        answers: {
          ...sampleApp.answers,
          motivation: 'yes ok ok ok ok ok ok ok ok ok ok ok ok ok ok ok',
          weekly_hours: 2,
        },
        documentIds: [],
        userId: undefined,
      },
      prog,
      tracks[0] ?? null
    )
    assert.ok(
      strong.suggestedWeightedScore > weak.suggestedWeightedScore,
      `Expected strong (${strong.suggestedWeightedScore}) > weak (${weak.suggestedWeightedScore})`
    )
    assert.ok(weak.flags.length > 0)
  })

  await run('12. Operations Research Voucher Allocator (TOPSIS + Constrained ILP) selects optimal eligible scholars', async () => {
    const { optimizeVoucherAllocation } = await import('@/lib/server/mentoring/optimizer')
    const { listPrograms } = await import('@/lib/server/mentoring/store')
    const programs = await listPrograms()
    const prog = programs[0]!
    const tracks = await listTracks({ programId: prog.id })
    const t1 = tracks[0]!
    const t2 = tracks[1] ?? tracks[0]!

    const nowIso = new Date().toISOString()
    const fakeBeneficiaries = [
      {
        id: 'b_top',
        applicationId: 'a1',
        partnerId: prog.partnerId,
        programId: prog.id,
        trackId: t1.id,
        userId: 'u_top',
        fullName: 'Amina El Idrissi',
        email: 'amina@example.com',
        country: 'Morocco',
        status: 'active' as const,
        enrolledAt: nowIso,
        updatedAt: nowIso,
        attendancePct: 95,
        progressPct: 98,
        completedAssignments: ['lab1', 'lab2', 'lab3'],
        assessmentScore: 94,
        mentorApprovedForVoucher: true,
        certificationEarned: false,
      },
      {
        id: 'b_mid',
        applicationId: 'a2',
        partnerId: prog.partnerId,
        programId: prog.id,
        trackId: t1.id,
        userId: 'u_mid',
        fullName: 'Youssef Benali',
        email: 'youssef@example.com',
        country: 'Morocco',
        status: 'active' as const,
        enrolledAt: nowIso,
        updatedAt: nowIso,
        attendancePct: 80,
        progressPct: 82,
        completedAssignments: ['lab1', 'lab2'],
        assessmentScore: 76,
        mentorApprovedForVoucher: true,
        certificationEarned: false,
      },
      {
        id: 'b_t2',
        applicationId: 'a3',
        partnerId: prog.partnerId,
        programId: prog.id,
        trackId: t2.id,
        userId: 'u_t2',
        fullName: 'Salma Tazi',
        email: 'salma@example.com',
        country: 'Morocco',
        status: 'active' as const,
        enrolledAt: nowIso,
        updatedAt: nowIso,
        attendancePct: 88,
        progressPct: 90,
        completedAssignments: ['lab1', 'lab2', 'lab3'],
        assessmentScore: 86,
        mentorApprovedForVoucher: true,
        certificationEarned: false,
      },
      {
        id: 'b_inelig',
        applicationId: 'a4',
        partnerId: prog.partnerId,
        programId: prog.id,
        trackId: t1.id,
        userId: 'u_inelig',
        fullName: 'Ineligible Learner',
        email: 'low@example.com',
        country: 'Morocco',
        status: 'active' as const,
        enrolledAt: nowIso,
        updatedAt: nowIso,
        attendancePct: 20,
        progressPct: 15,
        completedAssignments: [],
        assessmentScore: 30,
        mentorApprovedForVoucher: false,
        certificationEarned: false,
      },
    ]

    const fakeVouchers = [
      {
        id: 'v1',
        partnerId: prog.partnerId,
        programId: prog.id,
        certificationName: 'Cert Voucher',
        maskedCode: '****-****-1111',
        codeLast4: '1111',
        status: 'available' as const,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'v2',
        partnerId: prog.partnerId,
        programId: prog.id,
        certificationName: 'Cert Voucher',
        maskedCode: '****-****-2222',
        codeLast4: '2222',
        status: 'available' as const,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]

    const plan = optimizeVoucherAllocation({
      program: prog,
      tracks,
      beneficiaries: fakeBeneficiaries,
      vouchers: fakeVouchers,
    })

    assert.equal(plan.summary.availableVouchers, 2)
    assert.equal(plan.summary.recommendedCount, 2)
    assert.equal(plan.summary.eligibleCount, 3)
    // Must pick Amina (rank #1) and Salma (rank #2 / track fairness) — NEVER Ineligible Learner
    const assignedIds = plan.assignments.map((a) => a.beneficiaryId)
    assert.ok(assignedIds.includes('b_top'), 'Top scholar must be allocated a voucher')
    assert.ok(assignedIds.includes('b_t2'), 'Strong track-2 scholar must be allocated a voucher')
    assert.equal(assignedIds.includes('b_inelig'), false, 'Ineligible scholar must never be allocated')
    assert.ok(plan.summary.expectedCertifiedGraduates > 1.5, 'Expected certified graduates should reflect high pass odds')
  })

  await run('13. Stage 1 Operations Research Formulaire Selector (TOPSIS + Track Seat Capacity) selects optimal applicants', async () => {
    const { optimizeApplicantSelection } = await import('@/lib/server/mentoring/optimizer')
    const { listPrograms } = await import('@/lib/server/mentoring/store')
    const allPrograms = await listPrograms()
    const allTracks = await listTracks()
    const baseProg = allPrograms.find(
      (p) => allTracks.filter((t) => t.programId === p.id).length >= 2
    )
    assert.ok(baseProg, 'Program with at least 2 tracks should exist')
    const baseTracks = allTracks.filter((t) => t.programId === baseProg.id)
    assert.ok(baseTracks.length >= 2, 'Program should have at least 2 tracks')

    // Scarcity test: 2 total seats across 2 tracks (each cap 2), 4 pending formulaire applicants
    const scarceProg = { ...baseProg, totalSeats: 2 }
    const t1 = { ...baseTracks[0]!, availableSeats: 2 }
    const t2 = { ...baseTracks[1]!, availableSeats: 2 }
    const nowIso = new Date().toISOString()

    const fakeApps: import('@/types/mentoring').Application[] = [
      {
        id: 'app_strong_t1',
        referenceCode: 'AIH-OR-001',
        partnerId: scarceProg.partnerId,
        programId: scarceProg.id,
        trackId: t1.id,
        formVersionId: 'fv_1',
        applicantName: 'Nadia Bennis',
        applicantEmail: 'nadia@example.com',
        applicantCountry: 'Morocco',
        status: 'submitted' as const,
        answers: {
          skill_level: t1.skillLevel === 'all_levels' ? 'intermediate' : t1.skillLevel,
          weekly_hours: 14,
          linkedin_url: 'https://linkedin.com/in/nadia',
          institution: 'ENSIAS',
          motivation:
            'I am passionate about cybersecurity, network engineering, Linux automation, Python scripting, and earning my Cisco CCNA certification to build a strong engineering career in Morocco and support my local developer community through practical labs and projects.',
        },
        documentIds: ['doc_cv_1'],
        evaluationCount: 0,
        consentAccepted: true,
        consentAcceptedAt: nowIso,
        statusHistory: [],
        submittedAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'app_weak_t1',
        referenceCode: 'AIH-OR-002',
        partnerId: scarceProg.partnerId,
        programId: scarceProg.id,
        trackId: t1.id,
        formVersionId: 'fv_1',
        applicantName: 'Weak Applicant',
        applicantEmail: 'weak@example.com',
        applicantCountry: 'Morocco',
        status: 'submitted' as const,
        answers: {
          skill_level: 'beginner',
          weekly_hours: 1,
          motivation: 'want free voucher please',
        },
        documentIds: [],
        evaluationCount: 0,
        consentAccepted: true,
        consentAcceptedAt: nowIso,
        statusHistory: [],
        submittedAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'app_strong_t2',
        referenceCode: 'AIH-OR-003',
        partnerId: scarceProg.partnerId,
        programId: scarceProg.id,
        trackId: t2.id,
        formVersionId: 'fv_1',
        applicantName: 'Omar Alaoui',
        applicantEmail: 'omar@example.com',
        applicantCountry: 'Tunisia',
        status: 'submitted' as const,
        answers: {
          skill_level: t2.skillLevel === 'all_levels' ? 'intermediate' : t2.skillLevel,
          weekly_hours: 12,
          linkedin_url: 'https://linkedin.com/in/omar',
          institution: 'INSAT',
          motivation:
            'I want to deepen my cloud, networking, and security skills with hands-on labs and structured mentorship to pass the official certification exam and mentor junior students in my university engineering club.',
        },
        documentIds: ['doc_cv_2'],
        evaluationCount: 0,
        consentAccepted: true,
        consentAcceptedAt: nowIso,
        statusHistory: [],
        submittedAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'app_rejected',
        referenceCode: 'AIH-OR-004',
        partnerId: scarceProg.partnerId,
        programId: scarceProg.id,
        trackId: t1.id,
        formVersionId: 'fv_1',
        applicantName: 'Already Rejected',
        applicantEmail: 'rej@example.com',
        applicantCountry: 'Morocco',
        status: 'rejected' as const,
        answers: {
          weekly_hours: 15,
          motivation: 'Strong motivation text for networking and cybersecurity certification labs.',
        },
        documentIds: ['doc_cv_3'],
        evaluationCount: 0,
        consentAccepted: true,
        consentAcceptedAt: nowIso,
        statusHistory: [],
        submittedAt: nowIso,
        updatedAt: nowIso,
      },
    ]

    const plan = optimizeApplicantSelection({
      program: scarceProg,
      tracks: [t1, t2],
      applications: fakeApps,
      beneficiaries: [],
    })

    assert.equal(plan.summary.remainingSeats, 2)
    assert.equal(plan.summary.recommendedCount, 2)
    assert.equal(plan.summary.tracksCovered, 2, 'Track fairness quota must cover both tracks')
    assert.ok(plan.selectedApplicationIds.includes('app_strong_t1'), 'Top T1 applicant must be selected')
    assert.ok(plan.selectedApplicationIds.includes('app_strong_t2'), 'Top T2 applicant must be selected')
    assert.equal(plan.selectedApplicationIds.includes('app_weak_t1'), false, 'Weak applicant must be waitlisted')
    assert.equal(plan.selectedApplicationIds.includes('app_rejected'), false, 'Rejected applicant must never be selected')
  })

  await run('14. EnglishCamp Early Access live seed, public pre-inscription & send_invite_link flow', async () => {
    __resetMentoringMemoryStoreForTests()
    const pub = await listPublicProgramsByPartnerSlug('englishcamp')
    assert.ok(pub.partner, 'EnglishCamp partner must be publicly active')
    assert.equal(pub.partner.logoUrl, '/logos/englishcamp.png')
    assert.equal(pub.programs.length, 1)

    const bundle = pub.programs[0]!
    assert.equal(bundle.program.slug, 'early-access')
    assert.equal(bundle.program.status, 'open')
    assert.equal(bundle.tracks.length, 3)
    assert.ok(bundle.formVersion, 'EnglishCamp lightweight formVersion must be attached')

    // Unauthenticated Facebook visitor pre-inscribes (no userId, no CV required)
    const submitRes = await submitApplication({
      programId: bundle.program.id,
      trackId: bundle.tracks[1]!.id,
      answers: {
        full_name: 'Salma El Idrissi',
        email: 'salma.early@example.com',
        phone: '+212612345678',
        country: 'Morocco',
        current_english_level: 'b1',
        learning_goal: 'speaking',
        weekly_hours: '4_6',
        motivation: 'Want to practice English speaking every day.',
        data_consent: true,
      },
    })
    assert.equal(submitRes.ok, true, 'Public early-adopter pre-inscription should succeed without login')
    if (!submitRes.ok) return

    // Unsafe URL must be rejected
    const badInvite = await sendApplicationInviteLink({
      applicationId: submitRes.application.id,
      inviteUrl: 'javascript:alert(1)',
      actorId: 'admin',
    })
    assert.equal(badInvite.ok, false, 'Unsafe invite URL must be rejected')

    // Official EnglishCamp inscription link succeeds and records tracking fields
    const okInvite = await sendApplicationInviteLink({
      applicationId: submitRes.application.id,
      inviteUrl: DEFAULT_ENGLISHCAMP_INVITE_URL,
      actorId: 'admin',
      customNote: 'Batch #1 — 20 invitations per day',
    })
    assert.equal(okInvite.ok, true, 'Valid EnglishCamp invite link dispatch should succeed')
    if (!okInvite.ok) return
    assert.ok(okInvite.application.inviteLinkSentAt)
    assert.equal(okInvite.application.inviteLinkSentCount, 1)
    assert.equal(okInvite.application.inviteLinkUrl, DEFAULT_ENGLISHCAMP_INVITE_URL)
    assert.equal(okInvite.application.status, 'accepted')

    // Vouchers hub includes EnglishCamp Early Access live drop with 20/day cadence
    const drops = await listVoucherDrops()
    const ecDrop = drops.find((d) => d.id === 'englishcamp-early-access')
    assert.ok(ecDrop, 'EnglishCamp drop must exist in voucher drops')
    assert.equal(ecDrop.state, 'live')
    assert.equal(ecDrop.applyUrl, '/mentoring/englishcamp/early-access')
    assert.equal(ecDrop.logoUrl, '/logos/englishcamp.png')
    assert.ok(ecDrop.subtitle.includes('20 invitations'))
  })

  await run('15. Mentoring persistence fails closed (503) on storage error and rolls back duplicate lock', async () => {
    __resetMentoringMemoryStoreForTests()
    const pub = await listPublicProgramsByPartnerSlug('englishcamp')
    const bundle = pub.programs[0]!
    const payload = {
      programId: bundle.program.id,
      trackId: bundle.tracks[0]!.id,
      answers: {
        full_name: 'Amine Fail Closed',
        email: 'amine.retry@example.com',
        country: 'Morocco',
        current_english_level: 'a2',
        learning_goal: 'speaking',
        weekly_hours: '4_6',
        data_consent: true,
      },
    }

    // Simulate Redis HSET failure -> must NEVER report success
    __setMentoringPersistFailureForTests(true)
    const failed = await submitApplication(payload)
    assert.equal(failed.ok, false, 'Failed persistence must return ok: false')
    if (!failed.ok) {
      assert.equal(failed.status, 503, 'Persistence failure must return HTTP 503')
    }
    const storedAfterFail = await listApplications({ programId: bundle.program.id })
    assert.equal(storedAfterFail.length, 0, 'No application should exist after failed write')

    // After storage recovers, the SAME applicant must NOT be blocked by a leaked duplicate lock
    __setMentoringPersistFailureForTests(false)
    const retried = await submitApplication(payload)
    assert.equal(retried.ok, true, 'Retry after storage recovery must succeed (duplicate lock rolled back)')
    const storedAfterRetry = await listApplications({ email: 'amine.retry@example.com' })
    assert.equal(storedAfterRetry.length, 1, 'Indexed email lookup must find the persisted application')
  })

  console.log(`\nResults: ${passed} passed, ${failed} failed\n`)
  if (failed > 0) process.exit(1)
}

void main()
