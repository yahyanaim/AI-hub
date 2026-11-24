'use client'

import { useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { FormField, FormFieldType } from '@/types/mentoring'

const FIELD_TYPES: Array<{ value: FormFieldType; label: string }> = [
  { value: 'short_text', label: 'Short Text' },
  { value: 'long_text', label: 'Long Text' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'number', label: 'Number' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'multi_select', label: 'Multi-select' },
  { value: 'radio', label: 'Radio Buttons' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'date', label: 'Date' },
  { value: 'url', label: 'URL' },
  { value: 'file_upload', label: 'File Upload' },
  { value: 'section_header', label: 'Section Header' },
]

export function DynamicFormBuilder({
  fields,
  onChange,
}: {
  fields: FormField[]
  onChange: (next: FormField[]) => void
}) {
  const [newLabel, setNewLabel] = useState('')
  const [newType, setNewType] = useState<FormFieldType>('short_text')

  const addField = () => {
    const label = newLabel.trim()
    if (!label) return
    const key = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40)
    const next: FormField = {
      id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      key: key || `field_${fields.length + 1}`,
      type: newType,
      label,
      required: newType !== 'section_header',
      order: fields.length + 1,
      ...(newType === 'dropdown' || newType === 'radio' || newType === 'multi_select'
        ? {
            options: [
              { label: 'Option 1', value: 'option_1' },
              { label: 'Option 2', value: 'option_2' },
            ],
          }
        : {}),
    }
    onChange([...fields, next])
    setNewLabel('')
  }

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= fields.length) return
    const copy = [...fields]
    const tmp = copy[idx]!
    copy[idx] = copy[target]!
    copy[target] = tmp
    onChange(copy.map((f, i) => ({ ...f, order: i + 1 })))
  }

  const updateField = (idx: number, patch: Partial<FormField>) => {
    const copy = [...fields]
    copy[idx] = { ...copy[idx]!, ...patch }
    onChange(copy)
  }

  const removeField = (idx: number) => {
    onChange(fields.filter((_, i) => i !== idx).map((f, i) => ({ ...f, order: i + 1 })))
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="New field label (e.g., GitHub Profile, University Name)"
          className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
        />
        <select
          value={newType}
          onChange={(e) => setNewType(e.target.value as FormFieldType)}
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900"
        >
          {FIELD_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={addField}
          className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600"
        >
          <FacetedGlyph kind="plus" onAccent className="h-3.5 w-3.5" /> Add Field
        </button>
      </div>

      <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {fields.map((field, idx) => (
          <div
            key={field.id}
            className="rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs dark:border-white/10 dark:bg-slate-900/60"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {field.type}
                </span>
                <input
                  type="text"
                  value={field.label}
                  onChange={(e) => updateField(idx, { label: e.target.value })}
                  className="rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 font-semibold text-slate-900 hover:border-slate-200 focus:border-orange-400 focus:outline-none dark:text-white"
                />
                <span className="font-mono text-[10px] text-slate-400">{field.key}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {field.type !== 'section_header' && (
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(field.required)}
                      onChange={(e) => updateField(idx, { required: e.target.checked })}
                    />
                    Required
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => move(idx, -1)}
                  disabled={idx === 0}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10"
                  title="Move up"
                >
                  <FacetedGlyph kind="arrow-up" className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(idx, 1)}
                  disabled={idx === fields.length - 1}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-white/10"
                  title="Move down"
                >
                  <FacetedGlyph kind="arrow-down" className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeField(idx)}
                  className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  title="Remove field"
                >
                  <FacetedGlyph kind="trash" className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {(field.type === 'dropdown' ||
              field.type === 'radio' ||
              field.type === 'multi_select') && (
              <div className="mt-2">
                <input
                  type="text"
                  value={(field.options || []).map((o) => o.label).join(', ')}
                  onChange={(e) => {
                    const opts = e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((label) => ({
                        label,
                        value: label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                      }))
                    updateField(idx, { options: opts })
                  }}
                  placeholder="Comma-separated options"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] dark:border-white/10 dark:bg-slate-950"
                />
              </div>
            )}

            {field.type !== 'section_header' && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span>Conditional show if field key:</span>
                <input
                  type="text"
                  value={field.condition?.fieldKey ?? ''}
                  onChange={(e) => {
                    const fk = e.target.value.trim()
                    updateField(idx, {
                      condition: fk
                        ? {
                            fieldKey: fk,
                            operator: field.condition?.operator || 'equals',
                            value: field.condition?.value || '',
                          }
                        : undefined,
                    })
                  }}
                  placeholder="optional field_key"
                  className="w-32 rounded-lg border border-slate-200 bg-transparent px-2 py-0.5 text-[11px] dark:border-white/10"
                />
                {field.condition?.fieldKey && (
                  <>
                    <select
                      value={field.condition.operator}
                      onChange={(e) =>
                        updateField(idx, {
                          condition: {
                            ...field.condition!,
                            operator: e.target.value as NonNullable<FormField['condition']>['operator'],
                          },
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-transparent px-1.5 py-0.5 text-[11px] dark:border-white/10"
                    >
                      <option value="equals">equals</option>
                      <option value="not_equals">not equals</option>
                      <option value="contains">contains</option>
                      <option value="is_checked">is checked</option>
                    </select>
                    <input
                      type="text"
                      value={field.condition.value ?? ''}
                      onChange={(e) =>
                        updateField(idx, {
                          condition: { ...field.condition!, value: e.target.value },
                        })
                      }
                      placeholder="value"
                      className="w-28 rounded-lg border border-slate-200 bg-transparent px-2 py-0.5 text-[11px] dark:border-white/10"
                    />
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
