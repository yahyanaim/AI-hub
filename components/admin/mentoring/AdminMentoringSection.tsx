'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { HorizontalBreakdown } from '@/components/admin/AdminCharts'
import { DynamicFormBuilder } from '@/components/admin/mentoring/DynamicFormBuilder'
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

const SUB_TABS: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'partners', label: 'Partners', icon: Building2 },
  { id: 'programs', label: 'Programs', icon: GraduationCap },
  { id: 'tracks', label: 'Learning Tracks', icon: BookOpen },
  { id: 'applications', label: 'Applications', icon: FileText },
  { id: 'beneficiaries', label: 'Beneficiaries', icon: Users },
  { id: 'mentors', label: 'Mentors', icon: Award },
  { id: 'vouchers', label: 'Certifications & Vouchers', icon: KeyRound },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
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
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
    case 'shortlisted':
    case 'under_review':
    case 'under_discussion':
    case 'upcoming':
    case 'in_progress':
    case 'enrolled':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25'
    case 'waitlisted':
    case 'contacted':
    case 'prospect':
    case 'draft':
    case 'available':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
    case 'rejected':
    case 'suspended':
    case 'revoked':
    case 'dropped':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25'
    default:
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/25'
  }
}

function PaginationBar({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (next: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize + 1
  const end = Math.min(total, safePage * pageSize)
  const pages: number[] = []
  const minP = Math.max(1, safePage - 2)
  const maxP = Math.min(totalPages, minP + 4)
  for (let p = Math.max(1, maxP - 4); p <= maxP; p++) pages.push(p)

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
      <span>
        Showing <strong className="text-slate-800 dark:text-slate-200">{start}</strong>–
        <strong className="text-slate-800 dark:text-slate-200">{end}</strong> of{' '}
        <strong className="text-slate-800 dark:text-slate-200">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex h-8 items-center rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-full px-2.5 font-semibold transition-colors ${
              p === safePage
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex h-8 items-center rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Next
        </button>
      </div>
    </div>
  )
}

function NexoraStatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'default',
}: {
  label: string
  value: string
  sub: string
  icon: React.ComponentType<{ className?: string }>
  tone?: 'default' | 'orange' | 'emerald' | 'sky'
}) {
  const valTone =
    tone === 'orange'
      ? 'text-brand-orange'
      : tone === 'emerald'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'sky'
      ? 'text-sky-600 dark:text-sky-400'
      : 'text-slate-900 dark:text-white'
  const iconTone =
    tone === 'orange'
      ? 'bg-brand-orange/10 text-brand-orange'
      : tone === 'emerald'
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : tone === 'sky'
      ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
      : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className={`mt-2 font-heading text-2xl font-bold tracking-tight tabular-nums sm:text-[28px] ${valTone}`}>
            {value}
          </p>
        </div>
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2.5 truncate text-[11px] text-slate-400 dark:text-slate-500">{sub}</p>
    </div>
  )
}

function paginateSlice<T>(items: T[], page: number, pageSize: number): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  return items.slice((safePage - 1) * pageSize, safePage * pageSize)
}

