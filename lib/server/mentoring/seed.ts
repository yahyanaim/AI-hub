import type {
  EvaluationCriterion,
  FormField,
  FormTemplate,
  FormVersion,
  LearningTrack,
  MentoringSettings,
  Partner,
  Program,
} from '@/types/mentoring'

export const DEFAULT_EVALUATION_CRITERIA: EvaluationCriterion[] = [
  {
    id: 'crit_motivation',
    name: 'Motivation & Career Alignment',
    description: 'Clarity of learning goals, motivation, and relevance to career trajectory.',
    weight: 30,
    maxScore: 10,
  },
  {
    id: 'crit_readiness',
    name: 'Technical & Academic Readiness',
    description: 'Foundational knowledge and preparedness for the selected learning track.',
    weight: 25,
    maxScore: 10,
  },
  {
    id: 'crit_commitment',
    name: 'Commitment & Weekly Availability',
    description: 'Realistic weekly study schedule and commitment to complete certification milestones.',
    weight: 25,
    maxScore: 10,
  },
  {
    id: 'crit_impact',
    name: 'Potential Community & Professional Impact',
    description: 'Expected impact of the scholarship on employability, skills, or local tech ecosystem.',
    weight: 20,
    maxScore: 10,
  },
]

export const DEFAULT_APPLICATION_FIELDS: FormField[] = [
  {
    id: 'f_sec_personal',
    key: 'sec_personal',
    type: 'section_header',
    label: 'Personal Information',
    helperText: 'Basic contact details used for application review and program communications.',
    order: 1,
    section: 'Personal Information',
  },
  {
    id: 'f_full_name',
    key: 'full_name',
    type: 'short_text',
    label: 'Full Name',
    placeholder: 'e.g., Youssef Benali',
    required: true,
    minLength: 2,
    maxLength: 120,
    order: 2,
    section: 'Personal Information',
  },
  {
    id: 'f_email',
    key: 'email',
    type: 'email',
    label: 'Email Address',
    placeholder: 'you@example.com',
    required: true,
    order: 3,
    section: 'Personal Information',
  },
  {
    id: 'f_phone',
    key: 'phone',
    type: 'phone',
    label: 'Phone / WhatsApp Number',
    placeholder: '+212 6XX XXX XXX',
    required: true,
    minLength: 7,
    maxLength: 30,
    order: 4,
    section: 'Personal Information',
  },
  {
    id: 'f_country',
    key: 'country',
    type: 'short_text',
    label: 'Country of Residence',
    placeholder: 'Morocco',
    required: true,
    minLength: 2,
    maxLength: 80,
    order: 5,
    section: 'Personal Information',
  },
  {
    id: 'f_city',
    key: 'city',
    type: 'short_text',
    label: 'City',
    placeholder: 'Casablanca, Rabat, Tangier...',
    required: true,
    minLength: 2,
    maxLength: 80,
    order: 6,
    section: 'Personal Information',
  },
  {
    id: 'f_sec_background',
    key: 'sec_background',
    type: 'section_header',
    label: 'Academic & Professional Background',
    order: 7,
    section: 'Background',
  },
  {
    id: 'f_current_status',
    key: 'current_status',
    type: 'dropdown',
    label: 'Current Status',
    required: true,
    order: 8,
    section: 'Background',
    options: [
      { label: 'University / Engineering Student', value: 'student' },
      { label: 'Recent Graduate', value: 'graduate' },
      { label: 'Job Seeker / Career Switcher', value: 'job_seeker' },
      { label: 'Working Professional', value: 'professional' },
      { label: 'Freelancer / Entrepreneur', value: 'freelancer' },
    ],
  },
  {
    id: 'f_institution',
    key: 'institution',
    type: 'short_text',
    label: 'University / Organization',
    placeholder: 'Name of your school, university, or company',
    required: false,
    maxLength: 150,
    order: 9,
    section: 'Background',
  },
  {
    id: 'f_skill_level',
    key: 'skill_level',
    type: 'radio',
    label: 'Current Technical Level in This Field',
    required: true,
    order: 10,
    section: 'Background',
    options: [
      { label: 'Beginner (Starting from fundamentals)', value: 'beginner' },
      { label: 'Intermediate (Completed courses or lab projects)', value: 'intermediate' },
      { label: 'Advanced (Hands-on production or prior certifications)', value: 'advanced' },
    ],
  },
  {
    id: 'f_weekly_hours',
    key: 'weekly_hours',
    type: 'number',
    label: 'Weekly Hours You Can Commit',
    placeholder: '10',
    helperText: 'Minimum recommended commitment is 6 hours per week.',
    required: true,
    minValue: 2,
    maxValue: 60,
    order: 11,
    section: 'Background',
  },
  {
    id: 'f_sec_motivation',
    key: 'sec_motivation',
    type: 'section_header',
    label: 'Motivation & Goals',
    order: 12,
    section: 'Motivation',
  },
  {
    id: 'f_motivation',
    key: 'motivation',
    type: 'long_text',
    label: 'Why do you want to join this program and earn this certification?',
    placeholder: 'Share your background, learning goals, and how this scholarship will help your career...',
    required: true,
    minLength: 50,
    maxLength: 2500,
    order: 13,
    section: 'Motivation',
  },
  {
    id: 'f_linkedin_url',
    key: 'linkedin_url',
    type: 'url',
    label: 'LinkedIn or Portfolio URL (Optional)',
    placeholder: 'https://linkedin.com/in/your-profile',
    required: false,
    order: 14,
    section: 'Supporting',
  },
  {
    id: 'f_cv_file',
    key: 'cv_file',
    type: 'file_upload',
    label: 'CV / Resume (Optional PDF, max 5 MB)',
    helperText: 'Stored securely and accessible only to authorized reviewers.',
    required: false,
    allowedMimeTypes: ['application/pdf'],
    maxFileSizeBytes: 5 * 1024 * 1024,
    order: 15,
    section: 'Supporting',
  },
  {
    id: 'f_consent',
    key: 'data_consent',
    type: 'checkbox',
    label:
      'I agree to the program terms and consent to AIHubTools processing my application data in accordance with Morocco Law 09-08 and GDPR.',
    required: true,
    order: 16,
    section: 'Consent',
  },
]

