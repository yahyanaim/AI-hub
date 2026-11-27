'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  SPONSOR_PACKAGE_META,
  SPONSOR_PLACEMENT_LABELS,
  type SponsorInquiry,
  type SponsorInquiryStatus,
  type SponsorPlacement,
  type SponsorSlot,
} from '@/lib/sponsors'
import { cn, formatNumber } from '@/lib/utils'

const INQUIRY_STATUS_STYLES: Record<SponsorInquiryStatus, string> = {
  new: 'border-brand-orange/35 bg-brand-orange/15 text-brand-orange',
  replied: 'border-blue-500/35 bg-blue-500/15 text-blue-600 dark:text-blue-300',
  active: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  archived: 'border-border bg-muted/60 text-muted-foreground',
}

export function AdminSponsorsSection() {
  const [loading, setLoading] = useState(true)
  const [slots, setSlots] = useState<SponsorSlot[]>([])
  const [inquiries, setInquiries] = useState<SponsorInquiry[]>([])
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  // Slot editor state
  const [editId, setEditId] = useState<string | null>(null)
  const [brandName, setBrandName] = useState('')
  const [tagline, setTagline] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [ctaLabel, setCtaLabel] = useState('Visit Partner')
  const [promoCode, setPromoCode] = useState('')
  const [placement, setPlacement] = useState<SponsorPlacement>('homepage')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [validDays, setValidDays] = useState(30)
  const [active, setActive] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/sponsors', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = (await res.json()) as {
        slots?: SponsorSlot[]
        inquiries?: SponsorInquiry[]
      }
      setSlots(Array.isArray(json.slots) ? json.slots : [])
      setInquiries(Array.isArray(json.inquiries) ? json.inquiries : [])
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to load sponsors.',
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const resetForm = () => {
    setEditId(null)
    setBrandName('')
    setTagline('')
    setLogoUrl('')
    setTargetUrl('')
    setCtaLabel('Visit Partner')
    setPromoCode('')
    setPlacement('homepage')
    setCategoryFilter('')
    setValidDays(30)
    setActive(true)
  }

  const startEdit = (slot: SponsorSlot) => {
    setEditId(slot.id)
    setBrandName(slot.brandName)
    setTagline(slot.tagline)
    setLogoUrl(slot.logoUrl)
    setTargetUrl(slot.targetUrl)
    setCtaLabel(slot.ctaLabel || 'Visit Partner')
    setPromoCode(slot.promoCode || '')
    setPlacement(slot.placement)
    setCategoryFilter(slot.categoryFilter || '')
    setValidDays(30)
    setActive(slot.active)
    setFeedback(null)
  }

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/admin/sponsors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editId ? { id: editId } : {}),
          brandName,
          tagline,
          logoUrl,
          targetUrl,
          ctaLabel,
          promoCode,
          placement,
          categoryFilter,
          validDays,
          active,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !json.ok) {
        setFeedback({ ok: false, text: json.error || 'Could not save sponsor slot.' })
        return
      }
      setFeedback({
        ok: true,
        text: editId ? 'Sponsor slot updated.' : 'New sponsor slot created.',
      })
      resetForm()
      await loadData()
    } finally {
      setBusy(false)
    }
  }

  const handleToggleSlot = async (slot: SponsorSlot) => {
    const res = await fetch('/api/admin/sponsors', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'slot', id: slot.id, active: !slot.active }),
    })
    if (res.ok) await loadData()
  }

  const handleInquiryStatus = async (id: string, status: SponsorInquiryStatus) => {
    const res = await fetch('/api/admin/sponsors', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'inquiry', id, status }),
    })
    if (res.ok) await loadData()
  }

  const handleDelete = async (kind: 'slot' | 'inquiry', id: string) => {
    const res = await fetch('/api/admin/sponsors', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, id }),
    })
    if (res.ok) await loadData()
  }

  const activeSlotsCount = slots.filter((s) => s.active).length
  const totalClicks = slots.reduce((acc, s) => acc + (s.clicks || 0), 0)
  const newInquiriesCount = inquiries.filter((i) => i.status === 'new').length

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Active Sponsor Slots
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {activeSlotsCount}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              / {slots.length} total
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tracked Outbound Clicks
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-brand-orange">
            {formatNumber(totalClicks)}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            New Inquiries
          </p>
          <p className="mt-1 font-heading text-2xl font-bold text-foreground">
            {newInquiriesCount}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              / {inquiries.length} total
            </span>
          </p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Public Media Kit
            </p>
            <p className="mt-1 text-xs font-medium text-foreground">/sponsor</p>
          </div>
          <Link
            href="/sponsor"
            target="_blank"
            className="btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold"
          >
            Open Page
            <FacetedGlyph kind="external" onAccent className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {feedback && (
        <p
          role="alert"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-xs font-medium',
            feedback.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
          )}
        >
          {feedback.text}
        </p>
      )}

      {/* Create / Edit Sponsor Slot */}
      <form
        onSubmit={handleSaveSlot}
        className="rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-semibold">
              {editId ? 'Edit Sponsor Slot' : 'Create Native Sponsor Slot'}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Default is 0 active slots. Turning a slot ON renders a native Partner card with UTM click tracking.
            </p>
          </div>
          {editId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Brand Name *
            </label>
            <input
              type="text"
              required
              maxLength={48}
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="Acme AI"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Target URL *
            </label>
            <input
              type="url"
              required
              maxLength={500}
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://acme.ai"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Logo URL (https:// or /logos/...)
            </label>
            <input
              type="text"
              maxLength={500}
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://acme.ai/logo.png"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              1-Line Tagline * (8–110 chars)
            </label>
            <input
              type="text"
              required
              maxLength={110}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Deploy full-stack AI workflows in 60 seconds with generous free tier."
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Placement
            </label>
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as SponsorPlacement)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            >
              <option value="homepage">Homepage Bento Feature (/)</option>
              <option value="tools">AI Tools (/tools)</option>
              <option value="dev-tools">Dev Tools (/dev-tools)</option>
              <option value="courses">Courses (/courses)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              CTA Button Label
            </label>
            <input
              type="text"
              maxLength={28}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Visit Partner"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Promo Code (optional)
            </label>
            <input
              type="text"
              maxLength={24}
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="AIHUB20"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs uppercase outline-none focus:border-brand-orange"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Category Filter
              </label>
              <input
                type="text"
                maxLength={40}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                placeholder="all / coding"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Valid Days
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={validDays}
                onChange={(e) => setValidDays(Number(e.target.value) || 30)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-brand-orange"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 accent-brand-orange"
            />
            Publish live immediately
          </label>
          <button
            type="submit"
            disabled={busy}
            className="btn-primary rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {busy ? 'Saving…' : editId ? 'Update Sponsor Slot' : 'Create Sponsor Slot'}
          </button>
        </div>
      </form>

      {/* Active & Paused Slots List */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="font-heading text-sm font-semibold">Live &amp; Saved Sponsor Slots</h3>
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading slots…</p>
        ) : slots.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No sponsor slots created yet. All public pages stay clean with zero empty ad boxes.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {slots.map((slot) => (
              <div
                key={slot.id}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-sm font-bold text-foreground">
                      {slot.brandName}
                    </span>
                    <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      {SPONSOR_PLACEMENT_LABELS[slot.placement]}
                      {slot.categoryFilter ? ` (${slot.categoryFilter})` : ''}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                        slot.active
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {slot.active ? 'Active' : 'Paused'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-brand-orange">
                      {formatNumber(slot.clicks)} clicks
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{slot.tagline}</p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleSlot(slot)}
                    className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                  >
                    {slot.active ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(slot)}
                    className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete('slot', slot.id)}
                    className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Incoming Media Kit Inquiries */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="font-heading text-sm font-semibold">Partner Media Kit Inquiries</h3>
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading inquiries…</p>
        ) : inquiries.length === 0 ? (
          <p className="text-xs text-muted-foreground">No inquiries received yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {inquiries.map((inq) => {
              const pkgMeta = SPONSOR_PACKAGE_META[inq.packageId]
              return (
                <div
                  key={inq.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-sm font-bold text-foreground">
                        {inq.name}
                      </span>
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase',
                          INQUIRY_STATUS_STYLES[inq.status]
                        )}
                      >
                        {inq.status}
                      </span>
                      <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-foreground">
                        {pkgMeta.label} ({pkgMeta.price})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="font-mono text-foreground">{inq.email}</span>
                      <a
                        href={inq.productUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-brand-orange hover:underline"
                      >
                        {inq.productUrl}
                      </a>
                    </div>
                    {inq.notes && (
                      <p className="text-xs leading-relaxed text-muted-foreground">{inq.notes}</p>
                    )}
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {inq.createdAt.slice(0, 16).replace('T', ' ')} UTC
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Status for ${inq.name}`}
                      value={inq.status}
                      onChange={(e) =>
                        void handleInquiryStatus(inq.id, e.target.value as SponsorInquiryStatus)
                      }
                      className="rounded-lg border border-border bg-background px-2 py-1 text-xs outline-none focus:border-brand-orange"
                    >
                      <option value="new">New</option>
                      <option value="replied">Replied</option>
                      <option value="active">Active</option>
                      <option value="archived">Archived</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleDelete('inquiry', inq.id)}
                      className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
