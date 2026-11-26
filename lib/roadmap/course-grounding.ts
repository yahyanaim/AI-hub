import { SEED_COURSES } from '@/lib/seed/courses'
import type { Course } from '@/types'
import { isSafeHttpUrl, type LearningResourceLink } from '@/lib/roadmap/schema'

const SITE_ORIGIN = 'https://www.aihubtools.ma'

export interface GroundedCourse {
  id: string
  slug: string
  category: string
  name: string
  provider: string
  catalogUrl: string
  officialUrl: string
  pricing: Course['pricing']
  isFree: boolean
  difficulty: Course['difficulty']
  duration: string
  topics: string[]
  modules: Array<{ title: string; topics: string[]; duration: string; url: string }>
}

function inferProviderFromUrl(url: string, name: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase()
    if (host.includes('coursera.org')) return 'Coursera'
    if (host.includes('harvard.edu')) return 'Harvard CS50'
    if (host.includes('theodinproject.com')) return 'The Odin Project'
    if (host.includes('fullstackopen.com')) return 'University of Helsinki'
    if (host.includes('freecodecamp.org')) return 'freeCodeCamp'
    if (host.includes('datacamp.com')) return 'DataCamp'
    if (host.includes('udemy.com')) return 'Udemy'
    if (host.includes('edx.org')) return 'edX'
    if (host.includes('kaggle.com')) return 'Kaggle'
    if (host.includes('fast.ai')) return 'fast.ai'
    if (host.includes('deeplearning.ai')) return 'DeepLearning.AI'
    if (host.includes('roadmap.sh')) return 'roadmap.sh'
    if (host.includes('microsoft.com')) return 'Microsoft Learn'
    if (host.includes('google.com') || host.includes('cloudskillsboost')) return 'Google Cloud'
    if (host.includes('aws.amazon') || host.includes('skillbuilder.aws')) return 'AWS Training'
    if (host.includes('mongodb.com')) return 'MongoDB University'
    if (host.includes('nextjs.org') || host.includes('vercel.com')) return 'Vercel / Next.js'
    if (host.includes('react.dev')) return 'React Official'
    if (host.includes('developer.mozilla.org')) return 'MDN Web Docs'
    if (host.includes('youtube.com') || host.includes('youtu.be')) return 'YouTube'
    if (host.includes('github.com')) return 'GitHub Open Source'
    if (host.includes('mit.edu')) return 'MIT OpenCourseWare'
    if (host.includes('stanford.edu')) return 'Stanford Online'
    if (host.includes('huggingface.co')) return 'Hugging Face'
    if (host.includes('codecademy.com')) return 'Codecademy'
    if (host.includes('scrimba.com')) return 'Scrimba'
    if (host.includes('tryhackme.com')) return 'TryHackMe'
    if (host.includes('hackthebox.com')) return 'Hack The Box'
    if (host.includes('portswigger.net')) return 'PortSwigger'
    if (host.includes('docker.com')) return 'Docker'
    if (host.includes('kubernetes.io')) return 'Kubernetes'
    if (host.includes('netacad.com') || host.includes('skillsforall.com')) return 'Cisco Networking Academy'
    if (host.includes('archive.org')) return 'Internet Archive'
    if (host.includes('openstax.org')) return 'OpenStax'
    if (host.includes('khanacademy.org')) return 'Khan Academy'
    if (host.includes('web.dev')) return 'Google web.dev'
    if (host.includes('oracle.com')) return 'Oracle University'
    if (host.includes('ibm.com')) return 'IBM SkillsBuild'
    if (host.includes('classcentral.com')) return 'Class Central'
    const first = host.split('.')[0]
    if (first && first.length >= 2) {
      return first.charAt(0).toUpperCase() + first.slice(1)
    }
  } catch {
    // ignore
  }
  return name.split(':')[0]?.trim().slice(0, 36) || 'AIHubTools Catalog'
}

let cachedIndex: {
  all: GroundedCourse[]
  byId: Map<string, GroundedCourse>
  bySlug: Map<string, GroundedCourse>
  byPath: Map<string, GroundedCourse>
  allowedUrls: Set<string>
} | null = null

