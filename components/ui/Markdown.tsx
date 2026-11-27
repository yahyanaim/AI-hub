'use client'

import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { cn } from '@/lib/utils'

const REMARK_PLUGINS = [remarkGfm]
// Disable costly O(N) language auto-detection on untagged blocks; explicitly fenced languages still highlight
const REHYPE_PLUGINS: [typeof rehypeHighlight, { detect: boolean; ignoreMissing: boolean }][] = [
  [rehypeHighlight, { detect: false, ignoreMissing: true }],
]

/**
 * Allow only safe link targets. react-markdown doesn't execute raw HTML
 * (no rehype-raw), but link URLs from untrusted sources (e.g. LLM output)
 * could still carry javascript:/data:/vbscript: payloads - neuter them.
 */
function safeUrlTransform(url: string): string {
  const trimmed = url.trim()
  if (
    trimmed === '' ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('/') ||
    /^(https?|mailto):/i.test(trimmed)
  ) {
    return url
  }
  return '#'
}

export const Markdown = memo(function Markdown({
  children,
  className,
}: {
  children: string
  className?: string
}) {
  return (
    <div className={cn('prose-hunt', className)}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        urlTransform={safeUrlTransform}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
})
