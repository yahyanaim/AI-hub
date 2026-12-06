import type { Kit, KitField } from './types'
import { calculatorFields } from './engines/calculator'
import { field, kitFields, number, select } from './catalog'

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
export function workspaceFields(kit: Kit): KitField[] {
  if (kit.engine === 'calculator') return calculatorFields(kit.slug)
  if (kit.engine === 'document') return kitFields(kit)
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
  if (kit.engine === 'image' || kit.slug === 'qr-scanner') return 'image/*'
  if (kit.engine === 'pdf')
    return kit.slug === 'images-to-pdf'
      ? 'image/*'
      : kit.slug === 'docx-to-pdf'
        ? '.docx'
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
    'Compile full LaTeX documents locally with pdfLaTeX or XeLaTeX. The first compile downloads about 220 MB of TeX assets. AI editing is available in the Career Advisor.',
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
  'video-speed': 'Changes video speed and removes the audio track.',
  'audio-converter': 'Exports browser-processed audio as uncompressed WAV.',
  'pdf-delete-blank':
    'Detects pages that are almost entirely white. Review the result before deleting the original.',
  'font-pairing': 'Previews a system serif and sans serif pairing with your own text.',
}
