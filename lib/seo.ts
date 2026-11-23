/**
 * Shared SEO helpers: title + description truncation and per-page BreadcrumbList.
 * Keeps Google SERP snippets within limits and gives AI engines clean trails.
 */

export function seoTitle(name: string, tagline: string, max = 60): string {
  const base = `${name} - ${tagline}`.replace(/\s+/g, ' ').trim()
  if (base.length <= max) return base
  return `${base.slice(0, max - 1).trimEnd()}…`
}

export function seoDescription(raw: string | undefined, fallback: string, max = 155): string {
  const clean = cleanText(raw ?? fallback)
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/**
 * Description with the item name prefixed.
 *
 * Two reasons for the `Name: ` prefix: (1) SERP snippets show the entity name
 * even when Google rewrites or truncates; (2) it guarantees every detail page
 * has a unique meta description even when seed records share one string
 * (36 tool records currently share "AI-powered email tool for …").
 *
 * The prefix counts against the budget, so snippets never overrun `max`.
 */
export function seoDescriptionWithName(name: string, raw: string | undefined, fallback: string, max = 155): string {
  const prefix = `${name}: `
  const body = cleanText(raw ?? fallback)
  const room = Math.max(40, max - prefix.length)
  if (body.length <= room) return `${prefix}${body}`
  const cut = body.slice(0, room)
  const lastSpace = cut.lastIndexOf(' ')
  return `${prefix}${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

function cleanText(raw: string): string {
  return raw
    .replace(/[#_*`>\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function breadcrumbJsonLd(baseUrl: string, trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t.name,
      item: `${baseUrl}${t.path}`,
    })),
  }
}

/** Richer, markdown-stripped description for JSON-LD structured data (up to 300 chars). */
export function jsonLdDescription(raw: string | undefined, fallback: string, max = 300): string {
  const clean = cleanText(raw && raw.trim().length > fallback.trim().length ? raw : fallback)
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/**
 * Convert human course durations like "12 weeks", "6 hours", "3 months", "45 min"
 * into valid Schema.org ISO 8601 durations (e.g. "P12W", "PT6H", "P3M", "PT45M").
 * Returns undefined for non-duration strings like "Self-paced" so invalid values
 * are never emitted into `timeRequired`.
 */
export function toIsoDuration(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const s = raw.toLowerCase().trim()
  const match = s.match(/(\d+(?:\.\d+)?)\s*(?:-\s*\d+(?:\.\d+)?\s*)?(year|yr|month|mo|week|wk|day|hour|hr|h|minute|min|m)\b/)
  if (!match) return undefined
  const num = Math.max(1, Math.round(Number(match[1])))
  if (!Number.isFinite(num)) return undefined
  const unit = match[2]
  if (!unit) return undefined
  if (unit.startsWith('year') || unit === 'yr') return `P${num}Y`
  if (unit.startsWith('month') || unit === 'mo') return `P${num}M`
  if (unit.startsWith('week') || unit === 'wk') return `P${num}W`
  if (unit.startsWith('day')) return `P${num}D`
  if (unit.startsWith('hour') || unit === 'hr' || unit === 'h') return `PT${num}H`
  if (unit.startsWith('min') || unit === 'm') return `PT${num}M`
  return undefined
}

const TOOL_SCHEMA_CATEGORY: Record<string, string> = {
  coding: 'DeveloperApplication',
  'code-assistants': 'DeveloperApplication',
  'dev-tools': 'DeveloperApplication',
  automation: 'DeveloperApplication',
  agents: 'DeveloperApplication',
  data: 'DeveloperApplication',
  image: 'DesignApplication',
  design: 'DesignApplication',
  '3d': 'DesignApplication',
  video: 'MultimediaApplication',
  audio: 'MultimediaApplication',
  voice: 'MultimediaApplication',
  music: 'MultimediaApplication',
  writing: 'BusinessApplication',
  marketing: 'BusinessApplication',
  sales: 'BusinessApplication',
  email: 'BusinessApplication',
  productivity: 'BusinessApplication',
  seo: 'BusinessApplication',
  business: 'BusinessApplication',
  finance: 'FinanceApplication',
  education: 'EducationalApplication',
  research: 'EducationalApplication',
  learning: 'EducationalApplication',
  kids: 'EducationalApplication',
  health: 'HealthApplication',
  legal: 'BusinessApplication',
  chat: 'UtilitiesApplication',
  search: 'UtilitiesApplication',
}

export function toolApplicationCategory(category: string): string {
  return TOOL_SCHEMA_CATEGORY[category.toLowerCase()] ?? 'WebApplication'
}

const EDIT_TOOL_SCHEMA_CATEGORY: Record<string, string> = {
  pdf: 'BusinessApplication',
  document: 'BusinessApplication',
  image: 'DesignApplication',
  photo: 'DesignApplication',
  design: 'DesignApplication',
  video: 'MultimediaApplication',
  audio: 'MultimediaApplication',
  converter: 'UtilitiesApplication',
}

export function editToolApplicationCategory(category: string): string {
  return EDIT_TOOL_SCHEMA_CATEGORY[category.toLowerCase()] ?? 'MultimediaApplication'
}
