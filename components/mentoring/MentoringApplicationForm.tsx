'use client'

import { useMemo, useState } from 'react'
import { CheckCircle2, FileCheck2, Loader2, ShieldCheck, Upload } from 'lucide-react'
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

  if (!isOpen) {
    return (
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-[#13161E]">
        <div className="h-2 w-full bg-gradient-to-r from-[#03787C] via-[#0F6CBD] to-brand-orange" />
        <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-300">
          Applications for <strong>{programTitle}</strong> are not currently open.
        </div>
      </div>
    )
  }

  if (submittedRef) {
    return (
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-emerald-500/30 bg-white shadow-md dark:bg-[#13161E]">
        <div className="h-2.5 w-full bg-gradient-to-r from-[#03787C] to-emerald-500" />
        <div className="p-8 text-center sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h3 className="mt-4 font-heading text-xl font-bold text-slate-900 dark:text-white">
            Thanks! Your response was submitted.
          </h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Reference code:{' '}
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono font-bold text-slate-900 dark:bg-white/10 dark:text-white">
              {submittedRef}
            </span>
          </p>
          <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Our review committee will evaluate your application based on the program criteria and
            notify you by email. Signed-in members can also track status updates in My Mentoring
            Programs.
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
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-4">
      {/* Microsoft Forms Header Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#13161E]">
        <div className="bg-gradient-to-r from-[#03787C] via-[#0F6CBD] to-[#115EA3] px-6 py-7 text-white sm:px-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-sm">
            <ShieldCheck className="h-3.5 w-3.5" /> Official Scholarship Application Form
          </div>
          <h2 className="mt-3 font-heading text-2xl font-bold tracking-tight sm:text-[26px]">
            {programTitle}
          </h2>
          <p className="mt-1.5 text-xs text-white/85 sm:text-sm">
            {formVersion?.description ||
              'Complete the numbered questions below to apply. All required fields are marked with an asterisk (*).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-3 text-xs dark:border-white/10 dark:bg-white/[0.02] sm:px-8">
          <span className="text-slate-600 dark:text-slate-300">
            <span className="font-bold text-rose-500">*</span> Required
          </span>
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {completedRequired} of {totalRequired} required completed ({progressPct}%)
            </span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#0F6CBD] transition-all duration-300"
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
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow focus-within:border-[#0F6CBD] focus-within:shadow-[0_0_0_2px_rgba(15,108,189,0.14)] sm:p-6 dark:border-white/10 dark:bg-[#13161E]">
            <label className="block text-sm font-semibold text-slate-900 dark:text-white">
              <span className="mr-1.5 font-mono text-[#0F6CBD] dark:text-sky-400">
                {questionNumber}.
              </span>
              Select your preferred Learning Track <span className="text-rose-500">*</span>
            </label>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Choose the certification pathway that best matches your current goals.
            </p>
            <div className="mt-3.5 space-y-2">
              {tracks.map((tr) => {
                const selected = selectedTrackId === tr.id
                return (
                  <label
                    key={tr.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-xs transition-colors ${
                      selected
                        ? 'border-[#0F6CBD] bg-[#0F6CBD]/[0.06] dark:border-sky-400 dark:bg-sky-400/10'
                        : 'border-slate-200/80 bg-slate-50/40 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.02] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="learning_track"
                      required
                      checked={selected}
                      onChange={() => setSelectedTrackId(tr.id)}
                      className="mt-0.5 accent-[#0F6CBD]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {tr.name}
                        </span>
                        <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium capitalize text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          {tr.skillLevel}
                        </span>
                        <span className="text-[11px] text-slate-400">{tr.durationLabel}</span>
                      </div>
                      {tr.description && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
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

      {/* Dynamic Numbered Microsoft-Forms Question Cards */}
      {visibleFields.map((field) => {
        if (field.type === 'section_header') {
          return (
            <div
              key={field.id}
              className="rounded-2xl border-l-4 border-l-[#0F6CBD] border-y border-r border-slate-200/80 bg-white/95 px-6 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-y-white/10 dark:border-r-white/10 dark:bg-[#13161E]"
            >
              <h3 className="font-heading text-base font-bold text-slate-900 dark:text-white">
                {field.label}
              </h3>
              {field.helperText && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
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
            className={`rounded-2xl border bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow focus-within:border-[#0F6CBD] focus-within:shadow-[0_0_0_2px_rgba(15,108,189,0.14)] sm:p-6 dark:bg-[#13161E] ${
              errMsg
                ? 'border-rose-400 dark:border-rose-500/60'
                : 'border-slate-200/80 dark:border-white/10'
            }`}
          >
            {field.type !== 'checkbox' && (
              <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                <span className="mr-1.5 font-mono text-[#0F6CBD] dark:text-sky-400">
                  {questionNumber}.
                </span>
                {field.label} {field.required && <span className="text-rose-500">*</span>}
              </label>
            )}

            {field.helperText && field.type !== 'checkbox' && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{field.helperText}</p>
            )}

            <div className={field.type === 'checkbox' ? '' : 'mt-3'}>
              {field.type === 'long_text' && (
                <textarea
                  required={field.required}
                  rows={4}
                  placeholder={field.placeholder || 'Enter your answer'}
                  value={String(answers[field.key] ?? '')}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F6CBD] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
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
                  className="w-full border-0 border-b-2 border-slate-200 bg-slate-50/40 px-3 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0F6CBD] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/[0.03] dark:text-white"
                />
              )}

              {field.type === 'dropdown' && (
                <select
                  required={field.required}
                  value={String(answers[field.key] ?? '')}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 text-sm text-slate-900 focus:border-[#0F6CBD] focus:bg-white focus:outline-none dark:border-white/10 dark:bg-slate-900 dark:text-white"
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
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                          checked
                            ? 'border-[#0F6CBD] bg-[#0F6CBD]/[0.06] dark:border-sky-400 dark:bg-sky-400/10'
                            : 'border-slate-200/80 bg-slate-50/40 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.02]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={field.key}
                          required={field.required}
                          checked={checked}
                          onChange={() => setAnswers({ ...answers, [field.key]: opt.value })}
                          className="accent-[#0F6CBD]"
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
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#0F6CBD] bg-[#0F6CBD]/12 text-[#0F6CBD] dark:border-sky-400 dark:text-sky-300'
                            : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              )}

              {field.type === 'checkbox' && (
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    required={field.required}
                    checked={Boolean(answers[field.key])}
                    onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.checked })}
                    className="mt-1 h-4 w-4 accent-[#0F6CBD]"
                  />
                  <span>
                    <span className="mr-1.5 font-mono text-xs font-semibold text-[#0F6CBD] dark:text-sky-400">
                      {questionNumber}.
                    </span>
                    {field.label} {field.required && <span className="text-rose-500">*</span>}
                  </span>
                </label>
              )}

              {field.type === 'file_upload' && (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="liquid-glass-btn inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold">
                    <Upload className="h-3.5 w-3.5 text-[#0F6CBD] dark:text-sky-400" />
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
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <FileCheck2 className="h-3.5 w-3.5" /> Uploaded ({String(answers[field.key])})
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

      {/* Microsoft Forms Submit Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-[#13161E]">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Protected under Morocco Law 09-08 &amp; GDPR · AIHubTools / 2NCODE SARL
        </p>
        <button
          type="submit"
          disabled={submitting || Boolean(uploadingKey)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#0F6CBD] px-7 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#115EA3] disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          Submit
        </button>
      </div>
    </form>
  )
}
