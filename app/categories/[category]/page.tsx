import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

// Redirect-only route: middleware.ts serves a real 308 for /categories/<cat>,
// so this page is only a runtime fallback.
// NOTE: keep `generateMetadata` minimal — this route ships no indexable content.
export const dynamic = 'force-dynamic'

const CATEGORY_TO_HUB: Record<string, string> = {
  coding: '/tools/coding',
  writing: '/tools/writing',
  image: '/tools/image',
  video: '/tools/video',
  audio: '/tools/audio',
  productivity: '/tools/productivity',
  research: '/tools/research',
  marketing: '/tools/marketing',
  data: '/tools/data',
  agents: '/tools/agents',
  education: '/tools/education',
  ide: '/dev-tools/ide',
  debugging: '/dev-tools/debugging',
  testing: '/dev-tools/testing',
  'ci-cd': '/dev-tools/ci-cd',
  monitoring: '/dev-tools/monitoring',
  database: '/dev-tools/database',
  api: '/dev-tools/api',
  cli: '/dev-tools/cli',
  containers: '/dev-tools/containers',
  collaboration: '/dev-tools/collaboration',
  llm: '/edittools?category=llm',
  'fine-tuning': '/edittools?category=fine-tuning',
  tooling: '/edittools?category=tooling',
  datasets: '/edittools?category=datasets',
  evaluation: '/edittools?category=evaluation',
  'ui-frameworks': '/edittools?category=ui-frameworks',
  infrastructure: '/edittools?category=infrastructure',
  rag: '/edittools?category=rag',
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category: cat } = await params
  const name = cat.charAt(0).toUpperCase() + cat.slice(1)
  return {
    title: `${name} Tools & Resources`,
    robots: { index: false, follow: false },
  }
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  const target = CATEGORY_TO_HUB[category]
  if (target) {
    redirect(target)
  }
  redirect('/tools')
}
