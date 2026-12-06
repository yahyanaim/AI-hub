'use client'

import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { FormField, FormVersion, LearningTrack } from '@/types/mentoring'

function isFieldVisibleClient(field: FormField, answers: Record<string, unknown>): boolean {
  const cond = field.condition
  if (!cond || !cond.fieldKey) return true
  const val = answers[cond.fieldKey]
  switch (cond.operator) {
    case 'is_checked':
      return val === true
    case 'equals':
      return String(val ?? '').toLowerCase() === String(cond.value ?? '').toLowerCase()
    case 'not_equals':
      return String(val ?? '').toLowerCase() !== String(cond.value ?? '').toLowerCase()
    case 'contains':
      if (Array.isArray(val)) return val.map(String).includes(String(cond.value ?? ''))
      return String(val ?? '').toLowerCase().includes(String(cond.value ?? '').toLowerCase())
    default:
      return true
  }
}

function isFieldAnswered(field: FormField, value: unknown): boolean {
  if (field.type === 'checkbox') return value === true
  if (field.type === 'multi_select') return Array.isArray(value) && value.length > 0
  return String(value ?? '').trim().length > 0
}

export function MentoringApplicationForm({
  programId,
  programTitle,
  tracks,
  formVersion,
  isOpen,
}: {
  programId: string
  programTitle: string
  tracks: Array<Omit<LearningTrack, 'deletedAt' | 'allocatedVouchers'>>
  formVersion?: FormVersion
  isOpen: boolean
}) {
  const [selectedTrackId, setSelectedTrackId] = useState(tracks[0]?.id ?? '')
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [documentIds, setDocumentIds] = useState<string[]>([])
  const [uploadingKey, setUploadingKey] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submittedRef, setSubmittedRef] = useState<string | null>(null)

  const fields = useMemo(
    () => (formVersion?.fields ?? []).slice().sort((a, b) => a.order - b.order),
    [formVersion]
  )

  const visibleFields = useMemo(
    () => fields.filter((f) => isFieldVisibleClient(f, answers)),
    [fields, answers]
  )

  const requiredFields = useMemo(
    () => visibleFields.filter((f) => f.type !== 'section_header' && f.required),
    [visibleFields]
  )

  const completedRequired = useMemo(() => {
    let count = tracks.length > 0 && selectedTrackId ? 1 : 0
    for (const f of requiredFields) {
      if (isFieldAnswered(f, answers[f.key])) count++
    }
    return count
  }, [requiredFields, answers, tracks.length, selectedTrackId])

  const totalRequired = requiredFields.length + (tracks.length > 0 ? 1 : 0)
  const progressPct = totalRequired > 0 ? Math.round((completedRequired / totalRequired) * 100) : 100

  const isEarlyAccess =
    programTitle.toLowerCase().includes('englishcamp') ||
    programTitle.toLowerCase().includes('pre-inscription') ||
    programTitle.toLowerCase().includes('early access')

  if (!isOpen) {
    return (
      <div className="liquid-glass-card w-full overflow-hidden rounded-3xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-orange via-orange-400 to-amber-400" />
        <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          Applications for <strong>{programTitle}</strong> are not currently open.
        </div>
      </div>
    )
  }

  if (submittedRef) {
    return (
      <div className="liquid-glass-card w-full overflow-hidden rounded-3xl border border-emerald-500/30">
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-orange via-amber-400 to-emerald-500" />
        <div className="p-8 text-center sm:p-10">
          <div className="liquid-glass-badge mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <FacetedGlyph kind="check-circle" className="h-7 w-7" />
          </div>
          <h3 className="mt-4 font-heading text-xl font-bold text-slate-900 dark:text-white">
            {isEarlyAccess ? 'Pre-Inscription Confirmed!' : 'Thanks! Your response was submitted.'}
          </h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Reference code:{' '}
            <span className="liquid-glass-badge rounded-full px-3 py-1 font-mono font-bold text-brand-orange">
              {submittedRef}
            </span>
          </p>
          <p className="mx-auto mt-3 max-w-xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {isEarlyAccess
              ? 'You are now in the EnglishCamp Early Adopters queue. We release 20 invitations per day per batch. When your batch opens, we will email you the EnglishCamp inscription link so you can complete your registration and receive your access code directly from EnglishCamp.'
              : 'Our review committee will evaluate your application based on the program criteria and notify you by email. Signed-in members can also track status updates in My Mentoring Programs.'}
          </p>
        </div>
      </div>
    )
  }

  const handleFileUpload = async (fieldKey: string, file: File) => {
    setUploadingKey(fieldKey)
    setError(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('programId', programId)
      fd.append('email', String(answers.email || ''))
      const res = await fetch('/api/mentoring/documents', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Document upload failed.')
        return
      }
      setAnswers((prev) => ({ ...prev, [fieldKey]: data.documentId }))
      setDocumentIds((prev) => [...prev, data.documentId])
    } catch {
      setError('Document upload failed.')
    } finally {
      setUploadingKey(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})
    setSubmitting(true)
    try {
      const res = await fetch('/api/mentoring/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programId,
          trackId: selectedTrackId,
          answers,
          documentIds,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Submission failed.')
        if (data.fieldErrors) setFieldErrors(data.fieldErrors)
        return
      }
      setSubmittedRef(data.application?.referenceCode || 'SUBMITTED')
    } catch {
      setError('Network error while submitting application.')
    } finally {
      setSubmitting(false)
    }
  }

  let questionNumber = 0

  return (
    <form onSubmit={handleSubmit} className="w-full space-y-4">
      {/* Liquid Glass Header Card — crisp contrast & clear hierarchy */}
      <div className="liquid-glass-card overflow-hidden rounded-3xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-orange via-orange-400 to-amber-400" />
        <div className="bg-gradient-to-br from-orange-50/90 via-white/95 to-amber-50/70 px-6 py-6 sm:px-8 dark:from-brand-orange/20 dark:via-slate-900/80 dark:to-amber-500/10">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-100 px-3 py-1 text-xs font-bold text-orange-800 dark:border-brand-orange/40 dark:bg-brand-orange/20 dark:text-orange-200">
            <FacetedGlyph kind="shield-check" className="h-3.5 w-3.5" />{' '}
            {isEarlyAccess ? 'Official Early Access Pre-Inscription Form' : 'Official Scholarship Application Form'}
          </div>
          <h2 className="mt-3 font-heading text-2xl font-extrabold tracking-tight text-slate-950 sm:text-[26px] dark:text-white">
            {programTitle}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            {formVersion?.description ||
              'Complete the numbered questions below to apply. All required fields are marked with an asterisk (*).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-white/85 px-6 py-3 text-xs sm:px-8 dark:border-white/10 dark:bg-slate-900/60">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            <span className="font-bold text-brand-orange">*</span> Required
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {completedRequired} of {totalRequired} required ({progressPct}%)
            </span>
            <div className="h-2.5 w-28 overflow-hidden rounded-full bg-slate-200 p-[1px] dark:bg-white/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-orange to-amber-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Question 1: Learning Track Selection Card */}
      {tracks.length > 0 && (() => {
        questionNumber += 1
        return (
          <div className="liquid-glass-card rounded-3xl p-5 transition-all focus-within:ring-2 focus-within:ring-brand-orange/35 sm:p-6">
            <label className="block text-[15px] font-bold text-slate-950 dark:text-white">
              <span className="mr-1.5 font-mono text-brand-orange">{questionNumber}.</span>
              {isEarlyAccess ? 'Choose your English level & track' : 'Select your preferred Learning Track'}{' '}
              <span className="text-brand-orange">*</span>
            </label>
            <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-300">
              {isEarlyAccess
                ? 'Pick the option that best matches your current English level.'
                : 'Choose the certification pathway that best matches your current goals.'}
            </p>
            <div className="mt-3.5 space-y-2.5">
              {tracks.map((tr) => {
                const selected = selectedTrackId === tr.id
                return (
                  <label
                    key={tr.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm transition-all ${
                      selected
                        ? 'border-brand-orange bg-orange-50/90 shadow-sm dark:border-brand-orange/70 dark:bg-brand-orange/15'
                        : 'border-slate-200/90 bg-white/95 hover:border-slate-300 hover:bg-white dark:border-white/15 dark:bg-slate-900/60 dark:hover:bg-slate-900'
                    }`}
                  >
                    <input
                      type="radio"
                      name="learning_track"
                      required
                      checked={selected}
                      onChange={() => setSelectedTrackId(tr.id)}
                      className="mt-1 h-4 w-4 accent-brand-orange"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-950 dark:text-white">
                          {tr.name}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200">
                          {tr.skillLevel}
                        </span>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {tr.durationLabel}
                        </span>
                      </div>
                      {tr.description && (
                        <p className="mt-1 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                          {tr.description}
                        </p>
                      )}
                    </div>
                  </label>
                )
              })}
            </div>
          </div>
        )
      })()}

      {/* Dynamic Numbered Question Cards */}
      {visibleFields.map((field) => {
        if (field.type === 'section_header') {
          return (
            <div
              key={field.id}
              className="liquid-glass-card rounded-2xl border-l-4 border-l-brand-orange px-6 py-4"
            >
              <h3 className="font-heading text-base font-extrabold text-slate-950 dark:text-white">
                {field.label}
              </h3>
              {field.helperText && (
                <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-300">
                  {field.helperText}
                </p>
              )}
            </div>
          )
        }

        questionNumber += 1
        const errMsg = fieldErrors[field.key]

        return (
          <div
            key={field.id}
            className={`liquid-glass-card rounded-3xl p-5 transition-all focus-within:ring-2 focus-within:ring-brand-orange/35 sm:p-6 ${
              errMsg ? 'ring-2 ring-rose-500/50' : ''
            }`}
          >
            {field.type !== 'checkbox' && (
              <label className="block text-[15px] font-bold text-slate-950 dark:text-white">
                <span className="mr-1.5 font-mono text-brand-orange">{questionNumber}.</span>
                {field.label} {field.required && <span className="text-brand-orange">*</span>}
              </label>
            )}

            {field.helperText && field.type !== 'checkbox' && (
              <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-300">
                {field.helperText}
              </p>
            )}

            <div className={field.type === 'checkbox' ? '' : 'mt-3'}>
              {field.type === 'long_text' && (
                <textarea
                  required={field.required}
                  rows={4}
                  placeholder={field.placeholder || 'Enter your answer'}
                  value={String(answers[field.key] ?? '')}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-[15px] text-slate-950 placeholder:text-slate-500 shadow-xs transition-colors focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
                />
              )}

              {(field.type === 'short_text' ||
                field.type === 'email' ||
                field.type === 'phone' ||
                field.type === 'url' ||
                field.type === 'date' ||
                field.type === 'number') && (
                <input
                  type={
                    field.type === 'short_text'
                      ? 'text'
                      : field.type === 'phone'
                      ? 'tel'
                      : field.type
                  }
                  required={field.required}
                  placeholder={field.placeholder || 'Enter your answer'}
                  min={field.minValue}
                  max={field.maxValue}
                  value={String(answers[field.key] ?? '')}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-[15px] text-slate-950 placeholder:text-slate-500 shadow-xs transition-colors focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
                />
              )}

              {field.type === 'dropdown' && (
                <select
                  required={field.required}
                  value={String(answers[field.key] ?? '')}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-[15px] text-slate-950 shadow-xs focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="">Select your answer</option>
                  {(field.options || []).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              {field.type === 'radio' && (
                <div className="space-y-2">
                  {(field.options || []).map((opt) => {
                    const checked = answers[field.key] === opt.value
                    return (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 text-sm transition-all ${
                          checked
                            ? 'border-brand-orange/60 bg-brand-orange/10 dark:border-brand-orange/50 dark:bg-brand-orange/15'
                            : 'border-white/60 bg-white/50 hover:bg-white/80 dark:border-white/10 dark:bg-white/[0.03]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={field.key}
                          required={field.required}
                          checked={checked}
                          onChange={() => setAnswers({ ...answers, [field.key]: opt.value })}
                          className="accent-brand-orange"
                        />
                        <span className="text-slate-800 dark:text-slate-200">{opt.label}</span>
                      </label>
                    )
                  })}
                </div>
              )}

              {field.type === 'multi_select' && (
                <div className="flex flex-wrap gap-2">
                  {(field.options || []).map((opt) => {
                    const arr = Array.isArray(answers[field.key])
                      ? (answers[field.key] as string[])
                      : []
                    const active = arr.includes(opt.value)
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? arr.filter((v) => v !== opt.value)
                            : [...arr, opt.value]
                          setAnswers({ ...answers, [field.key]: next })
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                          active
                            ? 'bg-brand-orange text-white shadow-sm shadow-brand-orange/30'
                            : 'liquid-glass-btn'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              )}

              {field.type === 'checkbox' && (
                <label className="flex cursor-pointer items-start gap-3 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                  <input
                    type="checkbox"
                    required={field.required}
                    checked={Boolean(answers[field.key])}
                    onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.checked })}
                    className="mt-1 h-4 w-4 accent-brand-orange"
                  />
                  <span>
                    <span className="mr-1.5 font-mono text-xs font-bold text-brand-orange">
                      {questionNumber}.
                    </span>
                    {field.label} {field.required && <span className="text-brand-orange">*</span>}
                  </span>
                </label>
              )}

              {field.type === 'file_upload' && (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="liquid-glass-btn inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold">
                    <FacetedGlyph kind="file" className="h-3.5 w-3.5" />
                    {uploadingKey === field.key ? 'Uploading securely...' : 'Upload file (PDF/DOCX, max 5 MB)'}
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void handleFileUpload(field.key, f)
                      }}
                    />
                  </label>
                  {Boolean(answers[field.key]) && (
                    <span className="liquid-glass-badge inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <FacetedGlyph kind="check-circle" className="h-3.5 w-3.5" /> Uploaded ({String(answers[field.key])})
                    </span>
                  )}
                </div>
              )}
            </div>

            {errMsg && <p className="mt-2 text-xs font-medium text-rose-500">{errMsg}</p>}
          </div>
        )
      })}

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* High-Contrast Submit Footer */}
      <div className="liquid-glass-card flex flex-wrap items-center justify-between gap-4 rounded-3xl px-6 py-4">
        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Protected under Morocco Law 09-08 &amp; GDPR · AIHubTools
        </p>
        <button
          type="submit"
          disabled={submitting || Boolean(uploadingKey)}
          className="btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-full px-8 text-sm font-bold shadow-md disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FacetedGlyph kind="send" onAccent className="h-4 w-4" />
          )}
          {isEarlyAccess ? 'Complete Pre-Inscription' : 'Submit Application'}
        </button>
      </div>
    </form>
  )
}
