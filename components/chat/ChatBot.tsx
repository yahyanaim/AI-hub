'use client'

import { useEffect } from 'react'
import { useApp } from '@/lib/store'

// Floating launcher: every click takes the visitor to the standalone ChatGPT-style
// advisor at /chat, opened in a new window/tab — there is no inline panel anymore.
export function ChatBot() {
  const { detailModalCourseId, detailModalToolId, detailModalRepoId, authModalOpen } = useApp()

  useEffect(() => {
    // External entry point: pages like /find-by-goal dispatch
    // `new CustomEvent('ai-hunt:ask', { detail: { question } })`. The question
    // travels along as the ?q= URL param so /chat prefills the composer.
    const onAsk = (e: Event) => {
      const q = (e as CustomEvent<{ question?: string }>).detail?.question?.trim()
      window.open(q ? `/chat?q=${encodeURIComponent(q)}` : '/chat', '_blank', 'noopener')
    }
    window.addEventListener('ai-hunt:ask', onAsk)
    return () => window.removeEventListener('ai-hunt:ask', onAsk)
  }, [])

  // Hide the floating launcher while a side drawer or modal is open so it never covers footer CTAs
  if (detailModalCourseId || detailModalToolId || detailModalRepoId || authModalOpen) {
    return null
  }

  return (
    <div className="fixed bottom-4 right-4 z-30 flex items-center sm:bottom-6 sm:right-6">
      <button
        type="button"
        onClick={() => window.open('/chat', '_blank', 'noopener')}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-transparent transition-all duration-200 hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/60 sm:h-14 sm:w-14"
        aria-label="Open the AI Career Advisor"
        title="Open the AI Career Advisor"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/chatbot-mascot.svg"
          alt=""
          className="h-12 w-12 object-contain drop-shadow-[0_10px_20px_rgba(15,23,42,0.22)] sm:h-14 sm:w-14"
        />
      </button>
    </div>
  )
}
