import 'server-only'
import { SEED_DEV_TOOLS } from '@/lib/seed/dev-tools'
import type { DevTool } from '@/types'

const bySlug = new Map<string, DevTool>()
for (const tool of SEED_DEV_TOOLS) {
  if (!bySlug.has(tool.slug)) bySlug.set(tool.slug, tool)
}

const topByUpvotes = [...SEED_DEV_TOOLS].sort((a, b) => b.upvotes - a.upvotes)

export function findDevToolBySlug(slug: string): DevTool | undefined {
  return bySlug.get(slug)
}

export function getTopDevTools(limit: number): DevTool[] {
  return topByUpvotes.slice(0, limit)
}

export const DEV_TOOLS_COUNT = SEED_DEV_TOOLS.length
