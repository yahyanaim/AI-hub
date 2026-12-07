import { readFileSync } from 'node:fs'
import { transpileModule, ModuleKind, ScriptTarget } from 'typescript'
import * as projectApi from '../lib/latex/project'
import assert from 'node:assert/strict'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import {
  createLatexProject,
  exportLatexZip,
  importLatexFiles,
  safeProjectPath,
  latexDiagnostics,
  validateProjectFiles,
} from '../lib/latex/project'
import { applyLatexSuggestion, extractLatexSuggestion, readLatexAiContext } from '../lib/latex/ai'
import { newLatexTemplate } from '../lib/latex/templates'

async function main() {
  let checks = 0
  const check = (value: unknown, message: string) => {
    assert(value, message)
    checks++
  }
  for (const path of [
    '../secret.tex',
    '/etc/passwd',
    'a/../../file.tex',
    'C:\\private.tex',
    'chapter\u0000.tex',
    'a//b.tex',
  ]) {
    assert.throws(() => safeProjectPath(path))
    checks++
  }
  check(
    safeProjectPath('chapters\\intro.tex') === 'chapters/intro.tex',
    'Windows folder separators become virtual project paths',
  )
  const article = await newLatexTemplate('article')
  const cv = await newLatexTemplate('cv')
  check(
    article.engine === 'pdflatex' && cv.mainFile === 'main.tex',
    'Article and CV templates have real compile entries',
  )
  const project = createLatexProject(
    [
      { path: 'chapters/intro.tex', text: '\\section{Résumé}\nDéveloppeuse à Casablanca.' },
      {
        path: 'cv/main.tex',
        text: '\\documentclass{article}\n\\begin{document}Hello\\end{document}',
      },
      { path: 'logo.png', bytes: new Uint8Array([137, 80, 78, 71]) },
    ],
    'French CV',
  )
  check(
    project.mainFile === 'cv/main.tex',
    'A nested document is selected ahead of an included chapter',
  )
  const exported = exportLatexZip(project)
  const restored = await importLatexFiles([new File([exported], 'project.zip')])
  check(
    restored.find((file) => file.path === 'chapters/intro.tex')?.text === project.files[0]!.text,
    'Unicode survives ZIP export/import',
  )
  assert.deepEqual(
    restored.find((file) => file.path === 'logo.png')?.bytes,
    project.files[2]!.bytes,
  )
  checks++
  const archive = unzipSync(new Uint8Array(await exported.arrayBuffer()))
  check(
    strFromU8(archive['cv/main.tex']!) === project.files[1]!.text,
    'The exported project retains nested source paths',
  )
  const unsafe = zipSync({ '../escape.tex': strToU8('bad') })
  await assert.rejects(importLatexFiles([new File([unsafe], 'unsafe.zip')]))
  checks++
  const tooMany = zipSync(
    Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`${i}.tex`, strToU8('x')])),
  )
  await assert.rejects(importLatexFiles([new File([tooMany], 'many.zip')]), /100 files/)
  checks++
  assert.throws(() =>
    validateProjectFiles([
      { path: 'main.tex', text: 'x' },
      { path: 'main.tex', text: 'y' },
    ]),
  )
  checks++
  assert.throws(() => validateProjectFiles([{ path: 'main.tex', text: 'x'.repeat(524289) }]))
  checks++
  // Forge a deflated ZIP entry's declared expanded size within DEFLATE's 1032:1 theoretical bound
  // (so it passes fflate's header sanity check and must be caught by our 32 MB project limit).
  const incompressible = new Uint8Array(45_000)
  let seed = 0x12345678
  for (let i = 0; i < incompressible.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    incompressible[i] = seed >>> 24
  }
  const huge = zipSync({ 'large.tex': [incompressible, { level: 6 }] })
  const central = huge.findIndex(
    (_: number, i: number) =>
      huge[i] === 0x50 && huge[i + 1] === 0x4b && huge[i + 2] === 0x01 && huge[i + 3] === 0x02,
  )
  new DataView(huge.buffer).setUint32(central + 24, 40 * 1024 * 1024, true)
  await assert.rejects(importLatexFiles([new File([huge], 'bomb.zip')]), /32 MB/)
  checks++
  const snippet = '\\textbf{Développeuse}'
  check(
    extractLatexSuggestion('```latex\n' + snippet + '\n```') === snippet,
    'A complete AI source block can be reviewed',
  )
  check(
    extractLatexSuggestion('```latex\n\\unfinished') === null,
    'An interrupted AI reply cannot be applied',
  )
  check(
    extractLatexSuggestion('Your changes are ready.') === null,
    'Prose is never substituted for LaTeX source',
  )
  const original = 'Before section. After.'
  check(
    applyLatexSuggestion(original, original, 7, 15, 'updated') === 'Before updated After.',
    'Selection edits preserve surrounding source',
  )
  assert.throws(() => applyLatexSuggestion(original + 'new edit', original, 0, 3, 'x'), /changed/)
  checks++
  check(
    readLatexAiContext({ fileName: 'main.tex', source: 'x'.repeat(14001), scope: 'file' }) === null,
    'AI context size is bounded',
  )
  check(
    readLatexAiContext({ fileName: 'photo.png', source: 'binary', scope: 'file' }) === null,
    'Binary attachments cannot be sent as LaTeX context',
  )
  const errors = latexDiagnostics(
    '! Undefined control sequence.\nl.18 \\unknown\nmain.tex:24: Missing $ inserted.\nLaTeX Warning: Citation missing on input line 8.',
  )
  check(
    errors.some((item) => item.line === 18 && !item.warning),
    'TeX errors retain source line numbers',
  )
  check(
    errors.some((item) => item.line === 24 && item.file === 'main.tex'),
    'File-style TeX errors retain their file',
  )
  check(
    errors.some((item) => item.line === 8 && item.warning),
    'Warnings remain separate from compile errors',
  )
  // Exercise the real worker adapter without starting a browser or WASM runtime.
  const instances: FakeWorker[] = []
  const timers = new Set<() => void>()
  class FakeWorker {
    messages: Record<string, unknown>[] = []
    terminated = 0
    onmessage?: (event: { data: Record<string, unknown> }) => void
    onerror?: () => void
    constructor(readonly url: string) {
      instances.push(this)
    }
    postMessage(value: Record<string, unknown>) {
      this.messages.push(value)
    }
    terminate() {
      this.terminated++
    }
    emit(data: Record<string, unknown>) {
      this.onmessage?.({ data })
    }
  }
  const compiled = transpileModule(readFileSync('lib/latex/compiler.ts', 'utf8'), {
    compilerOptions: {
      module: ModuleKind.CommonJS,
      target: ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText
  const exports: {
    LatexCompilerClient?: new () => {
      compile: (
        project: typeof article,
        progress: (text: string) => void,
      ) => Promise<{ success: boolean; pdf?: Uint8Array; log: string }>
      cancel: () => void
    }
  } = {}
  new Function('require', 'exports', 'Worker', 'window', 'setTimeout', 'clearTimeout', compiled)(
    (name: string) => {
      if (name === './project') return projectApi
      throw new Error('Unexpected compiler dependency: ' + name)
    },
    exports,
    FakeWorker,
    { location: { origin: 'https://aihubtools.test' } },
    (callback: () => void) => {
      timers.add(callback)
      return callback
    },
    (callback: () => void) => timers.delete(callback),
  )
  const client = new exports.LatexCompilerClient!()
  const first = client.compile(article, () => {})
  const firstRejected = assert.rejects(first, /cancelled/)
  check(
    instances.length === 1 && instances[0]!.messages.length === 1,
    'A compile initializes one independent worker',
  )
  client.cancel()
  await firstRejected
  check(
    instances[0]!.terminated === 1 && timers.size === 0,
    'Cancel terminates initialization and clears its timer',
  )
  const second = client.compile(article, () => {})
  const worker = instances[1]!
  instances[0]!.emit({ initialized: true })
  check(
    instances[0]!.messages.length === 1 && worker.terminated === 0,
    'Late events cannot restart a cancelled worker or terminate its replacement',
  )
  worker.emit({ initialized: true })
  const request = worker.messages[1]!
  check(
    request.main_tex_path === article.mainFile &&
      request.shell_escape === false &&
      request.driver === 'pdftex_bibtex8',
    'Compilation sends project paths with shell escape disabled',
  )
  worker.emit({ pdf: new Uint8Array([37, 80, 68, 70]), exit_code: 0, log: 'complete' })
  check(
    (await second).success && worker.terminated === 1 && timers.size === 0,
    'A successful PDF is returned and its worker is released',
  )
  const third = client.compile(article, () => {})
  instances[2]!.emit({ initialized: true })
  instances[2]!.emit({
    pdf: null,
    exit_code: 1,
    log: '! Undefined control sequence.\nl.4 \\unknown',
  })
  const failed = await third
  check(
    !failed.success && failed.log.includes('Undefined control'),
    'Failed compilation preserves the real TeX diagnostic log',
  )
  const fourth = client.compile(article, () => {})
  const expired = assert.rejects(fourth, /3-minute limit/)
  for (const timeout of timers) timeout()
  await expired
  check(
    instances[3]!.terminated === 1 && timers.size === 0,
    'A stuck worker is bounded by the compile deadline',
  )
  console.log(`LaTeX: ${checks} project, archive, diagnostic and AI edit checks passed.`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
