import type {
  EvaluationCriterion,
  FormField,
  FormFieldCondition,
  Program,
} from '@/types/mentoring'

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/webp',
])

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024 // 5 MB

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim()
  if (trimmed.length < 5 || trimmed.length > 254) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim())
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

export function sanitizeText(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\u0000/g, '').trim().slice(0, maxLen)
}

/**
 * Prevents CSV/Excel formula injection (OWASP recommendation).
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const cleaned = raw.replace(/\r?\n/g, ' ').trim()
  const needsQuoteEscape = /^[=+\-@\t\r]/.test(cleaned)
  const safe = needsQuoteEscape ? `'${cleaned}` : cleaned
  return `"${safe.replace(/"/g, '""')}"`
}

/**
 * Validates that evaluation criteria weights are positive and sum to exactly 100.
 */
export function validateEvaluationCriteria(criteria: EvaluationCriterion[]): {
  ok: boolean
  error?: string
} {
  if (!Array.isArray(criteria) || criteria.length === 0) {
    return { ok: false, error: 'At least one evaluation criterion is required.' }
  }
  let totalWeight = 0
  for (const c of criteria) {
    if (!c.name || !c.name.trim()) {
      return { ok: false, error: 'Every evaluation criterion must have a name.' }
    }
    if (typeof c.weight !== 'number' || !Number.isFinite(c.weight) || c.weight <= 0 || c.weight > 100) {
      return { ok: false, error: `Criterion "${c.name}" must have a weight between 1 and 100.` }
    }
    if (typeof c.maxScore !== 'number' || !Number.isFinite(c.maxScore) || c.maxScore <= 0 || c.maxScore > 100) {
      return { ok: false, error: `Criterion "${c.name}" must have a valid maxScore (1-100).` }
    }
    totalWeight += c.weight
  }
  if (Math.round(totalWeight * 100) / 100 !== 100) {
    return {
      ok: false,
      error: `Evaluation criteria weights must total exactly 100% (currently ${totalWeight}%).`,
    }
  }
  return { ok: true }
}

/**
 * Computes a normalized 0..100 weighted score for a candidate evaluation.
 */
export function computeWeightedScore(
  criteria: EvaluationCriterion[],
  scores: Record<string, number>
): { ok: boolean; weightedScore: number; error?: string } {
  const check = validateEvaluationCriteria(criteria)
  if (!check.ok) {
    return { ok: false, weightedScore: 0, error: check.error }
  }
  let total = 0
  for (const c of criteria) {
    const raw = scores[c.id]
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > c.maxScore) {
      return {
        ok: false,
        weightedScore: 0,
        error: `Score for "${c.name}" must be between 0 and ${c.maxScore}.`,
      }
    }
    total += (raw / c.maxScore) * c.weight
  }
  return { ok: true, weightedScore: Math.round(total * 100) / 100 }
}

/**
 * Evaluates whether a dynamic form field should be visible & required based on its condition.
 */
export function isFieldVisible(
  field: FormField,
  answers: Record<string, unknown>
): boolean {
  const cond: FormFieldCondition | undefined = field.condition
  if (!cond || !cond.fieldKey) return true
  const targetVal = answers[cond.fieldKey]
  switch (cond.operator) {
    case 'is_checked':
      return targetVal === true || targetVal === 'true'
    case 'equals':
      return String(targetVal ?? '').toLowerCase() === String(cond.value ?? '').toLowerCase()
    case 'not_equals':
      return String(targetVal ?? '').toLowerCase() !== String(cond.value ?? '').toLowerCase()
    case 'contains':
      if (Array.isArray(targetVal)) {
        return targetVal.map(String).includes(String(cond.value ?? ''))
      }
      return String(targetVal ?? '')
        .toLowerCase()
        .includes(String(cond.value ?? '').toLowerCase())
    default:
      return true
  }
}

/**
 * Validates dynamic application form answers server-side against a FormVersion's fields.
 */
