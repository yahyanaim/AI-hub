'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

export function HoverTranslate({
  en,
  ar,
  as: Tag = 'span',
  className,
  dirOnHover = true,
}: {
  en: string
  ar?: string
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'p' | 'div'
  className?: string
  dirOnHover?: boolean
}) {
  const [tapped, setTapped] = useState(false)
  if (!ar || ar === en) {
    const needsBlock = Tag === 'span' && /\b(?:line-clamp-\d+|truncate)\b/.test(className || '')
    return <Tag className={cn(needsBlock && 'block w-full', className)}>{en}</Tag>
  }
  const showAr = tapped // tap toggles for mobile

  const clampMatch = className?.match(/\b(?:line-clamp-\d+|truncate)\b/g)
  const innerClamp = clampMatch ? clampMatch.join(' ') : ''
  const outerClass = className
    ? className.replace(/\b(?:line-clamp-\d+|truncate)\b/g, '').trim()
    : ''

  return (
    <Tag
      className={cn('group/hover relative block w-full cursor-pointer select-none', outerClass)}
      onClick={() => setTapped((v) => !v)}
      onTouchStart={() => setTapped((v) => !v)}
      title={ar}
    >
      <span
        className={cn(
          'block transition-opacity duration-200',
          innerClamp,
          showAr ? 'opacity-0' : 'group-hover/hover:opacity-0'
        )}
      >
        {en}
      </span>
      <span
        dir={dirOnHover ? 'rtl' : undefined}
        lang="ar"
        className={cn(
          'pointer-events-none absolute inset-0 block text-right opacity-0 transition-opacity duration-200',
          innerClamp,
          showAr ? 'opacity-100' : 'group-hover/hover:opacity-100'
        )}
      >
        {ar}
      </span>
    </Tag>
  )
}

export function HoverTranslateBlock({
  en,
  ar,
  className,
}: {
  en: string
  ar?: string
  className?: string
}) {
  const [tapped, setTapped] = useState(false)
  if (!ar) return <p className={className}>{en}</p>
  return (
    <div
      className={cn('group/hover relative cursor-pointer', className)}
      onClick={() => setTapped((v) => !v)}
      title={ar}
    >
      <p className={cn('transition-opacity duration-200', tapped ? 'opacity-0' : 'group-hover/hover:opacity-0')}>{en}</p>
      <p
        dir="rtl"
        lang="ar"
        className={cn(
          'pointer-events-none absolute inset-0 text-right leading-relaxed opacity-0 transition-opacity duration-200',
          tapped ? 'opacity-100' : 'group-hover/hover:opacity-100'
        )}
      >
        {ar}
      </p>
    </div>
  )
}
