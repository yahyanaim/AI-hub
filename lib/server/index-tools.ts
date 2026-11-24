import 'server-only'
import { SEED_TOOLS } from '@/lib/seed/tools'
import type { Tool } from '@/types'

const byCategorySlug = new Map<string, Tool>()
const bySlug = new Map<string, Tool>()
const byCategory = new Map<string, Tool[]>()

for (const tool of SEED_TOOLS) {
  byCategorySlug.set(`${tool.category}/${tool.slug}`, tool)
  if (!bySlug.has(tool.slug)) bySlug.set(tool.slug, tool)
  const list = byCategory.get(tool.category)
  if (list) list.push(tool)
  else byCategory.set(tool.category, [tool])
}

for (const list of byCategory.values()) {
  list.sort((a, b) => b.upvotes - a.upvotes)
}

const topByUpvotes = [...SEED_TOOLS].sort((a, b) => b.upvotes - a.upvotes)

export function findToolByCategorySlug(category: string, slug: string): Tool | undefined {
  return byCategorySlug.get(`${category}/${slug}`)
}

export function findToolBySlug(slug: string): Tool | undefined {
  return bySlug.get(slug)
}

export function getRelatedTools(category: string, excludeSlug: string, limit = 4): Tool[] {
  const list = byCategory.get(category)
  if (!list) return []
  const result: Tool[] = []
  for (const t of list) {
    if (t.slug === excludeSlug) continue
    result.push(t)
    if (result.length >= limit) break
  }
  return result
}

export function getTopTools(limit: number): Tool[] {
  return topByUpvotes.slice(0, limit)
}

export const TOOL_CATEGORY_COUNTS: Record<string, number> = Object.fromEntries(
  Array.from(byCategory.entries()).map(([cat, list]) => [cat, list.length])
)

export const TOOLS_COUNT = SEED_TOOLS.length
