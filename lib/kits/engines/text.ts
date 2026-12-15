import { fancyVariants, camelHashtags, socialCounts } from '../social-text'
import type { KitInput, KitResult } from '../types'
import { escapeHtml, inputText, num, opt, shuffle, textResult } from '../common'
import { textWords as words, sentenceMetrics, paragraphMetrics, lineMetrics } from '../text-metrics'

const parts = (text: string) =>
  text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .match(/[\p{L}\p{N}]+/gu)
    ?.map((s) => s.toLowerCase()) || []
const title = (text: string) =>
  text.replace(
    /\p{L}[\p{L}\p{M}'’]*/gu,
    (word) => word[0]!.toUpperCase() + word.slice(1).toLowerCase(),
  )
const sentence = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[.!?]\s+)(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase())
const caseConvert = (text: string, style: string) => {
  const p = parts(text)
  switch (style) {
    case 'upper':
      return text.toUpperCase()
    case 'lower':
      return text.toLowerCase()
    case 'sentence':
      return sentence(text)
    case 'camel':
      return p.map((v, i) => (i ? title(v) : v)).join('')
    case 'pascal':
      return p.map(title).join('')
    case 'snake':
      return p.join('_')
    case 'constant':
      return p.join('_').toUpperCase()
    case 'kebab':
      return p.join('-')
    case 'dot':
      return p.join('.')
    case 'path':
      return p.join('/')
    default:
      return title(text)
  }
}
function styled(text: string, start: number, upperStart = start + 26, digitStart?: number) {
  return Array.from(text, (c) =>
    /[a-z]/.test(c)
      ? String.fromCodePoint(start + c.charCodeAt(0) - 97)
      : /[A-Z]/.test(c)
        ? String.fromCodePoint(upperStart + c.charCodeAt(0) - 65)
        : digitStart && /\d/.test(c)
          ? String.fromCodePoint(digitStart + Number(c))
          : c,
  ).join('')
}
const handlers: Record<string, (t: string, i: KitInput) => unknown> = {
  'word-counter': (t) => `${words(t).length} words`,
  'character-counter': (t) => ({
    characters: Array.from(t).length,
    withoutWhitespace: Array.from(t.replace(/\s/g, '')).length,
    bytesUTF8: new TextEncoder().encode(t).length,
  }),
  'reading-time': (t) => ({
    words: words(t).length,
    readingMinutes: +(words(t).length / 200).toFixed(2),
    speakingMinutes: +(words(t).length / 130).toFixed(2),
  }),
  'text-analyzer': (t) => ({
    words: words(t).length,
    characters: Array.from(t).length,
    sentences: t.match(/[^.!?]+(?:[.!?]+|$)/g)?.filter((v) => v.trim()).length || 0,
    paragraphs: t.split(/\n\s*\n/).filter((v) => v.trim()).length,
    lines: t ? t.split('\n').length : 0,
    readingMinutes: +(words(t).length / 200).toFixed(2),
  }),
  'sentence-counter': sentenceMetrics,
  'paragraph-counter': paragraphMetrics,
  'line-counter': lineMetrics,
  'text-cleaner': (t) =>
    [
      ...new Set(
        t
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ].join('\n'),
  'remove-duplicate-lines': (t) => [...new Set(t.split('\n'))].join('\n'),
  'sort-lines': (t, i) =>
    t
      .split('\n')
      .sort((a, b) =>
        opt(i, 'order') === 'length'
          ? a.length - b.length
          : opt(i, 'order') === 'descending'
            ? b.localeCompare(a, undefined, { numeric: true })
            : a.localeCompare(b, undefined, { numeric: true }),
      )
      .join('\n'),
  'reverse-lines': (t) => t.split('\n').reverse().join('\n'),
  'shuffle-lines': (t) => shuffle(t.split('\n')).join('\n'),
  'remove-empty-lines': (t) =>
    t
      .split('\n')
      .filter((v) => v.trim())
      .join('\n'),
  'trim-whitespace': (t) =>
    t
      .split('\n')
      .map((v) => v.trim())
      .join('\n')
      .trim(),
  'remove-extra-spaces': (t) => t.replace(/[^\S\n]+/g, ' ').replace(/^ +| +$/gm, ''),
  'extract-urls': (t) => [...new Set(t.match(/https?:\/\/[^\s<>"']+/g) || [])].join('\n'),
  'extract-emails': (t) =>
    [...new Set(t.match(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g) || [])].join('\n'),
  'extract-hashtags': (t) => [...new Set(t.match(/#[\p{L}\p{N}_]+/gu) || [])].join('\n'),
  'extract-mentions': (t) => [...new Set(t.match(/@[\p{L}\p{N}_.]+/gu) || [])].join('\n'),
  'extract-numbers': (t) => (t.match(/[-+]?\d+(?:[.,]\d+)?/g) || []).join('\n'),
  'extract-phone-numbers': (t) => (t.match(/\+?\d[\d ()-]{6,}\d/g) || []).join('\n'),
  'strip-html-tags': (t) =>
    t
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ''),
  'smart-quotes': (t, i) =>
    opt(i, 'mode', 'straight') === 'curly'
      ? t
          .replace(/(^|[\s(])"/g, '$1“')
          .replace(/"/g, '”')
          .replace(/(^|[\s(])'/g, '$1‘')
          .replace(/'/g, '’')
      : t.replace(/[“”„‟]/g, '"').replace(/[‘’‚‛]/g, "'"),
  'line-numbers': (t, i) => {
    if (opt(i, 'mode', 'add') === 'remove')
      return t
        .split('\n')
        .map((line) => line.replace(/^\s*\d+(?:[.:)][ \t]?|[ \t]{1,2})/, ''))
        .join('\n')
    const start = num(i, 'start', 1)
    if (!Number.isSafeInteger(start) || start < 0 || start > 1_000_000)
      throw new Error('Start numbering at a whole number between 0 and 1,000,000.')
    return t
      .split('\n')
      .map((line, index) => `${start + index}  ${line}`)
      .join('\n')
  },
  'whitespace-visualizer': (t) => t.replace(/ /g, '·').replace(/\t/g, '→   ').replace(/\n/g, '↵\n'),
  'find-replace': (t, i) => {
    const f = opt(i, 'find')
    if (!f) throw new Error('Enter text to find.')
    if (opt(i, 'mode', 'literal') === 'regex') {
      let flags = opt(i, 'flags', 'g')
      if (!/^[dgimsuvy]*$/.test(flags))
        throw new Error('Use valid JavaScript regular-expression flags.')
      if (opt(i, 'caseSensitive') === 'false' && !flags.includes('i')) flags += 'i'
      return t.replace(new RegExp(f, flags), opt(i, 'replace'))
    }
    return opt(i, 'caseSensitive') === 'false'
      ? t.replace(new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), () =>
          opt(i, 'replace'),
        )
      : t.split(f).join(opt(i, 'replace'))
  },
  'case-converter': (t, i) => caseConvert(t, opt(i, 'case')),
  'slug-generator': (t) => parts(t.normalize('NFKD').replace(/\p{M}/gu, '')).join('-'),
  'markdown-toc': (t) =>
    t
      .split('\n')
      .flatMap((line) => {
        const m = /^(#{1,6})\s+(.+)/.exec(line)
        return m ? [`${'  '.repeat(m[1]!.length - 1)}- [${m[2]}](#${parts(m[2]!).join('-')})`] : []
      })
      .join('\n'),
  'markdown-link-extractor': async (t) => {
    const { marked } = await import('marked')
    const tokens = marked.lexer(t)
    const links: string[][] = []
    marked.walkTokens(tokens, (token) => {
      if ((token.type === 'link' || token.type === 'image') && typeof token.href === 'string')
        links.push([token.type, String(token.text || ''), token.href])
      if (links.length > 50000) throw new Error('Extract up to 50,000 links at a time.')
    })
    for (const [label, definition] of Object.entries(tokens.links)) {
      links.push(['reference', label, definition.href])
      if (links.length > 50000) throw new Error('Extract up to 50,000 links at a time.')
    }
    return [['Type', 'Text', 'URL'], ...links]
      .map((row) => row.map((value) => value.replace(/[\t\r\n]/g, ' ')).join('\t'))
      .join('\n')
  },
  'markdown-formatter': (t) =>
    t
      .split('\n')
      .map((v) => v.replace(/\s+$/, '').replace(/^(#{1,6})\s*/, '$1 '))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n',
  'html-to-markdown': (t) =>
    t
      .replace(
        /<h([1-6])[^>]*>(.*?)<\/h\1>/gis,
        (_, n: string, text: string) => '\n' + '#'.repeat(Number(n)) + ' ' + text + '\n',
      )
      .replace(/<(strong|b)>(.*?)<\/\1>/gis, '**$2**')
      .replace(/<(em|i)>(.*?)<\/\1>/gis, '*$2*')
      .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gis, '[$2]($1)')
      .replace(/<li[^>]*>(.*?)<\/li>/gis, '- $1\n')
      .replace(/<\/?(?:p|div|br)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  'duplicate-word-finder': (t) => {
    const counts = new Map<string, number>()
    for (const w of words(t.toLowerCase())) counts.set(w, (counts.get(w) || 0) + 1)
    return Object.fromEntries([...counts].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]))
  },
  'repeated-phrase-finder': (t) => {
    const w = words(t.toLowerCase())
    const counts = new Map<string, number>()
    for (let n = 2; n <= 5; n++)
      for (let x = 0; x <= w.length - n; x++) {
        const p = w.slice(x, x + n).join(' ')
        counts.set(p, (counts.get(p) || 0) + 1)
      }
    return Object.fromEntries(
      [...counts]
        .filter(([, c]) => c > 1)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 100),
    )
  },
  'lorem-ipsum': (_, i) => {
    const count = num(i, 'count', 3),
      mode = opt(i, 'mode', 'paragraphs'),
      paragraph =
        'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer vitae justo et erat interdum tincidunt. Nulla facilisi. Sed posuere, quam non aliquam tincidunt, lectus sem consequat felis, vitae consequat sapien arcu at lorem.'
    if (!Number.isSafeInteger(count) || count < 1 || count > 10000)
      throw new Error('Choose between 1 and 10,000 paragraphs, sentences or words.')
    if (mode === 'words') {
      const words = paragraph.split(/\s+/)
      return Array.from({ length: count }, (_, index) => words[index % words.length]).join(' ')
    }
    if (mode === 'sentences') {
      const sentences = paragraph.match(/[^.!?]+[.!?]/g)!.map((sentence) => sentence.trim())
      return Array.from({ length: count }, (_, index) => sentences[index % sentences.length]).join(
        ' ',
      )
    }
    return Array.from({ length: count }, () => paragraph).join('\n\n')
  },
  'social-character-counter': socialCounts,
  'caption-formatter': (t) => t.trim().replace(/\n\s*\n/g, '\n\u2800\n'),
  'line-break-formatter': (t) => t.trim().replace(/\n\s*\n/g, '\n\u2800\n'),
  'hashtag-formatter': camelHashtags,
  'thread-splitter': (t, i) => {
    const length = Math.max(20, Math.min(10000, num(i, 'count', 280))) - 12
    const chunks: string[] = []
    let current = ''
    for (const word of t.split(/\s+/)) {
      if (current && (current + ' ' + word).length > length) {
        chunks.push(current)
        current = ''
      }
      if (word.length > length) {
        if (current) {
          chunks.push(current)
          current = ''
        }
        for (let x = 0; x < word.length; x += length) chunks.push(word.slice(x, x + length))
      } else current += (current ? ' ' : '') + word
    }
    if (current) chunks.push(current)
    return chunks.map((v, n) => `${n + 1}/${chunks.length}\n${v}`).join('\n\n')
  },
  'bold-text-generator': (t) => styled(t, 0x1d41a, 0x1d400, 0x1d7ce),
  'fancy-text-generator': (t, i) => {
    const variants = fancyVariants(t)
    return opt(i, 'style', 'All styles') === 'All styles'
      ? variants
      : variants[opt(i, 'style')] || variants.Bold
  },
  'italic-text-generator': (t) => styled(t, 0x1d622, 0x1d608),
  'cursive-text-generator': (t) => styled(t, 0x1d4ea, 0x1d4d0),
  'strikethrough-text': (t) => Array.from(t, (c) => c + '\u0336').join(''),
  'bubble-text': (t) =>
    Array.from(t, (c) =>
      /[a-z]/.test(c)
        ? String.fromCodePoint(0x24d0 + c.charCodeAt(0) - 97)
        : /[A-Z]/.test(c)
          ? String.fromCodePoint(0x24b6 + c.charCodeAt(0) - 65)
          : c,
    ).join(''),
  'small-caps-text': (t) =>
    Array.from(t.toLowerCase(), (c) => {
      const n = 'abcdefghijklmnopqrstuvwxyz'.indexOf(c)
      return n >= 0 ? Array.from('ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ')[n] : c
    }).join(''),
  'upside-down-text': (t) =>
    Array.from(t.toLowerCase(), (c) => {
      const n = 'abcdefghijklmnopqrstuvwxyz!?'.indexOf(c)
      return n >= 0 ? Array.from('ɐqɔpǝɟƃɥıɾʞlɯuodbɹsʇnʌʍxʎz¡¿')[n] : c
    })
      .reverse()
      .join(''),
  'fancy-to-plain-text': (t) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''),
}
for (const [slug, style] of Object.entries({
  'camel-case': 'camel',
  'pascal-case': 'pascal',
  'snake-case': 'snake',
  'kebab-case': 'kebab',
  'constant-case': 'constant',
  'dot-case': 'dot',
  'path-case': 'path',
  lowercase: 'lower',
  uppercase: 'upper',
  'title-case': 'title',
  'sentence-case': 'sentence',
}))
  handlers[slug] = (t) => caseConvert(t, style)

export const TEXT_SLUGS = [
  ...Object.keys(handlers),
  'text-diff',
  'markdown-diff',
  'markdown-editor',
  'markdown-preview',
  'markdown-to-html',
  'latex-editor',
  'word-editor',
]
export async function runText(slug: string, input: KitInput): Promise<KitResult> {
  const text = await inputText(input)
  if (handlers[slug]) return textResult(await handlers[slug]!(text, input))
  if (slug === 'text-diff' || slug === 'markdown-diff') {
    const a = text.split('\n')
    const b = input.secondary.split('\n')
    // Bounded line diff avoids quadratic memory growth on large documents.
    const output: string[] = []
    let x = 0,
      y = 0
    while (x < a.length || y < b.length) {
      if (x < a.length && y < b.length && a[x] === b[y]) {
        output.push('  ' + a[x++])
        y++
      } else if (x < a.length && b.slice(y, y + 50).includes(a[x]!)) output.push('+ ' + b[y++])
      else if (y < b.length && a.slice(x, x + 50).includes(b[y]!)) output.push('- ' + a[x++])
      else {
        if (x < a.length) output.push('- ' + a[x++])
        if (y < b.length) output.push('+ ' + b[y++])
      }
    }
    return textResult(output.join('\n'))
  }
  if (slug.startsWith('markdown-')) {
    if (slug === 'markdown-to-html') {
      const { marked } = await import('marked')
      return textResult(await marked.parse(escapeHtml(text)))
    }
    return { markdown: text, text }
  }
  if (slug === 'word-editor') {
    const html = `<p>${escapeHtml(text).replace(/\n+/g, '</p><p>')}</p>`
    return { html, text }
  }
  if (slug === 'latex-editor') {
    const katex = await import('katex')
    const html = katex.renderToString(text, {
      displayMode: true,
      throwOnError: true,
      output: 'mathml',
      trust: false,
    })
    return { html, text: html }
  }
  throw new Error(`Unknown text operation: ${slug}`)
}
