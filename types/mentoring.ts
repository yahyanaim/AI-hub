// ============================================================
// AIHubTools Mentoring & Certification Scholarship Platform
// Complete Domain & Data Transfer Types (Partner-Agnostic)
// ============================================================

export type PartnershipStatus =
  | 'prospect'
  | 'contacted'
  | 'under_discussion'
  | 'approved'
  | 'active'
  | 'suspended'
  | 'completed'
  | 'rejected'

export type PartnershipType =
  | 'certification_vouchers'
  | 'sponsored_training'
  | 'scholarship'
  | 'mentoring_program'
  | 'bootcamp'
  | 'educational_license'
  | 'strategic_alliance'
  | 'other'

export type ProgramType =
  | 'certification_scholarship'
  | 'mentoring_program'
  | 'certification_exam_voucher'
  | 'sponsored_training'
  | 'educational_license'
  | 'bootcamp'
  | 'professional_development'
  | 'career_mentoring'
  | 'other'

export type ProgramStatus =
  | 'draft'
  | 'upcoming'
  | 'open'
  | 'applications_closed'
  | 'under_evaluation'
  | 'in_progress'
  | 'completed'
  | 'archived'

export type TrackStatus = 'draft' | 'active' | 'full' | 'closed' | 'archived'

export type TrackSkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'all_levels'

export type ApplicationStatus =
  | 'submitted'
  | 'under_review'
  | 'shortlisted'
  | 'waitlisted'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'

export type BeneficiaryStatus =
  | 'enrolled'
  | 'active'
  | 'at_risk'
  | 'completed'
  | 'certified'
  | 'dropped'

export type VoucherStatus =
  | 'available'
  | 'reserved'
  | 'assigned'
  | 'delivered'
  | 'used'
  | 'expired'
  | 'revoked'

export type FormFieldType =
  | 'short_text'
  | 'long_text'
  | 'email'
  | 'phone'
  | 'number'
  | 'dropdown'
  | 'multi_select'
  | 'radio'
  | 'checkbox'
  | 'date'
  | 'url'
  | 'file_upload'
  | 'section_header'

export type FormConditionOperator = 'equals' | 'not_equals' | 'contains' | 'is_checked'

export interface FormFieldCondition {
  fieldKey: string
  operator: FormConditionOperator
  value?: string
}

export interface FormFieldOption {
  label: string
  value: string
}

export interface FormField {
  id: string
  key: string
  type: FormFieldType
  label: string
  placeholder?: string
  helperText?: string
  required?: boolean
  order: number
  section?: string
  options?: FormFieldOption[]
  minLength?: number
  maxLength?: number
  minValue?: number
  maxValue?: number
  regexPattern?: string
  allowedMimeTypes?: string[]
  maxFileSizeBytes?: number
  condition?: FormFieldCondition
}

export interface FormVersion {
  id: string
  programId: string
  versionNumber: number
  title: string
  description?: string
  fields: FormField[]
  createdAt: string
  createdBy: string
}

export interface FormTemplate {
  id: string
  name: string
  description: string
  fields: FormField[]
  isDefault?: boolean
  createdAt: string
  updatedAt: string
}

export interface EvaluationCriterion {
  id: string
  name: string
  description?: string
  weight: number // Percentage 0..100; all criteria in a program must sum to 100
  maxScore: number // e.g., 10
}

