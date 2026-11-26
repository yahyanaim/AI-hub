'use client'

import { useState, useRef, useEffect } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

export interface FilterOption {
  value: string
  label: string
}

interface DropdownProps {
  label: string
  value: string
  options: FilterOption[]
  onChange: (value: string) => void
  align?: 'left' | 'right'
}

export function Dropdown({
  label,
  value,
  options,
  onChange,
  align = 'left',
}: DropdownProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'liquid-glass-chip flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm transition-all',
          open && '!border-brand-orange/50 ring-2 ring-brand-orange/20',
          value !== 'all' ? 'text-foreground' : 'text-muted-foreground'
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {label ? <span className="text-muted-foreground">{label}:</span> : null}
        <span className="font-medium">{selected?.label ?? value}</span>
        <FacetedGlyph kind="chevron-down"
          className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={cn(
            'liquid-glass-popover absolute z-30 mt-2 min-w-[200px] overflow-hidden rounded-2xl p-1.5 animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {options.map((opt) => (
            <button
              key={opt.value}
              role="option"
              aria-selected={opt.value === value}
              onClick={() => {
                onChange(opt.value)
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors hover:bg-muted',
                opt.value === value
                  ? 'text-accent'
                  : 'text-muted-foreground'
              )}
            >
              {opt.label}
              {opt.value === value && <FacetedGlyph kind="check" className="h-4 w-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface ChipFilterProps {
  label: string
  options: FilterOption[]
  value: string
  onChange: (value: string) => void
  /** Max chips shown before collapsing the rest behind a "+N" chip (DataCamp style). */
  maxVisible?: number
}

// DataCamp-style soft rounded-square category filter chips in AIHubTools brand palette
export function ChipFilter({
  label,
  options,
  value,
  onChange,
  maxVisible = 16,
}: ChipFilterProps) {
  const [expanded, setExpanded] = useState(false)

  const selectedIndex = options.findIndex((o) => o.value === value)
  const shouldCollapse = !expanded && options.length > maxVisible
  const selectedHiddenOption =
    selectedIndex >= maxVisible ? options[selectedIndex] : undefined

  const visibleOptions: FilterOption[] = shouldCollapse
    ? selectedHiddenOption
      ? [...options.slice(0, maxVisible - 1), selectedHiddenOption]
      : options.slice(0, maxVisible)
    : options

  const hiddenCount = options.length - visibleOptions.length

  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap items-center gap-2"
    >
      {visibleOptions.map((opt) => {
        const isActive = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.value)}
            className={cn(
              'min-h-[36px] shrink-0 rounded-xl px-3.5 py-2 text-[13px] font-medium leading-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              isActive
                ? 'bg-brand-navy text-white shadow-md ring-1 ring-white/20 dark:bg-brand-orange dark:text-brand-navy dark:font-semibold'
                : 'liquid-glass-chip text-foreground/85 hover:text-foreground dark:text-slate-200'
            )}
          >
            {opt.label}
          </button>
        )
      })}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="min-h-[36px] shrink-0 rounded-xl bg-muted/85 px-3.5 py-2 text-[13px] font-semibold leading-none text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-white/[0.07] dark:text-slate-100 dark:hover:bg-white/[0.13]"
        >
          +{hiddenCount}
        </button>
      )}
      {expanded && options.length > maxVisible && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-expanded={true}
          className="min-h-[36px] shrink-0 rounded-xl bg-muted/60 px-3.5 py-2 text-[13px] font-medium leading-none text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-white/[0.05] dark:hover:bg-white/[0.11]"
        >
          Show less
        </button>
      )}
    </div>
  )
}

export function ClearButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <FacetedGlyph kind="close" className="h-4 w-4" />
      Clear
    </button>
  )
}
