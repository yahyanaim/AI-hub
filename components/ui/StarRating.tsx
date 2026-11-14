'use client'

import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

export function StarRating({
  value,
  size = 14,
  className,
}: {
  value: number
  size?: number
  className?: string
}) {
  const full = Math.floor(value)
  const hasHalf = value - full >= 0.5
  return (
    <span role="img" className={cn('inline-flex items-center gap-0.5', className)} aria-label={`${value} out of 5`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const isFull = i < full
        const isHalf = i === full && hasHalf
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <FacetedGlyph
              kind="star"
              size={size}
              variant="outline"
              className="absolute inset-0 opacity-40"
            />
            {(isFull || isHalf) && (
              <FacetedGlyph
                kind="star"
                size={size}
                className="absolute inset-0"
                style={{ clipPath: isHalf ? 'inset(0 50% 0 0)' : 'none' }}
              />
            )}
          </span>
        )
      })}
    </span>
  )
}
