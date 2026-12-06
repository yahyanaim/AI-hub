import { fileBytes, validateProjectFiles, type LatexProject } from './project'

type CompileResult = { success: boolean; pdf?: Uint8Array; error?: string; log: string }
const ASSET_BASE = '/latex-assets/1.4.1-aihub.2'

/** The compiler is an independent upstream worker; the app exchanges project files over messages. */
export class LatexCompilerClient {
  private worker: Worker | null = null
  private rejectCancelled: ((error: Error) => void) | undefined
  cancel(reason = 'Compilation cancelled.') {
    this.rejectCancelled?.(new Error(reason))
    this.rejectCancelled = undefined
    this.worker?.terminate()
    this.worker = null
  }
  async compile(
    project: LatexProject,
    progress: (message: string) => void,
  ): Promise<CompileResult> {
    validateProjectFiles(project.files)
    const main = project.files.find((file) => file.path === project.mainFile)
    if (main?.text === undefined || !/\.tex$/i.test(project.mainFile))
      throw new Error('Choose a .tex main file before compiling.')
    if (typeof DecompressionStream === 'undefined')
      throw new Error(
        'This browser cannot load the TeX packages. Use a recent version of Safari, Chrome, Firefox or Edge.',
      )
    this.cancel()
    const base = new URL(ASSET_BASE + '/', window.location.origin).href
    const worker = new Worker(base + 'aihub_worker.js')
    this.worker = worker
    const messages: string[] = []
    const packages = [base + 'texlive-basic.js', base + 'texlive-supplement.js']
    progress('Loading TeX and required packages. The first compile downloads about 220 MB…')
    return new Promise<CompileResult>((resolve, reject) => {
      let settled = false
      const timeout = setTimeout(
        () =>
          finish(
            new Error(
              'Compilation reached the 3-minute limit. Simplify the project and try again.',
            ),
          ),
        180000,
      )
      const finish = (error?: Error, result?: CompileResult) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        worker.terminate()
        if (this.worker === worker) {
          this.worker = null
          this.rejectCancelled = undefined
        }
        if (error) reject(Object.assign(error, { log: messages.join('\n') }))
        else resolve(result!)
      }
      this.rejectCancelled = (error) => finish(error)
      worker.onerror = () =>
        finish(new Error('The TeX worker could not start. Reload the page and try again.'))
      worker.onmessage = ({ data }) => {
        if (settled) return
        if (data.print) {
          messages.push(String(data.print))
          if (messages.length > 300) messages.shift()
          const match = String(data.print).match(/(\d+)\s*\/\s*(\d+)/)
          if (match && Number(match[2]) > 0)
            progress(`Loading TeX: ${Math.round((Number(match[1]) / Number(match[2])) * 100)}%`)
        }
        if (data.exception) {
          finish(new Error(String(data.exception)))
          return
        }
        if (data.initialized) {
          progress('Compiling your document on this device…')
          worker.postMessage({
            files: project.files.map((file) => ({
              path: file.path,
              contents: file.text ?? fileBytes(file),
            })),
            main_tex_path: project.mainFile,
            bibtex: null,
            biber: false,
            makeindex: false,
            rerun: true,
            verbose: 'silent',
            driver: project.engine === 'xelatex' ? 'xetex_bibtex8_dvipdfmx' : 'pdftex_bibtex8',
            data_packages_js: packages,
            shell_escape: false,
          })
        }
        if (data.pdf !== undefined) {
          const log =
            data.log ||
            (data.logs || [])
              .map((item: { log?: string; texmflog?: string; stdout?: string; stderr?: string }) =>
                [item.texmflog, item.log, item.stdout, item.stderr].filter(Boolean).join('\n'),
              )
              .join('\n')
          const success = data.exit_code === 0 && !!data.pdf?.byteLength
          finish(undefined, {
            success,
            pdf: success ? new Uint8Array(data.pdf) : undefined,
            error: success ? undefined : 'Compilation failed. Check the TeX errors below.',
            log,
          })
        }
      }
      worker.postMessage({
        busytex_js: base + 'busytex.js',
        busytex_wasm: base + 'busytex.wasm',
        preload_data_packages_js: packages,
        data_packages_js: packages,
        texmf_local: [],
        preload: true,
      })
    })
  }
}
