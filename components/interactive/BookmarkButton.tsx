'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import { useApp } from '@/lib/store'
import type { InteractionItemType } from '@/types'

interface BookmarkButtonProps {
  itemType: InteractionItemType
  itemId: string
  variant?: 'icon' | 'detail'
  className?: string
}

export function BookmarkButton({
  itemType,
  itemId,
  variant = 'icon',
  className,
}: BookmarkButtonProps) {
  const { currentUser, hasBookmarked, toggleBookmark, setAuthModalOpen, setPendingAction } =
    useApp()
  const active = hasBookmarked(itemId)

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!currentUser) {
      setPendingAction({ type: 'bookmark', itemType, itemId })
      setAuthModalOpen(true)
      return
    }
    toggleBookmark(itemType, itemId)
  }

  if (variant === 'detail') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-transform duration-150 active:scale-95',
          active
            ? 'liquid-glass-action-active text-brand-orange'
            : 'liquid-glass-action text-muted-foreground hover:text-brand-orange',
          className
        )}
        aria-pressed={active}
        aria-label={active ? 'Remove bookmark' : 'Bookmark'}
      >
        <FacetedGlyph kind="bookmark" className="h-4 w-4" variant={active ? 'filled' : 'outline'} />
        {active ? 'Saved' : 'Save'}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-transform duration-150 hover:text-brand-orange active:scale-90',
        active ? 'liquid-glass-action-active text-brand-orange' : 'liquid-glass-action',
        className
      )}
      aria-pressed={active}
      aria-label={active ? 'Remove bookmark' : 'Bookmark'}
    >
      <span className={cn('block transition-transform duration-200', active && 'scale-110')}>
        <FacetedGlyph kind="bookmark" className="h-4 w-4" variant={active ? 'filled' : 'outline'} />
      </span>
    </button>
  )
}
