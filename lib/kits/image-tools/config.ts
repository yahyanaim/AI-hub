export const IMAGE_TOOL_WORKBENCH_SLUGS = new Set(
  `image-crop batch-crop image-resize batch-resize image-compress batch-compress image-convert batch-convert image-compare image-viewer image-rotate batch-rotate image-pixelate image-watermark image-filters image-effects edge-detection image-color-blindness color-blindness-simulator image-border windows-window-frame phone-mockup laptop-mockup green-screen-remover meme-generator add-caption add-text-to-image social-image-maker social-image-resizer instagram-story-image x-header-image youtube-banner-image remove-metadata exif-remover mesh-gradient-generator pattern-generator css-pattern-generator favicon-generator sprite-sheet-generator placeholder-image image-to-ascii contact-sheet`.split(
    /\s+/,
  ),
)
export const IMAGE_FILTERS = [
  'none',
  'noir',
  'warm',
  'cool',
  'matte',
  'vintage',
  'fade',
  'dramatic',
  'grayscale',
  'sepia',
  'invert',
]
export const IMAGE_EFFECTS = [
  'duotone',
  'halftone',
  'sketch',
  'emboss',
  'edges',
  'posterize',
  'threshold',
  'grayscale',
  'sepia',
  'invert',
  'pixelate',
  'blur',
  'sharpen',
  'colorize',
  'vignette',
  'grain',
  'gamma',
  'hue',
  'solarize',
  'saturation',
  'brightness',
]
export const IMAGE_PATTERNS = ['dots', 'grid', 'stripes', 'waves', 'checks', 'diamonds', 'hexagons']
export const SYSTEM_IMAGE_FONTS = [
  'Arial',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'Verdana',
  'Trebuchet MS',
  'Impact',
  'system-ui',
]
export const SOCIAL_PRESETS: Record<
  string,
  { width: number; height: number; guide: [number, number, number, number] }
> = {
  'instagram-post': { width: 1080, height: 1080, guide: [5, 5, 90, 90] },
  'instagram-story': { width: 1080, height: 1920, guide: [5, 13, 90, 69] },
  'x-post': { width: 1600, height: 900, guide: [4, 5, 92, 90] },
  'x-header': { width: 1500, height: 500, guide: [12, 12, 76, 76] },
  'linkedin-post': { width: 1200, height: 627, guide: [5, 5, 90, 90] },
  'linkedin-banner': { width: 1584, height: 396, guide: [18, 10, 77, 80] },
  'youtube-thumbnail': { width: 1280, height: 720, guide: [5, 5, 90, 90] },
  'youtube-banner': { width: 2560, height: 1440, guide: [19.8, 35.3, 60.4, 29.4] },
  'open-graph': { width: 1200, height: 630, guide: [5, 5, 90, 90] },
  profile: { width: 512, height: 512, guide: [15, 15, 70, 70] },
}
export function socialPreset(slug: string, options: Record<string, string>) {
  const names: Record<string, string> = {
    'instagram-post-image': 'instagram-post',
    'instagram-story-image': 'instagram-story',
    'x-post-image': 'x-post',
    'x-header-image': 'x-header',
    'linkedin-post-image': 'linkedin-post',
    'linkedin-banner-image': 'linkedin-banner',
    'youtube-thumbnail-image': 'youtube-thumbnail',
    'youtube-banner-image': 'youtube-banner',
    'og-image-maker': 'open-graph',
    'profile-picture-maker': 'profile',
  }
  return (
    SOCIAL_PRESETS[names[slug] || options.platform || 'instagram-post'] ||
    SOCIAL_PRESETS['instagram-post']!
  )
}
export const IMAGE_GENERATOR_SLUGS = new Set([
  'mesh-gradient-generator',
  'pattern-generator',
  'css-pattern-generator',
  'placeholder-image',
])
