import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'
import { KITS, KIT_CATEGORIES, kitHref } from '@/lib/kits/catalog'
import { SEED_TOOLS, SEED_DEV_TOOLS, SEED_REPOS, SEED_COURSES, SEED_OFFERS } from '@/lib/seed'
import { isPaidGuide, isEduCollegePage, GUIDES_ENABLED } from '@/lib/guides'
import { DEVTOOL_CATEGORY_LABELS, OFFER_CATEGORY_LABELS, COURSE_CATEGORY_LABELS, TOOL_CATEGORY_LABELS } from '@/types'

/** Only advertise modification dates backed by catalogue content. */
function safeDate(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? undefined : d
}

function newestUpdatedAt(values: (string | undefined)[]): Date | undefined {
  let best: Date | null = null
  for (const v of values) {
    if (!v) continue
    const d = new Date(v)
    if (Number.isNaN(d.getTime())) continue
    if (!best || d > best) best = d
  }
  return best ?? undefined
}

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = SITE_URL

  // Hub lastmod = newest item in the section, not the build date, so Google
  // sees real change signals (see newestUpdatedAt above).
  const toolsMod = newestUpdatedAt(SEED_TOOLS.map((t) => t.updatedAt))
  const devToolsMod = newestUpdatedAt(SEED_DEV_TOOLS.map((t) => t.updatedAt))
  const reposMod = newestUpdatedAt(SEED_REPOS.map((r) => r.updatedAt))
  const coursesMod = newestUpdatedAt(SEED_COURSES.map((c) => c.updatedAt))
  const offersMod = newestUpdatedAt(
    SEED_OFFERS.filter((o) => GUIDES_ENABLED || !isPaidGuide(o)).map((o) => o.updatedAt)
  )
  const staticPages = [
    { url: baseUrl, changeFrequency: 'daily' as const, priority: 1 },
    { url: `${baseUrl}/tools`, lastModified: toolsMod, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/dev-tools`, lastModified: devToolsMod, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/edittools`, lastModified: reposMod, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/kits`, changeFrequency: 'weekly' as const, priority: 0.9 },
    { url: `${baseUrl}/courses`, lastModified: coursesMod, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/offers`, lastModified: offersMod, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/support`, changeFrequency: 'monthly' as const, priority: 0.5 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly' as const, priority: 0.6 },
    { url: `${baseUrl}/privacy`, changeFrequency: 'yearly' as const, priority: 0.4 },
    { url: `${baseUrl}/terms`, changeFrequency: 'yearly' as const, priority: 0.4 },
    { url: `${baseUrl}/find-by-goal`, changeFrequency: 'monthly' as const, priority: 0.7 },
    { url: `${baseUrl}/chat`, changeFrequency: 'weekly' as const, priority: 0.8 },
  ]

  const byDevToolCategory = new Map<string, Date>()
  for (const t of SEED_DEV_TOOLS) {
    const d = safeDate(t.updatedAt)
    if (!d) continue
    const prev = byDevToolCategory.get(t.category)
    if (!prev || d > prev) byDevToolCategory.set(t.category, d)
  }
  const byCourseCategory = new Map<string, Date>()
  for (const c of SEED_COURSES) {
    const d = safeDate(c.updatedAt)
    if (!d) continue
    const prev = byCourseCategory.get(c.category)
    if (!prev || d > prev) byCourseCategory.set(c.category, d)
  }
  const visibleOffers = SEED_OFFERS.filter((o) => GUIDES_ENABLED || !isPaidGuide(o))
  const byOfferCategory = new Map<string, Date>()
  for (const o of visibleOffers) {
    const d = safeDate(o.updatedAt)
    if (!d) continue
    const prev = byOfferCategory.get(o.category)
    if (!prev || d > prev) byOfferCategory.set(o.category, d)
  }

  const toolPages = SEED_TOOLS.map((tool) => ({
    url: `${baseUrl}/tools/${tool.category}/${tool.slug}`,
    lastModified: safeDate(tool.updatedAt),
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }))

  // /tools/<category> are real hub pages (each with H1 + listings), so they
  // belong in the sitemap. Legacy one-segment tool URLs 308 at the middleware
  // layer and are never listed here.

  const populatedToolCategories = new Set<string>(SEED_TOOLS.map((t) => t.category))
  const byToolCategory = new Map<string, Date>()
  for (const t of SEED_TOOLS) {
    const d = safeDate(t.updatedAt)
    if (!d) continue
    const prev = byToolCategory.get(t.category)
    if (!prev || d > prev) byToolCategory.set(t.category, d)
  }

  const toolCategoryPages = Object.keys(TOOL_CATEGORY_LABELS)
    .filter((category) => populatedToolCategories.has(category))
    .map((category) => ({
      url: `${baseUrl}/tools/${category}`,
      lastModified: byToolCategory.get(category),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }))

  const devToolPages = SEED_DEV_TOOLS.map((tool) => ({
    url: `${baseUrl}/dev-tools/${tool.category}/${tool.slug}`,
    lastModified: safeDate(tool.updatedAt),
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }))

  const devToolCategoryPages = Object.keys(DEVTOOL_CATEGORY_LABELS).map((category) => ({
    url: `${baseUrl}/dev-tools/${category}`,
    lastModified: byDevToolCategory.get(category),
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }))

  const repoPages = SEED_REPOS.map((repo) => ({
    url: `${baseUrl}/edittools/${repo.slug}`,
    lastModified: safeDate(repo.updatedAt),
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }))

  const coursePages = SEED_COURSES.map((course) => ({
    url: `${baseUrl}/courses/${course.category}/${course.slug}`,
    lastModified: safeDate(course.updatedAt),
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }))

  const courseCategoryPages = Object.keys(COURSE_CATEGORY_LABELS).map((category) => ({
    url: `${baseUrl}/courses/${category}`,
    lastModified: byCourseCategory.get(category),
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }))

  const offerCategoryPages = Object.keys(OFFER_CATEGORY_LABELS).map((category) => ({
    url: `${baseUrl}/offers/${category}`,
    lastModified: byOfferCategory.get(category),
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }))

  // Thin EDU college templates 308 into the master guide (audit §6.8), so
  // only the master guide is indexed — not 26 near-duplicates.
  const offerPages = visibleOffers
    .filter((offer) => !isEduCollegePage(offer))
    .map((offer) => ({
      url: `${baseUrl}/offers/${offer.category}/${offer.slug}`,
      lastModified: safeDate(offer.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }))

  const paidGuides = GUIDES_ENABLED ? SEED_OFFERS.filter(isPaidGuide) : []
  const guidePages = GUIDES_ENABLED
    ? [
        { url: `${baseUrl}/guides`, changeFrequency: 'weekly' as const, priority: 0.8 },
        ...paidGuides.map((g) => ({
          url: `${baseUrl}/guides/${g.slug}`,
          lastModified: safeDate(g.updatedAt),
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        })),
      ]
    : []

  // NOTE: prompts intentionally omitted — no /prompts route exists yet.
  // Re-add when the route ships to avoid sitemap 404s.

  const monidOnline =
    process.env.MONID_ENABLED === 'true' && !!process.env.MONID_API_KEY?.trim()
  const kitPages = KITS
    .filter((kit) => monidOnline || kit.category !== 'social-media')
    .map((kit) => ({ url: baseUrl + kitHref(kit), changeFrequency: 'monthly' as const, priority: 0.6 }))
  const kitCategoryPages = KIT_CATEGORIES
    .filter((category) => monidOnline || category.slug !== 'social-media')
    .map((category) => ({ url: `${baseUrl}/kits/${category.slug}`, changeFrequency: 'weekly' as const, priority: 0.7 }))
  const publicMentoringPages = [
    { url: `${baseUrl}/mentoring/englishcamp`, changeFrequency: 'weekly' as const, priority: 0.7 },
    { url: `${baseUrl}/mentoring/englishcamp/early-access`, changeFrequency: 'weekly' as const, priority: 0.8 },
  ]
  return [...staticPages, ...toolPages, ...toolCategoryPages, ...devToolPages, ...devToolCategoryPages, ...repoPages, ...coursePages, ...courseCategoryPages, ...offerCategoryPages, ...offerPages, ...guidePages, ...kitPages, ...kitCategoryPages, ...publicMentoringPages]
}
