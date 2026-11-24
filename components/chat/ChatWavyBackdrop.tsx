'use client'

/**
 * Ambient animated wavy Liquid Glass backdrop with floating glass bubbles
 * tailored to the AIHubTools palette (brand orange, warm amber, and frosted glass).
 * Pure GPU-accelerated CSS transforms + SVG waves; respects prefers-reduced-motion.
 */
export function ChatWavyBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Soft ambient radial brand glow blobs */}
      <div className="chat-blob-1 absolute -left-24 -top-24 h-[380px] w-[380px] rounded-full bg-brand-orange/15 blur-3xl dark:bg-brand-orange/20" />
      <div className="chat-blob-2 absolute -right-24 top-1/4 h-[360px] w-[360px] rounded-full bg-amber-400/15 blur-3xl dark:bg-amber-500/15" />
      <div className="chat-blob-3 absolute bottom-8 left-1/3 h-[320px] w-[320px] rounded-full bg-sky-400/10 blur-3xl dark:bg-sky-400/10" />

      {/* Floating Liquid Glass Bubbles */}
      <span className="chat-bubble chat-bubble-1" />
      <span className="chat-bubble chat-bubble-2" />
      <span className="chat-bubble chat-bubble-3" />
      <span className="chat-bubble chat-bubble-4" />
      <span className="chat-bubble chat-bubble-5" />
      <span className="chat-bubble chat-bubble-6" />
      <span className="chat-bubble chat-bubble-7" />

      {/* Seamless flowing translucent waves along the bottom */}
      <div className="absolute inset-x-0 bottom-0 h-[230px] sm:h-[270px]">
        {/* Back wave (slowest, widest) */}
        <svg
          viewBox="0 0 2880 320"
          preserveAspectRatio="none"
          className="chat-wave-slow absolute bottom-0 left-0 h-full w-[200%] opacity-45 dark:opacity-35"
        >
          <defs>
            <linearGradient id="chatWaveBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF8A2B" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <path
            fill="url(#chatWaveBack)"
            d="M0,160 C240,95 480,225 720,160 C960,95 1200,225 1440,160 C1680,95 1920,225 2160,160 C2400,95 2640,225 2880,160 L2880,320 L0,320 Z"
          />
          <path
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.5"
            d="M0,160 C240,95 480,225 720,160 C960,95 1200,225 1440,160 C1680,95 1920,225 2160,160 C2400,95 2640,225 2880,160"
          />
        </svg>

        {/* Middle wave (reverse drift, amber-glass tint) */}
        <svg
          viewBox="0 0 2880 320"
          preserveAspectRatio="none"
          className="chat-wave-mid absolute bottom-0 left-0 h-[86%] w-[200%] opacity-55 dark:opacity-40"
        >
          <defs>
            <linearGradient id="chatWaveMid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF6B00" stopOpacity="0.26" />
              <stop offset="65%" stopColor="#FFB36B" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.03" />
            </linearGradient>
          </defs>
          <path
            fill="url(#chatWaveMid)"
            d="M0,190 C240,255 480,125 720,190 C960,255 1200,125 1440,190 C1680,255 1920,125 2160,190 C2400,255 2640,125 2880,190 L2880,320 L0,320 Z"
          />
          <path
            fill="none"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.5"
            d="M0,190 C240,255 480,125 720,190 C960,255 1200,125 1440,190 C1680,255 1920,125 2160,190 C2400,255 2640,125 2880,190"
          />
        </svg>

        {/* Front frosted liquid glass crest wave */}
        <svg
          viewBox="0 0 2880 320"
          preserveAspectRatio="none"
          className="chat-wave-fast absolute bottom-0 left-0 h-[68%] w-[200%] opacity-65 dark:opacity-45"
        >
          <defs>
            <linearGradient id="chatWaveFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="40%" stopColor="#FF9447" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#FF6B00" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <path
            fill="url(#chatWaveFront)"
            d="M0,210 C180,155 360,255 720,205 C1080,155 1260,255 1440,210 C1620,155 1800,255 2160,205 C2520,155 2700,255 2880,210 L2880,320 L0,320 Z"
          />
          <path
            fill="none"
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1.6"
            d="M0,210 C180,155 360,255 720,205 C1080,155 1260,255 1440,210 C1620,155 1800,255 2160,205 C2520,155 2700,255 2880,210"
          />
        </svg>
      </div>
    </div>
  )
}
