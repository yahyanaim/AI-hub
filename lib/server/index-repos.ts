import 'server-only'
import { SEED_REPOS } from '@/lib/seed/repos'
import type { Repo } from '@/types'

const bySlug = new Map<string, Repo>()
for (const repo of SEED_REPOS) {
  if (!bySlug.has(repo.slug)) bySlug.set(repo.slug, repo)
}

const topByUpvotes = [...SEED_REPOS].sort((a, b) => b.upvotes - a.upvotes)

export function findRepoBySlug(slug: string): Repo | undefined {
  return bySlug.get(slug)
}

export function getTopRepos(limit: number): Repo[] {
  return topByUpvotes.slice(0, limit)
}

export const REPOS_COUNT = SEED_REPOS.length
