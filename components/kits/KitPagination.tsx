'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import type { RefObject } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 12

export function useKitPagination(totalItems: number, collection: RefObject<HTMLElement>) {
  const pathname = usePathname()
  const params = useSearchParams()
  const rawPage = params.get('page') || '1'
  const requested = Number(rawPage)
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE))
  const page = Math.min(
    totalPages,
    /^[1-9]\d*$/.test(rawPage) && Number.isSafeInteger(requested) ? requested : 1,
  )
  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams(params.toString())
    if (pathname === '/kits') query.set('browse', 'all')
    if (nextPage > 1) query.set('page', String(nextPage))
    else query.delete('page')
    return pathname + (query.size ? `?${query}` : '')
  }
  const changePage = (nextPage: number) => {
    window.history.pushState(null, '', pageHref(nextPage))
    collection.current?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }
  return {
    page,
    totalPages,
    start: (page - 1) * PAGE_SIZE,
    end: page * PAGE_SIZE,
    pageHref,
    changePage,
  }
}

export function KitPagination({ pagination }: { pagination: ReturnType<typeof useKitPagination> }) {
  const { page, totalPages, pageHref, changePage } = pagination
  if (totalPages <= 1) return null
  const pages: (number | '...')[] = [1]
  if (page > 3) pages.push('...')
  for (let index = Math.max(2, page - 1); index <= Math.min(totalPages - 1, page + 1); index++) {
    pages.push(index)
  }
  if (page < totalPages - 2) pages.push('...')
  pages.push(totalPages)

  return (
    <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-1 sm:gap-2">
      <a
        href={page > 1 ? pageHref(page - 1) : undefined}
        onClick={(event) => {
          if (page === 1) {
            event.preventDefault()
            return
          }
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          changePage(page - 1)
        }}
        aria-disabled={page === 1}
        aria-label="Previous page"
        tabIndex={page === 1 ? -1 : undefined}
        className="liquid-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-foreground transition-all hover:text-brand-orange aria-disabled:pointer-events-none aria-disabled:opacity-35 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2"
      >
        <FacetedGlyph kind="chevron-left" className="h-4 w-4" />
        <span className="hidden sm:inline">Prev</span>
      </a>
      <div className="flex items-center gap-1">
        {pages.map((item, index) =>
          item === '...' ? (
            <span
              key={`gap-${index}`}
              className="flex h-7 w-5 items-center justify-center text-sm text-muted-foreground sm:h-8 sm:w-8"
              aria-hidden="true"
            >
              …
            </span>
          ) : (
            <a
              key={item}
              href={pageHref(item)}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                changePage(item)
              }}
              aria-label={`Page ${item}`}
              aria-current={item === page ? 'page' : undefined}
              className={cn(
                'h-7 w-7 items-center justify-center rounded-lg text-sm font-medium transition-colors sm:flex sm:h-8 sm:w-8',
                item !== page && item !== 1 && item !== totalPages ? 'hidden' : 'flex',
                item === page
                  ? 'bg-brand-orange text-white'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {item}
            </a>
          ),
        )}
      </div>
      <a
        href={page < totalPages ? pageHref(page + 1) : undefined}
        onClick={(event) => {
          if (page === totalPages) {
            event.preventDefault()
            return
          }
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          changePage(page + 1)
        }}
        aria-disabled={page === totalPages}
        aria-label="Next page"
        tabIndex={page === totalPages ? -1 : undefined}
        className="liquid-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-foreground transition-all hover:text-brand-orange aria-disabled:pointer-events-none aria-disabled:opacity-35 sm:h-auto sm:w-auto sm:px-3.5 sm:py-2"
      >
        <span className="hidden sm:inline">Next</span>
        <FacetedGlyph kind="chevron-right" className="h-4 w-4" />
      </a>
    </nav>
  )
}