export function AdminMentoringSection() {
  const [tab, setTab] = useState<SubTab>('overview')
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
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([])
  const [mentors, setMentors] = useState<Mentor[]>([])
  const [sessions, setSessions] = useState<MentoringSession[]>([])
  const [vouchers, setVouchers] = useState<MaskedVoucher[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [analytics, setAnalytics] = useState<MentoringAnalyticsSummary | null>(null)
  const [auditLogs, setAuditLogs] = useState<MentoringAuditEntry[]>([])
  const [settings, setSettings] = useState<MentoringSettings | null>(null)

  // Quick form states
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
  const [scoringApp, setScoringApp] = useState<Application | null>(null)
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
      const [pRes, prRes, trRes, aRes, bRes, mRes, vRes, annRes, anRes, sRes] = await Promise.all([
        fetch('/api/admin/mentoring/partners', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/programs', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/tracks', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/applications', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/beneficiaries', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/mentors', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/vouchers', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/announcements', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/analytics', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/mentoring/settings', { cache: 'no-store' }).then((r) => r.json()),
      ])
      setPartners(pRes.partners || [])
      setPrograms(prRes.programs || [])
      setFormVersions(prRes.formVersions || {})
      setTemplates(prRes.templates || [])
      setTracks(trRes.tracks || [])
      setApplications(aRes.applications || [])
      setBeneficiaries(bRes.beneficiaries || [])
      setMentors(mRes.mentors || [])
      setSessions(mRes.sessions || [])
      setVouchers(vRes.vouchers || [])
      setAnnouncements(annRes.announcements || [])
      setAnalytics(anRes.analytics || null)
      setAuditLogs(anRes.auditLogs || [])
      setSettings(sRes.settings || null)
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
    await loadAll()
  }

  const handleTogglePartnerPublish = async (p: Partner, nextStatus?: PartnershipStatus) => {
    const status = nextStatus ?? p.status
    const canPub = status === 'approved' || status === 'active'
    const res = await fetch('/api/admin/mentoring/partners', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, status, isPublic: nextStatus ? p.isPublic && canPub : !p.isPublic }),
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
    setMentorForm({ fullName: '', email: '', userId: '', headline: '', expertise: '', assignedProgramId: '' })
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
    flash('ok', `Encrypted voucher ${data.voucher.maskedCode} added.`)
    setVoucherForm((v) => ({ ...v, code: '' }))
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
      {/* Nexora-style Sub-Navigation Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orange/10 text-brand-orange">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                Mentoring &amp; Certification Scholarships
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                2NCODE SARL international partner programs, tracks, evaluations, and encrypted exam vouchers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUB_TABS.map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            )
          })}
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <NexoraStatCard
              label="Partners"
              value={String(analytics.totals.partners)}
              sub={`${analytics.totals.activePartners} approved or active`}
              icon={Building2}
              tone="default"
            />
            <NexoraStatCard
              label="Programs"
              value={String(analytics.totals.programs)}
              sub={`${analytics.totals.openPrograms} open for applications`}
              icon={GraduationCap}
              tone="orange"
            />
            <NexoraStatCard
              label="Applications"
              value={String(analytics.totals.applications)}
              sub={`${analytics.rates.acceptanceRatePct}% acceptance rate`}
              icon={FileText}
              tone="sky"
            />
            <NexoraStatCard
              label="Beneficiaries"
              value={String(analytics.totals.beneficiaries)}
              sub={`${analytics.totals.certifiedBeneficiaries} certified · ${analytics.totals.vouchersAssigned} vouchers`}
              icon={Award}
              tone="emerald"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="liquid-glass-card rounded-3xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Partner Pipeline</h3>
              <div className="mt-3 space-y-2">
                {paginateSlice(partners, pages.overviewPartners, 5).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                      <span className="ml-2 text-slate-500">/{p.slug}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPillClass(p.status)}`}>
                        {p.status}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {p.isPublic ? 'Published' : 'Unpublished'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <PaginationBar
                page={pages.overviewPartners}
                total={partners.length}
                pageSize={5}
                onPageChange={(next) => setPage('overviewPartners', next)}
              />
            </div>

            <div className="liquid-glass-card rounded-3xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Audit Activity</h3>
              <div className="mt-3 space-y-2">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No mentoring audit entries yet.</p>
                ) : (
                  paginateSlice(auditLogs, pages.overviewAudit, 6).map((log) => (
                    <div key={log.id} className="rounded-xl bg-white/50 px-3 py-2 text-xs dark:bg-white/[0.03]">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                          {log.action}
                        </span>
                        <span>{new Date(log.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-0.5 text-slate-700 dark:text-slate-200">{log.summary}</p>
                    </div>
                  ))
                )}
              </div>
              <PaginationBar
                page={pages.overviewAudit}
                total={auditLogs.length}
                pageSize={6}
                onPageChange={(next) => setPage('overviewAudit', next)}
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. PARTNERS */}
      {tab === 'partners' && (
        <div className="space-y-4">
          <form onSubmit={handleCreatePartner} className="liquid-glass-card grid gap-3 rounded-3xl p-5 md:grid-cols-3">
            <div className="md:col-span-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add New Partner</h3>
              <p className="text-xs text-slate-500">
                Contacted or prospect organizations stay private until officially approved and published.
              </p>
            </div>
            <input
              required
              placeholder="Partner Name (e.g., Microsoft, Huawei, AWS)"
              value={partnerForm.name}
              onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              placeholder="Official Website (https://...)"
              value={partnerForm.officialWebsite}
              onChange={(e) => setPartnerForm({ ...partnerForm, officialWebsite: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <select
              value={partnerForm.status}
              onChange={(e) => setPartnerForm({ ...partnerForm, status: e.target.value as PartnershipStatus })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              {PARTNER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  Status: {s}
                </option>
              ))}
            </select>
            <input
              placeholder="Description"
              value={partnerForm.description}
              onChange={(e) => setPartnerForm({ ...partnerForm, description: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs md:col-span-2 dark:border-white/10 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Plus className="h-3.5 w-3.5" /> Create Partner
            </button>
          </form>

          <div className="liquid-glass-card overflow-x-auto rounded-3xl p-5">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 text-[11px] uppercase text-slate-500 dark:border-white/10">
                  <th className="py-2">Partner</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Public Visibility</th>
                  <th className="py-2">Internal Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/5">
                {paginateSlice(partners, pages.partners, 8).map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                      <p className="text-[11px] text-slate-500">/{p.slug} · {p.country}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        value={p.status}
                        onChange={(e) => void handleTogglePartnerPublish(p, e.target.value as PartnershipStatus)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-slate-900"
                      >
                        {PARTNER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        disabled={p.status !== 'approved' && p.status !== 'active'}
                        onClick={() => void handleTogglePartnerPublish(p)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                          p.isPublic
                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-300'
                        }`}
                      >
                        {p.isPublic ? 'Published' : 'Unpublished'}
                      </button>
                    </td>
                    <td className="py-3 text-[11px] text-slate-500">{p.internalNotes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationBar
              page={pages.partners}
              total={partners.length}
              pageSize={8}
              onPageChange={(next) => setPage('partners', next)}
            />
          </div>
        </div>
      )}

      {/* 3. PROGRAMS + FORM BUILDER */}
      {tab === 'programs' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateProgram} className="liquid-glass-card grid gap-3 rounded-3xl p-5 md:grid-cols-3">
            <div className="md:col-span-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Create Educational Program</h3>
            </div>
            <select
              value={programForm.partnerId || partners[0]?.id || ''}
              onChange={(e) => setProgramForm({ ...programForm, partnerId: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  Partner: {p.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Program Title"
              value={programForm.title}
              onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              type="number"
              min={1}
              placeholder="Total Seats"
              value={programForm.totalSeats}
              onChange={(e) => setProgramForm({ ...programForm, totalSeats: Number(e.target.value) })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              placeholder="Program description"
              value={programForm.description}
              onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs md:col-span-2 dark:border-white/10 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Plus className="h-3.5 w-3.5" /> Create Program
            </button>
          </form>

          {editingFormProgramId && (
            <div className="liquid-glass-card space-y-3 rounded-3xl p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Dynamic Form Builder: {programTitle(editingFormProgramId)}
                </h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingFormProgramId(null)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveProgramForm()}
                    className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Save New Form Version
                  </button>
                </div>
              </div>
              <DynamicFormBuilder fields={editingFormFields} onChange={setEditingFormFields} />
            </div>
          )}

          <div className="space-y-3">
            {paginateSlice(programs, pages.programs, 5).map((prog) => (
              <div key={prog.id} className="liquid-glass-card rounded-3xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                        {partnerName(prog.partnerId)}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPillClass(prog.status)}`}>
                        {prog.status}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {prog.totalSeats} seats ({prog.confirmedSeats ? 'confirmed' : 'unconfirmed'})
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{prog.title}</h4>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{prog.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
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
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
                    >
                      {PROGRAM_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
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
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-white/10"
                    >
                      {prog.isPublic ? 'Published' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFormProgramId(prog.id)
                        setEditingFormFields(formVersions[prog.id]?.fields || templates[0]?.fields || [])
                      }}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
                    >
                      Edit Application Form
                    </button>
                  </div>
                </div>
              </div>
            ))}
            <PaginationBar
              page={pages.programs}
              total={programs.length}
              pageSize={5}
              onPageChange={(next) => setPage('programs', next)}
            />
          </div>
        </div>
      )}

      {/* 4. LEARNING TRACKS */}
      {tab === 'tracks' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateTrack} className="liquid-glass-card grid gap-3 rounded-3xl p-5 md:grid-cols-4">
            <div className="md:col-span-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add Learning Track</h3>
            </div>
            <select
              value={trackForm.programId || programs[0]?.id || ''}
              onChange={(e) => setTrackForm({ ...trackForm, programId: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Track Name (e.g., Azure Fundamentals)"
              value={trackForm.name}
              onChange={(e) => setTrackForm({ ...trackForm, name: e.target.value })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              type="number"
              min={1}
              placeholder="Seats"
              value={trackForm.availableSeats}
              onChange={(e) => setTrackForm({ ...trackForm, availableSeats: Number(e.target.value) })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Plus className="h-3.5 w-3.5" /> Add Track
            </button>
          </form>

          <div className="liquid-glass-card overflow-x-auto rounded-3xl p-5">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 text-[11px] uppercase text-slate-500 dark:border-white/10">
                  <th className="py-2">Track</th>
                  <th className="py-2">Program</th>
                  <th className="py-2">Level</th>
                  <th className="py-2">Seats</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/5">
                {paginateSlice(tracks, pages.tracks, 8).map((tr) => (
                  <tr key={tr.id}>
                    <td className="py-3 font-semibold text-slate-900 dark:text-white">{tr.name}</td>
                    <td className="py-3 text-slate-600 dark:text-slate-300">{programTitle(tr.programId)}</td>
                    <td className="py-3 capitalize">{tr.skillLevel}</td>
                    <td className="py-3 font-mono">{tr.availableSeats}</td>
                    <td className="py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPillClass(tr.status)}`}>
                        {tr.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationBar
              page={pages.tracks}
              total={tracks.length}
              pageSize={8}
              onPageChange={(next) => setPage('tracks', next)}
            />
          </div>
        </div>
      )}

      {/* 5. APPLICATIONS & EVALUATION */}
      {tab === 'applications' && (
        <div className="space-y-4">
          <div className="liquid-glass-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                placeholder="Search applicant name, email, ref..."
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                className="w-64 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
              />
              <select
                value={appStatusFilter}
                onChange={(e) => setAppStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
              >
                <option value="">All Statuses</option>
                {APP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <a
              href="/api/admin/mentoring/applications?format=csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
          </div>

          {scoringApp && (
            <form onSubmit={handleSubmitEvaluation} className="liquid-glass-card space-y-3 rounded-3xl p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Evaluate Candidate: {scoringApp.applicantName} ({scoringApp.referenceCode})
                </h3>
                <button
                  type="button"
                  onClick={() => setScoringApp(null)}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {(programs.find((p) => p.id === scoringApp.programId)?.evaluationCriteria || []).map(
                  (c) => (
                    <label key={c.id} className="block rounded-xl border border-slate-200/80 p-3 text-xs dark:border-white/10">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {c.name} ({c.weight}% weight, max {c.maxScore})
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
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-white/10 dark:bg-slate-900"
                      />
                    </label>
                  )
                )}
              </div>
              <textarea
                placeholder="Reviewer notes (private, never exposed to applicant)"
                value={scoreNote}
                onChange={(e) => setScoreNote(e.target.value)}
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
              >
                Save Weighted Evaluation
              </button>
            </form>
          )}

          <div className="liquid-glass-card overflow-x-auto rounded-3xl p-5">
            {filteredApps.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No applications found.</p>
            ) : (
              <>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 text-[11px] uppercase text-slate-500 dark:border-white/10">
                    <th className="py-2">Applicant</th>
                    <th className="py-2">Program / Track</th>
                    <th className="py-2">Score</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/5">
                  {paginateSlice(filteredApps, pages.applications, 10).map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{a.applicantName}</p>
                        <p className="text-[11px] text-slate-500">
                          {a.applicantEmail} · {a.applicantCountry} · {a.referenceCode}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-medium">{programTitle(a.programId)}</p>
                        <p className="text-[11px] text-slate-500">{trackName(a.trackId)}</p>
                      </td>
                      <td className="py-3 pr-3 font-mono font-semibold">
                        {a.averageWeightedScore !== null && a.averageWeightedScore !== undefined
                          ? `${a.averageWeightedScore}/100`
                          : 'Unscored'}
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          value={a.status}
                          onChange={(e) => void handleApplicationStatus(a.id, e.target.value as ApplicationStatus)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-slate-900"
                        >
                          {APP_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => {
                            const prog = programs.find((p) => p.id === a.programId)
                            const init: Record<string, number> = {}
                            for (const c of prog?.evaluationCriteria || []) init[c.id] = 7
                            setScoreInputs(init)
                            setScoringApp(a)
                          }}
                          className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-900"
                        >
                          Evaluate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <PaginationBar
                page={pages.applications}
                total={filteredApps.length}
                pageSize={10}
                onPageChange={(next) => setPage('applications', next)}
              />
              </>
            )}
          </div>
        </div>
      )}

      {/* 6. BENEFICIARIES */}
      {tab === 'beneficiaries' && (
        <div className="liquid-glass-card overflow-x-auto rounded-3xl p-5">
          {beneficiaries.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No beneficiaries enrolled yet. Accept an application to enroll a beneficiary with atomic seat checks.
            </p>
          ) : (
            <>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 text-[11px] uppercase text-slate-500 dark:border-white/10">
                  <th className="py-2">Beneficiary</th>
                  <th className="py-2">Track</th>
                  <th className="py-2">Mentor</th>
                  <th className="py-2">Progress / Attendance / Score</th>
                  <th className="py-2">Voucher Approved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/5">
                {paginateSlice(beneficiaries, pages.beneficiaries, 10).map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{b.fullName}</p>
                      <p className="text-[11px] text-slate-500">{b.email}</p>
                    </td>
                    <td className="py-3 pr-3">{trackName(b.trackId)}</td>
                    <td className="py-3 pr-3">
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
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-slate-900"
                      >
                        <option value="">Unassigned</option>
                        {mentors.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      {b.progressPct}% / {b.attendancePct}% / {b.assessmentScore}%
                    </td>
                    <td className="py-3">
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
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          b.mentorApprovedForVoucher
                            ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5'
                        }`}
                      >
                        {b.mentorApprovedForVoucher ? 'Approved' : 'Pending'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PaginationBar
              page={pages.beneficiaries}
              total={beneficiaries.length}
              pageSize={10}
              onPageChange={(next) => setPage('beneficiaries', next)}
            />
            </>
          )}
        </div>
      )}

      {/* 7. MENTORS & SESSIONS */}
      {tab === 'mentors' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={handleCreateMentor} className="liquid-glass-card space-y-3 rounded-3xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add Mentor</h3>
            <input
              required
              placeholder="Full Name"
              value={mentorForm.fullName}
              onChange={(e) => setMentorForm({ ...mentorForm, fullName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={mentorForm.email}
              onChange={(e) => setMentorForm({ ...mentorForm, email: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              placeholder="Linked AIHubTools username (for Mentor Portal access)"
              value={mentorForm.userId}
              onChange={(e) => setMentorForm({ ...mentorForm, userId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <select
              value={mentorForm.assignedProgramId}
              onChange={(e) => setMentorForm({ ...mentorForm, assignedProgramId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            >
              <option value="">Assign Program (Optional)</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              Add Mentor
            </button>

            <div className="space-y-2 pt-3">
              {paginateSlice(mentors, pages.mentors, 6).map((m) => (
                <div key={m.id} className="rounded-xl border border-slate-200/70 p-3 text-xs dark:border-white/10">
                  <p className="font-semibold text-slate-900 dark:text-white">{m.fullName}</p>
                  <p className="text-[11px] text-slate-500">
                    {m.email} {m.userId ? `· @${m.userId}` : ''}
                  </p>
                </div>
              ))}
              <PaginationBar
                page={pages.mentors}
                total={mentors.length}
                pageSize={6}
                onPageChange={(next) => setPage('mentors', next)}
              />
            </div>
          </form>

          <form onSubmit={handleCreateSession} className="liquid-glass-card space-y-3 rounded-3xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Schedule Mentoring Session</h3>
            <select
              required
              value={sessionForm.programId}
              onChange={(e) => setSessionForm({ ...sessionForm, programId: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <input
              required
              type="datetime-local"
              value={sessionForm.scheduledAt}
              onChange={(e) => setSessionForm({ ...sessionForm, scheduledAt: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
            >
              Schedule Session
            </button>

            <div className="space-y-2 pt-3">
              {paginateSlice(sessions, pages.sessions, 6).map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200/70 p-3 text-xs dark:border-white/10">
                  <p className="font-semibold text-slate-900 dark:text-white">{s.title}</p>
                  <p className="text-[11px] text-slate-500">
                    {new Date(s.scheduledAt).toLocaleString()} · {programTitle(s.programId)}
                  </p>
                </div>
              ))}
              <PaginationBar
                page={pages.sessions}
                total={sessions.length}
                pageSize={6}
                onPageChange={(next) => setPage('sessions', next)}
              />
            </div>
          </form>
        </div>
      )}

      {/* 8. CERTIFICATIONS & VOUCHERS (Nexora Layout) */}
      {tab === 'vouchers' && (
        <div className="space-y-6">
          {/* Nexora KPI Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <NexoraStatCard
              label="Total Vouchers"
              value={String(vouchers.length)}
              sub="Encrypted with AES-256-GCM"
              icon={KeyRound}
              tone="default"
            />
            <NexoraStatCard
              label="Available Pool"
              value={String(vouchers.filter((v) => v.status === 'available').length)}
              sub="Ready for eligible learners"
              icon={CheckCircle2}
              tone="orange"
            />
            <NexoraStatCard
              label="Assigned / Delivered"
              value={String(
                vouchers.filter((v) => v.status === 'assigned' || v.status === 'delivered').length
              )}
              sub="Released to beneficiaries"
              icon={Award}
              tone="sky"
            />
            <NexoraStatCard
              label="Redeemed / Used"
              value={String(vouchers.filter((v) => v.status === 'used').length)}
              sub="Completed exam redemptions"
              icon={ShieldCheck}
              tone="emerald"
            />
          </div>

          {/* Nexora Add Voucher Card */}
          <form
            onSubmit={handleCreateVoucher}
            className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 dark:border-white/10">
              <div>
                <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                  Add Certification Exam Voucher
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Codes are encrypted at rest and masked by default. Every reveal is recorded in the audit log.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> AES-256-GCM Protected
              </span>
            </div>
            <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Program
                </span>
                <select
                  value={voucherForm.programId || programs[0]?.id || ''}
                  onChange={(e) => setVoucherForm({ ...voucherForm, programId: e.target.value })}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                >
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Certification Name
                </span>
                <input
                  required
                  placeholder="e.g., CCNA 200-301 / AZ-900"
                  value={voucherForm.certificationName}
                  onChange={(e) => setVoucherForm({ ...voucherForm, certificationName: e.target.value })}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Voucher Code
                </span>
                <input
                  required
                  type="password"
                  placeholder="Enter secret exam voucher code"
                  value={voucherForm.code}
                  onChange={(e) => setVoucherForm({ ...voucherForm, code: e.target.value })}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-orange dark:bg-white dark:text-slate-900 dark:hover:bg-brand-orange dark:hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Store Encrypted Voucher
                </button>
              </div>
            </div>
          </form>

          {/* Nexora Voucher Inventory Table Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-white/10">
              <div>
                <h3 className="font-heading text-sm font-semibold text-slate-900 dark:text-white">
                  Voucher Inventory &amp; Assignment
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Assign single-use vouchers to eligible beneficiaries who meet program criteria
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Search certification or code..."
                  value={voucherSearch}
                  onChange={(e) => {
                    setVoucherSearch(e.target.value)
                    setPage('vouchers', 1)
                  }}
                  className="h-8 w-52 rounded-full border border-slate-200 bg-slate-50/70 px-3.5 text-xs text-slate-800 focus:border-brand-orange focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                <div className="flex items-center gap-1 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/5">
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
              </div>
            </div>

            {filteredVouchers.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-400">
                No vouchers match the current filter.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-2.5">Certification &amp; Program</th>
                        <th className="px-4 py-2.5">Code (Masked)</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Beneficiary Assignment</th>
                        <th className="px-5 py-2.5 text-right">Audit Reveal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {paginateSlice(filteredVouchers, pages.vouchers, 10).map((v) => {
                        const isRevealed = Boolean(revealedCodes[v.id])
                        return (
                          <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                            <td className="px-5 py-3">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {v.certificationName}
                              </p>
                              <p className="text-[11px] text-slate-400">{programTitle(v.programId)}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                                {revealedCodes[v.id] || v.maskedCode}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${statusPillClass(
                                  v.status
                                )}`}
                              >
                                {v.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {v.status === 'available' ? (
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={assignMap[v.id] || ''}
                                    onChange={(e) => setAssignMap({ ...assignMap, [v.id]: e.target.value })}
                                    className="h-8 rounded-full border border-slate-200 bg-white px-3 text-xs text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"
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
                                    className="h-8 rounded-full bg-emerald-600 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700"
                                  >
                                    Assign
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                  {beneficiaries.find((b) => b.id === v.beneficiaryId)?.fullName || 'Assigned'}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3 text-right">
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
                                  className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                                >
                                  Hide
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleRevealVoucher(v.id)}
                                  className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 px-3 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                                >
                                  <Eye className="h-3 w-3" /> Reveal
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  page={pages.vouchers}
                  total={filteredVouchers.length}
                  pageSize={10}
                  onPageChange={(next) => setPage('vouchers', next)}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* 9. ANNOUNCEMENTS */}
      {tab === 'announcements' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateAnnouncement} className="liquid-glass-card space-y-3 rounded-3xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Publish Announcement</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                required
                placeholder="Announcement Title"
                value={annForm.title}
                onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
              />
              <select
                value={annForm.programId}
                onChange={(e) => setAnnForm({ ...annForm, programId: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
              >
                <option value="">All Programs</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              required
              rows={3}
              placeholder="Announcement body for beneficiaries and mentors..."
              value={annForm.body}
              onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              Publish Announcement
            </button>
          </form>

          <div className="space-y-2">
            {paginateSlice(announcements, pages.announcements, 6).map((a) => (
              <div key={a.id} className="liquid-glass-card rounded-2xl p-4">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-900 dark:text-white">{a.title}</span>
                  <span>{new Date(a.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.body}</p>
              </div>
            ))}
            <PaginationBar
              page={pages.announcements}
              total={announcements.length}
              pageSize={6}
              onPageChange={(next) => setPage('announcements', next)}
            />
          </div>
        </div>
      )}

      {/* 10. ANALYTICS */}
      {tab === 'analytics' && analytics && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="liquid-glass-card rounded-3xl p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Applications by Country (Anonymized Impact)
            </h3>
            <HorizontalBreakdown
              title="Applications by Country"
              items={analytics.byCountry.map((c) => ({
                label: c.country,
                value: c.count,
              }))}
            />
          </div>
          <div className="liquid-glass-card rounded-3xl p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Partner Impact Summary
            </h3>
            <div className="space-y-2 text-xs">
              {paginateSlice(analytics.byPartner, pages.analyticsPartners, 8).map((bp) => (
                <div
                  key={bp.partnerId}
                  className="flex items-center justify-between rounded-xl border border-slate-200/70 px-3 py-2 dark:border-white/10"
                >
                  <span className="font-semibold">{bp.partnerName}</span>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {bp.applications} apps · {bp.beneficiaries} beneficiaries · {bp.certified} certified
                  </span>
                </div>
              ))}
            </div>
            <PaginationBar
              page={pages.analyticsPartners}
              total={analytics.byPartner.length}
              pageSize={8}
              onPageChange={(next) => setPage('analyticsPartners', next)}
            />
          </div>
        </div>
      )}

      {/* 11. SETTINGS */}
      {tab === 'settings' && settings && (
        <div className="liquid-glass-card space-y-4 rounded-3xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Mentoring Platform Settings &amp; Law 09-08 / GDPR Retention
          </h3>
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
                className="flex items-center justify-between rounded-2xl border border-slate-200/80 px-4 py-3 text-xs dark:border-white/10"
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
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2">
              <span>Data Retention (Days):</span>
              <input
                type="number"
                min={30}
                max={3650}
                defaultValue={settings.dataRetentionDays}
                onBlur={(e) => void handleUpdateSettings({ dataRetentionDays: Number(e.target.value) })}
                className="w-24 rounded-xl border border-slate-200 bg-white px-2.5 py-1 dark:border-white/10 dark:bg-slate-900"
              />
            </label>
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Changes save immediately &amp; are audit-logged.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
