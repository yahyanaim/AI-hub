import { getTopTools } from '@/lib/server/index-tools'
import { getTopDevTools } from '@/lib/server/index-dev-tools'
import { GlassDock, type GlassDockItem } from '@/components/home/GlassDock'

// Keep catalog imports server-only; pass just 20 small records to the dock.
const aiTools: GlassDockItem[] = getTopTools(10).map((t) => ({
  href: `/tools/${t.category}/${t.slug}`,
  name: t.name,
  tagline: t.tagline,
  logoUrl: t.slug === 'claude' ? '/logos/claude.svg' : t.logoUrl,
  collection: 'AI tool',
}))

const devTools: GlassDockItem[] = getTopDevTools(10).map((t) => ({
  href: `/dev-tools/${t.category}/${t.slug}`,
  name: t.name,
  tagline: t.tagline,
  logoUrl: t.slug === 'github' ? '/logos/github.svg' : t.logoUrl,
  collection: 'Developer tool',
}))

const items = aiTools.flatMap((tool, index) => {
  const devTool = devTools[index]
  return devTool ? [tool, devTool] : [tool]
})

export function PartnersMarquee() {
  return <GlassDock items={items} />
}
