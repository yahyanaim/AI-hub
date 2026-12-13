import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import { MAX_SOURCE_BYTES, type LatexFile } from './project'

// Keep untouched glyphs, graphics and photos as PDF objects. Only draw a replacement
// when the user changes a run in main.tex. The original text remains in the PDF.
const macros = String.raw`% Reference data for main.tex. Edit the text in main.tex, not this file.
\newsavebox{\PDFBox}
\newcommand{\PDFPage}[2]{%
  \def\PDFEdits{#2}%
  \includepdf[pages=#1,fitpaper=true,%
    picturecommand={\setlength{\unitlength}{1bp}\PDFEdits}]{original.pdf}%
}
\newcommand{\PDFText}[2]{%
  \def\PDFNew{#2}%
  \expandafter\ifx\csname PDFOriginal#1\endcsname\PDFNew
  \else
    \csname PDFDraw#1\endcsname
  \fi
}
% ID, baseline, angle, size, width, style, ink, background, original text
\newcommand{\PDFRef}[9]{%
  \expandafter\def\csname PDFOriginal#1\endcsname{#9}%
  \expandafter\def\csname PDFDraw#1\endcsname{%
    \put(#2){\rotatebox{#3}{\makebox[0pt][l]{\smash{%
      \fontsize{#4bp}{#4bp}\selectfont#6%
      \makebox[0pt][l]{\color[HTML]{#8}\rule[-.25em]{#5bp}{1.1em}}%
      \color[HTML]{#7}\sbox{\PDFBox}{\PDFNew}%
      \ifdim\wd\PDFBox>#5bp\relax
        \resizebox{#5bp}{!}{\usebox{\PDFBox}}%
      \else\usebox{\PDFBox}\fi
    }}}}%
  }%
}
`

// Bound raster work per page. The sampled bitmap never goes into the project.
async function samplePage(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 })
  const scale = Math.min(2, 1400 / Math.max(viewport.width, viewport.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width * scale)
  canvas.height = Math.ceil(viewport.height * scale)
  try {
    const context = canvas.getContext('2d')
    if (!context) return
    await page.render({ canvasContext: context, viewport: page.getViewport({ scale }) }).promise
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
    return { data, width, height, scale }
  } finally {
    canvas.width = canvas.height = 0
  }
}

function colors(
  sample: Awaited<ReturnType<typeof samplePage>>,
  x: number,
  top: number,
  angle: number,
  width: number,
  size: number,
) {
  if (!sample) return ['000000', 'FFFFFF']
  const dx = Math.cos(angle) * sample.scale
  const dy = Math.sin(angle) * sample.scale
  const columns = Math.min(128, Math.ceil(width * sample.scale))
  const counts = new Map<number, number>()
  for (let i = 0; i < columns; i++) {
    const u = ((i + 0.5) * width) / columns
    for (let row = -2; row <= 8; row++) {
      const v = (row / 10) * size
      const px = Math.floor(x * sample.scale + u * dx - v * dy)
      const py = Math.floor(top * sample.scale - u * dy - v * dx)
      if (px < 0 || py < 0 || px >= sample.width || py >= sample.height) continue
      const p = (py * sample.width + px) * 4
      const rgb = sample.data[p]! * 65536 + sample.data[p + 1]! * 256 + sample.data[p + 2]!
      counts.set(rgb, (counts.get(rgb) || 0) + 1)
    }
  }
  let paper = 0xffffff,
    most = 0
  for (const [rgb, count] of counts) {
    if (count > most) {
      most = count
      paper = rgb
    }
  }
  let ink = paper > 0x7fffff ? 0 : 0xffffff,
    best = 0
  for (const [rgb, count] of counts) {
    const contrast = [0, 8, 16].reduce(
      (sum, shift) => sum + (((rgb >> shift) & 255) - ((paper >> shift) & 255)) ** 2,
      0,
    )
    const score = contrast * Math.min(3, count)
    if (score > best) {
      best = score
      ink = rgb
    }
  }
  return [ink, paper].map((rgb) => rgb.toString(16).padStart(6, '0').toUpperCase())
}

const decimal = (n: number) => Number(n.toFixed(2))

export class PdfLayout {
  readonly files: LatexFile[] = [{ path: 'layout.def', text: macros }]
  private bytes = macros.length
  private id = 0
  private encoder = new TextEncoder()

  private append(reference: string) {
    const length = this.encoder.encode(reference).length
    if (length > MAX_SOURCE_BYTES) throw new Error('Split the PDF or choose Flowing text.')
    if (this.bytes + length > MAX_SOURCE_BYTES) {
      this.files.push({ path: 'layout-' + this.files.length + '.def', text: '' })
      this.bytes = 0
    }
    this.files[this.files.length - 1]!.text += reference
    this.bytes += length
  }

  async page(page: PDFPageProxy, content: TextContent, escape: (text: string) => string) {
    const viewport = page.getViewport({ scale: 1 })
    const sample = await samplePage(page).catch(() => undefined)
    const lines: string[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue
      const text = escape(item.str)
      if (!text) continue
      const [a, b, , , e, f] = item.transform
      const [x, top] = viewport.convertToViewportPoint(e, f) as [number, number]
      const y = viewport.height - top
      const size = item.height || Math.hypot(a, b)
      const width = Math.abs(item.width)
      const angle = Math.atan2(b, a) - (viewport.rotation * Math.PI) / 180
      if (
        ![x, y, size, width, angle].every((n) => Number.isFinite(n) && Math.abs(n) < 16000) ||
        size < 0.1 ||
        width < 0.1
      )
        continue
      const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null
      const family = content.styles[item.fontName]?.fontFamily
      // Never interpolate an untrusted PDF font name into a TeX command.
      const style = [
        family === 'monospace' ? '\\ttfamily' : family === 'sans-serif' ? '\\sffamily' : '',
        font?.bold || font?.black || /bold|black/i.test(font?.name) ? '\\bfseries' : '',
        font?.italic || /italic|oblique/i.test(font?.name) ? '\\itshape' : '',
      ].join('')
      const [ink, paper] = colors(sample, x, top, angle, width, size)
      const args = [
        ++this.id,
        [decimal(x), decimal(y)],
        decimal((angle * 180) / Math.PI),
        decimal(size),
        decimal(width),
        style,
        ink,
        paper,
        text,
      ]
      this.append('\\PDFRef{' + args.join('}{') + '}\n')
      lines.push('  \\PDFText{' + this.id + '}{' + text + '}%')
    }
    return '\\PDFPage{' + page.pageNumber + '}{%\n' + lines.join('\n') + '\n}'
  }
}