function getIndex() {
  if (cachedIndex) return cachedIndex

  const all: GroundedCourse[] = []
  const byId = new Map<string, GroundedCourse>()
  const bySlug = new Map<string, GroundedCourse>()
  const byPath = new Map<string, GroundedCourse>()
  const allowedUrls = new Set<string>()

  for (const c of SEED_COURSES) {
    const catalogUrl = `${SITE_ORIGIN}/courses/${c.category}/${c.slug}`
    const officialUrl = isSafeHttpUrl(c.url) ? c.url.trim() : catalogUrl
    const topicsSet = new Set<string>()
    const modules: GroundedCourse['modules'] = []
    if (Array.isArray(c.roadmap)) {
      for (const m of c.roadmap) {
        const mTopics = Array.isArray(m.topics) ? m.topics.filter((t): t is string => typeof t === 'string') : []
        for (const t of mTopics) topicsSet.add(t)
        const mUrl = isSafeHttpUrl(m.url) ? m.url.trim() : officialUrl
        modules.push({
          title: m.title,
          topics: mTopics,
          duration: m.duration || '1 week',
          url: mUrl,
        })
        allowedUrls.add(mUrl)
      }
    }

    const gc: GroundedCourse = {
      id: c.id,
      slug: c.slug,
      category: c.category,
      name: c.name,
      provider: inferProviderFromUrl(officialUrl, c.name),
      catalogUrl,
      officialUrl,
      pricing: c.pricing,
      isFree: c.pricing === 'free' || c.pricing === 'open-source',
      difficulty: c.difficulty,
      duration: c.duration || '4 weeks',
      topics: Array.from(topicsSet).slice(0, 14),
      modules,
    }

    all.push(gc)
    byId.set(gc.id.toLowerCase(), gc)
    bySlug.set(gc.slug.toLowerCase(), gc)
    byPath.set(`${gc.category}/${gc.slug}`.toLowerCase(), gc)
    allowedUrls.add(catalogUrl)
    allowedUrls.add(officialUrl)
  }

  cachedIndex = { all, byId, bySlug, byPath, allowedUrls }
  return cachedIndex
}

export function getGroundedCourseById(id?: string): GroundedCourse | null {
  if (!id) return null
  return getIndex().byId.get(id.trim().toLowerCase()) ?? null
}

