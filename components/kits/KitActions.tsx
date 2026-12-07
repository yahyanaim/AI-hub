'use client'

import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { useApp } from '@/lib/store'
import { kitItemId, kitUpvotes } from '@/lib/kits/interactions'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'

export function KitActions({
  kit,
  className,
  action = 'all',
}: {
  kit: Kit
  className?: string
  action?: 'all' | 'bookmark' | 'upvote'
}) {
  const { users } = useApp()
  const id = kitItemId(kit.slug)
  return (
    <div
      role="group"
      aria-label={`${kit.name} ${action === 'all' ? 'actions' : action}`}
      className={cn('relative z-10 flex shrink-0 items-center gap-1', className)}
    >
      {action !== 'bookmark' && (
        <UpvoteButton
          itemType="kit"
          itemId={id}
          count={kitUpvotes(kit.slug, users)}
          variant="detail"
          className="h-8 gap-1.5 px-2.5 py-1 text-xs"
        />
      )}
      {action !== 'upvote' && <BookmarkButton itemType="kit" itemId={id} className="h-8 w-8" />}
    </div>
  )
}
