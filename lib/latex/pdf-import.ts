import { openRenderedPDF } from '../kits/engines/pdf'
import { typesetPage } from './pdf-document'
import { PdfLayout, layoutFonts } from './pdf-layout'
import { createLatexProject, MAX_PROJECT_BYTES, MAX_SOURCE_BYTES, type LatexFile } from './project'
import { loadArabicLatexFont } from './templates'

const MAX_PDF_PAGES = 200
const ARABIC_RUN =
  /\p{Script=Arabic}[\p{Script=Arabic}\p{M}]*(?:[ \t]+\p{Script=Arabic}[\p{Script=Arabic}\p{M}]*)*/gu
const TEX_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '%': '\\%',
  _: '\\_',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
}

function cleanText(text: string) {
  return text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, (character) =>
      /[\n\t\u200c\u200d]/.test(character) ? character : '',
    )
    .trim()
}

export function escapeText(text: string) {
  return cleanText(text)
    .replace(/\s+/g, ' ')
    .replace(/[\\{}$&#%_~^]/g, (character) => TEX_ESCAPES[character]!)
    .replace(ARABIC_RUN, '\\textarabic{$&}')
}

export type PdfImportMode = 'layout' | 'flow'

export async function importPdfAsLatex(
  file: File,
  readPdf: typeof openRenderedPDF = openRenderedPDF,
  mode: PdfImportMode = 'flow',
) {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name))
    throw new Error('Choose a PDF file to convert.')
  if (!file.size || file.size > MAX_PROJECT_BYTES)
    throw new Error('Choose a PDF no larger than 32 MB.')

  const pdf = await readPdf(file).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error('Unlock the password-protected PDF before converting it.')
    throw new Error('This PDF could not be opened. Choose a readable PDF file and try again.')
  })
  const layout = mode === 'layout' ? new PdfLayout() : null
  const body: string[] = []
  const pages = pdf.numPages
  const figures: LatexFile[] = []
  let title = ''
  let embeddedPages = 0,
    hasUnicode = false,
    hasArabic = false,
    previousText = false
  let sourceBytes = 0
  const encoder = new TextEncoder()
  try {
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error('Choose a PDF with 200 pages or fewer.')
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index)
      try {
        const content = await page.getTextContent()
        const text = cleanText(
          content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
            .join(''),
        )
        if (sourceBytes + text.length > MAX_SOURCE_BYTES)
          throw new Error('The source exceeds 512 KB. Split the PDF and try again.')
        hasArabic ||= /\p{Script=Arabic}/u.test(text)
        if (layout) hasUnicode ||= /[^\x00-\x7f]/.test(text)
        if (!text) {
          embeddedPages++
          body.push('\\includepdf[pages=' + index + ',fitpaper=true]{original.pdf}')
        } else if (layout) {
          body.push(await layout.page(page, content, escapeText))
        } else {
          const article = await typesetPage(page, content, escapeText, figures)
          hasUnicode ||= /[^\x00-\x7f]/.test(article.body + article.title)
          if (article.title) title = article.title
          body.push(
            (previousText ? '\\clearpage\n' : '') + (article.body || escapeText(text)) + '\n',
          )
        }
        previousText = !!text
        sourceBytes += encoder.encode(body[body.length - 1]!).length
        if (sourceBytes > MAX_SOURCE_BYTES)
          throw new Error('The source exceeds 512 KB. Split the PDF and try again.')
      } finally {
        page.cleanup()
      }
    }
  } finally {
    await pdf.destroy()
  }

  const preamble = ['\\documentclass[11pt]{article}']
  if (!layout)
    preamble.push(
      '\\usepackage[margin=1in]{geometry}',
      '\\setlength{\\parskip}{0.55em}',
      '\\setlength{\\emergencystretch}{2em}',
    )
  if (hasUnicode) {
    preamble.push('\\usepackage{fontspec}', layoutFonts)
  } else {
    preamble.push('\\usepackage[T1]{fontenc}', '\\usepackage{lmodern}')
  }
  if (figures.length) preamble.push('\\usepackage{graphicx}')
  if (layout || embeddedPages) preamble.push('\\usepackage{pdfpages}')
  if (layout) {
    preamble.push(
      '\\usepackage{xcolor}',
      ...layout.files.map(({ path }) => '\\input{' + path + '}'),
    )
    preamble.push(
      '% Edit the second argument of each PDFText. Keep the ID and braces.',
      '% Compile or export a ZIP in AIHubTools to reuse compatible PDF fonts. Do not use for redaction.',
    )
  }
  if (hasArabic) {
    preamble.push(
      '\\usepackage{polyglossia}',
      '\\setdefaultlanguage{english}',
      '\\setotherlanguage{arabic}',
      '\\newfontfamily\\arabicfont[Path=./,Script=Arabic]{Amiri-Regular.ttf}',
    )
  }
  if (title) preamble.push('\\title{' + title + '}', '\\author{}', '\\date{}')
  const source = [
    ...preamble,
    '\\setlength{\\parindent}{0pt}',
    '\\begin{document}',
    ...body,
    '\\end{document}',
    '',
  ].join('\n')
  if (encoder.encode(source).byteLength > MAX_SOURCE_BYTES)
    throw new Error('The converted source exceeds 512 KB. Split the PDF and try again.')

  const files: LatexFile[] = [{ path: 'main.tex', text: source }]
  if (layout || embeddedPages)
    files.push({ path: 'original.pdf', bytes: new Uint8Array(await file.arrayBuffer()) })
  files.push(...figures)
  if (layout) files.push(...layout.files)
  if (hasArabic) files.push(...(await loadArabicLatexFont()))
  if (
    layout &&
    files.reduce((n, f) => n + (f.bytes?.length ?? encoder.encode(f.text).length), 0) >
      MAX_PROJECT_BYTES
  )
    throw new Error('The layout project exceeds 32 MB. Choose LaTeX document or split the PDF.')
  const project = createLatexProject(files, file.name.replace(/\.pdf$/i, ''))
  return { project, embeddedPages, pages }
}
