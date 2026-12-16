import inventory from './inventory.json'
import type { Kit, KitEngine, KitField } from './types'

export const KIT_CATEGORIES = [
  {
    slug: 'images',
    name: 'Images',
    icon: 'image-plus',
    description: 'Resize, convert and edit your images.',
  },
  {
    slug: 'pdf',
    name: 'PDF',
    icon: 'file',
    description: 'Merge, organize and work with documents.',
  },
  {
    slug: 'data',
    name: 'Data',
    icon: 'database',
    description: 'Clean, format and explore structured data.',
  },
  {
    slug: 'developer',
    name: 'Developer',
    icon: 'cpu',
    description: 'Format code, inspect values and build faster.',
  },
  { slug: 'text', name: 'Text', icon: 'edit', description: 'Write, count and transform text.' },
  {
    slug: 'design',
    name: 'Design',
    icon: 'grid',
    description: 'Create colors, CSS and visual assets.',
  },
  {
    slug: 'files',
    name: 'Files',
    icon: 'folder',
    description: 'Inspect, compare and package your files.',
  },
  {
    slug: 'utilities',
    name: 'Utilities',
    icon: 'sliders',
    description: 'Everyday calculators and converters.',
  },
  {
    slug: 'business',
    name: 'Business',
    icon: 'bar-chart',
    description: 'Create documents and calculate business numbers.',
  },
  {
    slug: 'social',
    name: 'Social',
    icon: 'message',
    description: 'Prepare images and text for social platforms.',
  },
  {
    slug: 'security',
    name: 'Security',
    icon: 'lock',
    description: 'Generate secrets, hash and encrypt locally.',
  },
  {
    slug: 'media',
    name: 'Media',
    icon: 'activity',
    description: 'Work with audio, video and recordings.',
  },
] as const

const set = (value: string) => new Set(value.split(' '))
const imageExtras = set(
  'color-extractor image-palette svg-to-png color-blindness-simulator background-generator mesh-gradient-generator pattern-generator noise-texture-generator css-pattern-generator social-image-maker social-image-resizer instagram-post-image instagram-story-image x-post-image x-header-image linkedin-post-image linkedin-banner-image youtube-thumbnail-image youtube-banner-image og-image-maker profile-picture-maker batch-images exif-viewer exif-remover',
)
const dataExtras = set(
  'yaml-json json-minifier json-sort-keys json-flatten json-unflatten json-escape json-unescape json-path json-to-typescript csv-to-sql json-to-sql mock-data-generator mock-csv mock-json sql-insert-generator',
)
const calcExtras = set(
  'aspect-ratio dpi-calculator statistics-calculator standard-deviation percentile-calculator px-to-rem viewport-calculator grid-calculator golden-ratio spacing-calculator clamp-generator responsive-font-calculator type-scale salary-calculator roi-calculator freelance-rate-calculator profit-margin markup-calculator break-even-calculator revenue-calculator commission-calculator roas-calculator conversion-rate ctr-calculator cpm-calculator cpc-calculator invoice-hours',
)
const docs = set(
  'invoice-generator receipt-generator quote-generator bill-generator expense-report packing-slip purchase-order proforma-invoice credit-note invoice-hours',
)
const clocks = set('stopwatch timer pomodoro-timer countdown-timer world-clock')
const recorders = set('screen-recorder webcam-recorder voice-recorder webcam-photo meeting-studio')
const textExtras = set(
  'social-character-counter caption-formatter line-break-formatter hashtag-formatter thread-splitter',
)
const qr = set('qr-generator wifi-qr vcard-qr qr-scanner barcode-generator ean-barcode upc-barcode')

function engineFor(slug: string, category: string): KitEngine {
  if (recorders.has(slug)) return 'recorder'
  if (clocks.has(slug)) return 'clock'
  if (docs.has(slug)) return 'document'
  if (dataExtras.has(slug)) return 'data'
  if (calcExtras.has(slug)) return 'calculator'
  if (imageExtras.has(slug) || category === 'images') return 'image'
  if (textExtras.has(slug) || category === 'text') return 'text'
  if (qr.has(slug)) return 'design'
  if (category === 'utilities' || category === 'business') return 'calculator'
  return category as KitEngine
}