export function getGroundedCourseBySlugOrPath(ref?: string): GroundedCourse | null {
  if (!ref) return null
  const clean = ref
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?aihubtools\.ma\/courses\//, '')
    .replace(/^\/+courses\//, '')
    .replace(/\/+$/, '')
  const idx = getIndex()
  return idx.byPath.get(clean) ?? idx.bySlug.get(clean) ?? idx.byId.get(clean) ?? null
}

export function isVerifiedCatalogUrl(url: string): boolean {
  if (!isSafeHttpUrl(url)) return false
  const clean = url.trim()
  if (getIndex().allowedUrls.has(clean)) return true
  if (clean.startsWith(`${SITE_ORIGIN}/courses/`)) {
    return Boolean(getGroundedCourseBySlugOrPath(clean))
  }
  return false
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
}

/**
 * Finds the highest-relevance real courses from AIHubTools SEED_COURSES
 * matching a career goal, topics, skill level, and pricing preference.
 */
export function matchCatalogCourses(
  query: string,
  options?: {
    pricingPreference?: 'free' | 'paid' | 'any'
    excludeIds?: Set<string>
    limit?: number
    preferredLevel?: 'beginner' | 'intermediate' | 'advanced'
  }
): GroundedCourse[] {
  const { all } = getIndex()
  const tokens = tokenize(query)
  const pricingPref = options?.pricingPreference ?? 'any'
  const exclude = options?.excludeIds ?? new Set<string>()
  const limit = options?.limit ?? 8

  // Domain keyword expansion for strong matching
  const expanded = new Set(tokens)
  if (expanded.has('frontend') || expanded.has('react') || expanded.has('nextjs')) {
    expanded.add('javascript')
    expanded.add('typescript')
    expanded.add('html')
    expanded.add('css')
  }
  if (expanded.has('backend') || expanded.has('api') || expanded.has('node')) {
    expanded.add('sql')
    expanded.add('database')
    expanded.add('nodejs')
    expanded.add('python')
  }
  if (expanded.has('fullstack') || expanded.has('full-stack')) {
    expanded.add('frontend')
    expanded.add('backend')
    expanded.add('react')
    expanded.add('javascript')
    expanded.add('sql')
  }
  if (expanded.has('ai') || expanded.has('ml') || expanded.has('machine')) {
    expanded.add('python')
    expanded.add('deep-learning')
    expanded.add('data')
    expanded.add('llm')
  }
  if (expanded.has('cybersecurity') || expanded.has('security') || expanded.has('pentest')) {
    expanded.add('network')
    expanded.add('linux')
    expanded.add('ethical')
  }
  if (expanded.has('devops') || expanded.has('cloud') || expanded.has('kubernetes')) {
    expanded.add('docker')
    expanded.add('linux')
    expanded.add('aws')
    expanded.add('ci/cd')
  }
  if (expanded.has('data') || expanded.has('analyst') || expanded.has('analytics')) {
    expanded.add('python')
    expanded.add('sql')
    expanded.add('pandas')
  }

  const scored: Array<{ course: GroundedCourse; score: number }> = []

  for (const c of all) {
    if (exclude.has(c.id)) continue
    if (pricingPref === 'free' && !c.isFree && c.pricing !== 'freemium') continue

    const haystack = `${c.name} ${c.category} ${c.slug} ${c.topics.join(' ')} ${c.modules.map((m) => m.title).join(' ')}`.toLowerCase()
    let score = 0
    for (const tok of expanded) {
      if (c.category.toLowerCase().includes(tok)) score += 6
      if (c.name.toLowerCase().includes(tok)) score += 5
      if (c.slug.toLowerCase().includes(tok)) score += 4
      if (haystack.includes(tok)) score += 2
    }

    if (pricingPref === 'free' && c.isFree) score += 4
    if (options?.preferredLevel && c.difficulty === options.preferredLevel) score += 2
    if (c.modules.length >= 3) score += 1.5

    if (score > 0) {
      scored.push({ course: c, score })
    }
  }

  scored.sort((a, b) => b.score - a.score)

  if (scored.length >= limit) {
    return scored.slice(0, limit).map((s) => s.course)
  }

  // Fallback to flagship free CS/programming courses if query was very broad
  const fallbackIds = ['c1', 'c2', 'c4', 'c3']
  const picked = scored.map((s) => s.course)
  const pickedIds = new Set(picked.map((p) => p.id))
  for (const fid of fallbackIds) {
    if (picked.length >= limit) break
    const fc = getGroundedCourseById(fid)
    if (fc && !pickedIds.has(fc.id) && !exclude.has(fc.id)) {
      picked.push(fc)
      pickedIds.add(fc.id)
    }
  }
  return picked
}

/**
 * Finds the closest strictly-FREE alternative course from SEED_COURSES
 * for a given course or topic query.
 */
export function findFreeCourseAlternative(
  currentCourseId: string | undefined,
  topicQuery: string
): GroundedCourse | null {
  const exclude = new Set<string>(currentCourseId ? [currentCourseId] : [])
  const current = getGroundedCourseById(currentCourseId)
  const combinedQuery = [current?.category, current?.name, topicQuery].filter(Boolean).join(' ')
  const matches = matchCatalogCourses(combinedQuery, {
    pricingPreference: 'free',
    excludeIds: exclude,
    limit: 6,
  })
  return matches.find((m) => m.isFree) ?? matches[0] ?? null
}

/**
 * Converts a GroundedCourse into validated LearningResourceLink entries.
 */
export function courseToResourceLinks(course: GroundedCourse): LearningResourceLink[] {
  const links: LearningResourceLink[] = [
    {
      title: `${course.name} (AIHubTools)`,
      url: course.catalogUrl,
      provider: 'AIHubTools Courses',
      kind: 'course',
      isFree: course.isFree,
    },
  ]
  if (course.officialUrl !== course.catalogUrl && isSafeHttpUrl(course.officialUrl)) {
    links.push({
      title: `Official ${course.provider} Page`,
      url: course.officialUrl,
      provider: course.provider,
      kind: 'course',
      isFree: course.isFree,
    })
  }
  return links
}

/**
 * Builds a compact catalog snippet of the most relevant real courses to pass
 * to the LLM prompt (minimizes tokens & guarantees real course IDs).
 */
export function buildRelevantCatalogPromptSlice(query: string, pricingPref: 'free' | 'paid' | 'any' = 'any'): string {
  const top = matchCatalogCourses(query, { pricingPreference: pricingPref, limit: 14 })
  return top
    .map((c) => {
      const lessonList = c.modules
        .slice(0, 5)
        .map((m) => m.title)
        .filter(Boolean)
        .join('; ')
      return `- id:${c.id} | "${c.name}" | provider:${c.provider} | category:${c.category} | ${c.difficulty} | ${c.pricing} | duration:${c.duration} | topics:${c.topics.slice(0, 5).join(', ')}${lessonList ? ` | lessons:${lessonList}` : ''}`
    })
    .join('\n')
}
