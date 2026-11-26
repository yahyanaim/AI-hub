import Link from 'next/link'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

interface SectionHeadingProps {
  eyebrow?: React.ReactNode
  title: string
  description?: string
  href?: string
  hrefLabel?: string
  className?: string
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  href,
  hrefLabel = 'View all',
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        'mb-5 flex items-end justify-between gap-4',
        className
      )}
    >
      <div>
        {eyebrow && (
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-orange-700 dark:text-accent">
            {eyebrow}
          </div>
        )}
        <h2 className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {href && (
        <Link
          href={href}
          className="liquid-glass-btn group inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-foreground transition-all hover:text-brand-orange sm:text-sm"
        >
          {hrefLabel}
          <FacetedGlyph kind="arrow" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  )
}
