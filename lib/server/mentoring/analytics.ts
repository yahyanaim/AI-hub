import 'server-only'
import type {
  Application,
  ApplicationStatus,
  Beneficiary,
  LearningTrack,
  MaskedVoucher,
  Mentor,
  MentoringAnalyticsSummary,
  MentoringSession,
  Partner,
  Program,
} from '@/types/mentoring'
import {
  listApplications,
  listBeneficiaries,
  listMaskedVouchers,
  listMentors,
  listPartners,
  listPrograms,
  listSessions,
  listTracks,
} from '@/lib/server/mentoring/store'

const MOROCCO_REGIONS: Array<{ id: string; name: string; keywords: string[] }> = [
  { id: 'tanger', name: 'Tanger-Tétouan-Al Hoceïma', keywords: ['tanger', 'tangier', 'tetouan', 'tétouan', 'hoceima', 'larache', 'chefchaouen', 'fnideq', 'martil'] },
  { id: 'oriental', name: 'Oriental', keywords: ['oujda', 'nador', 'berkane', 'taourirt', 'guercif', 'jerada', 'figuig', 'driouch'] },
  { id: 'fes', name: 'Fès-Meknès', keywords: ['fes', 'fès', 'fez', 'meknes', 'meknès', 'taza', 'ifrane', 'sefrou', 'taounate', 'boulemane'] },
  { id: 'rabat', name: 'Rabat-Salé-Kénitra', keywords: ['rabat', 'sale', 'salé', 'kenitra', 'kénitra', 'temara', 'témara', 'skhirat', 'khemisset', 'sidi kacem', 'sidi slimane'] },
  { id: 'beni-mellal', name: 'Béni Mellal-Khénifra', keywords: ['beni mellal', 'béni mellal', 'khouribga', 'khenifra', 'khénifra', 'azilal', 'fquih ben salah'] },
  { id: 'casablanca', name: 'Casablanca-Settat', keywords: ['casablanca', 'casa', 'mohammedia', 'el jadida', 'settat', 'berrechid', 'benslimane', 'nouaceur', 'mediouna', 'sidi bennour'] },
  { id: 'marrakech', name: 'Marrakech-Safi', keywords: ['marrakech', 'marrakesh', 'safi', 'essaouira', 'el kelaa', 'youssoufia', 'chichaoua', 'benguerir', 'rehamna'] },
  { id: 'draa', name: 'Drâa-Tafilalet', keywords: ['errachidia', 'ouarzazate', 'zagora', 'tinghir', 'midelt', 'tafilalet', 'draa'] },
  { id: 'souss', name: 'Souss-Massa', keywords: ['agadir', 'inezgane', 'ait melloul', 'taroudant', 'tiznit', 'tata', 'chtouka', 'souss'] },
  { id: 'guelmim', name: 'Guelmim-Oued Noun', keywords: ['guelmim', 'tan-tan', 'tantan', 'sidi ifni', 'assa', 'zag'] },
  { id: 'laayoune', name: 'Laâyoune-Sakia El Hamra', keywords: ['laayoune', 'laâyoune', 'boujdour', 'smara', 'es-smara', 'tarfaya'] },
  { id: 'dakhla', name: 'Dakhla-Oued Ed-Dahab', keywords: ['dakhla', 'aousserd', 'oued ed-dahab', 'lagouira'] },
]

function detectMoroccoRegion(city: string, country: string): string | null {
  const cLower = country.trim().toLowerCase()
  const cityLower = city.trim().toLowerCase()
  for (const reg of MOROCCO_REGIONS) {
    if (reg.keywords.some((kw) => cityLower.includes(kw))) return reg.id
  }
  if (cLower.includes('morocco') || cLower.includes('maroc')) {
    return 'casablanca'
  }
  return null
}

export interface MentoringAnalyticsDataset {
  partners: Partner[]
  programs: Program[]
  tracks: LearningTrack[]
  applications: Application[]
  beneficiaries: Beneficiary[]
  mentors: Mentor[]
  sessions: MentoringSession[]
  vouchers: MaskedVoucher[]
}

