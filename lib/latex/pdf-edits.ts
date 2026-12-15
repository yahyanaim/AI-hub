import { PDFDocument } from 'pdf-lib'
import type { PDFPageProxy } from 'pdfjs-dist'
import { openRenderedPDF } from '../kits/engines/pdf'
import { layoutFonts, samplePage } from './pdf-layout'
import { escapeText } from './pdf-import'
import { readRuns, replaceRun, type PdfRun } from './pdf-glyphs'
import { pageTextOperands } from './pdf-stream'
import { validateProjectFiles, type LatexProject } from './project'

const layoutFile = /^layout(?:-\d+)?\.def$/
const reference =
  /^\\PDFRef\{(\d+)\}\{([-\d.]+),([-\d.]+)\}(?:\{[^{}]*\}){5}\{([\dA-F]{6})\}\{(.*)\}$/
type Edit = { id: string; x: number; y: number; paper: number; original: string; value: string }
type Result = { edit: Edit; native: boolean; fitted: boolean }

function readEdits(project: LatexProject) {
  const refs = new Map<string, Edit>()
  for (const file of project.files) {
    if (!layoutFile.test(file.path)) continue
    for (const line of file.text?.split(/\r?\n/) ?? []) {
      const match = line.match(reference)
      if (match)
        refs.set(match[1]!, {
          id: match[1]!,
          x: +match[2]!,
          y: +match[3]!,
          paper: parseInt(match[4]!, 16),
          original: match[5]!,
          value: '',
        })
    }
  }
  const pages = new Map<number, Edit[]>()
  const main = project.files.find((f) => f.path === project.mainFile)?.text ?? ''
  const seen = new Set<string>()
  let page = 0
  for (const line of main.split(/\r?\n/)) {
    const header = line.match(/^\s*\\PDFPage\{(\d+)\}\{/)
    if (header) page = Number(header[1])
    const change = line.match(/^\s*\\PDFText\{(\d+)\}\{(.*)\}%?\s*$/)
    if (!change || !page) continue
    const ref = refs.get(change[1]!)
    if (!ref) continue
    if (seen.has(ref.id)) throw new Error('Each PDFText entry needs its own ID.')
    seen.add(ref.id)
    if (ref.original === change[2]) continue
    const edits = pages.get(page) ?? []
    edits.push({ ...ref, value: change[2]! })
    pages.set(page, edits)
  }
  return pages
}

// Only undo escapes that the importer itself produces. Real TeX markup and
// complex scripts still go through TeX's shaping and typesetting.
function plainText(value: string) {
  const text = value.replace(
    /\\(textbackslash\{\}|textasciitilde\{\}|textasciicircum\{\}|[{}$&#%_])/g,
    (_, escape: string) =>
      escape === 'textbackslash{}'
        ? '\\'
        : escape === 'textasciitilde{}'
          ? '~'
          : escape === 'textasciicircum{}'
            ? '^'
            : escape,
  )
  return escapeText(text) === value ? text : undefined
}

const key = (font: string, text: string) => font + ':' + text.normalize('NFC').replace(/\s/g, '')

async function patchPage(doc: PDFDocument, page: PDFPageProxy, edits: Edit[]) {
  const stream = pageTextOperands(doc, page.pageNumber - 1)
  const runs = await readRuns(page, stream.operands)
  if (!runs.length) return []
  const sample = await samplePage(page).catch(() => undefined)
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const boxes = items.flatMap((item) => {
    if (!('str' in item) || !item.str.trim()) return []
    const [a, b, , , e, f] = item.transform
    const [x, top] = viewport.convertToViewportPoint(e, f) as [number, number]
    return [
      {
        item,
        x,
        y: viewport.height - top,
        horizontal: !b && a > 0 && !viewport.rotation,
        key: key(item.fontName, item.str),
      },
    ]
  })
  const grouped = new Map<string, PdfRun[]>()
  for (const run of runs) {
    const id = key(run.font, run.text)
    const group = grouped.get(id) ?? []
    group.push(run)
    grouped.set(id, group)
  }
  const counts = new Map<string, number>()
  const positions = new Map<string, Edit>()
  const position = (x: number, y: number, text: string) =>
    [Number(x.toFixed(2)), Number(y.toFixed(2)), text].join(',')
  for (const edit of edits) positions.set(position(edit.x, edit.y, edit.original), edit)
  for (const box of boxes) counts.set(box.key, (counts.get(box.key) ?? 0) + 1)
  for (const [key, group] of grouped) if (group.length !== counts.get(key)) grouped.delete(key)
  const results: Result[] = []
  for (const box of boxes) {
    const group = grouped.get(box.key)
    if (!group) continue
    // Both PDF.js lists follow content order. Location selects the correct
    // occurrence of repeated labels. Do not guess when the counts disagree.
    const remaining = counts.get(box.key)!
    counts.set(box.key, remaining - 1)
    const run = group[group.length - remaining]!
    const id = position(box.x, box.y, escapeText(box.item.str))
    const edit = positions.get(id)
    if (!edit || box.item.dir !== 'ltr' || box.item.width <= 0) continue
    positions.delete(id)
    let room = 1
    if (box.horizontal && sample && edits.length * boxes.length <= 2000000) {
      let right = viewport.width
      for (const other of boxes) {
        if (
          other.x > box.x &&
          Math.abs(other.y - box.y) < Math.max(box.item.height, other.item.height)
        )
          right = Math.min(right, other.x)
      }
      // Stop at artwork or a change of background (e.g. white text on a
      // dark title banner). Leave untouched text and images out of the fit.
      const { data, scale, width, height } = sample
      const top = (viewport.height - box.y) * scale
      for (let x = Math.ceil((box.x + box.item.width) * scale); x < right * scale; x++) {
        let different = 0
        for (let j = 0; j < 6; j++) {
          const y = Math.floor(top - (j * box.item.height * scale) / 7)
          if (x < 0 || x >= width || y < 0 || y >= height) continue
          const offset = 4 * (y * width + x)
          if (
            [0, 1, 2].some(
              (k) => Math.abs(data[offset + k]! - ((edit.paper >> (16 - 8 * k)) & 255)) > 40,
            )
          )
            different++
        }
        if (different >= 2) {
          right = x / scale
          break
        }
      }
      room = Math.max(1, (right - box.x - box.item.height * 0.25) / box.item.width)
    }
    results.push({ edit, ...replaceRun(run, plainText(edit.value), room) })
  }
  if (results.length) stream.apply()
  return results
}

function updateDefinitions(text: string, results: Map<string, Result>) {
  // Apply the transparent fallback to drafts imported before this feature shipped.
  if (!text.includes('\\ifcsname PDFClear#1')) {
    const rule = '\\makebox[0pt][l]{\\color[HTML]{#8}\\rule[-.25em]{#5bp}{1.1em}}'
    text = text
      .replace(rule, '\\ifcsname PDFClear#1\\endcsname\\else' + rule + '\\fi')
      .replace('\\resizebox{#5bp}{!}', '\\resizebox{#5bp}{\\height}')
  }
  return text
    .split('\n')
    .map((line) => {
      const match = line.trimEnd().match(reference)
      if (!match) return line
      const result = results.get(match[1]!)
      if (!result) return line
      const prefix = line.trimEnd().slice(0, -1 - result.edit.original.length)
      if (result.native && result.edit.value) return prefix + result.edit.value + '}'
      // Nothing remains in the background at this position. A restored title
      // must still be drawn after exporting the project and opening it again.
      return (
        '\\expandafter\\def\\csname PDFClear' + result.edit.id + '\\endcsname{}\n' + prefix + '}'
      )
    })
    .join('\n')
}

// Prepare a disposable snapshot for both BusyTeX and external ZIP compilers.
// The editable draft, including its original PDF, never changes here.
export async function preparePdfEdits(project: LatexProject, readPdf = openRenderedPDF) {
  const original = project.files.find((f) => f.path === 'original.pdf')?.bytes
  const pages = readEdits(project)
  const total = Array.from(pages.values()).reduce((sum, edits) => sum + edits.length, 0)
  const unchanged = { project, native: 0, fitted: 0, fallback: total }
  if (!original || !total) return unchanged
  const results = new Map<string, Result>()
  try {
    const doc = await PDFDocument.load(original, { updateMetadata: false })
    const pdf = await readPdf(new Blob([new Uint8Array(original)], { type: 'application/pdf' }))
    try {
      for (const [number, edits] of pages) {
        if (edits.every((edit) => !edit.original)) continue
        const page = await pdf.getPage(number)
        try {
          for (const result of await patchPage(doc, page, edits))
            results.set(result.edit.id, result)
        } catch {
          // An unsupported content stream must not block TeX edits on other pages.
        } finally {
          page.cleanup()
        }
      }
    } finally {
      await pdf.destroy()
    }
    if (!results.size) return unchanged
    const bytes = await doc.save({ updateFieldAppearances: false })
    const files = project.files.map((file) => {
      if (file.path === 'original.pdf') return { ...file, bytes }
      if (file.path === project.mainFile && file.text?.includes('% Edits overlay original.pdf.')) {
        return {
          ...file,
          text: file.text.replace('\\setmainfont{lmroman12-regular.otf}', layoutFonts),
        }
      }
      if (!layoutFile.test(file.path) || !file.text) return file
      return { ...file, text: updateDefinitions(file.text, results) }
    })
    validateProjectFiles(files)
    const applied = Array.from(results.values())
    const native = applied.filter((r) => r.native).length
    return {
      project: { ...project, files },
      native,
      fitted: applied.filter((r) => r.fitted).length,
      fallback: total - native,
    }
  } catch {
    // Legacy projects, unsupported PDF encodings and size-constrained archives
    // can still compile through their original LaTeX definitions.
    return unchanged
  }
}
