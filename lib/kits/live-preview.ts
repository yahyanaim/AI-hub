import type { Kit } from './types'

// Only deterministic, local operations belong here. Network requests, key and
// password generation, uploads and expensive media transforms stay explicit.
export const LIVE_PREVIEW_SLUGS = new Set(
  `word-counter character-counter reading-time text-analyzer sentence-counter
  paragraph-counter line-counter social-character-counter fancy-text-generator hashtag-formatter markdown-editor regex-tester
  diff-checker color-tools gradient-generator palette-generator css-shadow border-radius
  text-shadow-generator glassmorphism-generator neumorphism-generator
  neo-brutalism-generator css-button-generator font-pairing unit-converter
  markup-calculator grid-calculator viewport-calculator golden-ratio
  spacing-calculator type-scale break-even-calculator revenue-calculator
  commission-calculator`
    .split(/\s+/)
    .filter(Boolean),
)
export function supportsLiveKitPreview(kit: Pick<Kit, 'slug'>) {
  return LIVE_PREVIEW_SLUGS.has(kit.slug)
}
