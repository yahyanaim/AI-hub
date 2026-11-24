'use client'

import React from 'react'
import { X } from 'lucide-react'

export interface NexoraMetricItem {
  key: string
  title: string
  value: string | number
  valueClassName?: string
  badge?: {
    label: string
    className?: string
  }
  footer?: {
    icon?: React.ComponentType<{ className?: string }>
    text: string
  }
}

/**
 * Adapted directly from yahyanaim/Nexora-Saas MetricCardGrid:
 * muted label, optional soft pill badge, large tabular figure, icon footer.
 */
export function NexoraMetricGrid({
  cards,
  columnsClassName = 'grid-cols-2 lg:grid-cols-4',
}: {
  cards: NexoraMetricItem[]
  columnsClassName?: string
}) {
  return (
    <div className={`grid w-full gap-3 sm:gap-4 ${columnsClassName}`}>
      {cards.map((card) => {
        const FooterIcon = card.footer?.icon
        return (
          <div
            key={card.key}
            className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-white/10 dark:bg-[#13161E]"
          >
            <div className="p-4 pb-2 sm:p-5 sm:pb-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                  {card.title}
                </p>
                {card.badge && (
                  <span
                    className={`hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex ${
                      card.badge.className ||
                      'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {card.badge.label}
                  </span>
                )}
              </div>
              <p
                className={`pt-1 font-heading text-2xl font-semibold tracking-tight tabular-nums sm:text-[28px] sm:leading-9 ${
                  card.valueClassName || 'text-slate-900 dark:text-white'
                }`}
              >
                {card.value}
              </p>
            </div>
            {card.footer && (
              <div className="mt-auto flex items-center gap-1.5 px-4 pb-4 pt-1 text-xs text-slate-500 sm:px-5 sm:pb-4 dark:text-slate-400">
                {FooterIcon && <FooterIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />}
                <span className="truncate">{card.footer.text}</span>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Adapted directly from yahyanaim/Nexora-Saas Panel:
 * rounded-3xl container with title, hint, and top-right actions.
 */
export function NexoraPanel({
  title,
  hint,
  actions,
  children,
}: {
  title: string
  hint?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(16,24,40,0.04)] md:p-5 dark:border-white/10 dark:bg-[#13161E]">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          {hint && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

/**
 * Adapted directly from yahyanaim/Nexora-Saas Table:
 * border-separate border-spacing-y-1.5 with floating rounded-xl card rows.
 */
export function NexoraTable({
  headers,
  children,
}: {
  headers: Array<{ label: string; align?: 'left' | 'right' }>
  children: React.ReactNode
}) {
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full caption-bottom border-separate border-spacing-x-0 border-spacing-y-1.5 text-sm">
        <thead>
          <tr>
            {headers.map((h) => (
              <th
                key={h.label}
                className={`h-8 px-4 align-middle text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 ${
                  h.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function NexoraTableRow({
  children,
}: {
  children: React.ReactNode
}) {
  return <tr className="group/row transition-colors">{children}</tr>
}

export function NexoraTableCell({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <td
      className={`border-y border-slate-200/80 bg-slate-50/40 px-4 py-3 align-middle text-xs text-slate-800 transition-colors first:rounded-s-xl first:border-s last:rounded-e-xl last:border-e group-hover/row:bg-slate-100/70 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-200 dark:group-hover/row:bg-white/[0.05] ${className}`}
    >
      {children}
    </td>
  )
}

/**
 * Adapted directly from yahyanaim/Nexora-Saas DataTableEntityFormSheet:
 * clean right-hand slide-over sheet for Create/Edit/Inspect workflows.
 */
export function NexoraSheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: React.ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#13161E]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-5 dark:border-white/10">
          <div>
            <h3 className="font-heading text-base font-semibold text-slate-900 dark:text-white">
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  )
}

export function NexoraPager({
  page,
  total,
  pageSize,
  onPageChange,
}: {
  page: number
  total: number
  pageSize: number
  onPageChange: (next: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize + 1
  const end = Math.min(total, safePage * pageSize)
  const pages: number[] = []
  const minP = Math.max(1, safePage - 2)
  const maxP = Math.min(totalPages, minP + 4)
  for (let p = Math.max(1, maxP - 4); p <= maxP; p++) pages.push(p)

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
      <span>
        Showing <strong className="text-slate-800 dark:text-slate-200">{start}</strong>–
        <strong className="text-slate-800 dark:text-slate-200">{end}</strong> of{' '}
        <strong className="text-slate-800 dark:text-slate-200">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex h-8 items-center rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-full px-2.5 font-semibold transition-colors ${
              p === safePage
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex h-8 items-center rounded-full border border-slate-200 px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
        >
          Next
        </button>
      </div>
    </div>
  )
}
