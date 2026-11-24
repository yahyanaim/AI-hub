'use client'

/**
 * Full-viewport fluid Liquid Glass wave backdrop for /chat.
 * No discrete bubbles or geometric shapes — just seamless, silky animated
 * light waves rippling gently across the entire background in AIHubTools'
 * warm orange, amber, and frosted glass palette.
 */
export function ChatWavyBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="chat-liquid-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      <div className="chat-liquid-wave chat-liquid-wave-1" />
      <div className="chat-liquid-wave chat-liquid-wave-2" />
      <div className="chat-liquid-wave chat-liquid-wave-3" />
      <div className="chat-liquid-glass-veil" />
    </div>
  )
}
