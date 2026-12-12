'use client'

import { usePathname } from 'next/navigation'
import { Footer } from '@/components/layout/Footer'

export function FooterGate() {
  const pathname = usePathname()
  if (pathname === '/support' || pathname?.startsWith('/kits/')) return null
  return <Footer />
}
