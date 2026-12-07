'use client'

import dynamic from 'next/dynamic'

// Lazy-load the chatbot on the client so it never blocks LCP on landing pages.
const LazyChatBot = dynamic(
  () => import('@/components/chat/ChatBot').then((m) => m.ChatBot),
  {
    ssr: false,
    loading: () => null,
  }
)

export function ChatBotClient() {
  return <LazyChatBot />
}
