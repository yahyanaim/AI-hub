'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import { DynamicFormBuilder } from '@/components/admin/mentoring/DynamicFormBuilder'
import { MentoringAnalyticsView } from '@/components/admin/mentoring/MentoringAnalyticsView'
import { MentoringApplicationForm } from '@/components/mentoring/MentoringApplicationForm'
import type { SmartEvaluationResult } from '@/lib/server/mentoring/evaluator'
import {
  optimizeApplicantSelection,
  optimizeVoucherAllocation,
} from '@/lib/server/mentoring/optimizer'
import {
  NexoraMetricGrid,
  NexoraPager,
  NexoraPanel,
  NexoraSheet,
  NexoraTable,
  NexoraTableCell,
  NexoraTableRow,
} from '@/components/admin/mentoring/NexoraPrimitives'
import type {
  Announcement,
  Application,
  ApplicationStatus,
  Beneficiary,
  FormField,
  FormTemplate,
  FormVersion,
  LearningTrack,
  MaskedVoucher,
  Mentor,
  MentoringAnalyticsSummary,
  MentoringAuditEntry,
  MentoringSession,
  MentoringSettings,
  Partner,
  PartnershipStatus,
  PartnershipType,
  Program,
  ProgramStatus,
  ProgramType,
  TrackSkillLevel,
} from '@/types/mentoring'

type SubTab =
  | 'overview'
  | 'partners'
  | 'programs'
  | 'tracks'
  | 'applications'
  | 'beneficiaries'
  | 'mentors'
  | 'vouchers'
  | 'announcements'
  | 'analytics'
  | 'settings'

type SheetKind =
  | null
  | 'partner'
  | 'program'
  | 'track'
  | 'mentor'
  | 'session'
  | 'voucher'
  | 'announcement'

const SUB_TABS: Array<{ id: SubTab; label: string; icon: FacetedGlyphKind }> = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'partners', label: 'Partners', icon: 'folder' },
  { id: 'programs', label: 'Programs', icon: 'graduation' },
  { id: 'tracks', label: 'Tracks', icon: 'book' },
  { id: 'applications', label: 'Applications', icon: 'file' },
  { id: 'beneficiaries', label: 'Beneficiaries', icon: 'users' },
  { id: 'mentors', label: 'Mentors', icon: 'award' },
  { id: 'vouchers', label: 'Vouchers', icon: 'key' },
  { id: 'announcements', label: 'Announcements', icon: 'megaphone' },
  { id: 'analytics', label: 'Analytics', icon: 'bar-chart' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

const PARTNER_STATUSES: PartnershipStatus[] = [
  'prospect',
  'contacted',
  'under_discussion',
  'approved',
  'active',
  'suspended',
  'completed',
  'rejected',
]

const PROGRAM_STATUSES: ProgramStatus[] = [
  'draft',
  'upcoming',
  'open',
  'applications_closed',
  'under_evaluation',
  'in_progress',
  'completed',
  'archived',
]

const APP_STATUSES: ApplicationStatus[] = [
  'submitted',
  'under_review',
  'shortlisted',
  'waitlisted',
  'accepted',
  'rejected',
  'withdrawn',
]

function statusPillClass(status: string): string {
  switch (status) {
    case 'active':
    case 'approved':
    case 'open':
    case 'accepted':
    case 'certified':
    case 'delivered':
    case 'used':
      return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
    case 'shortlisted':
    case 'under_review':
    case 'under_discussion':
    case 'upcoming':
    case 'in_progress':
    case 'enrolled':
      return 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
    case 'waitlisted':
    case 'contacted':
    case 'prospect':
    case 'draft':
    case 'available':
      return 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
    case 'rejected':
    case 'suspended':
    case 'revoked':
    case 'dropped':
      return 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
  }
}

function paginateSlice<T>(items: T[], page: number, pageSize: number): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  return items.slice((safePage - 1) * pageSize, safePage * pageSize)
}

const INPUT_CLS =
  'h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 transition-colors focus:border-brand-orange focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white'

const PRIMARY_BTN =
  'liquid-glass-btn inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold'

const OUTLINE_BTN =
  'liquid-glass-btn inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium'