const descriptions: Record<KitEngine, string> = {
  text: 'Transform your text and copy or download the result.',
  developer: 'Work with code and developer formats directly in your browser.',
  data: 'Inspect and transform your data without uploading it.',
  calculator: 'Enter your values and get a detailed calculation.',
  design: 'Adjust the settings, preview the result and export your creation.',
  image: 'Edit your images locally, then preview and download the result.',
  pdf: 'Work with your document locally and download the result.',
  files: 'Process files on your device and download the output.',
  security: 'Generate and process sensitive values on your own device.',
  media: 'Process audio and video locally. Large files can take longer.',
  document: 'Fill in your details and export a printable PDF document.',
  recorder: 'Record on your device, preview and download your recording.',
  clock: 'Keep track of time directly in your browser.',
}
const descriptionOverrides: Record<string, string> = {
  'ocr-studio':
    'Extract text from scanned Arabic, Persian, and English PDFs and images locally in your browser.',
  'esign-studio':
    'Draw, type, or upload electronic signatures, design official company stamps, and sign multi-page PDFs locally.',
  'spreadsheet-editor':
    'Create and edit Excel (.xlsx) and CSV spreadsheets with live formulas (SUM, AVERAGE, IF) and export locally.',
  'word-editor':
    'Write and edit Word (.docx) documents with headings, tables, Arabic RTL support, and export to DOCX or PDF.',
  'presentation-editor':
    'Create and edit PowerPoint (.pptx, .ppt) slide decks with themes, shapes, animations, and PDF or image export locally.',
  'architecture-studio':
    'Design software architecture, UML Class, ERD (MCD/MLD), Sequence, Lifecycle, and Workflow diagrams using Archify JSON-IR locally.',
  'code-editor':
    'Code in a browser VS Code IDE powered by Microsoft Monaco with multi-file explorer, live HTML/JS preview, ZIP export, and free DeepSeek / GLM AI Copilot.',
  'ui-design-studio':
    'Design interfaces, auto-layout frames, components, vector art, and interactive prototypes locally with FigCraft (.fig, .sketch, .figcraft).',
  'image-watermark-remover':
    'Brush over watermarks, logos, or date stamps on any photo and erase them cleanly on your device.',
  'heic-to-jpg':
    'Convert iPhone HEIC and HEIF photos into standard JPG or PNG images directly in your browser.',
  'xlsx-to-pdf':
    'Convert Excel (.xlsx) and CSV spreadsheets into clean, printable PDF tables locally.',
  'pdf-to-markdown':
    'Convert PDF documents into clean Markdown with automatic headings and paragraphs for AI, Notion, or Obsidian.',
  'pdf-to-excel':
    'Extract tables from PDF files into editable Excel (.xlsx) and CSV spreadsheets locally.',
  'pdf-watermark-remover':
    'Strip text/vector watermarks or scrub faint background stamps from PDF pages locally.',
}
export const KITS: Kit[] = inventory.map((item) => {
  const engine = engineFor(item.slug, item.category)
  if (item.slug === 'meeting-studio') return {
    ...item, engine,
    description: 'Record, transcribe and analyze meetings with AI. Edit transcripts and export notes, decisions and action items.',
    keywords: ['Whisper', 'audio', 'recorder', 'meeting minutes', 'summary', 'subtitles', 'transcription', 'اجتماعات', 'réunion'],
  }
  return { ...item, engine, description: descriptionOverrides[item.slug] ?? descriptions[engine] }
})
export const getKit = (slug: string) => KITS.find((kit) => kit.slug === slug)
export const kitHref = (kit: Pick<Kit, 'category' | 'slug'>) => `/kits/${kit.category}/${kit.slug}`

export const number = (
  key: string,
  label: string,
  value: number,
  min?: number,
  max?: number,
  step?: number,
): KitField => ({ key, label, type: 'number', value: String(value), min, max, step })
export const field = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
export const select = (
  key: string,
  label: string,
  choices: string[],
  value = choices[0]!,
): KitField => ({ key, label, type: 'select', choices, value })

