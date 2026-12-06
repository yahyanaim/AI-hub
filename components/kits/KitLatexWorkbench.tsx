'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'

const Editor = dynamic(
  () => import('@/components/chat/latex/LatexWorkspace').then((module) => module.LatexWorkspace),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="m-auto p-6 text-xs text-muted-foreground">
        Opening LaTeX workspace…
      </p>
    ),
  },
)

export function KitLatexWorkbench() {
  const router = useRouter()
  return (
    <Editor
      embedded
      owner="kits-local"
      aiAvailable={false}
      fullscreen
      onClose={() => router.push('/kits')}
      onToggleFullscreen={() => {}}
    />
  )
}
