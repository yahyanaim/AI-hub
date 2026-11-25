'use client'

import { useEffect, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  DAYS_OF_WEEK,
  DAY_SHORT_LABELS,
  type DayOfWeek,
  type RoadmapCalendar,
} from '@/lib/roadmap/schema'
import { cn } from '@/lib/utils'

export interface RoadmapBuilderDefaults {
  careerObjective?: string
  currentLevel?: string
  existingSkills?: string[]
  conversationSummary?: string
}

export function RoadmapBuilderModal({
  open,
  defaults,
  onClose,
  onGenerated,
}: {
  open: boolean
  defaults?: RoadmapBuilderDefaults
  onClose: () => void
  onGenerated: (roadmap: RoadmapCalendar) => void
}) {
  const [careerObjective, setCareerObjective] = useState('')
  const [currentLevel, setCurrentLevel] = useState('Beginner to Intermediate')
  const [existingSkillsInput, setExistingSkillsInput] = useState('')
  const [hoursPerDay, setHoursPerDay] = useState(2)
  const [availableDays, setAvailableDays] = useState<DayOfWeek[]>([
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ])
  const [preferredStartHour, setPreferredStartHour] = useState(9)
  const [targetWeeks, setTargetWeeks] = useState(8)
  const [language, setLanguage] = useState('English')
  const [pricingPreference, setPricingPreference] = useState<'free' | 'paid' | 'any'>('free')
  const [timezone, setTimezone] = useState('UTC')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (defaults?.careerObjective) setCareerObjective(defaults.careerObjective)
    if (defaults?.currentLevel) setCurrentLevel(defaults.currentLevel)
    if (defaults?.existingSkills?.length) setExistingSkillsInput(defaults.existingSkills.join(', '))
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (detected) setTimezone(detected)
    } catch {
      // keep UTC
    }
  }, [open, defaults])

  if (!open) return null

  const toggleDay = (day: DayOfWeek) => {
    setAvailableDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev
      }
      return [...prev, day]
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!careerObjective.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/roadmaps/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerObjective: careerObjective.trim(),
          currentLevel: currentLevel.trim(),
          existingSkills: existingSkillsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          hoursPerDay,
          availableDays,
          preferredStartHour,
          targetWeeks,
          language,
          pricingPreference,
          timezone,
          conversationSummary: defaults?.conversationSummary || '',
        }),
      })
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean
        roadmap?: RoadmapCalendar
        error?: string
      } | null
      if (!res.ok || !json?.roadmap) {
        setError(json?.error || 'Could not generate your learning calendar. Please try again.')
        return
      }
      onGenerated(json.roadmap)
      onClose()
    } catch {
      setError('Network error while generating calendar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="roadmap-builder-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#101016] p-5 text-neutral-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#9A78DC]/20 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#D2C1F7]">
              <FacetedGlyph kind="calendar" onAccent className="h-3 w-3" />
              AI Career Roadmap Calendar
            </span>
            <h2 id="roadmap-builder-title" className="mt-1.5 font-heading text-base font-bold text-white">
              Build Your Personalized Learning Schedule
            </h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              Grounded in verified AIHubTools courses &amp; optimized to your daily availability.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close calendar builder"
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <FacetedGlyph kind="close" onAccent className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          <div>
            <label htmlFor="rm-career" className="block font-semibold text-neutral-200">
              Target Career or Objective <span className="text-[#9A78DC]">*</span>
            </label>
            <input
              id="rm-career"
              type="text"
              required
              maxLength={140}
              value={careerObjective}
              onChange={(e) => setCareerObjective(e.target.value)}
              placeholder="e.g. Full-Stack Next.js Engineer, AI/ML Engineer, Cybersecurity Analyst"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3 py-2 text-xs text-white placeholder:text-neutral-500 outline-none focus:border-[#9A78DC]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="rm-level" className="block font-semibold text-neutral-200">
                Current Level
              </label>
              <select
                id="rm-level"
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
              >
                <option value="Complete Beginner">Complete Beginner</option>
                <option value="Beginner to Intermediate">Beginner to Intermediate</option>
                <option value="Intermediate Developer">Intermediate Developer</option>
                <option value="Advanced / Transitioning">Advanced / Transitioning</option>
              </select>
            </div>
            <div>
              <label htmlFor="rm-skills" className="block font-semibold text-neutral-200">
                Existing Skills (optional)
              </label>
              <input
                id="rm-skills"
                type="text"
                value={existingSkillsInput}
                onChange={(e) => setExistingSkillsInput(e.target.value)}
                placeholder="HTML, Python, Git..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3 py-2 text-xs text-white placeholder:text-neutral-500 outline-none focus:border-[#9A78DC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block font-semibold text-neutral-200">
              Hours / day
              <input
                type="number"
                min={0.5}
                max={8}
                step={0.5}
                value={hoursPerDay}
                onChange={(e) => setHoursPerDay(Number(e.target.value) || 2)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
              />
            </label>
            <label className="block font-semibold text-neutral-200">
              Start hour
              <select
                value={preferredStartHour}
                onChange={(e) => setPreferredStartHour(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-2.5 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
              >
                {[6, 7, 8, 9, 10, 14, 17, 18, 19, 20].map((h) => (
                  <option key={h} value={h}>
                    {h < 12 ? `${h}:00 AM` : h === 12 ? '12:00 PM' : `${h - 12}:00 PM`}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-semibold text-neutral-200">
              Duration (wks)
              <select
                value={targetWeeks}
                onChange={(e) => setTargetWeeks(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-2.5 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
              >
                <option value={4}>4 weeks (1 mo)</option>
                <option value={8}>8 weeks (2 mo)</option>
                <option value={12}>12 weeks (3 mo)</option>
                <option value={16}>16 weeks (4 mo)</option>
                <option value={24}>24 weeks (6 mo)</option>
              </select>
            </label>
          </div>

          <div>
            <span className="block font-semibold text-neutral-200">Available Study Days</span>
            <div className="mt-1.5 grid grid-cols-7 gap-1">
              {DAYS_OF_WEEK.map((day) => {
                const selected = availableDays.includes(day)
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={cn(
                      'rounded-lg border py-1.5 text-[10.5px] font-bold transition-colors',
                      selected
                        ? 'border-[#9A78DC] bg-[#9A78DC]/25 text-white'
                        : 'border-white/10 bg-[#0A0A0E] text-neutral-500 hover:text-neutral-300'
                    )}
                  >
                    {DAY_SHORT_LABELS[day]}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block font-semibold text-neutral-200">
              Course Pricing
              <select
                value={pricingPreference}
                onChange={(e) => setPricingPreference(e.target.value as 'free' | 'paid' | 'any')}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
              >
                <option value="free">Free courses prioritized</option>
                <option value="any">Free &amp; Paid mix</option>
                <option value="paid">Include Paid courses</option>
              </select>
            </label>
            <label className="block font-semibold text-neutral-200">
              Language · Timezone
              <div className="mt-1 flex gap-1.5">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-24 rounded-xl border border-white/10 bg-[#0A0A0E] px-2 py-2 text-xs text-white outline-none focus:border-[#9A78DC]"
                >
                  <option value="English">EN</option>
                  <option value="French">FR</option>
                  <option value="Arabic">AR</option>
                </select>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0A0A0E] px-2.5 py-2 text-xs text-neutral-300 outline-none focus:border-[#9A78DC]"
                />
              </div>
            </label>
          </div>

          {error && (
            <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-neutral-300 hover:bg-white/5 disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !careerObjective.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9A78DC] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#AA8CE6] disabled:opacity-50"
            >
              {busy && <FacetedGlyph kind="spinner" onAccent className="h-3.5 w-3.5 animate-spin" />}
              {busy ? 'Scheduling Roadmap…' : 'Generate Calendar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
