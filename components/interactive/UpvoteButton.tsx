'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn, formatNumber } from '@/lib/utils'
import { useApp } from '@/lib/store'
import type { InteractionItemType } from '@/types'

interface UpvoteButtonProps {
  itemType: InteractionItemType
  itemId: string
  count: number
  variant?: 'card' | 'detail'
  className?: string
}

export function UpvoteButton({
  itemType,
  itemId,
  count,
  variant = 'card',
  className,
}: UpvoteButtonProps) {
  const { currentUser, hasUpvoted, toggleUpvote, setAuthModalOpen, setPendingAction } =
    useApp()
  const active = hasUpvoted(itemId)

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!currentUser) {
      setPendingAction({ type: 'upvote', itemType, itemId })
      setAuthModalOpen(true)
      return
    }
    toggleUpvote(itemType, itemId)
  }

  const activeCls = 'liquid-glass-action-active text-[#FF6B00]'
  const idleCls =
    'liquid-glass-action text-muted-foreground hover:text-brand-orange'

  if (variant === 'detail') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-transform duration-150 active:scale-95',
          active ? activeCls : idleCls,
          className
        )}
        aria-pressed={active}
        aria-label={active ? 'Remove upvote' : 'Upvote'}
      >
        <span className={cn('block transition-transform duration-200', active && 'scale-110')}>
          <FacetedGlyph kind="thumbs-up" className="h-4 w-4" variant={active ? 'filled' : 'outline'} />
        </span>
        {formatNumber(count)}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'flex flex-col items-center gap-0 rounded-xl px-2.5 py-1.5 transition-transform duration-150 active:scale-90',
        active ? activeCls : idleCls,
        className
      )}
      aria-pressed={active}
      aria-label={active ? 'Remove upvote' : 'Upvote'}
    >
      <span className={cn('block transition-transform duration-200', active && 'scale-110')}>
        <FacetedGlyph kind="arrow-up" className="h-4 w-4" variant={active ? 'filled' : 'outline'} />
      </span>
      <span className="text-xs font-semibold">{formatNumber(count)}</span>
    </button>
  )
}
