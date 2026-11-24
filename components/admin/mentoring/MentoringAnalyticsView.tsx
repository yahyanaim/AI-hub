'use client'

import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { HorizontalBreakdown } from '@/components/admin/AdminCharts'
import { MoroccoRegionsMap } from '@/components/admin/mentoring/MoroccoRegionsMap'
import {
  NexoraMetricGrid,
  NexoraPager,
  NexoraPanel,
  NexoraTable,
  NexoraTableCell,
  NexoraTableRow,
} from '@/components/admin/mentoring/NexoraPrimitives'
import type { MentoringAnalyticsSummary, Partner, Program } from '@/types/mentoring'

function paginate<T>(items: T[], page: number, size: number): T[] {
  const max = Math.max(1, Math.ceil(items.length / size))
  const safe = Math.min(Math.max(1, page), max)
  return items.slice((safe - 1) * size, safe * size)
}

export function MentoringAnalyticsView({
  analytics,
  partners,
  programs,
  onFilterChange,
}: {
  analytics: MentoringAnalyticsSummary
  partners: Partner[]
  programs: Program[]
  onFilterChange: (filters: { partnerId?: string; programId?: string }) => void
}) {
  const [partnerFilter, setPartnerFilter] = useState('')
  const [programFilter, setProgramFilter] = useState('')
  const [trackPage, setTrackPage] = useState(1)
  const [partnerPage, setPartnerPage] = useState(1)

  const handleExportReport = () => {
    const blob = new Blob([JSON.stringify(analytics, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aihubtools-mentoring-impact-report-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const funnelStages = [
    { label: 'Applications Submitted', value: analytics.totals.applications, color: 'from-slate-500 to-slate-600' },
    { label: 'Under Review / Shortlisted', value: analytics.byStatus.under_review + analytics.byStatus.shortlisted, color: 'from-sky-400 to-sky-600' },
    { label: 'Accepted into Cohort', value: analytics.totals.accepted, color: 'from-brand-orange to-amber-500' },
    { label: 'Active Beneficiaries', value: analytics.totals.beneficiaries, color: 'from-violet-500 to-indigo-600' },
    { label: 'Vouchers Assigned', value: analytics.totals.vouchersAssigned, color: 'from-cyan-500 to-teal-600' },
    { label: 'Certified Graduates', value: analytics.totals.certifiedBeneficiaries, color: 'from-emerald-400 to-emerald-600' },
  ]
  const funnelMax = Math.max(1, analytics.totals.applications, ...funnelStages.map((s) => s.value))

  const statusItems = [
    { label: 'Submitted', value: analytics.byStatus.submitted, colorClass: 'bg-slate-400' },
    { label: 'Under Review', value: analytics.byStatus.under_review, colorClass: 'bg-sky-500' },
    { label: 'Shortlisted', value: analytics.byStatus.shortlisted, colorClass: 'bg-violet-500' },
    { label: 'Waitlisted', value: analytics.byStatus.waitlisted, colorClass: 'bg-amber-500' },
    { label: 'Accepted', value: analytics.byStatus.accepted, colorClass: 'bg-emerald-500' },
    { label: 'Rejected', value: analytics.byStatus.rejected, colorClass: 'bg-rose-500' },
  ].filter((x) => x.value > 0)

  return (
    <div className="space-y-6">
      {/* Filter & Export Strip */}
      <div className="liquid-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={partnerFilter}
            onChange={(e) => {
              const v = e.target.value
              setPartnerFilter(v)
              setProgramFilter('')
              onFilterChange({ partnerId: v || undefined })
            }}
            className="h-8 rounded-full border border-slate-200/80 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900"
          >
            <option value="">All Partners</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={programFilter}
            onChange={(e) => {
              const v = e.target.value
              setProgramFilter(v)
              onFilterChange({ partnerId: partnerFilter || undefined, programId: v || undefined })
            }}
            className="h-8 rounded-full border border-slate-200/80 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900"
          >
            <option value="">All Programs</option>
            {programs
              .filter((p) => !partnerFilter || p.partnerId === partnerFilter)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleExportReport}
          className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
        >
          <FacetedGlyph kind="download" className="h-3.5 w-3.5" /> Export Anonymized Impact Report
        </button>
      </div>

      {/* 5 Executive Rate KPIs */}
      <NexoraMetricGrid
        columnsClassName="grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
        cards={[
          {
            key: 'acc',
            title: 'Acceptance Rate',
            value: `${analytics.rates.acceptanceRatePct}%`,
            valueClassName: 'text-brand-orange',
            footer: { icon: 'trending', text: `${analytics.totals.accepted} of ${analytics.totals.applications} apps` },
          },
          {
            key: 'comp',
            title: 'Completion Rate',
            value: `${analytics.rates.completionRatePct}%`,
            valueClassName: 'text-sky-600 dark:text-sky-400',
            footer: { icon: 'check-circle', text: `${analytics.totals.beneficiaries} active beneficiaries` },
          },
          {
            key: 'cert',
            title: 'Certification Rate',
            value: `${analytics.rates.certificationRatePct}%`,
            valueClassName: 'text-emerald-600 dark:text-emerald-400',
            footer: { icon: 'award', text: `${analytics.totals.certifiedBeneficiaries} certified learners` },
          },
          {
            key: 'vch',
            title: 'Voucher Utilization',
            value: `${analytics.rates.voucherUtilizationRatePct}%`,
            footer: { icon: 'key', text: `${analytics.totals.vouchersUsed}/${analytics.totals.vouchersAssigned} redeemed` },
          },
          {
            key: 'att',
            title: 'Avg Attendance',
            value: `${analytics.rates.attendanceAvgPct}%`,
            footer: { icon: 'users', text: `${analytics.totals.sessions} mentoring sessions` },
          },
        ]}
      />

      {/* Funnel + Status Donut */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <NexoraPanel
            title="Scholarship Conversion Funnel"
            hint="End-to-end learner progression from application to official certification"
          >
            <div className="space-y-3.5">
              {funnelStages.map((stage) => {
                const widthPct = Math.max(stage.value > 0 ? 6 : 0, Math.round((stage.value / funnelMax) * 100))
                return (
                  <div key={stage.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{stage.label}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {stage.value}{' '}
                        <span className="text-[10px] font-normal text-slate-400">
                          ({Math.round((stage.value / funnelMax) * 100)}%)
                        </span>
                      </span>
                    </div>
                    <div className="liquid-glass-track h-3 w-full overflow-hidden rounded-full p-[1px]">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${stage.color} transition-all duration-500`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </NexoraPanel>
        </div>

        <div className="lg:col-span-5">
          <HorizontalBreakdown
            title="Application Pipeline Mix"
            subtitle="Live breakdown across evaluation stages"
            variant="donut"
            items={
              statusItems.length > 0
                ? statusItems
                : [{ label: 'No Applications Yet', value: 1, colorClass: 'bg-slate-300' }]
            }
          />
        </div>
      </div>

      {/* Morocco Plan Map + Track Seat Fill-Rate */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <MoroccoRegionsMap regions={analytics.byMoroccoRegion || []} />
        </div>

        <div className="space-y-6 lg:col-span-6">
          <NexoraPanel
            title="Learning Track Seat Fill-Rate & Demand"
            hint="Capacity utilization and application demand ratio per track"
          >
            {analytics.byTrack.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No learning tracks configured.</p>
            ) : (
              <>
                <div className="space-y-3">
                  {paginate(analytics.byTrack, trackPage, 4).map((tr) => {
                    const fillPct =
                      tr.availableSeats > 0
                        ? Math.min(100, Math.round((tr.beneficiaries / tr.availableSeats) * 100))
                        : 0
                    const demandRatio =
                      tr.availableSeats > 0
                        ? (tr.applications / tr.availableSeats).toFixed(2)
                        : '0.00'
                    return (
                      <div
                        key={tr.trackId}
                        className="rounded-2xl border border-white/60 bg-white/60 p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {tr.trackName}
                          </span>
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="text-slate-500">
                              {tr.beneficiaries}/{tr.availableSeats} seats ({fillPct}%)
                            </span>
                            <span className="liquid-glass-badge rounded-full px-2 py-0.5 text-[10px] font-semibold text-brand-orange">
                              {tr.applications} apps ({demandRatio}x)
                            </span>
                          </div>
                        </div>
                        <div className="liquid-glass-track mt-2 h-2 w-full overflow-hidden rounded-full">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-brand-orange to-amber-400"
                            style={{ width: `${Math.max(fillPct, tr.beneficiaries > 0 ? 4 : 0)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
                <NexoraPager
                  page={trackPage}
                  total={analytics.byTrack.length}
                  pageSize={4}
                  onPageChange={setTrackPage}
                />
              </>
            )}
          </NexoraPanel>

          <HorizontalBreakdown
            title="Global Country Breakdown"
            subtitle="Anonymized applicant distribution across countries"
            variant="segmented"
            items={
              analytics.byCountry.length > 0
                ? analytics.byCountry.map((c) => ({ label: c.country, value: c.count }))
                : [{ label: 'Morocco', value: 0 }]
            }
          />
        </div>
      </div>

      {/* Partner Impact Scorecard */}
      <NexoraPanel
        title="Partner Impact Scorecard"
        hint="Executive summary ready to share with Cisco, Microsoft, Huawei, and future partners (zero PII)"
      >
        <NexoraTable
          headers={[
            { label: 'Partner' },
            { label: 'Programs', align: 'right' },
            { label: 'Applications', align: 'right' },
            { label: 'Beneficiaries', align: 'right' },
            { label: 'Vouchers', align: 'right' },
            { label: 'Certified', align: 'right' },
          ]}
        >
          {paginate(analytics.byPartner, partnerPage, 8).map((bp) => (
            <NexoraTableRow key={bp.partnerId}>
              <NexoraTableCell>
                <p className="font-semibold text-slate-900 dark:text-white">{bp.partnerName}</p>
                <p className="text-[11px] capitalize text-slate-400">{bp.status.replace(/_/g, ' ')}</p>
              </NexoraTableCell>
              <NexoraTableCell className="text-right font-mono tabular-nums">{bp.programs}</NexoraTableCell>
              <NexoraTableCell className="text-right font-mono tabular-nums">{bp.applications}</NexoraTableCell>
              <NexoraTableCell className="text-right font-mono tabular-nums">{bp.beneficiaries}</NexoraTableCell>
              <NexoraTableCell className="text-right font-mono tabular-nums">{bp.vouchersAssigned}</NexoraTableCell>
              <NexoraTableCell className="text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {bp.certified}
              </NexoraTableCell>
            </NexoraTableRow>
          ))}
        </NexoraTable>
        <NexoraPager
          page={partnerPage}
          total={analytics.byPartner.length}
          pageSize={8}
          onPageChange={setPartnerPage}
        />
      </NexoraPanel>
    </div>
  )
}
