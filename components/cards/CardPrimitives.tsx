'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface CardLinkProps {
  href: string
  children: ReactNode
  className?: string
}

export function cardVariants() {
  return {
    hidden: { opacity: 0, y: 12 },
    show: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.25, ease: 'easeOut' as const },
    },
  }
}

// A single card wrapping content in a link with hover glow.
// Entrance uses the CSS `animate-slide-up` keyframes (same look as the old
// framer-motion variant) so grids paint without JS-driven animation.
export function CardLink({ href, children, className }: CardLinkProps) {
  return (
    <div className="animate-slide-up" style={{ animationFillMode: 'both' }}>
      <Link
        href={href}
        className={cn(
          'liquid-glass-card group relative flex h-full flex-col rounded-2xl p-4',
          className
        )}
      >
        {children}
      </Link>
    </div>
  )
}

export function CardGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3',
        className
      )}
      role="list"
    >
      {children}
    </div>
  )
}