export interface Partner {
  id: string
  name: string
  slug: string
  logoUrl: string
  description: string
  officialWebsite: string
  country: string
  contactName?: string
  contactEmail?: string
  contactPhone?: string
  partnershipType: PartnershipType
  status: PartnershipStatus
  availableCertifications: string[]
  startDate?: string
  endDate?: string
  internalNotes?: string
  isPublic: boolean
  companyMatchSlugs?: string[] // Optional extra slugs matching existing catalog categories/offers/courses
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

/** Public-safe projection of Partner (never exposes internal notes, contact PII, or unapproved partners) */
export interface PublicPartner {
  id: string
  name: string
  slug: string
  logoUrl: string
  description: string
  officialWebsite: string
  country: string
  partnershipType: PartnershipType
  status: 'approved' | 'active'
  availableCertifications: string[]
  startDate?: string
  endDate?: string
}

export interface ProgramFaqItem {
  question: string
  answer: string
}

export interface Program {
  id: string
  partnerId: string
  slug: string
  title: string
  description: string
  coverImageUrl?: string
  programType: ProgramType
  totalSeats: number
  confirmedSeats: boolean // Only display seat count publicly when confirmed
  voucherCoverageLabel?: string // e.g., "100% Exam Voucher Covered"
  voucherConfirmed: boolean // Only display voucher benefits publicly when confirmed
  targetAudience: string
  eligibleCountries: string[]
  applicationOpenDate?: string
  applicationDeadline?: string
  programStartDate?: string
  programEndDate?: string
  durationLabel: string
  eligibilityRequirements: string[]
  selectionCriteriaSummary: string[]
  benefits: string[]
  termsAndConditions: string
  faq: ProgramFaqItem[]
  status: ProgramStatus
  isPublic: boolean
  activeFormVersionId?: string
  evaluationCriteria: EvaluationCriterion[]
  voucherEligibilityRules: {
    minAttendancePct: number
    minCompletionPct: number
    minAssessmentScore: number
    requireMentorApproval: boolean
  }
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface LearningTrack {
  id: string
  programId: string
  partnerId: string
  name: string
  slug: string
  description: string
  skillLevel: TrackSkillLevel
  prerequisites: string[]
  learningObjectives: string[]
  associatedCourses: string[]
  associatedCertifications: string[]
  availableSeats: number
  allocatedVouchers: number
  assignedMentorIds: string[]
  durationLabel: string
  requiredAssignments: string[]
  assessmentCriteria: string
  minimumPassingScore: number
  learningResources: Array<{ title: string; url: string }>
  officialExternalLinks: Array<{ title: string; url: string }>
  status: TrackStatus
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface PublicProgramBundle {
  partner: PublicPartner
  program: Omit<Program, 'deletedAt'>
  tracks: Array<Omit<LearningTrack, 'deletedAt' | 'allocatedVouchers'>>
  formVersion?: FormVersion
}

export interface ApplicationStatusChange {
  from: ApplicationStatus | null
  to: ApplicationStatus
  changedBy: string
  note?: string
  changedAt: string
}

export interface CandidateEvaluation {
  id: string
  applicationId: string
  programId: string
  reviewerId: string
  reviewerName: string
  scores: Record<string, number> // criterionId -> score (0..maxScore)
  weightedScore: number // 0..100 normalized
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface Application {
  id: string
  referenceCode: string
  partnerId: string
  programId: string
  trackId: string
  formVersionId: string
  userId?: string // Authenticated AIHubTools username if logged in
  applicantName: string
  applicantEmail: string
  applicantCountry: string
  applicantPhone?: string
  answers: Record<string, string | string[] | boolean | number>
  documentIds: string[]
  consentAccepted: boolean
  consentAcceptedAt: string
  status: ApplicationStatus
  statusHistory: ApplicationStatusChange[]
  averageWeightedScore?: number | null
  evaluationCount: number
  internalNotes?: string
  inviteLinkSentAt?: string
  inviteLinkUrl?: string
  inviteLinkSentCount?: number
  submittedAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface Beneficiary {
  id: string
  applicationId: string
  partnerId: string
  programId: string
  trackId: string
  userId?: string
  fullName: string
  email: string
  country: string
  assignedMentorId?: string
  status: BeneficiaryStatus
  progressPct: number
  attendancePct: number
  assessmentScore: number
  completedAssignments: string[]
  mentorApprovedForVoucher: boolean
  voucherId?: string
  certificationEarned: boolean
  certificationName?: string
  certificationDate?: string
  certificateUrl?: string
  enrolledAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface Mentor {
  id: string
  userId?: string // Linked AIHubTools username for mentor portal login
  fullName: string
  email: string
  headline: string
  bio: string
  expertise: string[]
  linkedinUrl?: string
  assignedProgramIds: string[]
  assignedTrackIds: string[]
  isActive: boolean
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface MentoringSession {
  id: string
  programId: string
  trackId?: string
  mentorId: string
  title: string
  description?: string
  scheduledAt: string
  durationMinutes: number
  meetingUrl?: string
  attendeeBeneficiaryIds: string[]
  notes?: string
  status: 'scheduled' | 'completed' | 'cancelled'
  createdAt: string
  updatedAt: string
}

export interface VoucherRecord {
  id: string
  partnerId: string
  programId: string
  trackId?: string
  certificationName: string
  encryptedCode: string // AES-256-GCM ciphertext (iv:tag:cipher)
  codeLast4: string
  codeHash: string // SHA-256 hash to prevent duplicate voucher imports
  status: VoucherStatus
  beneficiaryId?: string
  assignedAt?: string
  deliveredAt?: string
  usedAt?: string
  expiresAt?: string
  notes?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

/** Safe view of VoucherRecord returned by admin list APIs (never exposes plaintext) */
export interface MaskedVoucher {
  id: string
  partnerId: string
  programId: string
  trackId?: string
  certificationName: string
  maskedCode: string
  codeLast4: string
  status: VoucherStatus
  beneficiaryId?: string
  assignedAt?: string
  deliveredAt?: string
  usedAt?: string
  expiresAt?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface Announcement {
  id: string
  partnerId?: string
  programId?: string
  trackId?: string
  title: string
  body: string
  audience: 'all_beneficiaries' | 'program_beneficiaries' | 'track_beneficiaries' | 'mentors'
  publishedBy: string
  createdAt: string
}

export interface NotificationLog {
  id: string
  idempotencyKey: string
  eventType:
    | 'application_confirmation'
    | 'shortlisted'
    | 'accepted'
    | 'waitlisted'
    | 'rejected'
    | 'mentor_assigned'
    | 'session_scheduled'
    | 'voucher_assigned'
    | 'early_access_invite'
    | 'announcement'
  recipientEmail: string
  subject: string
  status: 'sent' | 'queued_no_provider' | 'failed'
  provider?: string
  error?: string
  createdAt: string
}

export interface MentoringDocument {
  id: string
  applicationId?: string
  programId: string
  uploaderUserId?: string
  uploaderEmail: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  storageProvider: 'cloudinary_authenticated' | 'inline_encrypted'
  cloudinaryPublicId?: string
  encryptedContentBase64?: string
  createdAt: string
}

export interface MentoringAuditEntry {
  id: string
  actorId: string
  actorRole: 'admin' | 'mentor' | 'learner' | 'system'
  action: string
  entityType: string
  entityId: string
  summary: string
  metadata?: Record<string, string | number | boolean | null>
  createdAt: string
}

export interface MentoringSettings {
  moduleEnabled: boolean
  allowPublicApplications: boolean
  requireLoginToApply: boolean
  preventDuplicateByEmail: boolean
  dataRetentionDays: number
  defaultReplyToEmail: string
  updatedAt: string
}

export interface MentoringAnalyticsSummary {
  totals: {
    partners: number
    activePartners: number
    programs: number
    openPrograms: number
    tracks: number
    applications: number
    shortlisted: number
    accepted: number
    beneficiaries: number
    mentors: number
    sessions: number
    vouchersTotal: number
    vouchersAssigned: number
    vouchersUsed: number
    certifiedBeneficiaries: number
  }
  rates: {
    acceptanceRatePct: number
    completionRatePct: number
    certificationRatePct: number
    voucherUtilizationRatePct: number
    attendanceAvgPct: number
  }
  byStatus: Record<ApplicationStatus, number>
  byCountry: Array<{ country: string; count: number }>
  byMoroccoRegion: Array<{ regionId: string; regionName: string; count: number }>
  byPartner: Array<{
    partnerId: string
    partnerName: string
    status: PartnershipStatus
    programs: number
    applications: number
    beneficiaries: number
    certified: number
    vouchersAssigned: number
  }>
  byTrack: Array<{
    trackId: string
    trackName: string
    programId: string
    availableSeats: number
    applications: number
    beneficiaries: number
  }>
}
