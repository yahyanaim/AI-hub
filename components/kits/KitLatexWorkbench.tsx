'use client'

import dynamic from 'next/dynamic'
import { useApp } from '@/lib/store'

const Editor = dynamic(
  () => import('./latex/LatexWorkspace').then((module) => module.LatexWorkspace),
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
  const { currentUser } = useApp()
  const legacyOwner = currentUser?.username.toLowerCase() || 'guest'
  return <Editor key={legacyOwner} legacyOwner={legacyOwner} />
}