export function kitFields(kit: Kit): KitField[] {
  const s = kit.slug
  if (kit.engine === 'image')
    return [
      number('width', 'Output width (px, 0 = original)', 0, 0, 8192),
      number('height', 'Output height (px, 0 = proportional)', 0, 0, 8192),
      select('format', 'Output format', ['png', 'jpeg', 'webp']),
      number('quality', 'Quality (%)', 85, 1, 100),
      number('amount', 'Effect strength (%)', 50, 0, 100),
      number('rotation', 'Rotation (degrees)', 90, -360, 360),
      field('color', 'Accent color', '#ff6b00', 'color'),
      field('background', 'Background color', '#ffffff', 'color'),
      field('caption', 'Text / caption', 'AIHubTools'),
      number('size', 'Text / border / tile size (px)', 32, 1, 1024),
      select('direction', 'Direction', ['horizontal', 'vertical']),
      number('columns', 'Grid columns', 3, 1, 32),
      select('filter', 'Photo filter', [
        'none',
        'grayscale',
        'sepia',
        'invert',
        'contrast',
        'brightness',
      ]),
      select('redaction', 'Redaction style', ['black', 'blur', 'pixelate']),
      select('flip', 'Flip', ['none', 'horizontal', 'vertical']),
      number('cropX', 'Crop left (%)', 0, 0, 99),
      number('cropY', 'Crop top (%)', 0, 0, 99),
      number('cropWidth', 'Crop width (%)', 100, 1, 100),
      number('cropHeight', 'Crop height (%)', 100, 1, 100),
    ]
  if (kit.engine === 'pdf')
    return [
      field('pages', 'Pages (1,3,5-8; blank = all)', ''),
      number('rotation', 'Rotation (degrees)', 90),
      field('caption', 'Text / watermark / header', 'AIHubTools'),
      number('fontSize', 'Font size', 18, 6, 120),
      field('password', 'Current password (if encrypted)', '', 'password'),
      field('newPassword', 'New password', '', 'password'),
      number('width', 'Page width (points)', 595.28, 36, 14400),
      number('height', 'Page height (points)', 841.89, 36, 14400),
      number('margin', 'Margin / crop inset (points)', 24, 0, 1000),
      number('quality', 'Image quality (%)', 75, 10, 100),
      number('scale', 'Render scale', 1.5, 0.25, 4, 0.25),
      select('parity', 'Pages to extract', ['odd', 'even']),
      number('x', 'Left position / redact X (points)', 40, 0),
      number('y', 'Bottom position / redact Y (points)', 40, 0),
      number('boxWidth', 'Redaction width (points)', 180, 1),
      number('boxHeight', 'Redaction height (points)', 30, 1),
      number('columns', 'Pages per sheet', 2, 2, 16),
    ]
  if (kit.engine === 'data')
    return [
      select('delimiter', 'CSV separator', [',', ';', '|', '\t']),
      field('column', 'Column name / JSON path', ''),
      field('secondColumn', 'Second column', ''),
      field('separator', 'Split / join text', ' '),
      select('order', 'Sort order', ['ascending', 'descending']),
      number('count', 'Generated rows', 10, 1, 10000),
      field('table', 'SQL table name', 'records'),
      number('percentile', 'Percentile', 50, 0, 100),
    ]
  if (kit.engine === 'security')
    return [
      number('length', 'Length', s.includes('pin') ? 6 : 24, 1, 4096),
      number('count', 'How many', 1, 1, 100),
      field('password', 'Password / passphrase', '', 'password'),
      select('algorithm', 'Hash algorithm', ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1']),
      number('digits', 'TOTP digits', 6, 6, 8),
      number('period', 'TOTP period (seconds)', 30, 15, 120),
      field('uppercase', 'Include uppercase', 'true', 'checkbox'),
      field('numbers', 'Include numbers', 'true', 'checkbox'),
      field('symbols', 'Include symbols', 'true', 'checkbox'),
    ]
  if (kit.engine === 'media')
    return [
      number('start', 'Start (seconds)', 0, 0),
      number('duration', 'Duration (seconds)', 10, 0.1, 3600, 0.1),
      number('volume', 'Volume (%)', 100, 0, 400),
      number('speed', 'Speed / tempo', 1, 0.25, 4, 0.25),
      number('frequency', 'Frequency (Hz)', 440, 20, 20000),
      number('endFrequency', 'End frequency / beat (Hz)', 880, 1, 20000),
      number('bpm', 'Beats per minute', 120, 20, 300),
      number('width', 'Output width (px)', 1280, 16, 4096),
      number('height', 'Output height (px)', 720, 16, 4096),
      number('x', 'Crop left (px)', 0, 0),
      number('y', 'Crop top (px)', 0, 0),
      select('rotation', 'Rotation / flip', [
        '90',
        '180',
        '270',
        'flip-horizontal',
        'flip-vertical',
      ]),
      select('format', 'Video format', ['mp4', 'webm']),
      number('quality', 'Video CRF (lower = better)', 28, 0, 51),
      number('frames', 'Number of frames', 8, 1, 100),
      select('noise', 'Noise type', ['white', 'pink', 'brown']),
    ]
  if (kit.engine === 'document')
    return [
      field('business', 'From / business', 'Your business'),
      field('customer', 'To / customer', ''),
      field('reference', 'Document number', '001'),
      field('date', 'Issue date', new Date().toISOString().slice(0, 10)),
      field('currency', 'Currency', 'USD'),
      number('tax', 'Tax (%)', 0, 0, 100),
      field('notes', 'Notes / payment details', '', 'textarea'),
    ]
  if (kit.engine === 'files')
    return [
      field('prefix', 'File name prefix', 'file-'),
      field('find', 'Find in file names', ''),
      field('replace', 'Replace with', ''),
      select('algorithm', 'Hash algorithm', ['SHA-256', 'SHA-512']),
    ]
  if (kit.engine === 'design')
    return [
      field('color', 'Color', '#ff6b00', 'color'),
      field('background', 'Second / background color', '#ffffff', 'color'),
      number('angle', 'Angle (degrees)', 135, 0, 360),
      number('size', 'Size / radius (px)', 24, 0, 2048),
      number('blur', 'Blur (px)', 24, 0, 100),
      number('opacity', 'Opacity (%)', 25, 0, 100),
      number('offsetX', 'Shadow X (px)', 0, -100, 100),
      number('offsetY', 'Shadow Y (px)', 12, -100, 100),
      select('barcode', 'Barcode format', ['CODE128', 'EAN13', 'UPC']),
      field('password', 'Wi-Fi password', '', 'password'),
      select('wifiSecurity', 'Wi-Fi security', ['WPA', 'WEP', 'nopass']),
    ]
  if (kit.engine === 'text')
    return [
      field('find', 'Find / pattern', ''),
      field('replace', 'Replace with', ''),
      number('count', 'Paragraphs / chunk length', s === 'thread-splitter' ? 280 : 3, 1, 10000),
      select('order', 'Sort order', ['ascending', 'descending', 'length']),
      select('case', 'Case style', [
        'title',
        'upper',
        'lower',
        'sentence',
        'camel',
        'pascal',
        'snake',
        'kebab',
      ]),
      field('caseSensitive', 'Case-sensitive matching', 'true', 'checkbox'),
    ]
  if (kit.engine === 'developer')
    return [
      field('pattern', 'Regex pattern', '\\w+'),
      field('flags', 'Regex flags', 'gi'),
      field('replace', 'Replacement / value', ''),
      select('algorithm', 'Hash algorithm', ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1']),
      number('count', 'How many', 1, 1, 1000),
      field('secret', 'JWT HMAC secret', '', 'password'),
      field('table', 'Table / variable name', 'records'),
      field('source', 'Source / UTM source', ''),
      field('medium', 'UTM medium', ''),
      field('campaign', 'UTM campaign', ''),
      field('method', 'HTTP method', 'GET'),
      number('base', 'Number base', 2, 2, 36),
      number('prefix', 'Subnet prefix', 24, 0, 128),
      field('version', 'Version / branch type', '1.0.0'),
      select('bump', 'Version increment', ['patch', 'minor', 'major']),
      select('mode', 'Mode', ['encode', 'decode']),
    ]
  return []
}

export function defaults(kit: Kit): Record<string, string> {
  return Object.fromEntries(kitFields(kit).map((f) => [f.key, f.value]))
}
