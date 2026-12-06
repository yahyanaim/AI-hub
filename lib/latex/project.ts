import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

export type LatexEngine = 'pdflatex' | 'xelatex'
export type LatexFile = { path: string; text?: string; bytes?: Uint8Array }
export type LatexProject = {
  id: string
  name: string
  engine: LatexEngine
  mainFile: string
  files: LatexFile[]
  updatedAt: number
}
export const MAX_PROJECT_BYTES = 32 * 1024 * 1024
export const MAX_PROJECT_FILES = 100
export const MAX_SOURCE_BYTES = 512 * 1024
const TEXT_FILE = /\.(tex|bib|sty|cls|bst|cfg|def|txt|md|csv|tikz|pgf|bb[lx]|cbx|lbx)$/i

export function safeProjectPath(value: string): string {
  const path = value.replace(/\\/g, '/').normalize('NFC')
  if (
    !path ||
    path.length > 180 ||
    /[\x00-\x1f\x7f:]/.test(path) ||
    path.startsWith('/') ||
    path.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Use a relative file name, for example chapters/intro.tex.')
  if (path.split('/').some((part) => part.startsWith('.')))
    throw new Error('Hidden files are not supported.')
  return path
}

export function fileBytes(file: LatexFile) {
  return file.bytes || strToU8(file.text || '')
}
export function validateProjectFiles(files: LatexFile[]) {
  if (!files.length || files.length > MAX_PROJECT_FILES)
    throw new Error('A project can contain 1–100 files.')
  const seen = new Set<string>()
  let total = 0
  for (const file of files) {
    const path = safeProjectPath(file.path)
    if (seen.has(path)) throw new Error(`Duplicate file: ${path}`)
    seen.add(path)
    const size = fileBytes(file).byteLength
    if (file.text !== undefined && size > MAX_SOURCE_BYTES)
      throw new Error(`${path} is too large to edit (512 KB maximum).`)
    total += size
    if (total > MAX_PROJECT_BYTES) throw new Error('Keep the combined project size below 32 MB.')
  }
}

export function pickMainFile(files: LatexFile[]) {
  const tex = files.filter((file) => /\.tex$/i.test(file.path) && file.text !== undefined)
  return (
    tex.find((file) => file.path === 'main.tex')?.path ||
    tex.find((file) => /\\documentclass\b/.test(file.text || ''))?.path ||
    tex[0]?.path ||
    ''
  )
}

export function createLatexProject(files: LatexFile[], name = 'Untitled project'): LatexProject {
  validateProjectFiles(files)
  const mainFile = pickMainFile(files)
  if (!mainFile) throw new Error('Include at least one .tex file in the project.')
  const engine =
    /\\(?:usepackage(?:\[[^\]]*\])?\{(?:fontspec|polyglossia|unicode-math)\}|setmainfont|newfontfamily)/.test(
      files.find((file) => file.path === mainFile)?.text || '',
    )
      ? 'xelatex'
      : 'pdflatex'
  return {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 80) || 'Untitled project',
    mainFile,
    engine,
    files,
    updatedAt: Date.now(),
  }
}

export async function importLatexFiles(inputs: File[]): Promise<LatexFile[]> {
  if (
    !inputs.length ||
    inputs.length > MAX_PROJECT_FILES ||
    inputs.reduce((sum, file) => sum + file.size, 0) > MAX_PROJECT_BYTES
  )
    throw new Error('Choose up to 100 files, with a combined size below 32 MB.')
  const files: LatexFile[] = []
  let expanded = 0
  function add(path: string, data: Uint8Array) {
    path = safeProjectPath(path)
    files.push(TEXT_FILE.test(path) ? { path, text: strFromU8(data) } : { path, bytes: data })
  }
  for (const input of inputs) {
    const data = new Uint8Array(await input.arrayBuffer())
    if (/\.zip$/i.test(input.name)) {
      let entries = 0
      const unzipped = unzipSync(data, {
        filter(entry) {
          if (
            entry.name.endsWith('/') ||
            /(?:^|\/)__MACOSX\//.test(entry.name) ||
            /(?:^|\/)\.[^/]+/.test(entry.name)
          )
            return false
          safeProjectPath(entry.name)
          if (files.length + ++entries > MAX_PROJECT_FILES)
            throw new Error('A project can contain up to 100 files.')
          expanded += entry.originalSize
          if (entry.originalSize > MAX_PROJECT_BYTES || expanded > MAX_PROJECT_BYTES)
            throw new Error('The expanded ZIP exceeds the 32 MB project limit.')
          return true
        },
      })
      for (const [path, bytes] of Object.entries(unzipped)) add(path, bytes)
    } else {
      expanded += data.byteLength
      if (expanded > MAX_PROJECT_BYTES) throw new Error('The expanded project exceeds 32 MB.')
      add(input.name, data)
    }
  }
  validateProjectFiles(files)
  return files
}

export function exportLatexZip(project: LatexProject) {
  validateProjectFiles(project.files)
  return new Blob(
    [zipSync(Object.fromEntries(project.files.map((file) => [file.path, fileBytes(file)])))],
    { type: 'application/zip' },
  )
}

export function projectFilename(name: string) {
  return name.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 80) || 'latex-project'
}

export type LatexDiagnostic = { message: string; line?: number; file?: string; warning: boolean }
export function latexDiagnostics(log: string): LatexDiagnostic[] {
  const diagnostics: LatexDiagnostic[] = []
  const lines = log.split(/\r?\n/)
  for (let i = 0; i < lines.length && diagnostics.length < 40; i++) {
    const line = lines[i] || ''
    const located = line.match(/(?:^|\s)([^\s:]+\.tex):(\d+):\s*(.+)/)
    if (located)
      diagnostics.push({
        file: located[1]?.replace(/^\//, ''),
        line: Number(located[2]),
        message: located[3]!,
        warning: /warning/i.test(line),
      })
    else if (line.startsWith('!')) {
      const next = lines
        .slice(i + 1, i + 5)
        .join('\n')
        .match(/(?:^|\n)l\.(\d+)/)
      diagnostics.push({
        message: line.slice(1).trim(),
        line: next ? Number(next[1]) : undefined,
        warning: false,
      })
    } else if (/LaTeX(?: Font)? Warning:|Package \S+ Warning:|Overfull \\hbox/.test(line)) {
      const at = line.match(/(?:input line|lines?)\s+(\d+)/)
      diagnostics.push({
        message: line.trim(),
        line: at ? Number(at[1]) : undefined,
        warning: true,
      })
    }
  }
  return diagnostics.filter(
    (item, index, all) =>
      all.findIndex(
        (other) =>
          other.message === item.message && other.line === item.line && other.file === item.file,
      ) === index,
  )
}