export const DEFAULT_SETTINGS: MentoringSettings = {
  moduleEnabled: true,
  allowPublicApplications: true,
  requireLoginToApply: false,
  preventDuplicateByEmail: true,
  dataRetentionDays: 365,
  defaultReplyToEmail: 'mentoring@aihubtools.ma',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

export const ENGLISHCAMP_PARTNER_ID = 'partner_englishcamp'
export const ENGLISHCAMP_PROGRAM_ID = 'prog_englishcamp_early_access'
export const ENGLISHCAMP_FORM_VERSION_ID = 'fv_englishcamp_early_v1'
export const DEFAULT_ENGLISHCAMP_INVITE_URL =
  'https://englishcamp.yahyanaim2001.workers.dev/invite?view=request'

export const ENGLISHCAMP_APPLICATION_FIELDS: FormField[] = [
  {
    id: 'ec_sec_personal',
    key: 'sec_personal',
    type: 'section_header',
    label: '1. Early Adopter Details',
    helperText:
      'Enter your details below. We send 20 early-access invitations per day in every batch.',
    order: 1,
    section: 'personal',
  },
  {
    id: 'ec_full_name',
    key: 'full_name',
    type: 'short_text',
    label: 'Full Name',
    placeholder: 'e.g., Youssef Benali',
    required: true,
    order: 2,
    section: 'personal',
    minLength: 2,
    maxLength: 100,
  },
  {
    id: 'ec_email',
    key: 'email',
    type: 'email',
    label: 'Email Address',
    placeholder: 'you@example.com',
    helperText:
      'Your EnglishCamp inscription link will be sent here when your daily batch (20/day) opens.',
    required: true,
    order: 3,
    section: 'personal',
  },
  {
    id: 'ec_phone',
    key: 'phone',
    type: 'phone',
    label: 'WhatsApp / Phone Number (Optional)',
    placeholder: '+212 6XX XXX XXX',
    required: false,
    order: 4,
    section: 'personal',
  },
  {
    id: 'ec_country',
    key: 'country',
    type: 'short_text',
    label: 'Country / City',
    placeholder: 'e.g., Morocco — Casablanca',
    required: true,
    order: 5,
    section: 'personal',
    maxLength: 80,
  },
  {
    id: 'ec_sec_profile',
    key: 'sec_profile',
    type: 'section_header',
    label: '2. English Learning Profile',
    helperText: 'Helps us tailor your EnglishCamp onboarding and batch placement.',
    order: 6,
    section: 'profile',
  },
  {
    id: 'ec_level',
    key: 'current_english_level',
    type: 'dropdown',
    label: 'Current English Level',
    required: true,
    order: 7,
    section: 'profile',
    options: [
      { label: 'Beginner (A1)', value: 'a1' },
      { label: 'Elementary (A2)', value: 'a2' },
      { label: 'Intermediate (B1)', value: 'b1' },
      { label: 'Upper-Intermediate (B2)', value: 'b2' },
      { label: 'Advanced (C1)', value: 'c1' },
    ],
  },
  {
    id: 'ec_goal',
    key: 'learning_goal',
    type: 'dropdown',
    label: 'Main Goal with EnglishCamp',
    required: true,
    order: 8,
    section: 'profile',
    options: [
      { label: 'Speak English Confidently', value: 'speaking' },
      { label: 'Career & Job Interviews', value: 'career' },
      { label: 'IELTS / TOEFL Exam Prep', value: 'exams' },
      { label: 'Academic Studies / Travel', value: 'academic' },
      { label: 'Daily Practice & Vocabulary', value: 'daily' },
    ],
  },
  {
    id: 'ec_weekly_hours',
    key: 'weekly_hours',
    type: 'dropdown',
    label: 'Daily / Weekly Practice Commitment',
    required: true,
    order: 9,
    section: 'profile',
    options: [
      { label: '15–20 min/day (2–3 hrs/week)', value: '2_3' },
      { label: '30–45 min/day (4–6 hrs/week)', value: '4_6' },
      { label: '1 hr/day (7–10 hrs/week)', value: '7_10' },
      { label: 'Intensive (10+ hrs/week)', value: '10_plus' },
    ],
  },
  {
    id: 'ec_motivation',
    key: 'motivation',
    type: 'long_text',
    label: 'What do you want to achieve with EnglishCamp? (Optional)',
    placeholder: 'Tell us briefly what you want to improve first (speaking, grammar, IELTS, job interviews...)',
    required: false,
    order: 10,
    section: 'profile',
    maxLength: 600,
  },
  {
    id: 'ec_consent',
    key: 'data_consent',
    type: 'checkbox',
    label:
      'I agree to share my pre-inscription details with AIHubTools & EnglishCamp so I can receive my early-access inscription link when my daily batch (20/day) opens (Law 09-08 / GDPR).',
    required: true,
    order: 11,
    section: 'consent',
  },
]

export function buildEnglishCampSeedData(): {
  template: FormTemplate
  partner: Partner
  program: Program
  tracks: LearningTrack[]
  formVersion: FormVersion
} {
  const now = new Date().toISOString()

  const template: FormTemplate = {
    id: 'tpl_englishcamp_early_v1',
    name: 'EnglishCamp Early Adopters Pre-Inscription',
    description:
      'Lightweight early-adopter pre-inscription form for EnglishCamp daily batch invitations (20 invitations per day).',
    fields: ENGLISHCAMP_APPLICATION_FIELDS,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  }

  const partner: Partner = {
    id: ENGLISHCAMP_PARTNER_ID,
    name: 'EnglishCamp',
    slug: 'englishcamp',
    logoUrl: '/logos/englishcamp.png',
    description:
      'AI-powered interactive English learning platform with placement tests, structured CEFR study plans, speaking, listening, reading, and IELTS/TOEFL preparation.',
    officialWebsite: 'https://englishcamp.yahyanaim2001.workers.dev',
    country: 'Morocco & Global',
    partnershipType: 'educational_license',
    status: 'active',
    availableCertifications: [
      'EnglishCamp Early Access',
      'CEFR A1–C1 Guided Route',
      'IELTS & TOEFL Practice',
    ],
    internalNotes:
      'Live Early Adopters pre-inscription program. Daily rollout of 20 invitations per day per batch. Admin sends EnglishCamp inscription link; EnglishCamp delivers the personal access code after signup.',
    isPublic: true,
    companyMatchSlugs: ['englishcamp'],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  const formVersion: FormVersion = {
    id: ENGLISHCAMP_FORM_VERSION_ID,
    programId: ENGLISHCAMP_PROGRAM_ID,
    versionNumber: 1,
    title: 'EnglishCamp Early Access — Pre-Inscription Form',
    description:
      'Pre-register in under 1 minute. We send 20 early-access invitations per day per batch.',
    fields: ENGLISHCAMP_APPLICATION_FIELDS,
    createdAt: now,
    createdBy: 'system-seed',
  }

  const program: Program = {
    id: ENGLISHCAMP_PROGRAM_ID,
    partnerId: partner.id,
    slug: 'early-access',
    title: 'EnglishCamp Early Access — Pre-Inscription',
    description:
      'Pre-register now to join EnglishCamp as an Early Adopter. Invitations are sent in daily batches of 20 invitations per day per batch. When your batch opens, we email you the official EnglishCamp inscription link so you can complete your registration and receive your personal access code directly from EnglishCamp.',
    programType: 'educational_license',
    totalSeats: 2000,
    confirmedSeats: true,
    voucherCoverageLabel: '20 Invites / Day · Early Access',
    voucherConfirmed: true,
    targetAudience:
      'Students, job seekers, developers, and lifelong learners ready to level up their English from A1 to C1.',
    eligibleCountries: ['Morocco', 'Global'],
    durationLabel: '20 Invitations / Day · Batch Rollout',
    eligibilityRequirements: [
      'Open to motivated English learners at any level (A1 to C1)',
      'Valid email address to receive your EnglishCamp inscription link & access code',
      'Willingness to practice regularly during Early Access and share product feedback',
    ],
    selectionCriteriaSummary: [
      'First-come, first-served daily rollout: 20 invitations sent per day per batch',
      'Verified email & clear English learning goal',
      'Balanced placement across A1–A2, B1–B2, and C1 tracks',
    ],
    benefits: [
      'Early-adopter access to EnglishCamp (placement test, AI study plan, vocabulary, grammar, listening & reading)',
      'Rolling daily batches — 20 invitations sent per day in every batch',
      'Direct EnglishCamp inscription link sent by email when your batch opens',
      'Personal invitation & access code delivered directly from EnglishCamp after completing inscription',
    ],
    termsAndConditions:
      'Pre-inscription reserves your place in the EnglishCamp Early Adopters queue. Invitations roll out in daily batches of 20 invitations per day. Completing inscription via the link we send triggers your personal access code directly from EnglishCamp.',
    faq: [
      {
        question: 'How fast will I receive my invitation?',
        answer:
          'We release 20 invitations per day in every batch on a rolling basis. As soon as your batch opens, we email you the official EnglishCamp inscription link.',
      },
      {
        question: 'Where does my EnglishCamp access code come from?',
        answer:
          'AIHubTools sends you the official EnglishCamp inscription link. Once you complete your inscription on EnglishCamp using that link, EnglishCamp generates and sends your personal access code directly to your email.',
      },
      {
        question: 'Is Early Access free to pre-register?',
        answer:
          'Yes! Early-adopter pre-inscription through AIHubTools is completely free.',
      },
    ],
    status: 'open',
    isPublic: true,
    activeFormVersionId: formVersion.id,
    evaluationCriteria: DEFAULT_EVALUATION_CRITERIA,
    voucherEligibilityRules: {
      minAttendancePct: 0,
      minCompletionPct: 0,
      minAssessmentScore: 0,
      requireMentorApproval: false,
    },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  const tracks: LearningTrack[] = [
    {
      id: 'track_englishcamp_foundations',
      programId: program.id,
      partnerId: partner.id,
      name: 'Foundations (A1–A2)',
      slug: 'foundations-a1-a2',
      description:
        'Build everyday English essentials: core grammar, daily vocabulary, phonics, listening drills, and guided study habits.',
      skillLevel: 'beginner',
      prerequisites: ['No prior English certification required'],
      learningObjectives: [
        'Master essential grammar patterns and core everyday vocabulary',
        'Build confidence reading and understanding everyday English',
        'Establish a sustainable 15–30 minute daily learning habit',
      ],
      associatedCourses: ['EnglishCamp Placement Test', 'A1–A2 Core Foundations'],
      associatedCertifications: ['EnglishCamp A2 Readiness'],
      availableSeats: 700,
      allocatedVouchers: 700,
      assignedMentorIds: [],
      durationLabel: '20 Invites / Day',
      requiredAssignments: ['Placement Test', 'Daily Practice Streak'],
      assessmentCriteria: 'Self-paced CEFR progression with interactive quizzes.',
      minimumPassingScore: 60,
      learningResources: [
        { title: 'EnglishCamp Platform', url: 'https://englishcamp.yahyanaim2001.workers.dev' },
      ],
      officialExternalLinks: [
        { title: 'EnglishCamp Inscription Portal', url: DEFAULT_ENGLISHCAMP_INVITE_URL },
      ],
      status: 'active',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'track_englishcamp_fluency',
      programId: program.id,
      partnerId: partner.id,
      name: 'Fluency & Career (B1–B2)',
      slug: 'fluency-career-b1-b2',
      description:
        'Accelerate professional fluency with listening labs, shadowing, essay templates, workplace writing, and real-world conversations.',
      skillLevel: 'intermediate',
      prerequisites: ['Basic A2/B1 English comprehension'],
      learningObjectives: [
        'Speak and write clearly for tech, business, and job interviews',
        'Strengthen listening comprehension with shadowing & audio drills',
        'Eliminate common B1–B2 grammar and collocation mistakes',
      ],
      associatedCourses: ['EnglishCamp B1–B2 Fluency Route', 'Shadowing & Listening Lab'],
      associatedCertifications: ['EnglishCamp B2 Fluency Milestone'],
      availableSeats: 800,
      allocatedVouchers: 800,
      assignedMentorIds: [],
      durationLabel: '20 Invites / Day',
      requiredAssignments: ['Placement Test', 'Weekly Listening & Writing Sprint'],
      assessmentCriteria: 'Continuous adaptive CEFR tracking across all skills.',
      minimumPassingScore: 70,
      learningResources: [
        { title: 'EnglishCamp Platform', url: 'https://englishcamp.yahyanaim2001.workers.dev' },
      ],
      officialExternalLinks: [
        { title: 'EnglishCamp Inscription Portal', url: DEFAULT_ENGLISHCAMP_INVITE_URL },
      ],
      status: 'active',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'track_englishcamp_advanced',
      programId: program.id,
      partnerId: partner.id,
      name: 'Advanced & IELTS / TOEFL (C1)',
      slug: 'advanced-ielts-toefl-c1',
      description:
        'Targeted mock exams, academic writing, C1 idioms, text analysis, and high-score strategies for IELTS and TOEFL candidates.',
      skillLevel: 'advanced',
      prerequisites: ['Solid B2 English proficiency'],
      learningObjectives: [
        'Train on timed IELTS & TOEFL reading, listening, and writing tasks',
        'Master C1 academic vocabulary, idioms, and precision grammar',
        'Track weak areas automatically with adaptive weekly reports',
      ],
      associatedCourses: ['IELTS Prep Studio', 'TOEFL Prep Studio', 'C1 Academic Writing'],
      associatedCertifications: ['IELTS / TOEFL Readiness'],
      availableSeats: 500,
      allocatedVouchers: 500,
      assignedMentorIds: [],
      durationLabel: '20 Invites / Day',
      requiredAssignments: ['Diagnostic Placement', 'Timed Mock Exam'],
      assessmentCriteria: 'Adaptive mock-exam readiness scoring.',
      minimumPassingScore: 75,
      learningResources: [
        { title: 'EnglishCamp Platform', url: 'https://englishcamp.yahyanaim2001.workers.dev' },
      ],
      officialExternalLinks: [
        { title: 'EnglishCamp Inscription Portal', url: DEFAULT_ENGLISHCAMP_INVITE_URL },
      ],
      status: 'active',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  ]

  return { template, partner, program, tracks, formVersion }
}

export function buildSeedMentoringData(): {
  templates: FormTemplate[]
  partners: Partner[]
  programs: Program[]
  tracks: LearningTrack[]
  formVersions: FormVersion[]
} {
  const now = '2026-01-15T10:00:00.000Z'

  const defaultTemplate: FormTemplate = {
    id: 'tpl_default_scholarship',
    name: 'Standard Scholarship & Mentoring Application',
    description:
      'Reusable application template covering personal details, academic/professional background, weekly commitment, motivation, optional CV upload, and Law 09-08 / GDPR consent.',
    fields: DEFAULT_APPLICATION_FIELDS,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  }

  // Illustrative UNPUBLISHED Cisco Morocco example per Master Prompt Section 6.
  // Status is 'prospect' and isPublic is false so it NEVER appears on public pages
  // until an administrator formally approves and publishes the partnership.
  const ciscoPartner: Partner = {
    id: 'partner_cisco_example',
    name: 'Cisco',
    slug: 'cisco',
    logoUrl: '/logos/cisco.png',
    description:
      'Proposed educational partnership through AIHubTools to deliver networking, cybersecurity, and automation certification scholarships for Moroccan learners.',
    officialWebsite: 'https://www.netacad.com',
    country: 'United States / Morocco',
    contactName: 'Partnership Desk (Draft)',
    contactEmail: '',
    partnershipType: 'certification_vouchers',
    status: 'prospect',
    availableCertifications: [
      'CCNA (Cisco Certified Network Associate)',
      'CCST Cybersecurity',
      'CCST Networking',
      'Cisco DevNet / Network Automation',
    ],
    internalNotes:
      'UNPUBLISHED EXAMPLE: Proposed 200-learner Morocco cohort via AIHubTools. Do not publish until official Cisco approval and voucher allocation agreement are signed.',
    isPublic: false,
    companyMatchSlugs: ['cisco', 'networking', 'cybersecurity'],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  const ciscoFormVersion: FormVersion = {
    id: 'fv_cisco_morocco_v1',
    programId: 'prog_cisco_morocco_200',
    versionNumber: 1,
    title: 'Cisco Morocco Certification Scholarship Application (Draft)',
    description: 'Draft application form for the proposed 200-learner Cisco Morocco cohort.',
    fields: DEFAULT_APPLICATION_FIELDS,
    createdAt: now,
    createdBy: 'system-seed',
  }

  const ciscoProgram: Program = {
    id: 'prog_cisco_morocco_200',
    partnerId: ciscoPartner.id,
    slug: 'cisco-morocco-certification-scholarship',
    title: 'Cisco Morocco Certification & Mentoring Scholarship (Draft Proposal)',
    description:
      'Illustrative unpublished program targeting 200 Moroccan learners across CCNA Networking, CCST Cybersecurity, CCST Networking, and Cisco Network Automation with structured mentoring and exam preparation.',
    programType: 'certification_scholarship',
    totalSeats: 200,
    confirmedSeats: false,
    voucherCoverageLabel: 'Pending official partner confirmation',
    voucherConfirmed: false,
    targetAudience: 'Moroccan university students, graduates, and early-career IT professionals',
    eligibleCountries: ['Morocco'],
    durationLabel: '12 Weeks',
    eligibilityRequirements: [
      'Resident in Morocco',
      'Able to commit at least 6 to 8 hours per week',
      'Basic familiarity with computers and English technical terminology',
    ],
    selectionCriteriaSummary: [
      'Motivation and career alignment (30%)',
      'Technical readiness (25%)',
      'Weekly study commitment (25%)',
      'Expected career and community impact (20%)',
    ],
    benefits: [
      'Structured 12-week mentoring cohort led by industry mentors',
      'Guided lab exercises and mock exam preparation',
      'Certification exam voucher (subject to partner confirmation and completion criteria)',
    ],
    termsAndConditions:
      'Selected beneficiaries must maintain at least 75% attendance and complete all required track assessments to qualify for certification exam vouchers.',
    faq: [
      {
        question: 'Is this program free for selected learners?',
        answer:
          'Yes. Sponsored training and mentoring are provided free of charge to selected beneficiaries once the partnership is officially approved.',
      },
      {
        question: 'How are certification exam vouchers awarded?',
        answer:
          'Vouchers are awarded exclusively to beneficiaries who meet attendance, progress, and mock exam thresholds.',
      },
    ],
    status: 'draft',
    isPublic: false,
    activeFormVersionId: ciscoFormVersion.id,
    evaluationCriteria: DEFAULT_EVALUATION_CRITERIA,
    voucherEligibilityRules: {
      minAttendancePct: 75,
      minCompletionPct: 80,
      minAssessmentScore: 70,
      requireMentorApproval: true,
    },
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  const ciscoTracks: LearningTrack[] = [
    {
      id: 'track_cisco_ccna',
      programId: ciscoProgram.id,
      partnerId: ciscoPartner.id,
      name: 'CCNA Networking',
      slug: 'ccna-networking',
      description:
        'Comprehensive routing, switching, IPv4/IPv6 subnetting, network security fundamentals, and enterprise network operations.',
      skillLevel: 'intermediate',
      prerequisites: ['Basic IT literacy', 'Familiarity with TCP/IP concepts'],
      learningObjectives: [
        'Configure and troubleshoot enterprise routers and switches',
        'Design IPv4/IPv6 addressing schemes and VLANs',
        'Implement core network security and automation basics',
      ],
      associatedCourses: ['Cisco Networking Basics', 'Switching, Routing, and Wireless Essentials'],
      associatedCertifications: ['CCNA 200-301'],
      availableSeats: 80,
      allocatedVouchers: 80,
      assignedMentorIds: [],
      durationLabel: '12 Weeks',
      requiredAssignments: ['Packet Tracer Labs 1-6', 'Subnetting Capstone', 'CCNA Mock Exam'],
      assessmentCriteria: 'Minimum 75% lab completion and 70% on final mock exam.',
      minimumPassingScore: 70,
      learningResources: [
        { title: 'Cisco Networking Academy Portal', url: 'https://www.netacad.com' },
      ],
      officialExternalLinks: [
        { title: 'CCNA Exam Topics', url: 'https://learningnetwork.cisco.com/s/ccna-exam-topics' },
      ],
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'track_cisco_ccst_cyber',
      programId: ciscoProgram.id,
      partnerId: ciscoPartner.id,
      name: 'CCST Cybersecurity',
      slug: 'ccst-cybersecurity',
      description:
        'Entry-level cybersecurity principles, threat analysis, endpoint defense, incident response, and security governance.',
      skillLevel: 'beginner',
      prerequisites: ['Basic computer and internet literacy'],
      learningObjectives: [
        'Identify common cyber threats and attack vectors',
        'Apply defense-in-depth and endpoint hardening practices',
        'Prepare for Cisco Certified Support Technician (CCST) Cybersecurity',
      ],
      associatedCourses: ['Introduction to Cybersecurity', 'Endpoint Security'],
      associatedCertifications: ['CCST Cybersecurity'],
      availableSeats: 60,
      allocatedVouchers: 60,
      assignedMentorIds: [],
      durationLabel: '10 Weeks',
      requiredAssignments: ['Threat Modeling Exercise', 'SOC Triage Lab', 'CCST Mock Exam'],
      assessmentCriteria: 'Minimum 75% attendance and 70% on CCST practice assessment.',
      minimumPassingScore: 70,
      learningResources: [
        { title: 'Cisco Skills for All - Cybersecurity', url: 'https://www.netacad.com' },
      ],
      officialExternalLinks: [
        { title: 'CCST Cybersecurity Overview', url: 'https://www.cisco.com/site/us/en/learn/training-certifications/certifications/support-technician/index.html' },
      ],
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'track_cisco_ccst_net',
      programId: ciscoProgram.id,
      partnerId: ciscoPartner.id,
      name: 'CCST Networking',
      slug: 'ccst-networking',
      description:
        'Foundational networking track covering OSI/TCP-IP models, cabling, wireless setup, and entry-level network troubleshooting.',
      skillLevel: 'beginner',
      prerequisites: ['No prior networking certification required'],
      learningObjectives: [
        'Explain core networking standards and protocols',
        'Troubleshoot small-office and home-office connectivity',
        'Prepare for Cisco Certified Support Technician (CCST) Networking',
      ],
      associatedCourses: ['Networking Basics', 'Network Addressing and Basic Troubleshooting'],
      associatedCertifications: ['CCST Networking'],
      availableSeats: 40,
      allocatedVouchers: 40,
      assignedMentorIds: [],
      durationLabel: '8 Weeks',
      requiredAssignments: ['Home Network Lab', 'Troubleshooting Case Study', 'CCST Mock Exam'],
      assessmentCriteria: 'Minimum 75% attendance and 70% passing score on mock exam.',
      minimumPassingScore: 70,
      learningResources: [
        { title: 'Cisco Skills for All - Networking', url: 'https://www.netacad.com' },
      ],
      officialExternalLinks: [
        { title: 'CCST Networking Overview', url: 'https://www.cisco.com/site/us/en/learn/training-certifications/certifications/support-technician/index.html' },
      ],
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'track_cisco_automation',
      programId: ciscoProgram.id,
      partnerId: ciscoPartner.id,
      name: 'Cisco Network Automation',
      slug: 'cisco-network-automation',
      description:
        'Programmable networking with Python, RESTCONF/NETCONF APIs, Ansible playbooks, and DevNet automation workflows.',
      skillLevel: 'advanced',
      prerequisites: ['CCNA-level networking knowledge', 'Basic Python scripting'],
      learningObjectives: [
        'Automate network configuration with Python and REST APIs',
        'Use Git and CI workflows for infrastructure-as-code',
        'Prepare for Cisco DevNet Associate concepts',
      ],
      associatedCourses: ['DevNet Associate Fundamentals', 'Python for Network Engineers'],
      associatedCertifications: ['Cisco DevNet Associate'],
      availableSeats: 20,
      allocatedVouchers: 20,
      assignedMentorIds: [],
      durationLabel: '12 Weeks',
      requiredAssignments: ['REST API Automation Script', 'Ansible Lab', 'Automation Capstone'],
      assessmentCriteria: 'Working GitHub automation project and 75% assessment score.',
      minimumPassingScore: 75,
      learningResources: [
        { title: 'Cisco DevNet Learning Labs', url: 'https://developer.cisco.com' },
      ],
      officialExternalLinks: [
        { title: 'Cisco DevNet Certifications', url: 'https://developer.cisco.com/certification/' },
      ],
      status: 'draft',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  ]

  const ec = buildEnglishCampSeedData()

  return {
    templates: [defaultTemplate, ec.template],
    partners: [ciscoPartner, ec.partner],
    programs: [ciscoProgram, ec.program],
    tracks: [...ciscoTracks, ...ec.tracks],
    formVersions: [ciscoFormVersion, ec.formVersion],
  }
}
