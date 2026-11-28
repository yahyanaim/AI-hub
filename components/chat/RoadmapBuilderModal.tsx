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

const GLASS_INPUT =
  'mt-1 w-full rounded-xl border border-white/75 bg-white/70 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md outline-none transition-colors focus:border-brand-orange dark:border-white/12 dark:bg-white/[0.05] dark:shadow-none'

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
  const [emailReminders, setEmailReminders] = useState(true)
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
          emailReminders,
          reminderMinutes: 15,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-4 backdrop-blur-[3px]"
      onClick={() => !busy && onClose()}
    >
      <div
        className="liquid-glass-modal w-full max-w-lg overflow-hidden rounded-3xl text-foreground shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Apple Liquid Glass Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/60 bg-gradient-to-b from-white/55 to-transparent px-5 pb-4 pt-5 dark:border-white/10 dark:from-white/[0.04]">
          <div>
            <span className="liquid-glass-badge inline-flex items-center gap-1 rounded-full border-brand-orange/35 bg-brand-orange/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-orange-700 dark:border-brand-orange/40 dark:bg-brand-orange/20 dark:text-brand-orange">
              <FacetedGlyph kind="calendar" className="h-3 w-3" />
              AI Career Roadmap Calendar
            </span>
            <h2 id="roadmap-builder-title" className="mt-1.5 font-heading text-base font-bold tracking-tight text-foreground">
              Build Your Personalized Learning Schedule
            </h2>
            <p className="mt-0.5 text-left text-xs text-muted-foreground">
              Grounded in verified AIHubTools courses &amp; optimized to your daily availability.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close calendar builder"
            className="liquid-glass-control inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:text-foreground disabled:opacity-40"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4 text-xs">
          <div>
            <label htmlFor="rm-career" className="block font-semibold text-foreground">
              Target Career or Objective <span className="text-brand-orange">*</span>
            </label>
            <input
              id="rm-career"
              type="text"
              required
              maxLength={140}
              value={careerObjective}
              onChange={(e) => setCareerObjective(e.target.value)}
              placeholder="e.g. Full-Stack Next.js Engineer, AI/ML Engineer, Cybersecurity Analyst"
              className={GLASS_INPUT}
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="rm-level" className="block font-semibold text-foreground">
                Current Level
              </label>
              <select
                id="rm-level"
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value)}
                className={GLASS_INPUT}
              >
                <option value="Complete Beginner">Complete Beginner</option>
                <option value="Beginner to Intermediate">Beginner to Intermediate</option>
                <option value="Intermediate Developer">Intermediate Developer</option>
                <option value="Advanced / Transitioning">Advanced / Transitioning</option>
              </select>
            </div>
            <div>
              <label htmlFor="rm-skills" className="block font-semibold text-foreground">
                Existing Skills (optional)
              </label>
              <input
                id="rm-skills"
                type="text"
                value={existingSkillsInput}
                onChange={(e) => setExistingSkillsInput(e.target.value)}
                placeholder="HTML, Python, Git..."
                className={GLASS_INPUT}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block font-semibold text-foreground">
              Hours / day
              <input
                type="number"
                min={0.5}
                max={8}
                step={0.5}
                value={hoursPerDay}
                onChange={(e) => {
                  const n = Number.parseFloat(e.target.value)
                  if (Number.isFinite(n)) {
                    setHoursPerDay(Math.min(8, Math.max(0.5, n)))
                  }
                }}
                className={GLASS_INPUT}
              />
            </label>
            <label className="block font-semibold text-foreground">
              Start hour
              <select
                value={preferredStartHour}
                onChange={(e) => setPreferredStartHour(Number(e.target.value))}
                className={GLASS_INPUT}
              >
                {[6, 7, 8, 9, 10, 14, 17, 18, 19, 20].map((h) => (
                  <option key={h} value={h}>
                    {h < 12 ? `${h}:00 AM` : h === 12 ? '12:00 PM' : `${h - 12}:00 PM`}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-semibold text-foreground">
              Duration (wks)
              <select
                value={targetWeeks}
                onChange={(e) => setTargetWeeks(Number(e.target.value))}
                className={GLASS_INPUT}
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
            <span className="block font-semibold text-foreground">Available Study Days</span>
            <div className="mt-1.5 grid grid-cols-7 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const selected = availableDays.includes(day)
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={cn(
                      'rounded-xl py-1.5 text-[10.5px] font-bold transition-all',
                      selected
                        ? 'liquid-glass-badge border-brand-orange/45 bg-brand-orange/20 text-orange-700 dark:border-brand-orange/45 dark:bg-brand-orange/25 dark:text-brand-orange'
                        : 'liquid-glass-chip text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {DAY_SHORT_LABELS[day]}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block font-semibold text-foreground">
              Course Pricing
              <select
                value={pricingPreference}
                onChange={(e) => setPricingPreference(e.target.value as 'free' | 'paid' | 'any')}
                className={GLASS_INPUT}
              >
                <option value="free">Free courses prioritized</option>
                <option value="any">Free &amp; Paid mix</option>
                <option value="paid">Include Paid courses</option>
              </select>
            </label>
            <label className="block font-semibold text-foreground">
              Language · Timezone
              <div className="mt-1 flex gap-1.5">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-24 rounded-xl border border-white/75 bg-white/70 px-2 py-2 text-xs text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md outline-none focus:border-brand-orange dark:border-white/12 dark:bg-white/[0.05] dark:shadow-none"
                >
                  <option value="English">EN</option>
                  <option value="French">FR</option>
                  <option value="Arabic">AR</option>
                </select>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-white/75 bg-white/70 px-2.5 py-2 text-xs text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md outline-none focus:border-brand-orange dark:border-white/12 dark:bg-white/[0.05] dark:shadow-none"
                />
              </div>
            </label>
          </div>

          {/* Google Calendar-style Email Reminder Toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/75 bg-white/55 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md dark:border-white/12 dark:bg-white/[0.04] dark:shadow-none">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange/15 text-brand-orange">
                <FacetedGlyph kind="bell" className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-foreground">
                  Email Calendar Reminder
                </span>
                <span className="block text-[10.5px] text-muted-foreground">
                  Sends a Google Calendar–style reminder email + .ics invite to your account email
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={emailReminders}
              onChange={(e) => setEmailReminders(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#FF6B00]"
            />
          </label>

          {error && (
            <p className="liquid-glass-badge rounded-xl border-rose-500/35 bg-rose-500/15 px-3 py-2 text-left text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-white/60 pt-3.5 dark:border-white/10">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="liquid-glass-chip rounded-full px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:text-brand-orange disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !careerObjective.trim()}
              className="btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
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
