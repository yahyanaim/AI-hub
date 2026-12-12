import { openRenderedPDF, readPDFPageText } from '../kits/engines/pdf'
import { createLatexProject, MAX_PROJECT_BYTES, MAX_SOURCE_BYTES, type LatexFile } from './project'
import { loadArabicLatexFont } from './templates'

const MAX_PDF_PAGES = 200
const ARABIC_RUN = /\p{Script=Arabic}[\p{Script=Arabic}\p{M}]*(?:[ \t]+\p{Script=Arabic}[\p{Script=Arabic}\p{M}]*)*/gu
const TEX_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  '$': '\\$',
  '&': '\\&',
  '#': '\\#',
  '%': '\\%',
  '_': '\\_',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
}

function escapeText(text: string) {
  return text.replace(/[\\{}$&#%_~^]/g, (character) => TEX_ESCAPES[character]!)
}

export async function importPdfAsLatex(
  file: File,
  readPdf: typeof openRenderedPDF = openRenderedPDF,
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
  const pages: string[] = []
  let characters = 0
  try {
    if (pdf.numPages > MAX_PDF_PAGES)
      throw new Error('Choose a PDF with 200 pages or fewer.')
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index)
      try {
        const text = (await readPDFPageText(page))
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Cf}]/gu, (character) => /[\n\t\u200c\u200d]/.test(character) ? character : '')
          .trim()
        characters += text.length
        if (characters > MAX_SOURCE_BYTES)
          throw new Error('The extracted text exceeds the 512 KB LaTeX source limit. Split the PDF and try again.')
        pages.push(text)
      } finally {
        page.cleanup()
      }
    }
  } finally {
    await pdf.destroy()
  }

  const embeddedPages = pages.filter((text) => !text).length
  const documentText = pages.join('')
  const hasArabic = /\p{Script=Arabic}/u.test(documentText)
  const hasUnicode = /[^\x00-\x7f]/.test(documentText)
  const preamble = [
    '\\documentclass[11pt]{article}',
    '\\usepackage[margin=1in]{geometry}',
  ]
  if (hasUnicode) {
    preamble.push('\\usepackage{fontspec}', '\\setmainfont{lmroman12-regular.otf}')
  } else {
    preamble.push('\\usepackage[T1]{fontenc}')
  }
  if (embeddedPages) preamble.push('\\usepackage{pdfpages}')
  if (hasArabic) {
    preamble.push(
      '\\usepackage{polyglossia}',
      '\\setdefaultlanguage{english}',
      '\\setotherlanguage{arabic}',
      '\\newfontfamily\\arabicfont[Path=./,Script=Arabic]{Amiri-Regular.ttf}',
    )
  }
  const body = pages.map((page, index) => {
    if (!page) return '\\includepdf[pages=' + (index + 1) + ',pagecommand={}]{original.pdf}'
    const text = page
      .split('\n')
      .map((line) => escapeText(line.trim()).replace(ARABIC_RUN, '\\textarabic{$&}'))
      .join('\\par\n')
    return (index > 0 && pages[index - 1] ? '\\clearpage\n' : '') + text + '\\par'
  })
  const source = [
    ...preamble,
    '\\setlength{\\parindent}{0pt}',
    '\\begin{document}',
    ...body,
    '\\end{document}',
    '',
  ].join('\n')
  if (new TextEncoder().encode(source).byteLength > MAX_SOURCE_BYTES)
    throw new Error('The converted source exceeds 512 KB. Split the PDF and try again.')

  const files: LatexFile[] = [{ path: 'main.tex', text: source }]
  if (embeddedPages) files.push({ path: 'original.pdf', bytes: new Uint8Array(await file.arrayBuffer()) })
  if (hasArabic) files.push(...await loadArabicLatexFont())
  const project = createLatexProject(files, file.name.replace(/\.pdf$/i, ''))
  return { project, embeddedPages }
}
