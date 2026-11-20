import 'server-only'
import { SEED_USERS } from '@/lib/seed/users'
import type { User } from '@/types'

const byId = new Map<string, User>()
for (const u of SEED_USERS) {
  byId.set(u.id, u)
}

export function findSeedUserById(id: string): User | undefined {
  return byId.get(id)
}
