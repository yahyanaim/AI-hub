'use client'

import { BookmarkButton } from '@/components/interactive/BookmarkButton'
import { UpvoteButton } from '@/components/interactive/UpvoteButton'
import { useApp } from '@/lib/store'
import { kitItemId, kitUpvotes } from '@/lib/kits/interactions'
import type { Kit } from '@/lib/kits/types'
import { cn } from '@/lib/utils'

export function KitActions({ kit, className }: { kit: Kit; className?: string }) {
  const { users } = useApp()
  const id = kitItemId(kit.slug)
  return (
    <div
      role="group"
      aria-label={`${kit.name} actions`}
      className={cn('relative z-10 flex shrink-0 items-center gap-1', className)}
    >
      <UpvoteButton
        itemType="kit"
        itemId={id}
        count={kitUpvotes(kit.slug, users)}
        variant="detail"
        className="h-8 gap-1.5 px-2.5 py-1 text-xs"
      />
      <BookmarkButton itemType="kit" itemId={id} className="h-8 w-8" />
    </div>
  )
}