export function AdminMentoringSection() {
  const [tab, setTab] = useState<SubTab>('overview')
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [pages, setPages] = useState({
    overviewPartners: 1,
    overviewAudit: 1,
    partners: 1,
    programs: 1,
    tracks: 1,
    applications: 1,
    beneficiaries: 1,
    mentors: 1,
    sessions: 1,
    vouchers: 1,
    announcements: 1,
    analyticsPartners: 1,
  })
  const setPage = (key: keyof typeof pages, next: number) =>
    setPages((prev) => ({ ...prev, [key]: next }))

  const [partners, setPartners] = useState<Partner[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [formVersions, setFormVersions] = useState<Record<string, FormVersion | null>>({})
  const [templates, setTemplates] = useState<FormTemplate[]>([])
  const [tracks, setTracks] = useState<LearningTrack[]>([])
  const [applications, setApplications] = useState<Application[]>([])
  const [smartByApp, setSmartByApp] = useState<Record<string, SmartEvaluationResult>>({})
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([])
  const [mentors, setMentors] = useState<Mentor[]>([])
  const [sessions, setSessions] = useState<MentoringSession[]>([])
  const [vouchers, setVouchers] = useState<MaskedVoucher[]>([])
  const [voucherDrops, setVoucherDrops] = useState<
    Array<{
      id: string
      title: string
      subtitle: string
      trackTag: string
      value: string
      unit: string
      badge: string
      state: 'disabled' | 'preview' | 'live'
      applyUrl?: string
      updatedAt?: string
    }>
  >([])
  const [updatingDropId, setUpdatingDropId] = useState<string | null>(null)
  const [dropUrlDrafts, setDropUrlDrafts] = useState<Record<string, string>>({})
  const [editingSuivi, setEditingSuivi] = useState<{
    id: string
    fullName: string
    status: Beneficiary['status']
    progressPct: number
    attendancePct: number
    assessmentScore: number
    mentorApprovedForVoucher: boolean
    certificationEarned: boolean
  } | null>(null)
  const [savingSuivi, setSavingSuivi] = useState(false)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [analytics, setAnalytics] = useState<MentoringAnalyticsSummary | null>(null)
  const [auditLogs, setAuditLogs] = useState<MentoringAuditEntry[]>([])
  const [settings, setSettings] = useState<MentoringSettings | null>(null)

  // Form states for Nexora slide-over sheets
  const [partnerForm, setPartnerForm] = useState({
    name: '',
    officialWebsite: '',
    country: 'Global',
    description: '',
    partnershipType: 'certification_vouchers' as PartnershipType,
    status: 'prospect' as PartnershipStatus,
    isPublic: false,
    internalNotes: '',
  })

  const [programForm, setProgramForm] = useState({
    partnerId: '',
    title: '',
    description: '',
    programType: 'certification_scholarship' as ProgramType,
    totalSeats: 100,
    durationLabel: '12 Weeks',
    status: 'draft' as ProgramStatus,
    isPublic: false,
    confirmedSeats: false,
    voucherConfirmed: false,
    voucherCoverageLabel: '',
    applicationDeadline: '',
  })

  const [editingFormProgramId, setEditingFormProgramId] = useState<string | null>(null)
  const [editingFormFields, setEditingFormFields] = useState<FormField[]>([])
  const [previewFormProgramId, setPreviewFormProgramId] = useState<string | null>(null)

  const [trackForm, setTrackForm] = useState({
    programId: '',
    name: '',
    description: '',
    skillLevel: 'beginner' as TrackSkillLevel,
    availableSeats: 40,
    allocatedVouchers: 40,
    durationLabel: '12 Weeks',
  })

  const [appSearch, setAppSearch] = useState('')
  const [appStatusFilter, setAppStatusFilter] = useState('')
  const [appProgramFilter, setAppProgramFilter] = useState('')
  const [inviteLinkUrl, setInviteLinkUrl] = useState(
    'https://englishcamp.yahyanaim2001.workers.dev/invite?view=request'
  )
  const [inviteCustomNote, setInviteCustomNote] = useState('')
  const [sendingInviteAppId, setSendingInviteAppId] = useState<string | null>(null)
  const [sendingInviteBatch, setSendingInviteBatch] = useState(false)
  const [copiedShareUrl, setCopiedShareUrl] = useState(false)
  const [scoringApp, setScoringApp] = useState<Application | null>(null)
  const [viewingApp, setViewingApp] = useState<Application | null>(null)
  const [scoreInputs, setScoreInputs] = useState<Record<string, number>>({})
  const [scoreNote, setScoreNote] = useState('')

  const [mentorForm, setMentorForm] = useState({
    fullName: '',
    email: '',
    userId: '',
    headline: '',
    expertise: '',
    assignedProgramId: '',
  })

  const [sessionForm, setSessionForm] = useState({
    programId: '',
    mentorId: '',
    title: '',
    scheduledAt: '',
    meetingUrl: '',
  })

  const [voucherForm, setVoucherForm] = useState({
    programId: '',
    certificationName: '',
    code: '',
    expiresAt: '',
  })
  const [assignMap, setAssignMap] = useState<Record<string, string>>({})
  const [revealedCodes, setRevealedCodes] = useState<Record<string, string>>({})
  const [voucherStatusFilter, setVoucherStatusFilter] = useState<string>('all')
  const [voucherSearch, setVoucherSearch] = useState('')
  const [orProgramId, setOrProgramId] = useState('')
  const [orPage, setOrPage] = useState(1)
  const [applyingOrPlan, setApplyingOrPlan] = useState(false)
  const [orAppProgramId, setOrAppProgramId] = useState('')
  const [orAppPage, setOrAppPage] = useState(1)
  const [applyingOrApps, setApplyingOrApps] = useState(false)

  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    programId: '',
    audience: 'all_beneficiaries' as Announcement['audience'],
  })

  const flash = (type: 'ok' | 'err', text: string) => {
    setBanner({ type, text })
    setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 5000)
  }

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      // Single batched low-cost bootstrap call (1 serverless invocation instead of 10)
      const res = await fetch('/api/admin/mentoring/bootstrap', { cache: 'no-store' })
      if (!res.ok) throw new Error('Bootstrap failed')
      const d = await res.json()
      setPartners(d.partners || [])
      setPrograms(d.programs || [])
      setFormVersions(d.formVersions || {})
      setTemplates(d.templates || [])
      setTracks(d.tracks || [])
      setApplications(d.applications || [])
      setSmartByApp(d.smartByApp || {})
      setBeneficiaries(d.beneficiaries || [])
      setMentors(d.mentors || [])
      setSessions(d.sessions || [])
      setVouchers(d.vouchers || [])
      if (Array.isArray(d.voucherDrops)) {
        setVoucherDrops(d.voucherDrops)
        setDropUrlDrafts(
          Object.fromEntries(
            (d.voucherDrops as Array<{ id: string; applyUrl?: string }>).map((dr) => [dr.id, dr.applyUrl || ''])
          )
        )
      }
      setAnnouncements(d.announcements || [])
      setAnalytics(d.analytics || null)
      setAuditLogs(d.auditLogs || [])
      setSettings(d.settings || null)
    } catch {
      flash('err', 'Failed to load mentoring data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const partnerName = (id: string) => partners.find((p) => p.id === id)?.name || id
  const programTitle = (id: string) => programs.find((p) => p.id === id)?.title || id
  const trackName = (id: string) => tracks.find((t) => t.id === id)?.name || id
  const isEarlyAccessProgram = (p?: Pick<Program, 'id' | 'slug' | 'title'> | null) =>
    Boolean(
      p &&
        (p.id === 'prog_englishcamp_early_access' ||
          p.slug === 'early-access' ||
          p.title.toLowerCase().includes('englishcamp'))
    )
  const isEarlyAccessProgramById = (programId: string) =>
    isEarlyAccessProgram(programs.find((p) => p.id === programId))

  const topsisPrograms = useMemo(
    () => programs.filter((p) => !isEarlyAccessProgram(p)),
    [programs]
  )

  const activeOrProgram = useMemo(
    () => topsisPrograms.find((p) => p.id === orProgramId) ?? topsisPrograms[0] ?? null,
    [topsisPrograms, orProgramId]
  )

  const orPlan = useMemo(() => {
    if (tab !== 'vouchers' || !activeOrProgram) return null
    return optimizeVoucherAllocation({
      program: activeOrProgram,
      tracks,
      beneficiaries,
      vouchers,
    })
  }, [tab, activeOrProgram, tracks, beneficiaries, vouchers])

  const handleApplyOptimalVouchers = async () => {
    if (!activeOrProgram || !orPlan || orPlan.assignments.length === 0) return
    if (
      !window.confirm(
        `Assign ${orPlan.assignments.length} voucher(s) using the Operations Research optimal plan (Expected certified graduates: ${orPlan.summary.expectedCertifiedGraduates})?`
      )
    ) {
      return
    }
    setApplyingOrPlan(true)
    try {
      const res = await fetch('/api/admin/mentoring/vouchers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assign_optimal', programId: activeOrProgram.id }),
      })
      const d = (await res.json().catch(() => ({}))) as {
        assignedCount?: number
        expectedCertifiedGraduates?: number
        error?: string
      }
      if (!res.ok) return flash('err', d.error || 'Optimal voucher assignment failed.')
      flash(
        'ok',
        `Assigned ${d.assignedCount ?? 0} voucher(s) via OR Optimizer (Expected graduates: ${d.expectedCertifiedGraduates ?? 0}).`
      )
      await loadAll()
    } finally {
      setApplyingOrPlan(false)
    }
  }

  const activeOrAppProgram = useMemo(
    () => topsisPrograms.find((p) => p.id === orAppProgramId) ?? topsisPrograms[0] ?? null,
    [topsisPrograms, orAppProgramId]
  )

  const isFilteredToEarlyAccess = Boolean(
    appProgramFilter && isEarlyAccessProgramById(appProgramFilter)
  )

  const orAppPlan = useMemo(() => {
    if (tab !== 'applications' || !activeOrAppProgram || isFilteredToEarlyAccess) return null
    return optimizeApplicantSelection({
      program: activeOrAppProgram,
      tracks,
      applications,
      beneficiaries,
    })
  }, [tab, activeOrAppProgram, isFilteredToEarlyAccess, tracks, applications, beneficiaries])

  const handleApplyOptimalApplicants = async (targetStatus: 'shortlisted' | 'accepted') => {
    if (!activeOrAppProgram || !orAppPlan || orAppPlan.selectedApplicationIds.length === 0) return
    const verb = targetStatus === 'accepted' ? 'Accept & enroll' : 'Shortlist'
    if (
      !window.confirm(
        `${verb} ${orAppPlan.selectedApplicationIds.length} applicant(s) using the Operations Research Formulaire Optimizer (Expected completions: ${orAppPlan.summary.expectedCompletions})?`
      )
    ) {
      return
    }
    setApplyingOrApps(true)
    try {
      const res = await fetch('/api/admin/mentoring/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'select_optimal',
          programId: activeOrAppProgram.id,
          targetStatus,
        }),
      })
      const d = (await res.json().catch(() => ({}))) as {
        selectedCount?: number
        expectedCompletions?: number
        error?: string
      }
      if (!res.ok) return flash('err', d.error || 'Optimal applicant selection failed.')
      flash(
        'ok',
        `${targetStatus === 'accepted' ? 'Accepted' : 'Shortlisted'} ${d.selectedCount ?? 0} applicant(s) via OR Formulaire Optimizer (Expected completions: ${d.expectedCompletions ?? 0}).`
      )
      await loadAll()
    } finally {
      setApplyingOrApps(false)
    }
  }

  // ---- Handlers ----
  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partnerForm),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to create partner.')
    flash('ok', `Partner "${data.partner.name}" created.`)
    setPartnerForm({
      name: '',
      officialWebsite: '',
      country: 'Global',
      description: '',
      partnershipType: 'certification_vouchers',
      status: 'prospect',
      isPublic: false,
      internalNotes: '',
    })
    setSheet(null)
    await loadAll()
  }

  const handleTogglePartnerPublish = async (p: Partner, nextStatus?: PartnershipStatus) => {
    const status = nextStatus ?? p.status
    const canPub = status === 'approved' || status === 'active'
    const res = await fetch('/api/admin/mentoring/partners', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: p.id,
        status,
        isPublic: nextStatus ? p.isPublic && canPub : !p.isPublic,
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Update failed.')
    flash('ok', `Updated partner "${p.name}".`)
    await loadAll()
  }

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...programForm,
        partnerId: programForm.partnerId || partners[0]?.id,
        formFields: templates[0]?.fields,
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to create program.')
    flash('ok', `Program "${data.program.title}" created.`)
    setProgramForm((f) => ({ ...f, title: '', description: '' }))
    setSheet(null)
    await loadAll()
  }

  const handleSaveProgramForm = async () => {
    if (!editingFormProgramId) return
    const res = await fetch('/api/admin/mentoring/programs', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editingFormProgramId, formFields: editingFormFields }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to save form version.')
    flash('ok', 'Saved new versioned application form.')
    setEditingFormProgramId(null)
    await loadAll()
  }

  const handleCreateTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/tracks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...trackForm,
        programId: trackForm.programId || programs[0]?.id,
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to create track.')
    flash('ok', `Learning track "${data.track.name}" created.`)
    setTrackForm((f) => ({ ...f, name: '', description: '' }))
    setSheet(null)
    await loadAll()
  }

  const handleApplicationStatus = async (applicationId: string, newStatus: ApplicationStatus) => {
    const res = await fetch('/api/admin/mentoring/applications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId, newStatus }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Status update failed.')
    flash('ok', `Application updated to ${newStatus}.`)
    await loadAll()
  }

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scoringApp) return
    const res = await fetch('/api/admin/mentoring/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'evaluate',
        applicationId: scoringApp.id,
        scores: scoreInputs,
        notes: scoreNote,
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Evaluation failed.')
    flash('ok', `Evaluation saved (weighted score: ${data.evaluation.weightedScore}/100).`)
    setScoringApp(null)
    setScoreNote('')
    await loadAll()
  }

  const handleSmartPreScoreAll = async () => {
    const res = await fetch('/api/admin/mentoring/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'apply_smart_unscored' }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Smart pre-scoring failed.')
    flash('ok', `Smart multi-factor pre-score applied to ${data.scoredCount} unscored application(s).`)
    await loadAll()
  }

  const handleSendInviteLink = async (app: Application) => {
    const url = inviteLinkUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      return flash('err', 'Please enter a valid https:// inscription URL before sending.')
    }
    setSendingInviteAppId(app.id)
    try {
      const res = await fetch('/api/admin/mentoring/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_invite_link',
          applicationId: app.id,
          inviteUrl: url,
          notes: inviteCustomNote.trim() || undefined,
          markAccepted: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) return flash('err', data.error || 'Failed to send inscription link.')
      flash(
        'ok',
        `Inscription link sent to ${app.applicantName} (${app.applicantEmail}) — ${data.notificationStatus === 'sent' ? 'delivered via email' : 'logged (configure RESEND_API_KEY for live email)'}.`
      )
      await loadAll()
    } finally {
      setSendingInviteAppId(null)
    }
  }

  const handleSendDailyInviteBatch = async (programId: string, pendingCount: number) => {
    const url = inviteLinkUrl.trim()
    if (!/^https?:\/\//i.test(url)) {
      return flash('err', 'Please enter a valid https:// inscription URL before sending a batch.')
    }
    const batchSize = Math.min(20, pendingCount)
    if (batchSize <= 0) {
      return flash('err', 'No uninvited applicants waiting in the queue for this program.')
    }
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Send the inscription link (${url}) to the next ${batchSize} uninvited early adopter(s) (FIFO daily batch, max 20/day)?`
      )
    ) {
      return
    }
    setSendingInviteBatch(true)
    try {
      const res = await fetch('/api/admin/mentoring/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_invite_link',
          programId,
          batchLimit: 20,
          inviteUrl: url,
          notes: inviteCustomNote.trim() || undefined,
          markAccepted: true,
        }),
      })
      const data = await res.json()
      if (!res.ok) return flash('err', data.error || 'Batch invite send failed.')
      flash(
        'ok',
        `Daily batch dispatched: ${data.sentCount} inscription link(s) sent${data.failedCount ? `, ${data.failedCount} failed` : ''}.`
      )
      await loadAll()
    } finally {
      setSendingInviteBatch(false)
    }
  }

  const handleAnalyticsFilter = async (filters: { partnerId?: string; programId?: string }) => {
    const qs = new URLSearchParams()
    if (filters.partnerId) qs.set('partnerId', filters.partnerId)
    if (filters.programId) qs.set('programId', filters.programId)
    const res = await fetch(`/api/admin/mentoring/analytics?${qs.toString()}`, { cache: 'no-store' })
    const data = await res.json()
    if (res.ok && data.analytics) setAnalytics(data.analytics)
  }

  const handleCreateMentor = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/mentors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: mentorForm.fullName,
        email: mentorForm.email,
        userId: mentorForm.userId || undefined,
        headline: mentorForm.headline,
        expertise: mentorForm.expertise
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        assignedProgramIds: mentorForm.assignedProgramId ? [mentorForm.assignedProgramId] : [],
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to add mentor.')
    flash('ok', `Mentor "${data.mentor.fullName}" added.`)
    setMentorForm({
      fullName: '',
      email: '',
      userId: '',
      headline: '',
      expertise: '',
      assignedProgramId: '',
    })
    setSheet(null)
    await loadAll()
  }

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/mentors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'session', ...sessionForm }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to schedule session.')
    flash('ok', `Session "${data.session.title}" scheduled.`)
    setSessionForm({ programId: '', mentorId: '', title: '', scheduledAt: '', meetingUrl: '' })
    setSheet(null)
    await loadAll()
  }

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/vouchers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        ...voucherForm,
        programId: voucherForm.programId || programs[0]?.id,
      }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to add voucher.')
    flash('ok', `Encrypted voucher ${data.voucher.maskedCode} stored.`)
    setVoucherForm((v) => ({ ...v, code: '' }))
    setSheet(null)
    await loadAll()
  }

  const handleAssignVoucher = async (voucherId: string) => {
    const beneficiaryId = assignMap[voucherId]
    if (!beneficiaryId) return flash('err', 'Select a beneficiary first.')
    const res = await fetch('/api/admin/mentoring/vouchers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign', voucherId, beneficiaryId }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Voucher assignment failed.')
    flash('ok', 'Voucher assigned and beneficiary notified.')
    await loadAll()
  }

  const handleRevealVoucher = async (voucherId: string) => {
    const res = await fetch('/api/admin/mentoring/vouchers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reveal', voucherId }),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to reveal voucher.')
    setRevealedCodes((prev) => ({ ...prev, [voucherId]: data.code }))
  }

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/admin/mentoring/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(annForm),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Failed to publish announcement.')
    flash('ok', 'Announcement published.')
    setAnnForm({ title: '', body: '', programId: '', audience: 'all_beneficiaries' })
    setSheet(null)
    await loadAll()
  }

  const handleUpdateSettings = async (patch: Partial<MentoringSettings>) => {
    const res = await fetch('/api/admin/mentoring/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const data = await res.json()
    if (!res.ok) return flash('err', data.error || 'Settings update failed.')
    setSettings(data.settings)
    flash('ok', 'Mentoring settings saved.')
  }

  const filteredApps = applications.filter((a) => {
    if (appProgramFilter && a.programId !== appProgramFilter) return false
    if (appStatusFilter && a.status !== appStatusFilter) return false
    if (appSearch.trim()) {
      const q = appSearch.toLowerCase()
      return (
        a.applicantName.toLowerCase().includes(q) ||
        a.applicantEmail.toLowerCase().includes(q) ||
        a.referenceCode.toLowerCase().includes(q)
      )
    }
    return true
  })

  const inviteTargetProgram =
    programs.find((p) => p.id === appProgramFilter) ||
    programs.find((p) => p.slug === 'early-access' || p.title.toLowerCase().includes('englishcamp')) ||
    programs[0] ||
    null

  const inviteTargetPartner = inviteTargetProgram
    ? partners.find((pt) => pt.id === inviteTargetProgram.partnerId) || null
    : null

  const inviteQueueApps = inviteTargetProgram
    ? applications.filter(
        (a) =>
          a.programId === inviteTargetProgram.id &&
          a.status !== 'rejected' &&
          a.status !== 'withdrawn'
      )
    : []

  const todayIsoPrefix = new Date().toISOString().slice(0, 10)
  const invitedTotalCount = inviteQueueApps.filter((a) => Boolean(a.inviteLinkSentAt)).length
  const invitedTodayCount = inviteQueueApps.filter((a) =>
    a.inviteLinkSentAt?.startsWith(todayIsoPrefix)
  ).length
  const pendingInviteCount = inviteQueueApps.filter((a) => !a.inviteLinkSentAt).length
  const publicFormShareUrl =
    inviteTargetPartner && inviteTargetProgram
      ? `${typeof window !== 'undefined' ? window.location.origin : 'https://www.aihubtools.ma'}/mentoring/${inviteTargetPartner.slug}/${inviteTargetProgram.slug}`
      : ''

  const filteredVouchers = vouchers.filter((v) => {
    if (voucherStatusFilter !== 'all' && v.status !== voucherStatusFilter) return false
    if (voucherSearch.trim()) {
      const q = voucherSearch.toLowerCase()
      return (
        v.certificationName.toLowerCase().includes(q) ||
        v.maskedCode.toLowerCase().includes(q) ||
        programTitle(v.programId).toLowerCase().includes(q)
      )
    }
    return true
  })

  return (
    <div className="space-y-6">
      {/* Single-Line Liquid Glass Sub-Nav Strip */}
      <div className="liquid-glass-card flex flex-nowrap items-center justify-between gap-1.5 overflow-x-auto rounded-full px-2.5 py-2">
        <div className="flex flex-nowrap items-center gap-1">
          {SUB_TABS.map((t) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-medium transition-all ${
                  active
                    ? 'bg-brand-orange text-white shadow-sm shadow-brand-orange/30'
                    : 'liquid-glass-btn'
                }`}
              >
                <FacetedGlyph kind={t.icon} onAccent={active} className="h-3.5 w-3.5 shrink-0" />
                {t.label}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          title="Refresh mentoring data"
          aria-label="Refresh mentoring data"
          className="liquid-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
        >
          <FacetedGlyph kind="refresh" className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* 1. OVERVIEW */}
      {tab === 'overview' && analytics && (
        <div className="space-y-6">
          <NexoraMetricGrid
            cards={[
              {
                key: 'partners',
                title: 'Partners',
                value: analytics.totals.partners,
                badge: { label: `${analytics.totals.activePartners} active`, className: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
                footer: { icon: 'folder', text: 'AIHubTools educational alliances' },
              },
              {
                key: 'programs',
                title: 'Scholarship Programs',
                value: analytics.totals.programs,
                valueClassName: 'text-brand-orange',
                badge: { label: `${analytics.totals.openPrograms} open` },
                footer: { icon: 'graduation', text: `${analytics.totals.tracks} learning tracks configured` },
              },
              {
                key: 'applications',
                title: 'Applications',
                value: analytics.totals.applications,
                badge: { label: `${analytics.rates.acceptanceRatePct}% accepted`, className: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
                footer: { icon: 'file', text: `${analytics.totals.shortlisted} shortlisted for review` },
              },
              {
                key: 'beneficiaries',
                title: 'Beneficiaries & Vouchers',
                value: analytics.totals.beneficiaries,
                valueClassName: 'text-emerald-600 dark:text-emerald-400',
                badge: { label: `${analytics.totals.certifiedBeneficiaries} certified`, className: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
                footer: { icon: 'key', text: `${analytics.totals.vouchersAssigned}/${analytics.totals.vouchersTotal} vouchers assigned` },
              },
            ]}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <NexoraPanel
              title="Partner Pipeline"
              hint="Only approved or active partners can be published publicly"
              actions={
                <button type="button" onClick={() => setSheet('partner')} className={OUTLINE_BTN}>
                  <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> Add Partner
                </button>
              }
            >
              <NexoraTable headers={[{ label: 'Partner' }, { label: 'Status' }, { label: 'Visibility', align: 'right' }]}>
                {paginateSlice(partners, pages.overviewPartners, 5).map((p) => (
                  <NexoraTableRow key={p.id}>
                    <NexoraTableCell>
                      <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                      <p className="text-[11px] text-slate-400">/{p.slug}</p>
                    </NexoraTableCell>
                    <NexoraTableCell>
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(p.status)}`}>
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right text-[11px] text-slate-500">
                      {p.isPublic ? 'Published' : 'Private Draft'}
                    </NexoraTableCell>
                  </NexoraTableRow>
                ))}
              </NexoraTable>
              <NexoraPager
                page={pages.overviewPartners}
                total={partners.length}
                pageSize={5}
                onPageChange={(next) => setPage('overviewPartners', next)}
              />
            </NexoraPanel>

            <NexoraPanel title="Recent Audit Activity" hint="Immutable record of partner, voucher, and selection actions">
              {auditLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No mentoring audit entries yet.</p>
              ) : (
                <>
                  <NexoraTable headers={[{ label: 'Action' }, { label: 'Summary' }, { label: 'Time', align: 'right' }]}>
                    {paginateSlice(auditLogs, pages.overviewAudit, 5).map((log) => (
                      <NexoraTableRow key={log.id}>
                        <NexoraTableCell>
                          <span className="font-mono text-[11px] font-semibold text-brand-orange">
                            {log.action}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell className="max-w-[220px] truncate">{log.summary}</NexoraTableCell>
                        <NexoraTableCell className="text-right text-[11px] text-slate-400">
                          {new Date(log.createdAt).toLocaleDateString()}
                        </NexoraTableCell>
                      </NexoraTableRow>
                    ))}
                  </NexoraTable>
                  <NexoraPager
                    page={pages.overviewAudit}
                    total={auditLogs.length}
                    pageSize={5}
                    onPageChange={(next) => setPage('overviewAudit', next)}
                  />
                </>
              )}
            </NexoraPanel>
          </div>
        </div>
      )}

      {/* 2. PARTNERS */}
      {tab === 'partners' && (
        <NexoraPanel
          title="Partners"
          hint="Manage international technology partners without modifying code"
          actions={
            <button type="button" onClick={() => setSheet('partner')} className={PRIMARY_BTN}>
              <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> New Partner
            </button>
          }
        >
          <NexoraTable
            headers={[
              { label: 'Organization' },
              { label: 'Status' },
              { label: 'Public Visibility' },
              { label: 'Internal Notes' },
            ]}
          >
            {paginateSlice(partners, pages.partners, 8).map((p) => (
              <NexoraTableRow key={p.id}>
                <NexoraTableCell>
                  <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                  <p className="text-[11px] text-slate-400">/{p.slug} · {p.country}</p>
                </NexoraTableCell>
                <NexoraTableCell>
                  <select
                    value={p.status}
                    onChange={(e) => void handleTogglePartnerPublish(p, e.target.value as PartnershipStatus)}
                    className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                  >
                    {PARTNER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </NexoraTableCell>
                <NexoraTableCell>
                  <button
                    type="button"
                    disabled={p.status !== 'approved' && p.status !== 'active'}
                    onClick={() => void handleTogglePartnerPublish(p)}
                    className={`h-7 rounded-full px-3 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                      p.isPublic
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {p.isPublic ? 'Published' : 'Unpublished'}
                  </button>
                </NexoraTableCell>
                <NexoraTableCell className="max-w-xs truncate text-[11px] text-slate-500">
                  {p.internalNotes || '—'}
                </NexoraTableCell>
              </NexoraTableRow>
            ))}
          </NexoraTable>
          <NexoraPager
            page={pages.partners}
            total={partners.length}
            pageSize={8}
            onPageChange={(next) => setPage('partners', next)}
          />
        </NexoraPanel>
      )}

      {/* 3. PROGRAMS */}
      {tab === 'programs' && (
        <div className="space-y-6">
          {editingFormProgramId && (
            <NexoraPanel
              title={`Dynamic Form Builder — ${programTitle(editingFormProgramId)}`}
              hint="Changes create a new form version so historical submissions stay readable"
              actions={
                <>
                  <button type="button" onClick={() => setEditingFormProgramId(null)} className={OUTLINE_BTN}>
                    Cancel
                  </button>
                  <button type="button" onClick={() => void handleSaveProgramForm()} className={PRIMARY_BTN}>
                    Save New Version
                  </button>
                </>
              }
            >
              <DynamicFormBuilder fields={editingFormFields} onChange={setEditingFormFields} />
            </NexoraPanel>
          )}

          <NexoraPanel
            title="Scholarship & Mentoring Programs"
            hint="Configure capacity, deadlines, voucher coverage, and dynamic application forms"
            actions={
              <button type="button" onClick={() => setSheet('program')} className={PRIMARY_BTN}>
                <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> New Program
              </button>
            }
          >
            <NexoraTable
              headers={[
                { label: 'Program & Partner' },
                { label: 'Seats' },
                { label: 'Status' },
                { label: 'Public' },
                { label: 'Form', align: 'right' },
              ]}
            >
              {paginateSlice(programs, pages.programs, 6).map((prog) => (
                <NexoraTableRow key={prog.id}>
                  <NexoraTableCell>
                    <p className="font-semibold text-slate-900 dark:text-white">{prog.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {partnerName(prog.partnerId)} · {prog.durationLabel}
                    </p>
                  </NexoraTableCell>
                  <NexoraTableCell className="font-mono tabular-nums">
                    {prog.totalSeats}{' '}
                    <span className="text-[10px] text-slate-400">
                      ({prog.confirmedSeats ? 'confirmed' : 'draft'})
                    </span>
                  </NexoraTableCell>
                  <NexoraTableCell>
                    <select
                      value={prog.status}
                      onChange={async (e) => {
                        await fetch('/api/admin/mentoring/programs', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: prog.id, status: e.target.value }),
                        })
                        await loadAll()
                      }}
                      className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                    >
                      {PROGRAM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </NexoraTableCell>
                  <NexoraTableCell>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/admin/mentoring/programs', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: prog.id, isPublic: !prog.isPublic }),
                        })
                        await loadAll()
                      }}
                      className={`h-7 rounded-full px-3 text-[11px] font-semibold ${
                        prog.isPublic
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {prog.isPublic ? 'Published' : 'Draft'}
                    </button>
                  </NexoraTableCell>
                  <NexoraTableCell className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewFormProgramId(prog.id)}
                        className={OUTLINE_BTN}
                      >
                        <FacetedGlyph kind="eye" className="h-3.5 w-3.5" /> Preview Form
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFormProgramId(prog.id)
                          setEditingFormFields(formVersions[prog.id]?.fields || templates[0]?.fields || [])
                        }}
                        className={OUTLINE_BTN}
                      >
                        <FacetedGlyph kind="sliders" className="h-3.5 w-3.5" /> Edit Form
                      </button>
                    </div>
                  </NexoraTableCell>
                </NexoraTableRow>
              ))}
            </NexoraTable>
            <NexoraPager
              page={pages.programs}
              total={programs.length}
              pageSize={6}
              onPageChange={(next) => setPage('programs', next)}
            />
          </NexoraPanel>
        </div>
      )}

      {/* 4. LEARNING TRACKS */}
      {tab === 'tracks' && (
        <NexoraPanel
          title="Learning Tracks"
          hint="Specialized certification pathways and seat quotas per program"
          actions={
            <button type="button" onClick={() => setSheet('track')} className={PRIMARY_BTN}>
              <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> Add Track
            </button>
          }
        >
          <NexoraTable
            headers={[
              { label: 'Track' },
              { label: 'Program' },
              { label: 'Level' },
              { label: 'Seats', align: 'right' },
              { label: 'Status', align: 'right' },
            ]}
          >
            {paginateSlice(tracks, pages.tracks, 8).map((tr) => (
              <NexoraTableRow key={tr.id}>
                <NexoraTableCell className="font-semibold text-slate-900 dark:text-white">
                  {tr.name}
                </NexoraTableCell>
                <NexoraTableCell className="text-slate-500">{programTitle(tr.programId)}</NexoraTableCell>
                <NexoraTableCell className="capitalize">{tr.skillLevel}</NexoraTableCell>
                <NexoraTableCell className="text-right font-mono tabular-nums">
                  {tr.availableSeats}
                </NexoraTableCell>
                <NexoraTableCell className="text-right">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(tr.status)}`}>
                    {tr.status}
                  </span>
                </NexoraTableCell>
              </NexoraTableRow>
            ))}
          </NexoraTable>
          <NexoraPager
            page={pages.tracks}
            total={tracks.length}
            pageSize={8}
            onPageChange={(next) => setPage('tracks', next)}
          />
        </NexoraPanel>
      )}

      {/* 5. APPLICATIONS */}
      {tab === 'applications' && (
        <div className="space-y-4">
          {inviteTargetProgram && (
            <NexoraPanel
              title="Early Access Inscription Link Dispatcher (20 / Day Batch)"
              hint="Send the EnglishCamp inscription link to early adopters individually or in daily batches of 20. EnglishCamp generates & emails their access code after inscription."
              actions={
                <>
                  {publicFormShareUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(publicFormShareUrl)
                        setCopiedShareUrl(true)
                        setTimeout(() => setCopiedShareUrl(false), 2200)
                        flash('ok', `Public form link copied: ${publicFormShareUrl}`)
                      }}
                      className={OUTLINE_BTN}
                      title="Copy public pre-inscription link to share on Facebook"
                    >
                      <FacetedGlyph kind={copiedShareUrl ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                      {copiedShareUrl ? 'Form Link Copied' : 'Copy Public Form Link'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={sendingInviteBatch || pendingInviteCount === 0}
                    onClick={() =>
                      void handleSendDailyInviteBatch(inviteTargetProgram.id, pendingInviteCount)
                    }
                    className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45"
                  >
                    <FacetedGlyph kind="send" onAccent className="h-3.5 w-3.5" />
                    {sendingInviteBatch
                      ? 'Sending Batch...'
                      : `Send Daily Batch (${Math.min(20, pendingInviteCount)} / 20)`}
                  </button>
                </>
              }
            >
              <div className="grid gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Inscription Link Sent in Email
                  </label>
                  <input
                    type="url"
                    value={inviteLinkUrl}
                    onChange={(e) => setInviteLinkUrl(e.target.value)}
                    placeholder="https://englishcamp.yahyanaim2001.workers.dev/invite?view=request"
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-brand-orange focus:outline-none dark:border-white/10 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Optional Note in Email
                  </label>
                  <input
                    type="text"
                    value={inviteCustomNote}
                    onChange={(e) => setInviteCustomNote(e.target.value)}
                    placeholder="e.g., Welcome to Batch #1! Complete signup to get your code."
                    className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-brand-orange focus:outline-none dark:border-white/10 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 md:col-span-3">
                  <div className="liquid-glass-chip rounded-xl px-2.5 py-2 text-center">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Today</p>
                    <p className="font-heading text-sm font-bold tabular-nums text-brand-orange">
                      {invitedTodayCount}/20
                    </p>
                  </div>
                  <div className="liquid-glass-chip rounded-xl px-2.5 py-2 text-center">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Invited</p>
                    <p className="font-heading text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {invitedTotalCount}
                    </p>
                  </div>
                  <div className="liquid-glass-chip rounded-xl px-2.5 py-2 text-center">
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Queue</p>
                    <p className="font-heading text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {pendingInviteCount}
                    </p>
                  </div>
                </div>
              </div>
            </NexoraPanel>
          )}

          {orAppPlan && (
            <NexoraPanel
              title="Operations Research · Optimal Formulaire Selector"
              hint="Stage 1: MCDA-TOPSIS + Logistic Success Probability + Track Seat Capacity Optimization directly from Formulaire answers"
              actions={
                <>
                  <select
                    value={activeOrAppProgram?.id || ''}
                    onChange={(e) => {
                      setOrAppProgramId(e.target.value)
                      setOrAppPage(1)
                    }}
                    className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                  >
                    {topsisPrograms.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={applyingOrApps || orAppPlan.selectedApplicationIds.length === 0}
                    onClick={() => void handleApplyOptimalApplicants('shortlisted')}
                    className={OUTLINE_BTN}
                  >
                    <FacetedGlyph kind="target" className="h-3.5 w-3.5" />
                    {applyingOrApps
                      ? 'Working...'
                      : `Shortlist Optimal (${orAppPlan.selectedApplicationIds.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={applyingOrApps || orAppPlan.selectedApplicationIds.length === 0}
                    onClick={() => void handleApplyOptimalApplicants('accepted')}
                    className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45"
                  >
                    <FacetedGlyph kind="check-circle" onAccent className="h-3.5 w-3.5" />
                    {applyingOrApps
                      ? 'Applying...'
                      : `Accept Optimal (${orAppPlan.selectedApplicationIds.length})`}
                  </button>
                </>
              }
            >
              <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Eligible / Pending</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {orAppPlan.summary.eligibleCount} / {orAppPlan.summary.pendingCount}
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Open Seats</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-brand-orange">
                    {orAppPlan.summary.remainingSeats}
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Expected Completions</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {orAppPlan.summary.expectedCompletions}
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Tracks Covered</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {orAppPlan.summary.tracksCovered}
                  </p>
                </div>
              </div>

              {orAppPlan.rankedApplicants.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No applications submitted for this program yet.
                </p>
              ) : (
                <>
                  <NexoraTable
                    headers={[
                      { label: 'Rank' },
                      { label: 'Applicant & Track' },
                      { label: 'TOPSIS', align: 'right' },
                      { label: 'Success Prob', align: 'right' },
                      { label: 'Expected Val', align: 'right' },
                      { label: 'OR Decision' },
                    ]}
                  >
                    {orAppPlan.rankedApplicants
                      .slice((orAppPage - 1) * 8, orAppPage * 8)
                      .map((c) => (
                        <NexoraTableRow key={c.applicationId}>
                          <NexoraTableCell className="font-mono text-xs font-bold text-slate-500">
                            #{c.rank}
                          </NexoraTableCell>
                          <NexoraTableCell>
                            <div className="font-medium text-slate-900 dark:text-white">
                              {c.applicantName}
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                                Tier {c.tier}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {c.trackName} · {c.country} · {c.referenceCode}
                            </div>
                          </NexoraTableCell>
                          <NexoraTableCell className="text-right font-mono text-xs font-semibold">
                            {c.topsisScore.toFixed(1)}
                          </NexoraTableCell>
                          <NexoraTableCell className="text-right font-mono text-xs">
                            {c.completionProbPct.toFixed(1)}%
                          </NexoraTableCell>
                          <NexoraTableCell className="text-right font-mono text-xs font-bold text-brand-orange">
                            {c.expectedValue.toFixed(1)}
                          </NexoraTableCell>
                          <NexoraTableCell>
                            {c.recommended ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                Select ({c.allocationPhase === 'fairness_quota' ? 'Track Fairness' : 'Max Utility'})
                              </span>
                            ) : c.allocationPhase === 'already_decided' ? (
                              <span className="inline-flex items-center rounded-full bg-slate-500/15 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-600 dark:text-slate-300">
                                {c.currentStatus.replace(/_/g, ' ')}
                              </span>
                            ) : c.eligible ? (
                              <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                Waitlist
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                                title={c.ineligibleReasons.join(' · ')}
                              >
                                Ineligible
                              </span>
                            )}
                          </NexoraTableCell>
                        </NexoraTableRow>
                      ))}
                  </NexoraTable>
                  <NexoraPager
                    page={orAppPage}
                    total={orAppPlan.rankedApplicants.length}
                    pageSize={8}
                    onPageChange={setOrAppPage}
                  />
                </>
              )}
            </NexoraPanel>
          )}

          <NexoraPanel
            title="Applications & Candidate Evaluation"
          hint="Human-reviewed weighted scoring with atomic capacity enforcement on acceptance"
          actions={
            <>
              <div className="relative">
                <FacetedGlyph kind="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  placeholder="Search applicant..."
                  value={appSearch}
                  onChange={(e) => {
                    setAppSearch(e.target.value)
                    setPage('applications', 1)
                  }}
                  className="h-8 w-48 rounded-full border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5"
                />
              </div>
              <select
                value={appProgramFilter}
                onChange={(e) => {
                  setAppProgramFilter(e.target.value)
                  setPage('applications', 1)
                }}
                className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
              >
                <option value="">All Programs</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <select
                value={appStatusFilter}
                onChange={(e) => {
                  setAppStatusFilter(e.target.value)
                  setPage('applications', 1)
                }}
                className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
              >
                <option value="">All Statuses</option>
                {APP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleSmartPreScoreAll()}
                className={PRIMARY_BTN}
                title="Computes deterministic multi-factor rubric pre-scores for unscored applications (human reviewer always makes final decision)"
              >
                <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5" /> Smart Pre-Score Unscored
              </button>
              <a href="/api/admin/mentoring/applications?format=csv" className={OUTLINE_BTN}>
                <FacetedGlyph kind="download" className="h-3.5 w-3.5" /> CSV
              </a>
            </>
          }
        >
          {filteredApps.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">No applications found.</p>
          ) : (
            <>
              <NexoraTable
                headers={[
                  { label: 'Applicant' },
                  { label: 'Program / Track' },
                  { label: 'Smart Fit' },
                  { label: 'Score', align: 'right' },
                  { label: 'Status' },
                  { label: 'Review', align: 'right' },
                ]}
              >
                {paginateSlice(filteredApps, pages.applications, 10).map((a) => {
                  const isEarly = isEarlyAccessProgramById(a.programId)
                  const smart = isEarly ? undefined : smartByApp[a.id]
                  return (
                  <NexoraTableRow key={a.id}>
                    <NexoraTableCell>
                      <p className="font-semibold text-slate-900 dark:text-white">{a.applicantName}</p>
                      <p className="text-[11px] text-slate-400">
                        {a.applicantEmail} · {a.referenceCode}
                      </p>
                    </NexoraTableCell>
                    <NexoraTableCell>
                      <p className="font-medium">{programTitle(a.programId)}</p>
                      <p className="text-[11px] text-slate-400">{trackName(a.trackId)}</p>
                    </NexoraTableCell>
                    <NexoraTableCell>
                      {isEarly ? (
                        <span className="liquid-glass-badge inline-flex rounded-full bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                          Early Access · FIFO
                        </span>
                      ) : smart ? (
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`liquid-glass-badge inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              smart.tier === 'A'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : smart.tier === 'B'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            Tier {smart.tier}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {smart.suggestedWeightedScore}
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right font-mono font-semibold tabular-nums">
                      {isEarly
                        ? 'Direct'
                        : a.averageWeightedScore !== null && a.averageWeightedScore !== undefined
                          ? `${a.averageWeightedScore}/100`
                          : '—'}
                    </NexoraTableCell>
                    <NexoraTableCell>
                      <select
                        value={a.status}
                        onChange={(e) => void handleApplicationStatus(a.id, e.target.value as ApplicationStatus)}
                        className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                      >
                        {APP_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {a.inviteLinkSentAt && (
                          <span
                            title={`Inscription link sent ${new Date(a.inviteLinkSentAt).toLocaleString()}${a.inviteLinkUrl ? ` → ${a.inviteLinkUrl}` : ''}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <FacetedGlyph kind="check" className="h-2.5 w-2.5" />
                            Sent{a.inviteLinkSentCount && a.inviteLinkSentCount > 1 ? ` ×${a.inviteLinkSentCount}` : ''}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={sendingInviteAppId === a.id}
                          onClick={() => void handleSendInviteLink(a)}
                          title={`Send inscription link (${inviteLinkUrl}) to ${a.applicantEmail}`}
                          className={
                            a.inviteLinkSentAt
                              ? OUTLINE_BTN
                              : 'btn-primary inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold disabled:opacity-50'
                          }
                        >
                          <FacetedGlyph
                            kind="send"
                            onAccent={!a.inviteLinkSentAt}
                            className="h-3 w-3"
                          />
                          {sendingInviteAppId === a.id
                            ? 'Sending...'
                            : a.inviteLinkSentAt
                              ? 'Resend Link'
                              : 'Send Link'}
                        </button>
                        {isEarly ? (
                          <button
                            type="button"
                            onClick={() => setViewingApp(a)}
                            className={OUTLINE_BTN}
                          >
                            Details
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const prog = programs.find((p) => p.id === a.programId)
                              const init: Record<string, number> = {}
                              const suggested = smartByApp[a.id]?.suggestedScores
                              for (const c of prog?.evaluationCriteria || []) {
                                init[c.id] = suggested?.[c.id] ?? 7
                              }
                              setScoreInputs(init)
                              setScoringApp(a)
                            }}
                            className={OUTLINE_BTN}
                          >
                            Evaluate
                          </button>
                        )}
                      </div>
                    </NexoraTableCell>
                  </NexoraTableRow>
                  )
                })}
              </NexoraTable>
              <NexoraPager
                page={pages.applications}
                total={filteredApps.length}
                pageSize={10}
                onPageChange={(next) => setPage('applications', next)}
              />
            </>
          )}
        </NexoraPanel>
        </div>
      )}

      {/* 6. BENEFICIARIES */}
      {tab === 'beneficiaries' && (
        <NexoraPanel
          title="Enrolled Beneficiaries"
          hint="Track progress, attendance, assessments, mentor assignments, and voucher readiness"
        >
          {beneficiaries.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              No beneficiaries enrolled yet. Accept an application to enroll a beneficiary.
            </p>
          ) : (
            <>
              <NexoraTable
                headers={[
                  { label: 'Beneficiary' },
                  { label: 'Track' },
                  { label: 'Assigned Mentor' },
                  { label: 'Progress / Att. / Score', align: 'right' },
                  { label: 'Voucher Gate', align: 'right' },
                ]}
              >
                {paginateSlice(beneficiaries, pages.beneficiaries, 10).map((b) => (
                  <NexoraTableRow key={b.id}>
                    <NexoraTableCell>
                      <p className="font-semibold text-slate-900 dark:text-white">{b.fullName}</p>
                      <p className="text-[11px] text-slate-400">{b.email}</p>
                    </NexoraTableCell>
                    <NexoraTableCell>{trackName(b.trackId)}</NexoraTableCell>
                    <NexoraTableCell>
                      <select
                        value={b.assignedMentorId || ''}
                        onChange={async (e) => {
                          await fetch('/api/admin/mentoring/beneficiaries', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ id: b.id, assignedMentorId: e.target.value || undefined }),
                          })
                          await loadAll()
                        }}
                        className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                      >
                        <option value="">Unassigned</option>
                        {mentors.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName}
                          </option>
                        ))}
                      </select>
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right font-mono tabular-nums">
                      <div className="inline-flex items-center gap-2">
                        <span>
                          {b.progressPct}% / {b.attendancePct}% / {b.assessmentScore}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingSuivi({
                              id: b.id,
                              fullName: b.fullName,
                              status: b.status,
                              progressPct: b.progressPct,
                              attendancePct: b.attendancePct,
                              assessmentScore: b.assessmentScore,
                              mentorApprovedForVoucher: Boolean(b.mentorApprovedForVoucher),
                              certificationEarned: Boolean(b.certificationEarned),
                            })
                          }
                          className="rounded-full border border-brand-orange/35 bg-brand-orange/10 px-2.5 py-0.5 font-sans text-[10.5px] font-semibold text-brand-orange transition-colors hover:bg-brand-orange hover:text-white"
                        >
                          Edit Suivi
                        </button>
                      </div>
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/admin/mentoring/beneficiaries', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              id: b.id,
                              mentorApprovedForVoucher: !b.mentorApprovedForVoucher,
                            }),
                          })
                          await loadAll()
                        }}
                        className={`h-7 rounded-full px-3 text-[11px] font-semibold ${
                          b.mentorApprovedForVoucher
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                        }`}
                      >
                        {b.mentorApprovedForVoucher ? 'Approved' : 'Pending'}
                      </button>
                    </NexoraTableCell>
                  </NexoraTableRow>
                ))}
              </NexoraTable>
              <NexoraPager
                page={pages.beneficiaries}
                total={beneficiaries.length}
                pageSize={10}
                onPageChange={(next) => setPage('beneficiaries', next)}
              />
            </>
          )}

          {/* Inline Suivi Editor Modal — Updates feed directly into Stage 3 OR Voucher Allocator */}
          {editingSuivi && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Edit scholar suivi"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
              onClick={() => !savingSuivi && setEditingSuivi(null)}
            >
              <div
                className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#13161E]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-sm font-bold text-slate-900 dark:text-white">
                      Update Learner Suivi · {editingSuivi.fullName}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Thresholds for voucher eligibility: Progress ≥ 80% · Attendance ≥ 75% · Score ≥ 70%
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingSuivi(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
                  >
                    <FacetedGlyph kind="close" className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="block font-medium text-slate-700 dark:text-slate-300">
                      Progress %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editingSuivi.progressPct}
                        onChange={(e) =>
                          setEditingSuivi((prev) =>
                            prev ? { ...prev, progressPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } : prev
                          )
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-white/15 dark:bg-slate-900"
                      />
                    </label>
                    <label className="block font-medium text-slate-700 dark:text-slate-300">
                      Attendance %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editingSuivi.attendancePct}
                        onChange={(e) =>
                          setEditingSuivi((prev) =>
                            prev ? { ...prev, attendancePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } : prev
                          )
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-white/15 dark:bg-slate-900"
                      />
                    </label>
                    <label className="block font-medium text-slate-700 dark:text-slate-300">
                      Exam Score %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={editingSuivi.assessmentScore}
                        onChange={(e) =>
                          setEditingSuivi((prev) =>
                            prev ? { ...prev, assessmentScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } : prev
                          )
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-white/15 dark:bg-slate-900"
                      />
                    </label>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Mentor Sign-Off (Ready for Official Exam)
                    </span>
                    <input
                      type="checkbox"
                      checked={editingSuivi.mentorApprovedForVoucher}
                      onChange={(e) =>
                        setEditingSuivi((prev) =>
                          prev ? { ...prev, mentorApprovedForVoucher: e.target.checked } : prev
                        )
                      }
                      className="h-4 w-4 accent-[#FF6B00]"
                    />
                  </label>

                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Cohort Status
                    <select
                      value={editingSuivi.status}
                      onChange={(e) =>
                        setEditingSuivi((prev) =>
                          prev ? { ...prev, status: e.target.value as Beneficiary['status'] } : prev
                        )
                      }
                      className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-slate-900"
                    >
                      <option value="enrolled">Enrolled</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="certified">Certified</option>
                      <option value="dropped">Dropped</option>
                    </select>
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Certification Earned (Passed Official Exam)
                    </span>
                    <input
                      type="checkbox"
                      checked={editingSuivi.certificationEarned}
                      onChange={(e) =>
                        setEditingSuivi((prev) =>
                          prev ? { ...prev, certificationEarned: e.target.checked } : prev
                        )
                      }
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={savingSuivi}
                      onClick={() => setEditingSuivi(null)}
                      className="rounded-full border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/15 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingSuivi}
                      onClick={async () => {
                        setSavingSuivi(true)
                        try {
                          const res = await fetch('/api/admin/mentoring/beneficiaries', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              id: editingSuivi.id,
                              status: editingSuivi.status,
                              progressPct: editingSuivi.progressPct,
                              attendancePct: editingSuivi.attendancePct,
                              assessmentScore: editingSuivi.assessmentScore,
                              mentorApprovedForVoucher: editingSuivi.mentorApprovedForVoucher,
                              certificationEarned: editingSuivi.certificationEarned,
                            }),
                          })
                          if (!res.ok) {
                            flash('err', 'Failed to save learner suivi.')
                          } else {
                            flash('ok', `Updated suivi for ${editingSuivi.fullName}. OR Allocator scores recalculated.`)
                            setEditingSuivi(null)
                            await loadAll()
                          }
                        } finally {
                          setSavingSuivi(false)
                        }
                      }}
                      className="btn-primary rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      {savingSuivi ? 'Saving...' : 'Save Suivi'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </NexoraPanel>
      )}

      {/* 7. MENTORS & SESSIONS */}
      {tab === 'mentors' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <NexoraPanel
            title="Mentors"
            hint="Scoped access linked to AIHubTools accounts"
            actions={
              <button type="button" onClick={() => setSheet('mentor')} className={PRIMARY_BTN}>
                <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> Add Mentor
              </button>
            }
          >
            {mentors.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No mentors added yet.</p>
            ) : (
              <>
                <NexoraTable headers={[{ label: 'Mentor' }, { label: 'Account', align: 'right' }]}>
                  {paginateSlice(mentors, pages.mentors, 6).map((m) => (
                    <NexoraTableRow key={m.id}>
                      <NexoraTableCell>
                        <p className="font-semibold text-slate-900 dark:text-white">{m.fullName}</p>
                        <p className="text-[11px] text-slate-400">{m.email}</p>
                      </NexoraTableCell>
                      <NexoraTableCell className="text-right font-mono text-[11px] text-slate-500">
                        {m.userId ? `@${m.userId}` : '—'}
                      </NexoraTableCell>
                    </NexoraTableRow>
                  ))}
                </NexoraTable>
                <NexoraPager
                  page={pages.mentors}
                  total={mentors.length}
                  pageSize={6}
                  onPageChange={(next) => setPage('mentors', next)}
                />
              </>
            )}
          </NexoraPanel>

          <NexoraPanel
            title="Mentoring Sessions"
            hint="Upcoming and completed cohort sessions"
            actions={
              <button type="button" onClick={() => setSheet('session')} className={OUTLINE_BTN}>
                <FacetedGlyph kind="calendar" className="h-3.5 w-3.5" /> Schedule Session
              </button>
            }
          >
            {sessions.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No sessions scheduled yet.</p>
            ) : (
              <>
                <NexoraTable headers={[{ label: 'Session' }, { label: 'Scheduled', align: 'right' }]}>
                  {paginateSlice(sessions, pages.sessions, 6).map((s) => (
                    <NexoraTableRow key={s.id}>
                      <NexoraTableCell>
                        <p className="font-semibold text-slate-900 dark:text-white">{s.title}</p>
                        <p className="text-[11px] text-slate-400">{programTitle(s.programId)}</p>
                      </NexoraTableCell>
                      <NexoraTableCell className="text-right text-[11px] text-slate-500">
                        {new Date(s.scheduledAt).toLocaleString()}
                      </NexoraTableCell>
                    </NexoraTableRow>
                  ))}
                </NexoraTable>
                <NexoraPager
                  page={pages.sessions}
                  total={sessions.length}
                  pageSize={6}
                  onPageChange={(next) => setPage('sessions', next)}
                />
              </>
            )}
          </NexoraPanel>
        </div>
      )}

      {/* 8. CERTIFICATIONS & VOUCHERS (Full Nexora-Saas Layout) */}
      {tab === 'vouchers' && (
        <div className="space-y-6">
          {/* Voucher Drops Activation Control — Turn Cisco & Any Voucher ON / Preview / Disabled for /my-mentoring */}
          {voucherDrops.length > 0 && (
            <NexoraPanel
              title="Voucher Drops Activation (Client Sync)"
              hint="Keep upcoming partner vouchers Disabled/Preview until accepted, then turn any voucher Live (ON) directly from Admin."
            >
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {voucherDrops.map((drop) => {
                  const busy = updatingDropId === drop.id
                  const saveDrop = async (nextState: 'disabled' | 'preview' | 'live') => {
                    setUpdatingDropId(drop.id)
                    try {
                      const res = await fetch('/api/admin/mentoring/voucher-drops', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          id: drop.id,
                          state: nextState,
                          applyUrl: dropUrlDrafts[drop.id] ?? '',
                        }),
                      })
                      const json = (await res.json().catch(() => null)) as {
                        ok?: boolean
                        drops?: typeof voucherDrops
                        error?: string
                      } | null
                      if (!res.ok || !json?.drops) {
                        flash('err', json?.error || 'Could not update voucher status.')
                        return
                      }
                      setVoucherDrops(json.drops)
                      flash('ok', `${drop.title} set to ${nextState.toUpperCase()} on /my-mentoring.`)
                    } finally {
                      setUpdatingDropId(null)
                    }
                  }

                  return (
                    <div
                      key={drop.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-heading text-sm font-bold text-slate-900 dark:text-white">
                              {drop.title}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {drop.trackTag}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              drop.state === 'live'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : drop.state === 'preview'
                                  ? 'bg-brand-orange/15 text-brand-orange'
                                  : 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-400'
                            }`}
                          >
                            {drop.state}
                          </span>
                        </div>

                        <input
                          type="text"
                          value={dropUrlDrafts[drop.id] ?? ''}
                          onChange={(e) =>
                            setDropUrlDrafts((prev) => ({ ...prev, [drop.id]: e.target.value }))
                          }
                          placeholder="Optional apply URL (/mentoring/... or https://...)"
                          className="mt-2.5 h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-800 outline-none focus:border-brand-orange dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(['disabled', 'preview', 'live'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy}
                            onClick={() => void saveDrop(st)}
                            className={`flex-1 rounded-full py-1.5 text-[10.5px] font-semibold capitalize transition-all disabled:opacity-50 ${
                              drop.state === st
                                ? st === 'live'
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : st === 'preview'
                                    ? 'bg-brand-orange text-white shadow-sm'
                                    : 'bg-slate-800 text-white dark:bg-white dark:text-slate-900'
                                : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-orange/50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {st === 'live' ? 'Live (ON)' : st}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </NexoraPanel>
          )}

          <NexoraMetricGrid
            cards={[
              {
                key: 'total',
                title: 'Total Vouchers',
                value: vouchers.length,
                badge: { label: 'AES-256-GCM', className: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
                footer: { icon: 'key', text: 'Encrypted at rest · audit logged' },
              },
              {
                key: 'available',
                title: 'Available Pool',
                value: vouchers.filter((v) => v.status === 'available').length,
                valueClassName: 'text-brand-orange',
                footer: { icon: 'check-circle', text: 'Ready for eligible beneficiaries' },
              },
              {
                key: 'delivered',
                title: 'Assigned & Delivered',
                value: vouchers.filter((v) => v.status === 'assigned' || v.status === 'delivered').length,
                valueClassName: 'text-sky-600 dark:text-sky-400',
                footer: { icon: 'award', text: 'Released to learner portal' },
              },
              {
                key: 'used',
                title: 'Redeemed / Used',
                value: vouchers.filter((v) => v.status === 'used').length,
                valueClassName: 'text-emerald-600 dark:text-emerald-400',
                footer: { icon: 'shield-check', text: 'Exam voucher redemptions' },
              },
            ]}
          />

          {/* Operations Research Optimal Voucher Allocator (TOPSIS + Constrained 0-1 ILP) */}
          {orPlan && (
            <NexoraPanel
              title="Operations Research · Optimal Voucher Allocator"
              hint="MCDA-TOPSIS + Logistic Exam Pass Probability + Constrained Track Fairness Optimization"
              actions={
                <>
                  <select
                    value={activeOrProgram?.id || ''}
                    onChange={(e) => {
                      setOrProgramId(e.target.value)
                      setOrPage(1)
                    }}
                    className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                  >
                    {topsisPrograms.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={applyingOrPlan || orPlan.assignments.length === 0}
                    onClick={() => void handleApplyOptimalVouchers()}
                    className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-semibold disabled:opacity-45"
                  >
                    <FacetedGlyph kind="target" onAccent className="h-3.5 w-3.5" />
                    {applyingOrPlan
                      ? 'Allocating...'
                      : `Apply Optimal Plan (${orPlan.assignments.length})`}
                  </button>
                </>
              }
            >
              <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Eligible / Total</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {orPlan.summary.eligibleCount} / {orPlan.summary.totalBeneficiaries}
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Expected Certified</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {orPlan.summary.expectedCertifiedGraduates}
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Avg Pass Prob</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-brand-orange">
                    {orPlan.summary.avgPassProbPct}%
                  </p>
                </div>
                <div className="liquid-glass-chip rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Tracks Covered</p>
                  <p className="mt-0.5 font-heading text-base font-bold tabular-nums text-slate-900 dark:text-white">
                    {orPlan.summary.tracksCovered}
                  </p>
                </div>
              </div>

              {orPlan.rankedCandidates.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No enrolled beneficiaries in this program yet. Accept applications into the cohort to compute optimal voucher rankings.
                </p>
              ) : (
                <>
                  <NexoraTable
                    headers={[
                      { label: 'Rank' },
                      { label: 'Scholar & Track' },
                      { label: 'TOPSIS' },
                      { label: 'Pass Prob' },
                      { label: 'Expected Val' },
                      { label: 'OR Decision', align: 'right' },
                    ]}
                  >
                    {paginateSlice(orPlan.rankedCandidates, orPage, 8).map((c) => (
                      <NexoraTableRow key={c.beneficiaryId}>
                        <NexoraTableCell>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                            #{c.orRank}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <p className="font-semibold text-slate-900 dark:text-white">{c.fullName}</p>
                          <p className="text-[11px] text-slate-400">
                            {c.trackName} · P:{c.progressPct}% · A:{c.attendancePct}% · S:{c.assessmentScore}%
                          </p>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {c.topsisScore}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <span className="font-mono font-semibold tabular-nums text-brand-orange">
                            {c.expectedPassProbPct}%
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {c.expectedValue}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell className="text-right">
                          {c.recommended ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Allocate · {c.recommendedVoucherMasked}
                            </span>
                          ) : c.allocationPhase === 'already_assigned' ? (
                            <span className="inline-flex rounded-full bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                              Already Assigned
                            </span>
                          ) : c.eligible ? (
                            <span className="inline-flex rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              Waitlist (Budget)
                            </span>
                          ) : (
                            <span
                              className="inline-flex rounded-full bg-rose-500/12 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                              title={c.ineligibleReasons.join(' · ')}
                            >
                              {c.ineligibleReasons[0] || 'Ineligible'}
                            </span>
                          )}
                        </NexoraTableCell>
                      </NexoraTableRow>
                    ))}
                  </NexoraTable>
                  <NexoraPager
                    page={orPage}
                    total={orPlan.rankedCandidates.length}
                    pageSize={8}
                    onPageChange={setOrPage}
                  />
                </>
              )}
            </NexoraPanel>
          )}

          <NexoraPanel
            title="Certification Exam Vouchers"
            hint="Encrypted single-use exam vouchers with eligibility checks and audit-logged reveal"
            actions={
              <>
                <div className="relative">
                  <FacetedGlyph kind="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search voucher..."
                    value={voucherSearch}
                    onChange={(e) => {
                      setVoucherSearch(e.target.value)
                      setPage('vouchers', 1)
                    }}
                    className="h-8 w-44 rounded-full border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5"
                  />
                </div>
                <div className="flex items-center gap-0.5 rounded-full bg-slate-100 p-0.5 dark:bg-white/5">
                  {(['all', 'available', 'delivered', 'used', 'revoked'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setVoucherStatusFilter(st)
                        setPage('vouchers', 1)
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                        voucherStatusFilter === st
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setSheet('voucher')} className={PRIMARY_BTN}>
                  <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> Add Voucher
                </button>
              </>
            }
          >
            {filteredVouchers.length === 0 ? (
              <div className="py-12 text-center">
                <FacetedGlyph kind="key" className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-xs font-medium text-slate-500">
                  No vouchers found for this filter.
                </p>
                <button
                  type="button"
                  onClick={() => setSheet('voucher')}
                  className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200"
                >
                  <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> Store First Encrypted Voucher
                </button>
              </div>
            ) : (
              <>
                <NexoraTable
                  headers={[
                    { label: 'Certification & Program' },
                    { label: 'Masked Code' },
                    { label: 'Status' },
                    { label: 'Beneficiary Assignment' },
                    { label: 'Reveal', align: 'right' },
                  ]}
                >
                  {paginateSlice(filteredVouchers, pages.vouchers, 10).map((v) => {
                    const isRevealed = Boolean(revealedCodes[v.id])
                    return (
                      <NexoraTableRow key={v.id}>
                        <NexoraTableCell>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {v.certificationName}
                          </p>
                          <p className="text-[11px] text-slate-400">{programTitle(v.programId)}</p>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <span className="inline-flex rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-800 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">
                            {revealedCodes[v.id] || v.maskedCode}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(
                              v.status
                            )}`}
                          >
                            {v.status}
                          </span>
                        </NexoraTableCell>
                        <NexoraTableCell>
                          {v.status === 'available' ? (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={assignMap[v.id] || ''}
                                onChange={(e) => setAssignMap({ ...assignMap, [v.id]: e.target.value })}
                                className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs dark:border-white/10 dark:bg-slate-900"
                              >
                                <option value="">Select beneficiary...</option>
                                {beneficiaries
                                  .filter((b) => b.programId === v.programId && !b.voucherId)
                                  .map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.fullName}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => void handleAssignVoucher(v.id)}
                                className="h-8 rounded-full bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Assign
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {beneficiaries.find((b) => b.id === v.beneficiaryId)?.fullName || 'Assigned'}
                            </span>
                          )}
                        </NexoraTableCell>
                        <NexoraTableCell className="text-right">
                          {isRevealed ? (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedCodes((prev) => {
                                  const copy = { ...prev }
                                  delete copy[v.id]
                                  return copy
                                })
                              }
                              className={OUTLINE_BTN}
                            >
                              <FacetedGlyph kind="eye-off" className="h-3.5 w-3.5" /> Hide
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRevealVoucher(v.id)}
                              className={OUTLINE_BTN}
                            >
                              <FacetedGlyph kind="eye" className="h-3.5 w-3.5" /> Reveal
                            </button>
                          )}
                        </NexoraTableCell>
                      </NexoraTableRow>
                    )
                  })}
                </NexoraTable>
                <NexoraPager
                  page={pages.vouchers}
                  total={filteredVouchers.length}
                  pageSize={10}
                  onPageChange={(next) => setPage('vouchers', next)}
                />
              </>
            )}
          </NexoraPanel>
        </div>
      )}

      {/* 9. ANNOUNCEMENTS */}
      {tab === 'announcements' && (
        <NexoraPanel
          title="Cohort Announcements"
          hint="Broadcast updates to all beneficiaries or a specific scholarship cohort"
          actions={
            <button type="button" onClick={() => setSheet('announcement')} className={PRIMARY_BTN}>
              <FacetedGlyph kind="plus" className="h-3.5 w-3.5" /> New Announcement
            </button>
          }
        >
          {announcements.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">No announcements published yet.</p>
          ) : (
            <>
              <NexoraTable headers={[{ label: 'Title & Message' }, { label: 'Published', align: 'right' }]}>
                {paginateSlice(announcements, pages.announcements, 6).map((a) => (
                  <NexoraTableRow key={a.id}>
                    <NexoraTableCell>
                      <p className="font-semibold text-slate-900 dark:text-white">{a.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{a.body}</p>
                    </NexoraTableCell>
                    <NexoraTableCell className="text-right text-[11px] text-slate-400">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </NexoraTableCell>
                  </NexoraTableRow>
                ))}
              </NexoraTable>
              <NexoraPager
                page={pages.announcements}
                total={announcements.length}
                pageSize={6}
                onPageChange={(next) => setPage('announcements', next)}
              />
            </>
          )}
        </NexoraPanel>
      )}

      {/* 10. ANALYTICS (Executive Liquid Glass Suite) */}
      {tab === 'analytics' && analytics && (
        <MentoringAnalyticsView
          analytics={analytics}
          partners={partners}
          programs={programs}
          onFilterChange={(filters) => void handleAnalyticsFilter(filters)}
        />
      )}

      {/* 11. SETTINGS */}
      {tab === 'settings' && settings && (
        <NexoraPanel
          title="Mentoring Governance & Data Retention"
          hint="Morocco Law 09-08 & GDPR compliance controls — changes save immediately"
        >
          <div className="grid gap-3 md:grid-cols-2">
            {(
              [
                ['moduleEnabled', 'Enable Mentoring & Scholarship Module (Feature Flag)'],
                ['allowPublicApplications', 'Allow Public Program Applications'],
                ['requireLoginToApply', 'Require AIHubTools Account Login to Apply'],
                ['preventDuplicateByEmail', 'Prevent Duplicate Applications per Email'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/40 px-4 py-3 text-xs dark:border-white/10 dark:bg-white/[0.02]"
              >
                <span className="font-medium text-slate-800 dark:text-slate-100">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => void handleUpdateSettings({ [key]: e.target.checked })}
                />
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-slate-600 dark:text-slate-300">Data Retention (Days):</span>
              <input
                type="number"
                min={30}
                max={3650}
                defaultValue={settings.dataRetentionDays}
                onBlur={(e) => void handleUpdateSettings({ dataRetentionDays: Number(e.target.value) })}
                className="h-8 w-24 rounded-xl border border-slate-200 bg-white px-2.5 dark:border-white/10 dark:bg-slate-900"
              />
            </label>
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <FacetedGlyph kind="check-circle" className="h-3.5 w-3.5" /> Audit-logged automatically
            </span>
          </div>
        </NexoraPanel>
      )}

      {/* ============================================================
          NEXORA SLIDE-OVER SHEETS (Create / Evaluate)
         ============================================================ */}
      <NexoraSheet
        open={sheet === 'voucher'}
        onClose={() => setSheet(null)}
        title="Store Encrypted Exam Voucher"
        description="Encrypted with AES-256-GCM at rest. Codes remain masked until authorized reveal."
        icon="key"
      >
        <form onSubmit={handleCreateVoucher} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Program</label>
            <select
              value={voucherForm.programId || programs[0]?.id || ''}
              onChange={(e) => setVoucherForm({ ...voucherForm, programId: e.target.value })}
              className={INPUT_CLS}
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Certification Name
            </label>
            <input
              required
              placeholder="e.g., CCNA 200-301 / AZ-900"
              value={voucherForm.certificationName}
              onChange={(e) => setVoucherForm({ ...voucherForm, certificationName: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Secret Voucher Code
            </label>
            <input
              required
              type="password"
              placeholder="Paste exam voucher code"
              value={voucherForm.code}
              onChange={(e) => setVoucherForm({ ...voucherForm, code: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Expiration Date (Optional)
            </label>
            <input
              type="date"
              value={voucherForm.expiresAt}
              onChange={(e) => setVoucherForm({ ...voucherForm, expiresAt: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Store Encrypted Voucher
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'partner'}
        onClose={() => setSheet(null)}
        title="Add New Partner"
        description="Contacted or prospect organizations stay private until approved and published."
        icon="folder"
      >
        <form onSubmit={handleCreatePartner} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Partner Name</label>
            <input
              required
              placeholder="e.g., Microsoft, Huawei, AWS"
              value={partnerForm.name}
              onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Official Website</label>
            <input
              placeholder="https://..."
              value={partnerForm.officialWebsite}
              onChange={(e) => setPartnerForm({ ...partnerForm, officialWebsite: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Partnership Status</label>
            <select
              value={partnerForm.status}
              onChange={(e) => setPartnerForm({ ...partnerForm, status: e.target.value as PartnershipStatus })}
              className={INPUT_CLS}
            >
              {PARTNER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Description</label>
            <textarea
              rows={3}
              value={partnerForm.description}
              onChange={(e) => setPartnerForm({ ...partnerForm, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/5"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Create Partner
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'program'}
        onClose={() => setSheet(null)}
        title="Create Scholarship Program"
        description="Starts in draft mode with the default scholarship application template."
        icon="graduation"
      >
        <form onSubmit={handleCreateProgram} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Partner</label>
            <select
              value={programForm.partnerId || partners[0]?.id || ''}
              onChange={(e) => setProgramForm({ ...programForm, partnerId: e.target.value })}
              className={INPUT_CLS}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Program Title</label>
            <input
              required
              value={programForm.title}
              onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Total Seats</label>
            <input
              type="number"
              min={1}
              value={programForm.totalSeats}
              onChange={(e) => setProgramForm({ ...programForm, totalSeats: Number(e.target.value) })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Description</label>
            <textarea
              rows={3}
              value={programForm.description}
              onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/5"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Create Program
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'track'}
        onClose={() => setSheet(null)}
        title="Add Learning Track"
        description="Configure a specialized certification pathway and seat allocation."
        icon="book"
      >
        <form onSubmit={handleCreateTrack} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Program</label>
            <select
              value={trackForm.programId || programs[0]?.id || ''}
              onChange={(e) => setTrackForm({ ...trackForm, programId: e.target.value })}
              className={INPUT_CLS}
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Track Name</label>
            <input
              required
              placeholder="e.g., Azure Fundamentals"
              value={trackForm.name}
              onChange={(e) => setTrackForm({ ...trackForm, name: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Available Seats</label>
            <input
              type="number"
              min={1}
              value={trackForm.availableSeats}
              onChange={(e) => setTrackForm({ ...trackForm, availableSeats: Number(e.target.value) })}
              className={INPUT_CLS}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Add Track
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'mentor'}
        onClose={() => setSheet(null)}
        title="Add Mentor"
        description="Link a mentor to their AIHubTools username for scoped cohort access."
        icon="award"
      >
        <form onSubmit={handleCreateMentor} className="space-y-4">
          <input
            required
            placeholder="Full Name"
            value={mentorForm.fullName}
            onChange={(e) => setMentorForm({ ...mentorForm, fullName: e.target.value })}
            className={INPUT_CLS}
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={mentorForm.email}
            onChange={(e) => setMentorForm({ ...mentorForm, email: e.target.value })}
            className={INPUT_CLS}
          />
          <input
            placeholder="AIHubTools username (optional)"
            value={mentorForm.userId}
            onChange={(e) => setMentorForm({ ...mentorForm, userId: e.target.value })}
            className={INPUT_CLS}
          />
          <select
            value={mentorForm.assignedProgramId}
            onChange={(e) => setMentorForm({ ...mentorForm, assignedProgramId: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Assign Program (Optional)</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Add Mentor
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'session'}
        onClose={() => setSheet(null)}
        title="Schedule Mentoring Session"
        description="Beneficiaries in this program will see the session in their dashboard."
        icon="calendar"
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          <select
            required
            value={sessionForm.programId}
            onChange={(e) => setSessionForm({ ...sessionForm, programId: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Select Program</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select
            required
            value={sessionForm.mentorId}
            onChange={(e) => setSessionForm({ ...sessionForm, mentorId: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Select Mentor</option>
            {mentors.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Session Title"
            value={sessionForm.title}
            onChange={(e) => setSessionForm({ ...sessionForm, title: e.target.value })}
            className={INPUT_CLS}
          />
          <input
            required
            type="datetime-local"
            value={sessionForm.scheduledAt}
            onChange={(e) => setSessionForm({ ...sessionForm, scheduledAt: e.target.value })}
            className={INPUT_CLS}
          />
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Schedule Session
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={sheet === 'announcement'}
        onClose={() => setSheet(null)}
        title="Publish Announcement"
        description="Displayed immediately in the Learner Mentoring Dashboard."
        icon="megaphone"
      >
        <form onSubmit={handleCreateAnnouncement} className="space-y-4">
          <input
            required
            placeholder="Announcement Title"
            value={annForm.title}
            onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
            className={INPUT_CLS}
          />
          <select
            value={annForm.programId}
            onChange={(e) => setAnnForm({ ...annForm, programId: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">All Programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <textarea
            required
            rows={4}
            placeholder="Write your announcement..."
            value={annForm.body}
            onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/5"
          />
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setSheet(null)} className={OUTLINE_BTN}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY_BTN}>
              Publish
            </button>
          </div>
        </form>
      </NexoraSheet>

      <NexoraSheet
        open={Boolean(previewFormProgramId)}
        onClose={() => setPreviewFormProgramId(null)}
        title="Microsoft-Forms Application Preview"
        description="Live preview of what applicants see on the public program page"
        icon="file"
        maxWidthClass="max-w-3xl"
      >
        {previewFormProgramId && (() => {
          const prog = programs.find((p) => p.id === previewFormProgramId)
          if (!prog) return null
          const progTracks = tracks
            .filter((t) => t.programId === prog.id)
            .map(({ deletedAt: _d, allocatedVouchers: _v, ...rest }) => rest)
          return (
            <MentoringApplicationForm
              programId={prog.id}
              programTitle={prog.title}
              tracks={progTracks}
              formVersion={formVersions[prog.id] ?? undefined}
              isOpen={true}
            />
          )
        })()}
      </NexoraSheet>

      <NexoraSheet
        open={Boolean(viewingApp)}
        onClose={() => setViewingApp(null)}
        title={viewingApp ? viewingApp.applicantName : 'Early Adopter Details'}
        description={
          viewingApp
            ? `${programTitle(viewingApp.programId)} · Ref ${viewingApp.referenceCode}`
            : ''
        }
      >
        {viewingApp && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Email
                </p>
                <p className="mt-0.5 break-all font-medium text-slate-900 dark:text-white">
                  {viewingApp.applicantEmail}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Country / City
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {viewingApp.applicantCountry}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Track
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {trackName(viewingApp.trackId)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Submitted
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
                  {new Date(viewingApp.submittedAt).toLocaleString()}
                </p>
              </div>
              {viewingApp.applicantPhone && (
                <div className="col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    WhatsApp / Phone
                  </p>
                  <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {viewingApp.applicantPhone}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Formulaire Answers
              </p>
              {Object.entries(viewingApp.answers)
                .filter(([k]) => !['full_name', 'email', 'phone', 'country', 'data_consent'].includes(k))
                .map(([key, val]) => (
                  <div key={key} className="border-t border-slate-200/60 pt-2 first:border-t-0 first:pt-0 dark:border-white/10">
                    <p className="text-[10.5px] font-semibold capitalize text-slate-500">
                      {key.replace(/_/g, ' ')}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                      {Array.isArray(val) ? val.join(', ') : String(val || '—')}
                    </p>
                  </div>
                ))}
            </div>

            {viewingApp.inviteLinkSentAt && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-200">
                <p className="font-semibold">
                  Inscription link sent ({viewingApp.inviteLinkSentCount || 1}×)
                </p>
                <p className="mt-0.5 text-[11px] opacity-85">
                  Last sent: {new Date(viewingApp.inviteLinkSentAt).toLocaleString()}
                </p>
                {viewingApp.inviteLinkUrl && (
                  <p className="mt-1 break-all font-mono text-[10.5px] opacity-85">
                    {viewingApp.inviteLinkUrl}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setViewingApp(null)} className={OUTLINE_BTN}>
                Close
              </button>
              <button
                type="button"
                disabled={sendingInviteAppId === viewingApp.id}
                onClick={() => void handleSendInviteLink(viewingApp)}
                className={PRIMARY_BTN}
              >
                <FacetedGlyph kind="send" onAccent className="h-3.5 w-3.5" />
                {sendingInviteAppId === viewingApp.id
                  ? 'Sending...'
                  : viewingApp.inviteLinkSentAt
                    ? 'Resend Inscription Link'
                    : 'Send Inscription Link'}
              </button>
            </div>
          </div>
        )}
      </NexoraSheet>

      <NexoraSheet
        open={Boolean(scoringApp)}
        onClose={() => setScoringApp(null)}
        title={scoringApp ? `Evaluate ${scoringApp.applicantName}` : 'Evaluate Candidate'}
        description={scoringApp ? `Reference ${scoringApp.referenceCode} — manual weighted rubric` : ''}
      >
        {scoringApp && (
          <form onSubmit={handleSubmitEvaluation} className="space-y-4">
            {smartByApp[scoringApp.id] && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <FacetedGlyph kind="sparkles" className="h-3.5 w-3.5 text-brand-orange" />
                    {smartByApp[scoringApp.id]!.tierLabel}
                  </span>
                  <span className="font-mono font-bold text-brand-orange">
                    {smartByApp[scoringApp.id]!.suggestedWeightedScore}/100
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Algorithm confidence: {smartByApp[scoringApp.id]!.confidencePct}% · Pre-filled below for human review
                </p>
                {smartByApp[scoringApp.id]!.strengths.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                    {smartByApp[scoringApp.id]!.strengths.map((s, i) => (
                      <li key={i}>+ {s}</li>
                    ))}
                  </ul>
                )}
                {smartByApp[scoringApp.id]!.flags.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                    {smartByApp[scoringApp.id]!.flags.map((f, i) => (
                      <li key={i}>! {f}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {(programs.find((p) => p.id === scoringApp.programId)?.evaluationCriteria || []).map(
              (c) => (
                <label
                  key={c.id}
                  className="block rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {c.name} ({c.weight}% · max {c.maxScore})
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={c.maxScore}
                    step={0.5}
                    required
                    value={scoreInputs[c.id] ?? 0}
                    onChange={(e) =>
                      setScoreInputs((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))
                    }
                    className={`mt-2 ${INPUT_CLS}`}
                  />
                </label>
              )
            )}
            <textarea
              placeholder="Private reviewer notes..."
              value={scoreNote}
              onChange={(e) => setScoreNote(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/5"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setScoringApp(null)} className={OUTLINE_BTN}>
                Cancel
              </button>
              <button type="submit" className={PRIMARY_BTN}>
                Save Evaluation
              </button>
            </div>
          </form>
        )}
      </NexoraSheet>
    </div>
  )
}
