import 'server-only'
import type { ApplicationStatus, MentoringAnalyticsSummary } from '@/types/mentoring'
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

export async function getMentoringAnalytics(filters?: {
  partnerId?: string
  programId?: string
  trackId?: string
  country?: string
  fromDate?: string
  toDate?: string
}): Promise<MentoringAnalyticsSummary> {
  const [partners, allPrograms, allTracks, allApps, allBeneficiaries, mentors, allSessions, allVouchers] =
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

  const filteredPartners = filters?.partnerId
    ? partners.filter((p) => p.id === filters.partnerId)
    : partners

  const programs = filters?.programId
    ? allPrograms.filter((p) => p.id === filters.programId)
    : allPrograms

  const fromMs = filters?.fromDate ? Date.parse(filters.fromDate) : NaN
  const toMs = filters?.toDate ? Date.parse(filters.toDate) : NaN
  const apps = allApps.filter((a) => {
    const t = Date.parse(a.submittedAt)
    if (!Number.isNaN(fromMs) && t < fromMs) return false
    if (!Number.isNaN(toMs) && t > toMs) return false
    return true
  })

  const beneficiaries = filters?.country
    ? allBeneficiaries.filter(
        (b) => b.country.toLowerCase() === filters.country!.trim().toLowerCase()
      )
    : allBeneficiaries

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

  for (const app of apps) {
    byStatus[app.status] = (byStatus[app.status] ?? 0) + 1
    const c = app.applicantCountry || 'Unknown'
    countryMap.set(c, (countryMap.get(c) ?? 0) + 1)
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
    byPartner,
    byTrack,
  }
}