export interface MentoringAnalyticsFilters {
  partnerId?: string
  programId?: string
  trackId?: string
  country?: string
  fromDate?: string
  toDate?: string
}

/**
 * Pure analytics computation that can reuse already-loaded bootstrap datasets
 * (avoiding duplicate Redis reads) or be invoked via getMentoringAnalytics().
 */
export function computeMentoringAnalytics(
  dataset: MentoringAnalyticsDataset,
  filters?: MentoringAnalyticsFilters
): MentoringAnalyticsSummary {
  const {
    partners,
    programs: allPrograms,
    tracks: allTracksRaw,
    applications: allAppsRaw,
    beneficiaries: allBeneficiariesRaw,
    mentors,
    sessions: allSessionsRaw,
    vouchers: allVouchersRaw,
  } = dataset

  const filteredPartners = filters?.partnerId
    ? partners.filter((p) => p.id === filters.partnerId)
    : partners

  const programs = allPrograms.filter((p) => {
    if (filters?.partnerId && p.partnerId !== filters.partnerId) return false
    if (filters?.programId && p.id !== filters.programId) return false
    return true
  })

  const allTracks = allTracksRaw.filter((t) => {
    if (filters?.partnerId && t.partnerId !== filters.partnerId) return false
    if (filters?.programId && t.programId !== filters.programId) return false
    return true
  })

  const allSessions = allSessionsRaw.filter((s) => {
    if (filters?.programId && s.programId !== filters.programId) return false
    if (filters?.trackId && s.trackId !== filters.trackId) return false
    return true
  })

  const allVouchers = allVouchersRaw.filter((v) => {
    if (filters?.partnerId && v.partnerId !== filters.partnerId) return false
    if (filters?.programId && v.programId !== filters.programId) return false
    return true
  })

  const fromMs = filters?.fromDate ? Date.parse(filters.fromDate) : NaN
  const toMs = filters?.toDate ? Date.parse(filters.toDate) : NaN
  const countryLower = filters?.country?.trim().toLowerCase()

  const apps = allAppsRaw.filter((a) => {
    if (filters?.partnerId && a.partnerId !== filters.partnerId) return false
    if (filters?.programId && a.programId !== filters.programId) return false
    if (filters?.trackId && a.trackId !== filters.trackId) return false
    if (countryLower && a.applicantCountry.toLowerCase() !== countryLower) return false
    const t = Date.parse(a.submittedAt)
    if (!Number.isNaN(fromMs) && t < fromMs) return false
    if (!Number.isNaN(toMs) && t > toMs) return false
    return true
  })

  const beneficiaries = allBeneficiariesRaw.filter((b) => {
    if (filters?.partnerId && b.partnerId !== filters.partnerId) return false
    if (filters?.programId && b.programId !== filters.programId) return false
    if (filters?.trackId && b.trackId !== filters.trackId) return false
    if (countryLower && b.country.toLowerCase() !== countryLower) return false
    return true
  })

  const byStatus: Record<ApplicationStatus, number> = {
    submitted: 0,
    under_review: 0,
    shortlisted: 0,
    waitlisted: 0,
    accepted: 0,
    rejected: 0,
    withdrawn: 0,
  }
  const countryMap = new Map<string, number>()
  const regionMap = new Map<string, number>()

  for (const app of apps) {
    byStatus[app.status] = (byStatus[app.status] ?? 0) + 1
    const c = app.applicantCountry || 'Unknown'
    countryMap.set(c, (countryMap.get(c) ?? 0) + 1)
    const cityStr = String(app.answers?.city ?? '')
    const regId = detectMoroccoRegion(cityStr, c)
    if (regId) {
      regionMap.set(regId, (regionMap.get(regId) ?? 0) + 1)
    }
  }

  const completedBeneficiaries = beneficiaries.filter(
    (b) => b.status === 'completed' || b.status === 'certified'
  ).length
  const certifiedBeneficiaries = beneficiaries.filter((b) => b.certificationEarned).length
  const vouchersAssigned = allVouchers.filter(
    (v) => v.status === 'assigned' || v.status === 'delivered' || v.status === 'used'
  ).length
  const vouchersUsed = allVouchers.filter((v) => v.status === 'used').length
  const attendanceAvgPct =
    beneficiaries.length > 0
      ? Math.round(
          (beneficiaries.reduce((s, b) => s + b.attendancePct, 0) / beneficiaries.length) * 10
        ) / 10
      : 0

  const pct = (num: number, den: number) =>
    den > 0 ? Math.round((num / den) * 1000) / 10 : 0

  const byPartner = filteredPartners.map((partner) => {
    const pPrograms = programs.filter((pr) => pr.partnerId === partner.id)
    const pApps = apps.filter((a) => a.partnerId === partner.id)
    const pBens = beneficiaries.filter((b) => b.partnerId === partner.id)
    const pVouchers = allVouchers.filter(
      (v) =>
        v.partnerId === partner.id &&
        (v.status === 'assigned' || v.status === 'delivered' || v.status === 'used')
    )
    return {
      partnerId: partner.id,
      partnerName: partner.name,
      status: partner.status,
      programs: pPrograms.length,
      applications: pApps.length,
      beneficiaries: pBens.length,
      certified: pBens.filter((b) => b.certificationEarned).length,
      vouchersAssigned: pVouchers.length,
    }
  })

  const byTrack = allTracks.map((track) => ({
    trackId: track.id,
    trackName: track.name,
    programId: track.programId,
    availableSeats: track.availableSeats,
    applications: apps.filter((a) => a.trackId === track.id).length,
    beneficiaries: beneficiaries.filter((b) => b.trackId === track.id).length,
  }))

  return {
    totals: {
      partners: filteredPartners.length,
      activePartners: filteredPartners.filter(
        (p) => p.status === 'approved' || p.status === 'active'
      ).length,
      programs: programs.length,
      openPrograms: programs.filter((p) => p.status === 'open' && p.isPublic).length,
      tracks: allTracks.length,
      applications: apps.length,
      shortlisted: byStatus.shortlisted,
      accepted: byStatus.accepted,
      beneficiaries: beneficiaries.length,
      mentors: mentors.filter((m) => m.isActive).length,
      sessions: allSessions.length,
      vouchersTotal: allVouchers.length,
      vouchersAssigned,
      vouchersUsed,
      certifiedBeneficiaries,
    },
    rates: {
      acceptanceRatePct: pct(byStatus.accepted, apps.length),
      completionRatePct: pct(completedBeneficiaries, beneficiaries.length),
      certificationRatePct: pct(certifiedBeneficiaries, beneficiaries.length),
      voucherUtilizationRatePct: pct(vouchersUsed, vouchersAssigned),
      attendanceAvgPct,
    },
    byStatus,
    byCountry: Array.from(countryMap.entries())
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15),
    byMoroccoRegion: MOROCCO_REGIONS.map((r) => ({
      regionId: r.id,
      regionName: r.name,
      count: regionMap.get(r.id) ?? 0,
    })),
    byPartner,
    byTrack,
  }
}

export async function getMentoringAnalytics(
  filters?: MentoringAnalyticsFilters
): Promise<MentoringAnalyticsSummary> {
  const [partners, programs, tracks, applications, beneficiaries, mentors, sessions, vouchers] =
    await Promise.all([
      listPartners(),
      listPrograms({ partnerId: filters?.partnerId }),
      listTracks({ partnerId: filters?.partnerId, programId: filters?.programId }),
      listApplications({
        partnerId: filters?.partnerId,
        programId: filters?.programId,
        trackId: filters?.trackId,
        country: filters?.country,
      }),
      listBeneficiaries({
        partnerId: filters?.partnerId,
        programId: filters?.programId,
        trackId: filters?.trackId,
      }),
      listMentors(),
      listSessions({ programId: filters?.programId, trackId: filters?.trackId }),
      listMaskedVouchers({ partnerId: filters?.partnerId, programId: filters?.programId }),
    ])

  return computeMentoringAnalytics(
    { partners, programs, tracks, applications, beneficiaries, mentors, sessions, vouchers },
    filters
  )
}
