'use client'

import { usePathname } from 'next/navigation'

// Kits keeps the site navbar; its workspace hides the other marketing chrome.
// The advisor and private admin pages retain their standalone shells.
export function ChatBare({
  children,
  showInKits = false,
}: {
  children: React.ReactNode
  showInKits?: boolean
}) {
  const pathname = usePathname()
  if (
    pathname === '/chat' ||
    (!showInKits && (pathname === '/kits' || pathname?.startsWith('/kits/'))) ||
    pathname?.startsWith('/admin')
  )
    return null
  return <>{children}</>
}