export function validateDynamicAnswers(
  fields: FormField[],
  rawAnswers: Record<string, unknown>
): {
  ok: boolean
  sanitized: Record<string, string | string[] | boolean | number>
  errors: Record<string, string>
} {
  const sanitized: Record<string, string | string[] | boolean | number> = {}
  const errors: Record<string, string> = {}

  for (const field of fields) {
    if (field.type === 'section_header') continue
    if (!isFieldVisible(field, rawAnswers)) continue

    const raw = rawAnswers[field.key]

    if (field.type === 'checkbox') {
      const boolVal = raw === true || raw === 'true' || raw === 'on'
      if (field.required && !boolVal) {
        errors[field.key] = `${field.label} is required.`
      }
      sanitized[field.key] = boolVal
      continue
    }

    if (field.type === 'multi_select') {
      const arr = Array.isArray(raw)
        ? raw.map((v) => sanitizeText(v, 200)).filter(Boolean)
        : []
      if (field.required && arr.length === 0) {
        errors[field.key] = `Please select at least one option for ${field.label}.`
      }
      if (field.options && field.options.length > 0) {
        const validVals = new Set(field.options.map((o) => o.value))
        const invalid = arr.find((v) => !validVals.has(v))
        if (invalid) {
          errors[field.key] = `Invalid option "${invalid}" for ${field.label}.`
        }
      }
      sanitized[field.key] = arr
      continue
    }

    if (field.type === 'number') {
      if (raw === undefined || raw === null || raw === '') {
        if (field.required) errors[field.key] = `${field.label} is required.`
        continue
      }
      const num = Number(raw)
      if (!Number.isFinite(num)) {
        errors[field.key] = `${field.label} must be a valid number.`
        continue
      }
      if (field.minValue !== undefined && num < field.minValue) {
        errors[field.key] = `${field.label} must be at least ${field.minValue}.`
      }
      if (field.maxValue !== undefined && num > field.maxValue) {
        errors[field.key] = `${field.label} must be at most ${field.maxValue}.`
      }
      sanitized[field.key] = num
      continue
    }

    if (field.type === 'file_upload') {
      const val = sanitizeText(raw, 200)
      if (field.required && !val) {
        errors[field.key] = `${field.label} upload is required.`
      }
      if (val) sanitized[field.key] = val
      continue
    }

    const strVal = sanitizeText(raw, field.type === 'long_text' ? 5000 : 500)
    if (field.required && !strVal) {
      errors[field.key] = `${field.label} is required.`
      continue
    }
    if (!strVal) continue

    if (field.minLength !== undefined && strVal.length < field.minLength) {
      errors[field.key] = `${field.label} must be at least ${field.minLength} characters.`
    }
    if (field.maxLength !== undefined && strVal.length > field.maxLength) {
      errors[field.key] = `${field.label} must be at most ${field.maxLength} characters.`
    }
    if (field.type === 'email' && !isValidEmail(strVal)) {
      errors[field.key] = `Please enter a valid email address for ${field.label}.`
    }
    if (field.type === 'url' && !isSafeHttpUrl(strVal)) {
      errors[field.key] = `Please enter a valid http(s) URL for ${field.label}.`
    }
    if ((field.type === 'dropdown' || field.type === 'radio') && field.options && field.options.length > 0) {
      const validVals = new Set(field.options.map((o) => o.value))
      if (!validVals.has(strVal)) {
        errors[field.key] = `Invalid selection for ${field.label}.`
      }
    }
    if (field.regexPattern) {
      try {
        const re = new RegExp(field.regexPattern)
        if (!re.test(strVal)) {
          errors[field.key] = `${field.label} format is invalid.`
        }
      } catch {
        // Ignore invalid admin regex safely
      }
    }
    sanitized[field.key] = strVal
  }

  return {
    ok: Object.keys(errors).length === 0,
    sanitized,
    errors,
  }
}

/**
 * Validates whether a program is currently accepting public applications (server-side enforcement).
 */
export function isProgramOpenForApplications(
  program: Program,
  now = new Date()
): { open: boolean; reason?: string } {
  if (program.deletedAt) {
    return { open: false, reason: 'This program is no longer available.' }
  }
  if (!program.isPublic) {
    return { open: false, reason: 'This program is not publicly published.' }
  }
  if (program.status !== 'open') {
    return { open: false, reason: `Applications are not open (current status: ${program.status}).` }
  }
  if (program.applicationOpenDate) {
    const openAt = new Date(program.applicationOpenDate)
    if (!Number.isNaN(openAt.getTime()) && now < openAt) {
      return { open: false, reason: 'Applications have not opened yet.' }
    }
  }
  if (program.applicationDeadline) {
    const deadline = new Date(program.applicationDeadline)
    if (!Number.isNaN(deadline.getTime()) && now > deadline) {
      return { open: false, reason: 'The application deadline has passed.' }
    }
  }
  return { open: true }
}

/**
 * Magic-byte verification for uploaded files so spoofed MIME types are rejected.
 */
export function verifyFileMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF'
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    )
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    )
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    // ZIP header PK\x03\x04
    return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  }
  if (mimeType === 'application/msword') {
    // OLE2 header D0 CF 11 E0
    return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0
  }
  return false
}
