'use client'

import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'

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
    icon?: FacetedGlyphKind
    text: string
  }
}

export function NexoraMetricGrid({
  cards,
  columnsClassName = 'grid-cols-2 lg:grid-cols-4',
}: {
  cards: NexoraMetricItem[]
  columnsClassName?: string
}) {
  return (
    <div className={`grid w-full gap-3 sm:gap-4 ${columnsClassName}`}>
      {cards.map((card) => (
        <div
          key={card.key}
          className="liquid-glass-card flex flex-col justify-between rounded-2xl"
        >
          <div className="p-4 pb-2 sm:p-5 sm:pb-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                {card.title}
              </p>
              {card.badge && (
                <span
                  className={`liquid-glass-badge hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex ${
                    card.badge.className ||
                    'bg-slate-100/80 text-slate-600 dark:bg-white/10 dark:text-slate-300'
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
              {card.footer.icon && (
                <FacetedGlyph kind={card.footer.icon} className="h-3.5 w-3.5 shrink-0 opacity-80" />
              )}
              <span className="truncate">{card.footer.text}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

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
    <section className="liquid-glass-sidebar rounded-3xl p-4 md:p-5">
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

export function NexoraTableRow({ children }: { children: React.ReactNode }) {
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
      className={`border-y border-white/60 bg-white/65 px-4 py-3 align-middle text-xs text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md transition-colors first:rounded-s-xl first:border-s last:rounded-e-xl last:border-e group-hover/row:bg-white/90 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:group-hover/row:bg-white/[0.08] ${className}`}
    >
      {children}
    </td>
  )
}

/**
 * Portaled Floating Right-Side Detail Drawer matching the EXACT Users Data Table
 * drawer in AdminDashboardClient.tsx (rendered into document.body so parent
 * backdrop-filter/transforms never clip or distort fixed viewport positioning).
 */
export function NexoraSheet({
  open,
  onClose,
  title,
  description,
  icon = 'sparkles',
  maxWidthClass = 'max-w-[460px]',
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  icon?: FacetedGlyphKind
  maxWidthClass?: string
  children: React.ReactNode
}) {
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) {
      setVisible(false)
      return
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const raf = requestAnimationFrame(() => setVisible(true))
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!mounted || !open) return null

  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 overflow-hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-slate-950/25 backdrop-blur-[3px] transition-opacity duration-200 ease-out ${
          visible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        className={`liquid-glass-sidebar fixed bottom-4 right-4 top-4 z-10 flex w-[calc(100%-2rem)] ${maxWidthClass} flex-col overflow-hidden rounded-3xl border border-white/65 shadow-[0_24px_64px_rgba(15,23,42,0.18)] transition-[transform,opacity] duration-200 ease-out dark:border-white/15 dark:shadow-[0_24px_64px_rgba(0,0,0,0.55)] ${
          visible ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
        }`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/60 bg-gradient-to-b from-white/55 to-transparent px-6 py-5 dark:border-white/10 dark:from-white/[0.05]">
          <div className="flex min-w-0 items-center gap-3">
            <span className="liquid-glass-badge inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-orange/15 text-brand-orange">
              <FacetedGlyph kind={icon} className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-heading text-base font-semibold text-slate-900 dark:text-white">
                {title}
              </h3>
              {description && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{description}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="liquid-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          >
            <FacetedGlyph kind="close" className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="space-y-4">{children}</div>
        </div>
      </aside>
    </div>,
    document.body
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
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-3.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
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
          className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium disabled:opacity-40"
        >
          <FacetedGlyph kind="chevron-left" className="h-3 w-3" /> Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-full px-2.5 text-xs font-semibold transition-all ${
              p === safePage
                ? 'bg-brand-orange text-white shadow-sm shadow-brand-orange/30'
                : 'liquid-glass-btn'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium disabled:opacity-40"
        >
          Next <FacetedGlyph kind="chevron-right" className="h-3 w-3" />
        </button>
      </div>
    </div>
  )
}
