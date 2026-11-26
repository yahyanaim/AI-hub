'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

interface ViewToggleProps {
  view: 'grid' | 'list'
  onChange: (view: 'grid' | 'list') => void
}

export function ViewToggle({ view, onChange }: ViewToggleProps) {
  return (
    <div className="liquid-glass-chip flex items-center gap-0.5 rounded-xl p-1">
      <button
        type="button"
        onClick={() => onChange('grid')}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
          view === 'grid'
            ? 'bg-brand-orange/15 text-brand-orange shadow-sm'
            : 'text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10'
        )}
        aria-label="Grid view"
        aria-pressed={view === 'grid'}
      >
        <FacetedGlyph kind="grid" className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => onChange('list')}
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
          view === 'list'
            ? 'bg-brand-orange/15 text-brand-orange shadow-sm'
            : 'text-muted-foreground hover:bg-white/50 hover:text-foreground dark:hover:bg-white/10'
        )}
        aria-label="List view"
        aria-pressed={view === 'list'}
      >
        <FacetedGlyph kind="list" className="h-4 w-4" />
      </button>
    </div>
  )
}
