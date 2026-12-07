import { KITS } from './catalog'
import type { User } from '@/types'

export const kitItemId = (slug: string) => 'kit:' + slug

export function kitsForActivity(itemIds: readonly string[]) {
  const selected = new Set(itemIds)
  return KITS.filter((kit) => selected.has(kitItemId(kit.slug))).map((kit) => ({
    ...kit,
    id: kitItemId(kit.slug),
  }))
}

export function kitUpvotes(slug: string, users: readonly Pick<User, 'upvotedItems'>[]) {
  const id = kitItemId(slug)
  return users.reduce((count, user) => count + Number(user.upvotedItems.includes(id)), 0)
}
