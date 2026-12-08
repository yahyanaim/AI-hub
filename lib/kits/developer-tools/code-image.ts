import type { KitInput, KitResult } from '../types'
import { escapeHtml, num, opt } from '../common'

type Theme = {
  background: string
  text: string
  muted: string
  keyword: string
  string: string
  number: string
  title: string
  comment: string
}
export const CODE_IMAGE_THEMES: Record<string, Theme> = {
  midnight: {
    background: '#0f172a',
    text: '#e2e8f0',
    muted: '#64748b',
    keyword: '#c4b5fd',
    string: '#86efac',
    number: '#fdba74',
    title: '#7dd3fc',
    comment: '#94a3b8',
  },
  light: {
    background: '#f8fafc',
    text: '#172033',
    muted: '#64748b',
    keyword: '#7c3aed',
    string: '#15803d',
    number: '#c2410c',
    title: '#0369a1',
    comment: '#64748b',
  },
  ember: {
    background: '#251b24',
    text: '#f5e9df',
    muted: '#af8e97',
    keyword: '#fb923c',
    string: '#bef264',
    number: '#fda4af',
    title: '#fcd34d',
    comment: '#b194a0',
  },
}
const entities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, value: string) =>
    value[0] === '#'
      ? String.fromCodePoint(
          parseInt(
            value.slice(value[1]?.toLowerCase() === 'x' ? 2 : 1),
            value[1]?.toLowerCase() === 'x' ? 16 : 10,
          ),
        )
      : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[value] || value,
  )
function highlightedLines(html: string, theme: Theme): string[][] {
  const lines: string[][] = [[]],
    stack: string[] = [theme.text]
  const token = /<span class="([^"]*)">|<\/span>|([^<]+)/g
  for (const match of html.matchAll(token)) {
    if (match[1] !== undefined) {
      const cls = match[1]
      stack.push(
        /comment/.test(cls)
          ? theme.comment
          : /keyword|built_in|selector-tag|literal|meta/.test(cls)
            ? theme.keyword
            : /string|regexp|attr/.test(cls)
              ? theme.string
              : /number|symbol/.test(cls)
                ? theme.number
                : /title|type|function/.test(cls)
                  ? theme.title
                  : stack[stack.length - 1]!,
      )
      continue
    }
    if (match[0] === '</span>') {
      if (stack.length > 1) stack.pop()
      continue
    }
    const parts = entities(match[2] || '').split('\n')
    parts.forEach((text, index) => {
      if (index) lines.push([])
      if (text)
        lines[lines.length - 1]!.push(
          `<tspan fill="${stack[stack.length - 1]}">${escapeHtml(text)}</tspan>`,
        )
    })
  }
  return lines
}
export async function codeToImage(text: string, input: KitInput): Promise<KitResult> {
  if (text.length > 100000)
    throw new Error('Use up to 100,000 source characters for a code screenshot.')
  const hljs = (await import('highlight.js')).default
  const language = opt(input, 'language', 'auto'),
    themeName = opt(input, 'theme', 'midnight'),
    font = opt(input, 'font', 'monospace')
  const theme = CODE_IMAGE_THEMES[themeName]
  if (!theme || !Object.hasOwn(CODE_IMAGE_THEMES, themeName))
    throw new Error('Choose midnight, light or ember.')
  const fonts: Record<string, string> = {
    monospace: 'monospace',
    courier: 'Courier New, monospace',
    menlo: 'Menlo, Consolas, monospace',
  }
  if (!Object.hasOwn(fonts, font)) throw new Error('Choose a supported code font.')
  if (language !== 'auto' && language !== 'plaintext' && !hljs.getLanguage(language))
    throw new Error('Choose a supported syntax language.')
  const source = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    '),
    raw = source.split('\n')
  if (raw.length > 500) throw new Error('Use up to 500 source lines per screenshot.')
  const highlighted =
    language === 'plaintext'
      ? escapeHtml(source)
      : language === 'auto'
        ? hljs.highlightAuto(source, [
            'javascript',
            'typescript',
            'python',
            'json',
            'css',
            'xml',
            'sql',
            'bash',
            'go',
            'php',
            'yaml',
          ]).value
        : hljs.highlight(source, { language, ignoreIllegals: true }).value
  const lines = highlightedLines(highlighted, theme)
  const fontSize = num(input, 'fontSize', 16),
    padding = num(input, 'padding', 32),
    lineHeight = num(input, 'lineHeight', 1.5),
    radius = num(input, 'radius', 18)
  if (
    fontSize < 8 ||
    fontSize > 40 ||
    padding < 0 ||
    padding > 128 ||
    lineHeight < 1 ||
    lineHeight > 2 ||
    radius < 0 ||
    radius > 64
  )
    throw new Error('Use the supported font, padding, line-height and radius ranges.')
  const numbered = opt(input, 'lineNumbers') === 'true',
    window = opt(input, 'window', 'true') !== 'false',
    title = opt(input, 'title', 'Code')
  const gutter = numbered ? (String(raw.length).length + 2) * fontSize * 0.62 : 0,
    titlebar = window ? 38 : 0
  const columns = raw.reduce(
    (max, line) =>
      Math.max(
        max,
        Array.from(line).reduce(
          (sum, ch) => sum + (ch === '\t' ? 4 : ch.codePointAt(0)! > 0x2fff ? 2 : 1),
          0,
        ),
      ),
    0,
  )
  const width = Math.ceil(Math.max(240, columns * fontSize * 0.62 + padding * 2 + gutter)),
    height = Math.ceil(Math.max(80, lines.length * fontSize * lineHeight + padding * 2 + titlebar))
  if (width > 8192 || height > 8192 || width * height > 24000000)
    throw new Error(
      'This screenshot exceeds the image size limit. Reduce the source, font size or spacing.',
    )
  const rows = lines
    .map((line, index) => {
      const y = padding + titlebar + fontSize + index * fontSize * lineHeight
      return `${numbered ? `<text x="${padding}" y="${y}" fill="${theme.muted}">${index + 1}</text>` : ''}<text xml:space="preserve" x="${padding + gutter}" y="${y}">${line.join('') || ' '}</text>`
    })
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" rx="${radius}" fill="${theme.background}"/>${window ? `<g>${['#fb7185', '#fbbf24', '#34d399'].map((color, n) => `<circle cx="${padding + 6 + n * 18}" cy="${padding + 8}" r="5" fill="${color}"/>`).join('')}<text x="${width / 2}" y="${padding + 12}" text-anchor="middle" fill="${theme.muted}" font-family="system-ui" font-size="12">${escapeHtml(title)}</text></g>` : ''}<g fill="${theme.text}" font-family="${fonts[font]}" font-size="${fontSize}">${rows}</g></svg>`
  const format = opt(input, 'imageFormat', 'svg')
  if (format === 'svg')
    return {
      files: [{ name: 'code.svg', blob: new Blob([svg], { type: 'image/svg+xml' }) }],
      preview: 'image',
    }
  if (!['png', 'jpeg', 'webp'].includes(format)) throw new Error('Choose SVG, PNG, JPEG or WebP.')
  const { loadImage, canvas, ctx, canvasBlob } = await import('../engines/image')
  const image = await loadImage(new Blob([svg], { type: 'image/svg+xml' })),
    output = canvas(width, height)
  ctx(output).drawImage(image, 0, 0)
  return {
    files: [
      {
        name: 'code.' + (format === 'jpeg' ? 'jpg' : format),
        blob: await canvasBlob(output, format, 0.95),
      },
    ],
    preview: 'image',
  }
}
