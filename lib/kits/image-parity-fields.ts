import type { Kit, KitField } from './types'
import {
  IMAGE_EFFECTS,
  IMAGE_FILTERS,
  IMAGE_PATTERNS,
  SOCIAL_PRESETS,
  socialPreset,
  SYSTEM_IMAGE_FONTS,
} from './image-tools/config'
const field = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
const number = (
  key: string,
  label: string,
  value: number,
  min = 0,
  max = 8192,
  step = 1,
): KitField => ({ ...field(key, label, String(value), 'number'), min, max, step })
const select = (key: string, label: string, choices: string[], value = choices[0]!): KitField => ({
  ...field(key, label, value, 'select'),
  choices,
})
const check = (key: string, label: string, value = false) =>
  field(key, label, String(value), 'checkbox')
const outputs = (vector = false): KitField[] => [
  select(
    'format',
    'Output format',
    vector ? ['png', 'jpeg', 'webp', 'svg'] : ['png', 'jpeg', 'webp', 'avif'],
  ),
  number('quality', 'Quality (%)', 85, 1, 100),
]
const color = (key = 'color', label = 'Color', value = '#ff6b00') =>
  field(key, label, value, 'color')
const crop = (): KitField[] => [
  select('aspect', 'Aspect ratio', ['free', '1:1', '4:3', '3:2', '16:9', '9:16', '2:3']),
  number('cropX', 'Selection left (%)', 0, 0, 99.99, 0.1),
  number('cropY', 'Selection top (%)', 0, 0, 99.99, 0.1),
  number('cropWidth', 'Selection width (%)', 100, 0.01, 100, 0.1),
  number('cropHeight', 'Selection height (%)', 100, 0.01, 100, 0.1),
]
export function imageParityFields(
  kit: Pick<Kit, 'slug'>,
  options: Record<string, string> = {},
): KitField[] | undefined {
  const s = kit.slug
  if (['remove-metadata', 'exif-remover'].includes(s))
    return [check('preserveProfile', 'Preserve color profile (ICC/gamma)', true)]
  if (['image-crop', 'batch-crop'].includes(s)) return [...crop(), ...outputs()]
  if (['image-resize', 'batch-resize'].includes(s))
    return [
      select('resizeMode', 'Resize by', ['pixels', 'percent']),
      ...(options.resizeMode === 'percent'
        ? [number('percent', 'Scale (%)', 100, 0.1, 1000, 0.1)]
        : [
            number('width', 'Width (0 = original)', 0),
            number('height', 'Height (0 = proportional)', 0),
            check('lockAspect', 'Lock aspect ratio', true),
          ]),
      ...outputs(),
    ]
  if (['image-compress', 'batch-compress'].includes(s))
    return [
      select('format', 'Output format', ['jpeg', 'webp', 'avif']),
      number('quality', 'Quality (%)', 80, 1, 100),
      color('background', 'Transparency background', '#ffffff'),
    ]
  if (['image-convert', 'batch-convert'].includes(s))
    return [...outputs(), color('background', 'JPEG background', '#ffffff')]
  if (['image-rotate', 'batch-rotate'].includes(s))
    return [
      number('rotation', 'Rotation (degrees)', 90, -360, 360),
      select('flip', 'Flip', ['none', 'horizontal', 'vertical', 'both']),
      ...outputs(),
    ]
  if (s === 'image-pixelate')
    return [
      select('region', 'Pixelate', ['all', 'selection']),
      number('size', 'Pixel size', 16, 2, 256),
      ...(options.region === 'selection' ? crop() : []),
      ...outputs(),
    ]
  if (s === 'image-compare')
    return [
      select('compareMode', 'Comparison', ['slider', 'difference']),
      number('comparePosition', 'Split position (%)', 50, 0, 100),
      ...outputs(),
    ]
  if (s === 'image-viewer') return []
  if (s === 'image-watermark')
    return [
      field('caption', 'Watermark text', 'AIHubTools'),
      select('font', 'Font', SYSTEM_IMAGE_FONTS),
      number('size', 'Font size (px)', 32, 8, 512),
      color(),
      number('opacity', 'Opacity (%)', 40, 0, 100),
      check('tile', 'Repeat watermark across image'),
      number('watermarkRotation', 'Rotation (degrees)', -25, -180, 180),
      number('textX', 'Horizontal position (%)', 50, 0, 100),
      number('textY', 'Vertical position (%)', 90, 0, 100),
      number('tileGap', 'Repeat spacing (px)', 100, 10, 1000),
      ...outputs(),
    ]
  if (s === 'image-filters')
    return [
      select('filmLook', 'Film look', IMAGE_FILTERS),
      number('amount', 'Strength (%)', 100, 0, 100),
      ...outputs(),
    ]
  if (s === 'image-effects')
    return [
      select('effect', 'Effect', IMAGE_EFFECTS),
      number('amount', 'Amount (%)', 50, 0, 100),
      number('size', 'Pixel / halftone size', 12, 2, 256),
      color(),
      color('background', 'Second color', '#ffffff'),
      ...outputs(),
    ]
  if (['image-color-blindness', 'color-blindness-simulator'].includes(s))
    return [
      select('vision', 'Color-vision simulation', [
        'protanopia',
        'deuteranopia',
        'tritanopia',
        'achromatopsia',
      ]),
      number('severity', 'Severity (%)', 100, 0, 100),
      {
        ...field('palette', 'Palette (optional HEX colors, one per line)', '', 'textarea'),
        hint: 'Enter colors to compare a palette without an image. Simulation approximates color-vision deficiencies.',
      },
      ...outputs(),
    ]
  if (s === 'edge-detection')
    return [check('invert', 'Dark edges on a light background'), ...outputs()]
  if (s === 'green-screen-remover')
    return [
      select('screen', 'Screen color', ['green', 'blue', 'custom']),
      color('color', 'Custom key color', '#00ff00'),
      number('amount', 'Tolerance (%)', 50, 0, 100),
      number('spill', 'Spill suppression (%)', 60, 0, 100),
      ...outputs(),
    ]
  if (s === 'image-border')
    return [
      number('size', 'Border / padding (px)', 32, 0, 512),
      color('background', 'Border color', '#ffffff'),
      number('shadow', 'Shadow blur (px)', 0, 0, 200),
      number('shadowX', 'Shadow X (px)', 0, -200, 200),
      number('shadowY', 'Shadow Y (px)', 8, -200, 200),
      color('shadowColor', 'Shadow color', '#1f2937'),
      number('radius', 'Corner radius (px)', 0, 0, 512),
      ...outputs(),
    ]
  if (['windows-window-frame', 'phone-mockup', 'laptop-mockup'].includes(s))
    return [
      field('title', 'Window title', 'Preview'),
      ...(s === 'phone-mockup' || s === 'laptop-mockup'
        ? [
            number('width', 'Screen width (px)', s === 'phone-mockup' ? 390 : 1280, 16, 4096),
            number('height', 'Screen height (px)', s === 'phone-mockup' ? 844 : 800, 16, 4096),
            select('fit', 'Image fit', ['cover', 'contain']),
          ]
        : []),
      color('background', 'Background', '#e2e8f0'),
      color('deviceColor', 'Device color', '#1f2937'),
      number('size', 'Outer padding (px)', 48, 0, 256),
      ...outputs(),
    ]
  if (['meme-generator', 'add-caption', 'add-text-to-image'].includes(s))
    return [
      s === 'meme-generator'
        ? field('topText', 'Top text', 'TOP TEXT')
        : field('caption', 'Text', 'Your caption'),
      ...(s === 'meme-generator' ? [field('bottomText', 'Bottom text', 'BOTTOM TEXT')] : []),
      select('font', 'Font', SYSTEM_IMAGE_FONTS, s === 'meme-generator' ? 'Impact' : 'Arial'),
      number('size', 'Font size (px)', 48, 8, 512),
      color('color', 'Text color', '#ffffff'),
      color('strokeColor', 'Outline color', '#000000'),
      number('strokeWidth', 'Outline width (px)', s === 'meme-generator' ? 3 : 0, 0, 20),
      ...(s === 'meme-generator'
        ? []
        : [
            select('position', 'Text position', ['bottom', 'top', 'center', 'custom']),
            number('textX', 'Horizontal position (%)', 50, 0, 100),
            number('textY', 'Vertical position (%)', 90, 0, 100),
          ]),
      select(
        'captionPlacement',
        'Caption placement',
        s === 'meme-generator' ? ['overlay', 'bars'] : ['overlay', 'above', 'below'],
      ),
      number('captionBarHeight', 'Minimum caption bar height (px)', 120, 20, 1000),
      color('background', 'Caption bar color', '#111111'),
      ...outputs(),
    ]
  if (s === 'contact-sheet')
    return [
      number('width', 'Thumbnail width (px)', 256, 16, 2048),
      number('height', 'Thumbnail height (px)', 192, 16, 2048),
      number('columns', 'Columns', 3, 1, 16),
      check('labels', 'Show file names', true),
      number('labelSize', 'Label font size', 14, 8, 72),
      color('color', 'Label color', '#1f2937'),
      color('background', 'Background', '#ffffff'),
      ...outputs(),
    ]
  if (s === 'sprite-sheet-generator')
    return [
      number('width', 'Sprite width (0 = original)', 0),
      number('height', 'Sprite height (0 = proportional)', 0),
      number('columns', 'Columns', 4, 1, 32),
      color('background', 'Background', '#ffffff'),
      check('transparent', 'Transparent background', true),
      ...outputs(),
    ]
  if (s === 'favicon-generator')
    return [
      select('iconFit', 'Icon fit', ['contain', 'cover']),
      color('background', 'Background', '#ffffff'),
      check('transparent', 'Transparent PNG background', true),
    ]
  if (s === 'image-to-ascii')
    return [
      number('columns', 'Columns', 80, 10, 240),
      select('asciiMode', 'Output', ['ascii', 'blocks', 'colored-html']),
      check('invert', 'Invert brightness'),
      number('fontSize', 'HTML font size', 10, 5, 32),
    ]
  if (s === 'placeholder-image')
    return [
      number('width', 'Width', 1200, 1, 8192),
      number('height', 'Height', 630, 1, 8192),
      field('caption', 'Label (blank = dimensions)', ''),
      number('size', 'Font size', 48, 8, 512),
      color('color', 'Text color', '#64748b'),
      color('background', 'Background', '#e2e8f0'),
      ...outputs(true),
    ]
  if (s === 'mesh-gradient-generator')
    return [
      number('width', 'Width', 1200, 1, 8192),
      number('height', 'Height', 800, 1, 8192),
      color('background', 'Background', '#f8fafc'),
      {
        ...field(
          'mesh',
          'Colors / control points JSON',
          '[{"x":0,"y":0,"color":"#f9a8d4","radius":85},{"x":100,"y":10,"color":"#a5b4fc","radius":80},{"x":50,"y":100,"color":"#fdba74","radius":90}]',
          'textarea',
        ),
        hint: '2–12 HEX colors or objects with x, y, color, radius (percent).',
      },
      ...outputs(true),
    ]
  if (['pattern-generator', 'css-pattern-generator'].includes(s))
    return [
      select('pattern', 'Pattern', IMAGE_PATTERNS),
      number('width', 'Width', 1200, 1, 8192),
      number('height', 'Height', 800, 1, 8192),
      number('size', 'Tile size (px)', 32, 4, 512),
      number('stroke', 'Stroke / dot size (px)', 2, 1, 64),
      color(),
      color('background', 'Background', '#ffffff'),
      ...(s === 'css-pattern-generator' ? [] : outputs()),
    ]
  if (
    s === 'social-image-maker' ||
    s === 'social-image-resizer' ||
    ['instagram-story-image', 'x-header-image', 'youtube-banner-image'].includes(s)
  )
    return [
      ...(['social-image-maker', 'social-image-resizer'].includes(s)
        ? [select('platform', 'Platform', Object.keys(SOCIAL_PRESETS))]
        : []),
      select('fit', 'Photo fit', ['cover', 'contain']),
      number('photoScale', 'Photo scale (%)', 100, 10, 400),
      number('photoX', 'Photo X (%)', 50, 0, 100),
      number('photoY', 'Photo Y (%)', 50, 0, 100),
      color('background', 'Background', '#ffffff'),
      ...(s === 'social-image-maker'
        ? [
            field('caption', 'Headline', 'Your headline'),
            field('subheading', 'Supporting text', ''),
            select('font', 'Font', SYSTEM_IMAGE_FONTS),
            number('fontSize', 'Headline size', 64, 8, 256),
            color('color', 'Text color', '#ffffff'),
            number('headlineX', 'Headline X (%)', 8, 0, 100),
            number('headlineY', 'Headline Y (%)', 65, 0, 100),
            number('headlineWidth', 'Headline width (%)', 84, 10, 100),
            number('overlayOpacity', 'Dark overlay (%)', 25, 0, 100),
          ]
        : []),
      check('guides', 'Show layout and overlap guides', true),
      ...(options.guides === 'false'
        ? []
        : [
            number('guideLeft', 'Guide left (%)', socialPreset(s, options).guide[0], 0, 99, 0.1),
            number('guideTop', 'Guide top (%)', socialPreset(s, options).guide[1], 0, 99, 0.1),
            number(
              'guideRight',
              'Guide right (%)',
              100 - socialPreset(s, options).guide[0] - socialPreset(s, options).guide[2],
              0,
              99,
              0.1,
            ),
            number(
              'guideBottom',
              'Guide bottom (%)',
              100 - socialPreset(s, options).guide[1] - socialPreset(s, options).guide[3],
              0,
              99,
              0.1,
            ),
          ]),
      ...outputs(),
    ]
  return undefined
}
