'use client'

import { useState } from 'react'
import { CheckCircle2, Loader2, Upload } from 'lucide-react'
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

  const fields = (formVersion?.fields ?? []).slice().sort((a, b) => a.order - b.order)

  if (!isOpen) {
    return (
      <div className="liquid-glass-card rounded-3xl p-6 text-center text-sm text-slate-600 dark:text-slate-300">
        Applications for <strong>{programTitle}</strong> are not currently open.
      </div>
    )
  }

  if (submittedRef) {
    return (
      <div className="liquid-glass-card rounded-3xl border border-emerald-500/30 p-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
          Application Submitted Successfully
        </h3>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Your reference code is{' '}
          <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-900 dark:bg-white/10 dark:text-white">
            {submittedRef}
          </span>
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Our review team will evaluate your application and notify you by email. If you are signed
          in, you can also track your application in your Mentoring Dashboard.
        </p>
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

  return (
    <form onSubmit={handleSubmit} className="liquid-glass-card space-y-5 rounded-3xl p-6 sm:p-8">
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
          Apply for {programTitle}
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Select your preferred learning track and complete all required fields below.
        </p>
      </div>

      {tracks.length > 0 && (
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Learning Track *
          </label>
          <select
            required
            value={selectedTrackId}
            onChange={(e) => setSelectedTrackId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-slate-900"
          >
            {tracks.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {tr.name} ({tr.skillLevel})
              </option>
            ))}
          </select>
        </div>
      )}

      {fields.map((field) => {
        if (!isFieldVisibleClient(field, answers)) return null

        if (field.type === 'section_header') {
          return (
            <div key={field.id} className="border-t border-slate-200/70 pt-4 dark:border-white/10">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{field.label}</h4>
              {field.helperText && (
                <p className="mt-0.5 text-xs text-slate-500">{field.helperText}</p>
              )}
            </div>
          )
        }

        const errMsg = fieldErrors[field.key]

        return (
          <div key={field.id} className="space-y-1.5">
            {field.type !== 'checkbox' && (
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {field.label} {field.required && <span className="text-rose-500">*</span>}
              </label>
            )}

            {field.type === 'long_text' && (
              <textarea
                required={field.required}
                rows={4}
                placeholder={field.placeholder}
                value={String(answers[field.key] ?? '')}
                onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-slate-900"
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
                placeholder={field.placeholder}
                min={field.minValue}
                max={field.maxValue}
                value={String(answers[field.key] ?? '')}
                onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-slate-900"
              />
            )}

            {field.type === 'dropdown' && (
              <select
                required={field.required}
                value={String(answers[field.key] ?? '')}
                onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-slate-900"
              >
                <option value="">Select an option...</option>
                {(field.options || []).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            {field.type === 'radio' && (
              <div className="space-y-1.5">
                {(field.options || []).map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <input
                      type="radio"
                      name={field.key}
                      required={field.required}
                      checked={answers[field.key] === opt.value}
                      onChange={() => setAnswers({ ...answers, [field.key]: opt.value })}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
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
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${
                        active
                          ? 'border-orange-500 bg-orange-500/15 text-orange-700 dark:text-orange-300'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            )}

            {field.type === 'checkbox' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white/60 p-3 text-xs leading-relaxed dark:border-white/10 dark:bg-white/[0.03]">
                <input
                  type="checkbox"
                  required={field.required}
                  checked={Boolean(answers[field.key])}
                  onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  {field.label} {field.required && <span className="text-rose-500">*</span>}
                </span>
              </label>
            )}

            {field.type === 'file_upload' && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-2 text-xs font-medium hover:border-orange-400 dark:border-white/20 dark:bg-white/[0.03]">
                  <Upload className="h-3.5 w-3.5 text-orange-500" />
                  {uploadingKey === field.key ? 'Uploading...' : 'Choose File (PDF/DOCX, max 5 MB)'}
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
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Uploaded securely ({String(answers[field.key])})
                  </span>
                )}
              </div>
            )}

            {field.helperText && <p className="text-[11px] text-slate-500">{field.helperText}</p>}
            {errMsg && <p className="text-[11px] font-medium text-rose-500">{errMsg}</p>}
          </div>
        )
      })}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || Boolean(uploadingKey)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-orange-500 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-600 disabled:opacity-50"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        Submit Scholarship Application
      </button>
    </form>
  )
}
