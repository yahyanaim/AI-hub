import { fancyVariants } from './social-text'
import type { Kit, KitField } from './types'
import { calculatorFields } from './engines/calculator'
import { field, kitFields, number, select } from './catalog'
import { mediaParityFields } from './media-parity-fields'
import { developerSecurityFields, updateDeveloperSecurityOption } from './developer-tools/fields'
import { dataParityFields } from './data-parity/fields'
import { documentParityFields } from './document-parity/fields'
import { fileParityFields } from './file-tools/fields'
import { imageParityFields } from './image-parity-fields'
import { pdfParityFields } from './pdf-parity-fields'

const keys = (kit: Kit): string[] => {
  const s = kit.slug
  if (kit.engine === 'image') {
    if (s === 'photo-editor' || s === 'image-transform')
      return [
        'width',
        'height',
        'cropX',
        'cropY',
        'cropWidth',
        'cropHeight',
        'rotation',
        'flip',
        'filter',
        'amount',
        'caption',
        'size',
        'color',
        'format',
        'quality',
      ]
    if (s === 'image-redact')
      return ['redaction', 'cropX', 'cropY', 'cropWidth', 'cropHeight', 'size']
    if (/metadata|exif|dimensions|to-base64|viewer/.test(s)) return []
    if (/color-extractor|image-palette/.test(s)) return []
    if (s === 'image-to-ascii') return ['columns']
    if (s === 'image-split') return ['columns', 'rows']
    if (s === 'gif-maker') return ['width', 'height', 'size']
    if (/rotate|image-transform/.test(s)) return ['rotation', 'width', 'height']
    if (/crop|redact/.test(s))
      return ['cropX', 'cropY', 'cropWidth', 'cropHeight', 'width', 'height']
    if (/stitch|combine/.test(s)) return ['direction', 'width', 'height', 'background']
    if (/sprite|contact-sheet/.test(s)) return ['columns', 'width', 'height', 'background']
    if (/mockup|window-frame|screenshot-studio/.test(s)) return ['width', 'height', 'background']
    if (/meme|caption|text-to-image|watermark|social-image-maker/.test(s))
      return ['caption', 'size', 'color']
    if (/background|gradient|pattern|texture|placeholder|text-favicon/.test(s))
      return ['width', 'height', 'color', 'background', 'size', 'caption']
    if (/remove-background|white-background|green-screen|signature-extractor/.test(s))
      return ['amount', 'color']
    if (/gray|sepia|invert|emboss|edge-detection|sketch|sharpen/.test(s)) return []
    if (
      /filter|effect|image-color|color-blindness|posterize|threshold|duotone|pixel|colorize|grain|blur|gamma|hue|solarize|halftone/.test(
        s,
      )
    )
      return ['amount', 'color', 'background', 'size']
    if (/border|corner|circle/.test(s)) return ['size', 'background']
    if (s === 'image-flip') return ['direction']
    return ['width', 'height', 'quality', 'format']
  }
  if (kit.engine === 'pdf') {
    if (/protect|password|restrict/.test(s)) return ['password', 'newPassword']
    if (s === 'pdf-unlock') return ['password']
    if (
      /merge|interleave|inspector|counter|dimensions|version|fonts|attachments|structure|color-space|viewer|presentation|metadata|size-analyzer|compare/.test(
        s,
      )
    )
      return ['password']
    if (/redact/.test(s)) return ['pages', 'x', 'y', 'boxWidth', 'boxHeight', 'password']
    if (/rotate/.test(s)) return ['pages', 'rotation', 'password']
    if (/resize|margins|crop|n-up|booklet/.test(s))
      return ['pages', 'width', 'height', 'margin', 'columns', 'password']
    if (/text-to-pdf|markdown-to-pdf|html-to-pdf|docx|pptx/.test(s))
      return ['fontSize', 'width', 'height', 'margin']
    if (/watermark|numbers|annotate|sign|editor|header|date|bates/.test(s))
      return ['pages', 'caption', 'fontSize', 'x', 'y', 'boxWidth', 'password']
    if (/images|png|jpg|webp|screenshot|compress/.test(s))
      return ['pages', 'scale', 'quality', 'password']
    if (s === 'pdf-extract-odd-even') return ['parity', 'password']
    return ['pages', 'password']
  }
  if (kit.engine === 'text') {
    if (s === 'find-replace') return ['find', 'replace', 'caseSensitive']
    if (s === 'sort-lines') return ['order']
    if (s === 'case-converter') return ['case']
    if (s === 'lorem-ipsum' || s === 'thread-splitter') return ['count']
    return []
  }
  if (kit.engine === 'data') {
    if (s === 'json-path') return ['column']
    if (s.startsWith('mock-')) return ['count']
    if (s.includes('sql') || s === 'json-to-typescript') return ['table', 'delimiter']
    if (s.startsWith('json-')) return []
    if (s === 'yaml-json') return []
    if (s === 'csv-split-column') return ['delimiter', 'column', 'separator']
    if (s === 'csv-merge-columns') return ['delimiter', 'column', 'secondColumn', 'separator']
    if (s === 'csv-sort-filter') return ['delimiter', 'column', 'order']
    if (s === 'csv-chart') return ['delimiter', 'column']
    if (s === 'csv-delimiter-converter') return ['delimiter', 'separator']
    return ['delimiter']
  }
  if (kit.engine === 'developer') {
    if (s === 'base32-encoder') return ['mode']
    if (s.startsWith('regex-') && s !== 'regex-library' && s !== 'regex-escape')
      return ['pattern', 'flags', 'replace']
    if (s === 'jwt-generator' || s === 'jwt-decoder') return ['secret']
    if (s.includes('hash')) return ['algorithm']
    if (s.includes('uuid') || s.includes('nanoid')) return ['count']
    if (s === 'utm-builder') return ['source', 'medium', 'campaign']
    if (s === 'conventional-commit') return ['method', 'source']
    if (/curl|fetch-generator|axios|httpie|http-client/.test(s)) return ['method']
    if (s.startsWith('semver')) return ['version', 'bump']
    if (s.includes('subnet') || s.includes('cidr') || s.includes('ipv6')) return ['prefix']
    return []
  }
  if (kit.engine === 'security') {
    if (s.includes('encrypt') || s.includes('decrypt')) return ['password']
    if (s === 'file-hash') return ['algorithm']
    if (s === 'totp-generator') return ['digits', 'period']
    if (s === 'secret-generator') return ['count']
    if (s.includes('key-') || s === 'text-redactor' || s === 'jwt-inspect') return []
    return s === 'password-generator' || s === 'random-string'
      ? ['length', 'count', 'uppercase', 'numbers', 'symbols']
      : ['length', 'count']
  }
  if (kit.engine === 'media') {
    if (s === 'audio-spectrogram') return ['start', 'duration']
    if (/inspector/.test(s)) return []
    if (/tone|sweep|binaural/.test(s)) return ['frequency', 'endFrequency', 'duration']
    if (s === 'noise-generator') return ['noise', 'duration']
    if (s === 'metronome') return ['bpm', 'duration']
    if (s === 'dtmf-generator') return ['duration']
    if (/speed|tempo|pitch/.test(s)) return ['speed']
    if (s === 'audio-volume') return ['volume']
    if (s === 'video-rotate') return ['rotation', 'format']
    if (/trim|fade/.test(s)) return ['start', 'duration', 'format']
    if (/frames|thumbnails/.test(s)) return ['start', 'duration', 'frames']
    if (s === 'video-to-gif') return ['start', 'duration', 'width']
    if (/crop/.test(s)) return ['x', 'y', 'width', 'height', 'format']
    if (/resize|compress/.test(s)) return ['width', 'height', 'quality', 'format']
    if (/video-converter|mute-video/.test(s)) return ['format']
    if (s === 'gif-maker-media') return ['width']
    return []
  }
  if (kit.engine === 'design') {
    if (s === 'wifi-qr') return ['password', 'wifiSecurity', 'color', 'background']
    if (s.includes('barcode')) return ['barcode', 'color', 'background']
    if (/qr-generator|vcard-qr|contrast|palette|color-tools/.test(s)) return ['color', 'background']
    if (/svg|font/.test(s)) return []
    return ['color', 'background', 'size', 'blur', 'opacity', 'offsetX', 'offsetY', 'angle']
  }
  if (kit.engine === 'files') return s === 'batch-rename' ? ['prefix', 'find', 'replace'] : []
  return []
}
export function workspaceFields(kit: Kit, options: Record<string, string> = {}): KitField[] {
  if (kit.slug === 'fancy-text-generator')
    return [select('style', 'Unicode style', ['All styles', ...Object.keys(fancyVariants(''))])]
  if (kit.slug === 'pdf-watermark-remover')
    return [
      select('watermarkMode', 'Removal mode', ['smart', 'clean-scan']),
      field('caption', 'Watermark text to remove (optional, for Smart mode)', ''),
      field('pages', 'Pages (1,3,5-8; blank = all)', ''),
      number('quality', 'Scrub strength (Clean-Scan mode, %)', 75, 10, 95),
      field('password', 'Current password (if encrypted)', '', 'password'),
    ]
  if (kit.slug === 'pdf-to-markdown')
    return [
      field('pages', 'Pages (1,3,5-8; blank = all)', ''),
      field('pageBreaks', 'Insert --- divider between pages', 'true', 'checkbox'),
      field('password', 'Current password (if encrypted)', '', 'password'),
    ]
  if (kit.slug === 'pdf-to-excel')
    return [
      field('pages', 'Pages (1,3,5-8; blank = all)', ''),
      field('password', 'Current password (if encrypted)', '', 'password'),
    ]
  if (kit.slug === 'heic-to-jpg')
    return [
      select('format', 'Output format', ['jpeg', 'png']),
      number('quality', 'JPG quality (%)', 92, 10, 100),
    ]
  const override =
    mediaParityFields(kit, options) ||
    developerSecurityFields(kit, options) ||
    dataParityFields(kit, options) ||
    documentParityFields(kit) ||
    fileParityFields(kit, options) ||
    imageParityFields(kit, options) ||
    pdfParityFields(kit, options)
  if (override) return override
  if (kit.engine === 'calculator') return calculatorFields(kit.slug, options)
  if (kit.engine === 'document') return kitFields(kit)
  if (kit.slug === 'font-inspector')
    return [
      field(
        'specimen',
        'Type specimen',
        'The quick brown fox jumps over the lazy dog.\nABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789',
        'textarea',
      ),
      number('fontSize', 'Font size (px)', 42, 8, 160),
      number('letterSpacing', 'Letter spacing (px)', 0, -10, 30, 0.1),
    ]
  if (kit.slug === 'css-blob-generator')
    return [
      field('color', 'Blob color', '#ff6b00', 'color'),
      number('width', 'Width (px)', 260, 16, 2000),
      number('height', 'Height (px)', 260, 16, 2000),
      number('rotation', 'Rotation (degrees)', 0, -360, 360),
      ...[60, 40, 30, 70, 40, 30, 70, 60].map((value, index) =>
        number(
          'radius' + index,
          `${index < 4 ? 'Horizontal' : 'Vertical'} ${['top-left', 'top-right', 'bottom-right', 'bottom-left'][index % 4]} (%)`,
          value,
          0,
          100,
        ),
      ),
    ]
  if (kit.slug === 'palette-generator')
    return [
      field('color', 'Base color', '#ff6b00', 'color'),
      select('mode', 'Palette mode', ['harmony', 'shades', 'tints', 'scale']),
      ...(options.mode === undefined || options.mode === 'harmony'
        ? [
            select('harmony', 'Harmony', [
              'analogous',
              'complementary',
              'split-complementary',
              'triadic',
              'tetradic',
              'monochromatic',
            ]),
          ]
        : []),
      ...((options.mode && options.mode !== 'harmony') || options.harmony === 'monochromatic'
        ? [number('count', 'Colors', 8, 2, 24, 1)]
        : []),
    ]
  if (kit.slug === 'text-shadow-generator')
    return [
      field('color', 'Text color', '#ff6b00', 'color'),
      field('background', 'Shadow color', '#1f2937', 'color'),
      select('preset', 'Shadow style', ['custom', '3d', 'neo-brutal']),
      ...(options.preset === '3d'
        ? [number('depth', '3D depth', 8, 1, 40, 1)]
        : [
            number('offsetX', 'Shadow X (px)', 2, -200, 200),
            number('offsetY', 'Shadow Y (px)', 4, -200, 200),
            number('blur', 'Blur (px)', 6, 0, 200),
            number('opacity', 'Opacity (%)', 50, 0, 100),
            {
              ...field('layers', 'Shadow layers (optional JSON)', '', 'textarea'),
              hint: 'Example: [{"x":1,"y":2,"blur":3,"color":"#000000","opacity":0.4}]',
            },
          ]),
    ]
  if (kit.slug === 'neumorphism-generator')
    return [
      field('color', 'Surface color', '#e0e5ec', 'color'),
      select('surface', 'Surface', ['flat', 'concave', 'convex', 'pressed']),
      select('light', 'Light source', ['top-left', 'top-right', 'bottom-right', 'bottom-left']),
      number('size', 'Corner radius (px)', 24, 0, 256),
      number('distance', 'Shadow distance (px)', 12, 0, 100),
      number('blur', 'Shadow blur (px)', 24, 0, 200),
      number('intensity', 'Shadow intensity (%)', 20, 0, 100),
    ]
  if (kit.slug === 'css-button-generator')
    return [
      select('variant', 'Button style', ['solid', 'outline', 'soft', 'neo-brutal']),
      field('color', 'Primary color', '#ff6b00', 'color'),
      field('background', 'Label color', '#ffffff', 'color'),
      number('size', 'Corner radius (px)', 12, 0, 256),
      number('fontSize', 'Font size (px)', 16, 8, 100),
      number('paddingX', 'Horizontal padding (px)', 24, 0, 120),
      number('paddingY', 'Vertical padding (px)', 12, 0, 120),
    ]
  if (kit.slug === 'font-pairing')
    return [
      select('headingFont', 'Heading font', [
        'Georgia',
        'Arial',
        'Times New Roman',
        'Courier New',
        'Verdana',
        'Trebuchet MS',
        'system-ui',
      ]),
      select('bodyFont', 'Body font', [
        'system-ui',
        'Arial',
        'Georgia',
        'Verdana',
        'Trebuchet MS',
        'Times New Roman',
        'Courier New',
      ]),
      number('headingSize', 'Heading size (px)', 42, 12, 160),
      number('bodySize', 'Body size (px)', 17, 8, 72),
      number('lineHeight', 'Body line height', 1.7, 1, 3, 0.1),
    ]
  if (kit.slug === 'find-replace')
    return [
      field('find', 'Find', ''),
      field('replace', 'Replace with', ''),
      select('mode', 'Search mode', ['literal', 'regex']),
      { ...field('caseSensitive', 'Case sensitive', 'true', 'checkbox') },
      ...(options.mode === 'regex' ? [field('flags', 'Regex flags', 'g')] : []),
    ]
  if (kit.slug === 'sql-formatter')
    return [
      select('dialect', 'SQL dialect', [
        'sql',
        'postgresql',
        'mysql',
        'mariadb',
        'sqlite',
        'transactsql',
        'bigquery',
        'snowflake',
        'redshift',
        'plsql',
        'db2',
        'hive',
        'spark',
        'trino',
      ]),
    ]
  if (kit.slug === 'yaml-formatter') return [select('format', 'Output format', ['yaml', 'json'])]
  if (kit.slug === 'unicode-converter')
    return [
      select('direction', 'Direction', ['auto', 'encode', 'decode']),
      select('unicodeFormat', 'Notation', ['code-points', 'javascript']),
    ]
  if (kit.slug === 'smart-quotes') return [select('mode', 'Output quotes', ['straight', 'curly'])]
  if (kit.slug === 'line-numbers')
    return [
      select('mode', 'Line numbers', ['add', 'remove']),
      ...(options.mode === 'remove' ? [] : [number('start', 'Starting number', 1, 0, 1000000, 1)]),
    ]
  if (kit.slug === 'lorem-ipsum')
    return [
      select('mode', 'Generate', ['paragraphs', 'sentences', 'words']),
      number('count', 'How many', 3, 1, 10000, 1),
    ]
  if (kit.slug === 'uuid-generator')
    return [
      select('uuidVersion', 'UUID version', ['v4', 'v7']),
      number('count', 'How many', 1, 1, 1000, 1),
    ]
  if (kit.slug === 'nanoid-generator')
    return [
      number('count', 'How many', 1, 1, 1000, 1),
      number('length', 'ID length', 21, 1, 1024, 1),
      field(
        'alphabet',
        'Alphabet',
        '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-',
      ),
    ]
  if (kit.slug === 'hash-generator')
    return [
      select('mode', 'Hash mode', ['hash', 'hmac']),
      select('algorithm', 'Algorithm', ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1']),
      ...(options.mode === 'hmac' ? [field('secret', 'HMAC key', '', 'password')] : []),
    ]
  if (kit.slug === 'base64') return [select('mode', 'Output', ['base64', 'data-url'])]
  if (kit.slug === 'base64-decode')
    return [
      select('mode', 'Decode to', ['text', 'file']),
      ...(options.mode === 'file' ? [field('filename', 'Download filename', 'decoded.bin')] : []),
    ]
  if (kit.slug === 'gradient-generator')
    return [
      select('gradientType', 'Gradient', ['linear', 'radial', 'conic']),
      {
        ...field(
          'stops',
          'Color stops (HEX color and optional % per line)',
          '#ff6b00 0%\n#ffffff 100%',
          'textarea',
        ),
        hint: 'Add 2–24 stops, e.g. #ff6b00 0% and #ffffff 100%.',
      },
      ...(options.gradientType === 'radial'
        ? []
        : [number('angle', 'Angle (degrees)', 135, -360, 360)]),
      ...(['radial', 'conic'].includes(options.gradientType || '')
        ? [
            number('positionX', 'Center X (%)', 50, 0, 100),
            number('positionY', 'Center Y (%)', 50, 0, 100),
          ]
        : []),
      ...(options.gradientType === 'radial'
        ? [select('shape', 'Shape', ['ellipse', 'circle'])]
        : []),
    ]
  if (kit.slug === 'border-radius')
    return [
      field('color', 'Preview color', '#ff6b00', 'color'),
      select('unit', 'Radius unit', ['px', '%']),
      ...['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((key, index) =>
        number(
          key,
          ['Top left', 'Top right', 'Bottom right', 'Bottom left'][index]!,
          24,
          0,
          options.unit === '%' ? 100 : 2048,
        ),
      ),
    ]
  if (kit.slug === 'css-shadow')
    return [
      field('background', 'Preview color', '#ffffff', 'color'),
      field('color', 'Shadow color', '#0f172a', 'color'),
      number('size', 'Corner radius (px)', 24, 0, 2048),
      number('offsetX', 'Shadow X (px)', 0, -2048, 2048),
      number('offsetY', 'Shadow Y (px)', 12, -2048, 2048),
      number('blur', 'Blur (px)', 24, 0, 2048),
      number('spread', 'Spread (px)', 0, -2048, 2048),
      number('opacity', 'Opacity (%)', 25, 0, 100),
      {
        ...field('layers', 'Multiple shadows (optional JSON array)', '', 'textarea'),
        hint: 'Overrides the single shadow. Example: [{"x":0,"y":8,"blur":16,"color":"#000000","opacity":0.2},{"x":0,"y":2,"blur":4,"opacity":0.1}]',
      },
    ]
  if (kit.slug === 'audio-converter' || kit.slug === 'extract-audio')
    return [
      select('bitDepth', 'PCM bit depth', ['16', '24', '32']),
      {
        ...field('sampleRate', 'Sample rate (Hz or original)', 'original'),
        hint: 'Keep original, or enter 8,000–192,000 Hz, e.g. 44100 or 48000.',
      },
      ...(kit.slug === 'extract-audio'
        ? [
            field('trim', 'Trim and fade a clip', 'false', 'checkbox'),
            ...(options.trim === 'true'
              ? [
                  number('start', 'Clip start (seconds)', 0, 0, 86400, 0.1),
                  number('duration', 'Clip duration (seconds)', 10, 0.01, 86400, 0.1),
                  number('fadeIn', 'Fade in (seconds)', 0, 0, 60, 0.1),
                  number('fadeOut', 'Fade out (seconds)', 0, 0, 60, 0.1),
                ]
              : []),
          ]
        : []),
    ]
  if (['audio-speed', 'audio-tempo', 'audio-pitch', 'video-speed'].includes(kit.slug))
    return [
      ...(kit.slug === 'audio-pitch'
        ? [select('pitchMode', 'Pitch input', ['ratio', 'semitones'])]
        : []),
      ...(kit.slug === 'audio-pitch' && options.pitchMode === 'semitones'
        ? [number('semitones', 'Semitone shift', 0, -24, 24, 1)]
        : [
            number(
              'speed',
              kit.slug === 'audio-pitch'
                ? 'Pitch ratio (duration stays the same)'
                : kit.slug === 'audio-tempo' || kit.slug === 'video-speed'
                  ? 'Speed (audio pitch stays the same)'
                  : 'Speed and pitch ratio',
              1,
              0.25,
              4,
              0.05,
            ),
          ]),
      ...(kit.slug === 'video-speed' ? [select('format', 'Video format', ['mp4', 'webm'])] : []),
    ]
  const selected = keys(kit)
  return [...kitFields(kit), number('rows', 'Grid rows', 3, 1, 32)]
    .filter((f) => selected.includes(f.key))
    .map((f) => {
      if (kit.slug === 'conventional-commit' && f.key === 'method')
        return select('method', 'Commit type', [
          'feat',
          'fix',
          'docs',
          'style',
          'refactor',
          'perf',
          'test',
          'build',
          'ci',
          'chore',
          'revert',
        ])
      if (kit.slug === 'passphrase-generator' && f.key === 'length')
        return number('length', 'Words per passphrase', 8, 4, 24)
      if ((kit.slug === 'random-hex' || kit.slug === 'random-base64') && f.key === 'length')
        return number('length', 'Random bytes', 24, 1, 4096)
      if (kit.slug === 'binaural-beats' && f.key === 'endFrequency')
        return number('endFrequency', 'Beat difference (Hz)', 10, 1, 40)
      if (['audio-speed', 'audio-tempo', 'audio-pitch'].includes(kit.slug) && f.key === 'speed')
        return number('speed', 'Speed / pitch ratio', 1, 0.5, 2, 0.1)
      if (kit.slug === 'image-to-ascii' && f.key === 'columns')
        return number('columns', 'Characters per line', 80, 8, 160)
      if (kit.slug === 'gif-maker' && f.key === 'size')
        return number('size', 'Frame delay (milliseconds)', 200, 20, 10000)
      if ((kit.slug === 'photo-editor' || kit.slug === 'image-transform') && f.key === 'rotation')
        return number('rotation', 'Rotation (degrees)', 0, -360, 360)
      if (kit.slug === 'photo-editor' && f.key === 'caption')
        return field('caption', 'Add text (optional)', '')
      if (kit.slug === 'csv-delimiter-converter' && f.key === 'separator')
        return field('separator', 'New separator', ';')
      return f
    })
}
/** Keep dependent selectors valid when the chosen unit family changes. */
export function updateKitOption(
  kit: Kit,
  current: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  const next = updateDeveloperSecurityOption(current, key, value)
  if (kit.slug === 'unit-converter' && key === 'family') {
    for (const item of calculatorFields(kit.slug, next))
      if (item.key === 'from' || item.key === 'to') next[item.key] = item.value
  }
  return next
}
export function acceptsFiles(kit: Kit): boolean {
  if (
    [
      'tone-generator',
      'noise-generator',
      'metronome',
      'frequency-sweep',
      'binaural-beats',
      'dtmf-generator',
      'text-favicon',
      'placeholder-image',
      'background-generator',
      'mesh-gradient-generator',
      'pattern-generator',
      'noise-texture-generator',
      'css-pattern-generator',
    ].includes(kit.slug)
  )
    return false
  return (
    ['image', 'pdf', 'data', 'files', 'media'].includes(kit.engine) ||
    /file-hash|encrypt-file|decrypt-file|font-inspector|qr-scanner/.test(kit.slug) ||
    ['base64', 'hash-generator', 'svg-tools', 'svg-inspector', 'svg-optimizer'].includes(kit.slug)
  )
}
export function fileAccept(kit: Kit): string | undefined {
  if (kit.slug === 'heic-to-jpg') return '.heic,.heif,image/heic,image/heif,image/*'
  if (kit.engine === 'image' || kit.slug === 'qr-scanner') return 'image/*'
  if (kit.engine === 'pdf')
    return kit.slug === 'images-to-pdf'
      ? 'image/*'
      : kit.slug === 'docx-to-pdf'
        ? '.docx'
        : kit.slug === 'xlsx-to-pdf'
          ? '.xlsx,.csv,.tsv'
          : kit.slug === 'pptx-to-pdf'
            ? '.pptx'
            : kit.slug === 'pdf-sign'
              ? 'application/pdf,image/*'
              : kit.slug.includes('text-to') ||
                  kit.slug === 'markdown-to-pdf' ||
                  kit.slug === 'html-to-pdf'
                ? '.txt,.md,.html'
                : 'application/pdf'
  if (kit.engine === 'media')
    return kit.slug === 'gif-maker-media' ? 'image/*' : 'audio/*,video/*,image/gif'
  return undefined
}
export function inputLabel(kit: Kit): string {
  if (kit.engine === 'document') return 'Items — one per line: Description | Quantity | Unit price'
  if (kit.slug === 'vcard-qr') return 'Name, phone and email — one per line'
  if (kit.slug === 'wifi-qr') return 'Wi-Fi network name (SSID)'
  if (kit.slug === 'http-client') return 'Endpoint URL (the endpoint receives your request)'
  if (kit.slug.includes('regex')) return 'Text to search'
  if (kit.engine === 'calculator')
    return 'Numbers / expression (separate values with commas or new lines)'
  if (kit.engine === 'data')
    return kit.slug.startsWith('json') || kit.slug.includes('mock')
      ? 'JSON input'
      : 'CSV / structured data'
  return 'Input'
}
export const KIT_NOTES: Record<string, string> = {
  'pptx-to-pdf':
    'Exports slide text to PDF. Original layouts, images, charts and animations are not reproduced.',
  'docx-to-pdf':
    'Exports document text to PDF. Complex Word layouts, headers and tables are not preserved.',
  'html-to-pdf': 'Creates a text PDF from HTML. Scripts and remote resources are not loaded.',
  'markdown-to-pdf': 'Exports Markdown as a readable text PDF. Complex formatting is simplified.',
  'latex-editor':
    'Upload a PDF to edit in LaTeX while keeping the original PDF style, layout, and fonts by default (or switch to Plain LaTeX article). The first compile downloads about 220 MB of TeX assets.',
  'remove-background':
    'Removes a selected solid color. For photographic backgrounds, use a dedicated background removal tool.',
  'image-color-blindness':
    'Approximate deuteranopia simulation; not a diagnostic or accessibility certification.',
  'color-blindness-simulator':
    'Approximate deuteranopia simulation; use Contrast Checker for numerical contrast ratios.',
  'pdf-sign':
    'Adds a visual signature from text or a second image file. Does not create a certificate-based digital signature.',
  'pdf-compress':
    'Exports selected pages as compressed images inside a PDF. Text, forms and links are flattened; file size may increase for already optimized PDFs.',
  'pdf-redact':
    'Rasterizes exported pages after covering the specified rectangle, removing the covered source content. Verify every exported page before sharing.',
  'pdf-unlock': 'Enter the current password for an encrypted document.',
  'pdf-restrict':
    'PDF permissions depend on reader support. Set an owner password to change restrictions later.',
  'http-client':
    'Sends a request directly to the endpoint you enter. Cross-origin requests require the endpoint to allow CORS. Browser restrictions cannot be bypassed.',
  'video-speed':
    'Changes video speed while preserving audio and its pitch, when an audio track is present.',
  'audio-converter': 'Exports WAV with your chosen 16, 24 or 32-bit PCM depth and sample rate.',
  'pdf-delete-blank':
    'Detects pages that are almost entirely white. Review the result before deleting the original.',
  'font-pairing': 'Previews a system serif and sans serif pairing with your own text.',
  'pdf-watermark-remover':
    'Smart mode strips text/vector watermark layers while preserving selectable text. Use Clean-Scan mode for flattened or faint gray watermarks.',
  'esign-studio':
    'Embeds visual electronic signatures and custom stamps locally in your browser. Does not create a cryptographic certificate signature.',
  'heic-to-jpg': 'Decodes iPhone HEIC/HEIF photos locally in your browser with zero uploads.',
}
