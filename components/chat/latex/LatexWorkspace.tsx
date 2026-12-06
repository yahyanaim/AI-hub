/* eslint-disable @next/next/no-img-element -- Local project assets never leave the browser. */
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import { getTurnstileHeaders } from '@/lib/client/turnstile'
import { readChatReply } from '@/lib/chat/stream'
import { LatexCompilerClient } from '@/lib/latex/compiler'
import { applyLatexSuggestion, extractLatexSuggestion, MAX_LATEX_AI_SOURCE } from '@/lib/latex/ai'
import {
  createLatexProject,
  exportLatexZip,
  fileBytes,
  importLatexFiles,
  latexDiagnostics,
  projectFilename,
  safeProjectPath,
  validateProjectFiles,
  type LatexEngine,
  type LatexProject,
} from '@/lib/latex/project'
import { newLatexTemplate, type LatexTemplate } from '@/lib/latex/templates'
import { listLatexProjects, saveLatexProject } from '@/lib/latex/storage'
import { LatexCodeEditor, type LatexEditorHandle, type LatexSelection } from './LatexCodeEditor'
import styles from './latex.module.css'

const PdfPreview = dynamic(() => import('./LatexPdfPreview'), {
  ssr: false,
  loading: () => <p className="p-6 text-xs text-muted-foreground">Opening PDF preview…</p>,
})
type Suggestion = {
  projectId: string
  path: string
  base: string
  from: number
  to: number
  before: string
  after: string
}
type Props = {
  embedded?: boolean
  owner: string
  aiAvailable: boolean
  aiUnavailableReason?: string
  fullscreen: boolean
  onToggleFullscreen: () => void
  onClose: () => void
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function LatexWorkspace({
  embedded = false,
  owner,
  aiAvailable,
  aiUnavailableReason,
  fullscreen,
  onToggleFullscreen,
  onClose,
}: Props) {
  const [project, setProject] = useState<LatexProject | null>(null)
  const [projects, setProjects] = useState<LatexProject[]>([])
  const [activePath, setActivePath] = useState('')
  const [pendingLine, setPendingLine] = useState<{ path: string; line: number } | null>(null)
  const [filesOpen, setFilesOpen] = useState(true)
  const [view, setView] = useState<'split' | 'code' | 'preview'>('split')
  const [status, setStatus] = useState('Opening your local workspace…')
  const [storageError, setStorageError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [log, setLog] = useState('')
  const [logsOpen, setLogsOpen] = useState(false)
  const [pdf, setPdf] = useState<{ blob: Blob; revision: number } | null>(null)
  const [selection, setSelection] = useState<LatexSelection>({ from: 0, to: 0 })
  const [instruction, setInstruction] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [undoEdit, setUndoEdit] = useState<{ path: string; before: string; after: string } | null>(
    null,
  )
  const [fileAction, setFileAction] = useState<{ path: string; rename?: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const workspace = useRef<HTMLElement>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const editor = useRef<LatexEditorHandle>(null)
  const projectRef = useRef(project)
  projectRef.current = project
  const hydratedOwner = useRef<string | null>(null)
  const compiler = useRef<LatexCompilerClient | null>(null)
  const compileId = useRef(0)
  const aiId = useRef(0)
  const aiAbort = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const diagnostics = useMemo(() => latexDiagnostics(log), [log])
  const activeFile = project?.files.find((file) => file.path === activePath)
  const source = activeFile?.text
  useEffect(() => {
    const element = workspace.current
    if (!element) return
    let previousWidth = 0
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry?.contentRect.width || 0)
      if (!width || width === previousWidth) return
      previousWidth = width
      if (width < 850) setView((current) => (current === 'split' ? 'code' : current))
      if (width < 500) setFilesOpen(false)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (pendingLine && activePath === pendingLine.path && source !== undefined) {
      editor.current?.goToLine(pendingLine.line)
      setPendingLine(null)
    }
  }, [pendingLine, activePath, source])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      compiler.current?.cancel()
      aiAbort.current?.abort()
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    hydratedOwner.current = null
    setProject(null)
    setPdf(null)
    setSuggestion(null)
    setError('')
    void (async () => {
      let saved: LatexProject[] = []
      try {
        saved = await listLatexProjects(owner)
      } catch {
        if (!cancelled)
          setStorageError('Local saving is unavailable. Export your project to keep a copy.')
      }
      const initial = saved[0] || (await newLatexTemplate())
      if (cancelled) return
      hydratedOwner.current = owner
      setProjects(saved)
      setProject(initial)
      setActivePath(initial.mainFile)
      setStatus('Saved on this device')
    })().catch(() => {
      if (!cancelled)
        setError('The local workspace could not be opened. Please reload and try again.')
    })
    return () => {
      cancelled = true
      hydratedOwner.current = null
      compiler.current?.cancel()
      aiAbort.current?.abort()
    }
  }, [owner])
  useEffect(() => {
    if (!project || hydratedOwner.current !== owner) return
    setStatus('Saving locally…')
    const timeout = setTimeout(() => {
      void saveLatexProject(owner, project)
        .then(() => {
          if (!mounted.current || hydratedOwner.current !== owner) return
          setStatus('Saved on this device')
          setStorageError('')
          setProjects((current) =>
            [project, ...current.filter((item) => item.id !== project.id)].sort(
              (a, b) => b.updatedAt - a.updatedAt,
            ),
          )
        })
        .catch(() => {
          if (mounted.current) {
            setStatus('Not saved')
            setStorageError(
              'Browser storage is full or unavailable. Export the project to keep your changes.',
            )
          }
        })
    }, 500)
    return () => clearTimeout(timeout)
  }, [project, owner])
  // Flush the latest edit on close instead of losing the last debounce interval.
  useEffect(
    () => () => {
      const latest = projectRef.current
      if (latest) void saveLatexProject(owner, latest).catch(() => {})
    },
    [owner],
  )

  function updateProject(update: (current: LatexProject) => LatexProject) {
    setProject((current) => (current ? { ...update(current), updatedAt: Date.now() } : current))
  }
  function updateSource(value: string) {
    updateProject((current) => ({
      ...current,
      files: current.files.map((file) =>
        file.path === activePath ? { ...file, text: value } : file,
      ),
    }))
  }
  function cancelAi() {
    aiId.current++
    aiAbort.current?.abort()
    aiAbort.current = null
    setAiBusy(false)
  }
  function cancelCompile() {
    compileId.current++
    compiler.current?.cancel()
    setBusy(false)
    setProgress('')
    setStatus('Compilation cancelled')
  }
  async function activate(next: LatexProject) {
    cancelCompile()
    cancelAi()
    if (project) await saveLatexProject(owner, project).catch(() => {})
    if (!mounted.current) return
    setProject(next)
    setActivePath(next.mainFile)
    setPdf(null)
    setSuggestion(null)
    setUndoEdit(null)
    setLog('')
    setError('')
    setFileAction(null)
    setSelection({ from: 0, to: 0 })
  }
  async function newProject(template: LatexTemplate) {
    setActionBusy(true)
    setError('')
    try {
      await activate(await newLatexTemplate(template))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      if (mounted.current) setActionBusy(false)
    }
  }
  async function importFiles(files: File[], add = false) {
    if (!files.length) return
    setActionBusy(true)
    setError('')
    try {
      const imported = await importLatexFiles(files)
      if (!mounted.current) return
      if (add && project) {
        const conflict = imported.find((file) =>
          project.files.some((current) => current.path === file.path),
        )
        if (conflict)
          throw new Error(
            `${conflict.path} already exists. Rename the existing file before adding another with the same name.`,
          )
        const merged = [...project.files, ...imported]
        validateProjectFiles(merged)
        updateProject((current) => ({ ...current, files: merged }))
        setActivePath(imported.find((file) => file.text !== undefined)?.path || imported[0]!.path)
      } else
        await activate(createLatexProject(imported, files[0]!.name.replace(/\.(zip|tex)$/i, '')))
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setActionBusy(false)
    }
  }
  const compile = useCallback(async () => {
    const snapshot = projectRef.current
    if (!snapshot || busy) return
    const requestId = ++compileId.current
    setBusy(true)
    setError('')
    setLog('')
    setProgress('Preparing your project…')
    try {
      compiler.current ||= new LatexCompilerClient()
      const result = await compiler.current.compile(snapshot, (message) => {
        if (mounted.current && compileId.current === requestId) setProgress(message)
      })
      if (!mounted.current || compileId.current !== requestId) return
      setLog((result.log || result.error || '').slice(-160000))
      if (result.success && result.pdf) {
        setPdf({
          blob: new Blob([new Uint8Array(result.pdf)], { type: 'application/pdf' }),
          revision: snapshot.updatedAt,
        })
        setStatus('PDF compiled on your device')
        if ((workspace.current?.clientWidth || window.innerWidth) < 850) setView('preview')
      } else {
        setError(result.error || 'Compilation failed. Check the errors below.')
        setLogsOpen(true)
      }
    } catch (e) {
      if (mounted.current && compileId.current === requestId) {
        setError((e as Error).message)
        const details = (e as Error & { log?: unknown }).log
        if (typeof details === 'string') setLog(details.slice(-160000))
        setLogsOpen(true)
      }
    } finally {
      if (mounted.current && compileId.current === requestId) {
        setBusy(false)
        setProgress('')
      }
    }
  }, [busy])
  async function askAi() {
    if (!project || source === undefined || aiBusy) return
    if (!aiAvailable) {
      setError(
        aiUnavailableReason ||
          'Sign in to use AI assistance. Local editing and compilation are available without AI.',
      )
      return
    }
    if (!instruction.trim()) {
      setError('Describe the change you want the AI to suggest.')
      return
    }
    const from = selection.from === selection.to ? 0 : selection.from
    const to = selection.from === selection.to ? source.length : selection.to
    const selected = source.slice(from, to)
    if (!selected.trim() || selected.length > MAX_LATEX_AI_SOURCE) {
      setError('Select a smaller section (up to 14,000 characters) to ask AI about.')
      return
    }
    const snapshot = {
      projectId: project.id,
      path: activePath,
      base: source,
      from,
      to,
      before: selected,
    }
    const requestId = ++aiId.current
    const abort = new AbortController()
    aiAbort.current = abort
    setAiBusy(true)
    setError('')
    setSuggestion(null)
    try {
      const headers = await getTurnstileHeaders({ action: 'chat' })
      if (abort.signal.aborted) return
      const response = await fetch('/api/chat', {
        method: 'POST',
        signal: abort.signal,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          mode: 'latex',
          messages: [{ role: 'user', content: instruction.trim() }],
          latex: {
            fileName: activePath,
            source: selected,
            scope: from === 0 && to === source.length ? 'file' : 'selection',
          },
        }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => ({}))
        throw new Error(
          result.details || result.error || 'AI assistance is unavailable. Please try again.',
        )
      }
      const reply = await readChatReply(
        response,
        () => {},
        () => mounted.current && aiId.current === requestId,
      )
      const after = extractLatexSuggestion(reply.text)
      if (!after)
        throw new Error('The AI did not return a complete LaTeX edit. Try a more specific request.')
      if (mounted.current && aiId.current === requestId) setSuggestion({ ...snapshot, after })
    } catch (e) {
      if (mounted.current && aiId.current === requestId && !abort.signal.aborted)
        setError((e as Error).message)
    } finally {
      if (mounted.current && aiId.current === requestId) {
        setAiBusy(false)
        aiAbort.current = null
      }
    }
  }
  function applySuggestion() {
    if (!suggestion || !project || project.id !== suggestion.projectId) return
    try {
      const current = project.files.find((file) => file.path === suggestion.path)?.text
      if (current === undefined) throw new Error('The original file is no longer in this project.')
      const replacement = applyLatexSuggestion(
        current,
        suggestion.base,
        suggestion.from,
        suggestion.to,
        suggestion.after,
      )
      validateProjectFiles(
        project.files.map((file) =>
          file.path === suggestion.path ? { ...file, text: replacement } : file,
        ),
      )
      setUndoEdit({ path: suggestion.path, before: current, after: replacement })
      updateProject((item) => ({
        ...item,
        files: item.files.map((file) =>
          file.path === suggestion.path ? { ...file, text: replacement } : file,
        ),
      }))
      setActivePath(suggestion.path)
      setSuggestion(null)
      setInstruction('')
      setStatus('AI edit applied. Compile to update the PDF.')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function saveFileAction() {
    if (!fileAction || !project) return
    try {
      const path = safeProjectPath(fileAction.path.trim())
      if (!/\.(tex|bib|sty|cls|bst|txt|csv)$/i.test(path))
        throw new Error('Use a text file extension such as .tex, .bib, .sty or .cls.')
      if (project.files.some((file) => file.path === path && file.path !== fileAction.rename))
        throw new Error('A file with that name already exists.')
      const files = fileAction.rename
        ? project.files.map((file) => (file.path === fileAction.rename ? { ...file, path } : file))
        : [...project.files, { path, text: '' }]
      validateProjectFiles(files)
      updateProject((item) => ({
        ...item,
        files,
        mainFile: fileAction.rename === item.mainFile ? path : item.mainFile,
      }))
      setActivePath(path)
      setFileAction(null)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section ref={workspace} className={styles.workspace} aria-label="LaTeX editor">
      {!embedded && (
        <header
          className="flex flex-wrap items-center gap-2 border-b border-border/70 px-3 py-3 sm:px-4"
          style={{ paddingTop: 'max(.75rem, env(safe-area-inset-top))' }}
        >
          <span className="liquid-glass-control flex h-9 w-9 items-center justify-center rounded-xl text-brand-orange">
            <FacetedGlyph kind="repository" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold">LaTeX editor</h2>
            <p className="text-[10px] text-muted-foreground">
              Your source. Your PDF. On your device.
            </p>
          </div>
          <button
            className={styles.iconButton}
            aria-label={fullscreen ? 'Exit full screen' : 'Expand LaTeX editor'}
            onClick={onToggleFullscreen}
          >
            <FacetedGlyph kind={fullscreen ? 'panel-close' : 'panel'} size={16} />
          </button>
          <button className={styles.iconButton} aria-label="Close LaTeX editor" onClick={onClose}>
            <FacetedGlyph kind="close" size={15} />
          </button>
        </header>
      )}
      {project ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2">
            <input
              aria-label="LaTeX project name"
              value={project.name}
              maxLength={80}
              onChange={(e) => updateProject((item) => ({ ...item, name: e.target.value }))}
              className="w-full min-w-0 rounded-lg bg-transparent px-2 py-1.5 text-xs font-semibold outline-none sm:w-auto sm:flex-1"
            />
            <select
              aria-label="Open saved LaTeX project"
              value={project.id}
              disabled={busy || actionBusy}
              onChange={(e) => {
                const saved = projects.find((item) => item.id === e.target.value)
                if (saved) void activate(saved)
              }}
              className="liquid-glass-control max-w-36 rounded-lg px-2 py-1.5 text-[11px]"
            >
              <option value={project.id}>{project.name || 'Current project'}</option>
              {projects
                .filter((item) => item.id !== project.id)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
            <select
              aria-label="New LaTeX project"
              value=""
              disabled={busy || actionBusy}
              onChange={(e) => {
                if (e.target.value) void newProject(e.target.value as LatexTemplate)
              }}
              className="liquid-glass-control max-w-32 rounded-lg px-2 py-1.5 text-[11px]"
            >
              <option value="" disabled>
                New project
              </option>
              <option value="article">Article</option>
              <option value="cv">CV</option>
              <option value="arabic">Arabic document</option>
            </select>
            <button
              className={styles.iconButton}
              disabled={busy || actionBusy}
              onClick={() => input.current?.click()}
            >
              <FacetedGlyph kind="folder" size={13} />
              Import
            </button>
            <button
              className={styles.iconButton}
              onClick={() => {
                try {
                  download(exportLatexZip(project), projectFilename(project.name) + '.zip')
                } catch (e) {
                  setError((e as Error).message)
                }
              }}
            >
              <FacetedGlyph kind="download" size={13} />
              ZIP
            </button>
            <input
              ref={input}
              type="file"
              multiple
              accept=".tex,.zip,.bib,.sty,.cls,image/*,.pdf,.ttf,.otf"
              aria-label="Import LaTeX project"
              className="sr-only"
              onChange={(e) => {
                void importFiles(Array.from(e.target.files || []))
                e.target.value = ''
              }}
            />
            <input
              ref={addInput}
              type="file"
              multiple
              aria-label="Add LaTeX project files"
              className="sr-only"
              onChange={(e) => {
                void importFiles(Array.from(e.target.files || []), true)
                e.target.value = ''
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3 py-2">
            <button
              className={cn(styles.iconButton, filesOpen && 'bg-secondary/60')}
              aria-pressed={filesOpen}
              onClick={() => setFilesOpen(!filesOpen)}
            >
              <FacetedGlyph kind="folder" size={13} />
              Files
            </button>
            <div
              className="flex gap-1 rounded-full bg-secondary/50 p-0.5"
              role="group"
              aria-label="LaTeX workspace view"
            >
              {(['code', 'preview', 'split'] as const).map((tab) => (
                <button
                  key={tab}
                  aria-pressed={view === tab}
                  onClick={() => setView(tab)}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-[10px] font-medium',
                    tab === 'split' && styles.splitTab,
                    view === tab && 'liquid-glass-pill-active',
                  )}
                >
                  {tab === 'code' ? 'Code' : tab === 'preview' ? 'PDF' : 'Split'}
                </button>
              ))}
            </div>
            <div className="flex-1" />
            <select
              aria-label="TeX engine"
              value={project.engine}
              disabled={busy}
              onChange={(e) =>
                updateProject((item) => ({ ...item, engine: e.target.value as LatexEngine }))
              }
              className="liquid-glass-control rounded-lg px-2 py-1.5 text-[11px]"
            >
              <option value="pdflatex">pdfLaTeX</option>
              <option value="xelatex">XeLaTeX</option>
            </select>
            {busy ? (
              <button
                onClick={cancelCompile}
                className="liquid-glass-btn rounded-full px-4 py-2 text-xs"
              >
                Cancel
              </button>
            ) : (
              <button
                onClick={() => void compile()}
                disabled={actionBusy}
                className="liquid-glass-btn-accent inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold"
              >
                <FacetedGlyph kind="wrench" size={13} />
                Compile
              </button>
            )}
            <button
              disabled={!pdf}
              onClick={() => {
                if (pdf) download(pdf.blob, projectFilename(project.name) + '.pdf')
              }}
              className={cn(styles.iconButton, 'disabled:opacity-30')}
            >
              <FacetedGlyph kind="download" size={13} />
              PDF
            </button>
          </div>
          {(error || storageError) && (
            <div
              role="alert"
              className="flex shrink-0 items-start justify-between gap-3 border-b border-red-500/15 bg-red-500/5 px-4 py-2 text-xs leading-relaxed text-red-700 dark:text-red-300"
            >
              <span>{error || storageError}</span>
              <button
                aria-label="Dismiss editor error"
                onClick={() => {
                  setError('')
                  setStorageError('')
                }}
                className="p-1"
              >
                <FacetedGlyph kind="close" size={10} />
              </button>
            </div>
          )}
          {busy && (
            <p
              role="status"
              className="flex shrink-0 items-center gap-2 border-b border-brand-orange/10 bg-brand-orange/5 px-4 py-2 text-[11px] text-muted-foreground"
            >
              <FacetedGlyph kind="spinner" size={12} className="animate-spin text-brand-orange" />
              {progress}
            </p>
          )}
          {pdf && pdf.revision !== project.updatedAt && (
            <p className="border-b border-border/50 px-4 py-1.5 text-[10px] text-muted-foreground">
              Source changed. Compile again to update the PDF preview.
            </p>
          )}
          {suggestion ? (
            <section aria-label="Review AI LaTeX edit" className="flex min-h-0 flex-1 flex-col p-4">
              <div className="mb-4">
                <h3 className="text-sm font-bold">Review the suggested edit</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {suggestion.path} ·{' '}
                  {suggestion.from === 0 && suggestion.to === suggestion.base.length
                    ? 'Current file'
                    : 'Selected text'}{' '}
                  · Your source changes only when you apply.
                </p>
              </div>
              <div className={`${styles.review} grid flex-1 gap-3 sm:grid-cols-2`}>
                <div className="min-w-0 rounded-xl border border-border bg-background/40 p-3">
                  <h4 className="mb-3 text-xs font-semibold text-muted-foreground">Original</h4>
                  <pre dir="ltr" className="font-mono text-[11px] leading-relaxed">
                    {suggestion.before}
                  </pre>
                </div>
                <div className="min-w-0 rounded-xl border border-brand-orange/25 bg-brand-orange/5 p-3">
                  <h4 className="mb-3 text-xs font-semibold text-brand-orange">Suggested</h4>
                  <pre dir="ltr" className="font-mono text-[11px] leading-relaxed">
                    {suggestion.after}
                  </pre>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={applySuggestion}
                  className="liquid-glass-btn-accent rounded-full px-5 py-2.5 text-xs font-semibold"
                >
                  Apply edit
                </button>
                <button
                  onClick={() => setSuggestion(null)}
                  className="liquid-glass-btn rounded-full px-5 py-2.5 text-xs"
                >
                  Discard
                </button>
              </div>
            </section>
          ) : (
            <div className={styles.columns} data-files={filesOpen} data-view={view}>
              {filesOpen && (
                <aside className={styles.files} aria-label="LaTeX project files">
                  <div className="flex items-center justify-between gap-1 px-3 py-2">
                    <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Project files
                    </h3>
                    <button
                      aria-label="New LaTeX file"
                      onClick={() => setFileAction({ path: 'chapter.tex' })}
                      className={styles.iconButton}
                      disabled={busy}
                    >
                      <FacetedGlyph kind="plus" size={11} />
                    </button>
                  </div>
                  <button
                    disabled={busy || actionBusy}
                    onClick={() => addInput.current?.click()}
                    className="mx-2 mb-3 flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] text-muted-foreground hover:bg-secondary"
                  >
                    <FacetedGlyph kind="attachment" size={11} />
                    Add files
                  </button>
                  {fileAction && (
                    <form
                      className="mx-2 mb-3 space-y-2 rounded-xl bg-secondary/50 p-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        saveFileAction()
                      }}
                    >
                      <input
                        autoFocus
                        aria-label="New or renamed file path"
                        value={fileAction.path}
                        onChange={(e) => setFileAction({ ...fileAction, path: e.target.value })}
                        className="input w-full text-[11px]"
                      />
                      <div className="flex gap-2">
                        <button
                          className="text-[10px] font-semibold text-brand-orange"
                          type="submit"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="text-[10px] text-muted-foreground"
                          onClick={() => setFileAction(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                  <ul className="space-y-1 px-2">
                    {project.files.map((file) => (
                      <li
                        key={file.path}
                        className={cn(
                          'group rounded-lg',
                          file.path === activePath && styles.fileActive,
                        )}
                      >
                        <button
                          title={file.path}
                          onClick={() => {
                            setActivePath(file.path)
                            setSelection({ from: 0, to: 0 })
                            cancelAi()
                          }}
                          className="flex w-full items-center gap-2 px-2 py-2 text-left text-[11px]"
                        >
                          <FacetedGlyph
                            kind={file.text !== undefined ? 'file' : 'attachment'}
                            size={12}
                            className="shrink-0"
                          />
                          <span className="min-w-0 flex-1 break-all">{file.path}</span>
                          {file.path === project.mainFile && (
                            <span
                              title="Main file"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-orange"
                            />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mx-3 mt-5 border-t border-border/60 pt-3">
                    <label className="text-[10px] text-muted-foreground">
                      Main file
                      <select
                        aria-label="Main LaTeX file"
                        value={project.mainFile}
                        disabled={busy}
                        onChange={(e) =>
                          updateProject((item) => ({ ...item, mainFile: e.target.value }))
                        }
                        className="liquid-glass-control mt-2 w-full rounded-lg p-2 text-[10px]"
                      >
                        {project.files
                          .filter((file) => /\.tex$/i.test(file.path))
                          .map((file) => (
                            <option key={file.path} value={file.path}>
                              {file.path}
                            </option>
                          ))}
                      </select>
                    </label>
                    {activeFile && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          disabled={busy}
                          onClick={() => setFileAction({ path: activePath, rename: activePath })}
                          className="text-[10px] text-muted-foreground hover:text-brand-orange"
                        >
                          Rename
                        </button>
                        <button
                          disabled={busy || activePath === project.mainFile}
                          onClick={() => {
                            updateProject((item) => ({
                              ...item,
                              files: item.files.filter((file) => file.path !== activePath),
                            }))
                            setActivePath(project.mainFile)
                          }}
                          className="text-[10px] text-muted-foreground hover:text-red-500 disabled:opacity-30"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </aside>
              )}
              <section className={styles.code} aria-label="LaTeX source editor">
                <div className="flex min-h-10 flex-wrap items-center gap-1 border-b border-border/50 px-2">
                  <span className="mr-auto max-w-40 truncate px-2 text-[10px] font-medium text-muted-foreground">
                    {activePath}
                  </span>
                  {source !== undefined && (
                    <>
                      <button
                        title="Bold"
                        className={styles.iconButton}
                        onClick={() => editor.current?.insert('\\textbf{', '}')}
                      >
                        <strong>B</strong>
                      </button>
                      <button
                        title="Italic"
                        className={styles.iconButton}
                        onClick={() => editor.current?.insert('\\textit{', '}')}
                      >
                        <em>I</em>
                      </button>
                      <button
                        title="Insert section"
                        className={styles.iconButton}
                        onClick={() => editor.current?.insert('\n\\section{', '}\n')}
                      >
                        §
                      </button>
                      <button
                        title="Insert equation"
                        className={styles.iconButton}
                        onClick={() =>
                          editor.current?.insert('\n\\begin{equation}\n', '\n\\end{equation}\n')
                        }
                      >
                        ∑
                      </button>
                      <button
                        title="Download current source file"
                        aria-label="Download current LaTeX source"
                        className={styles.iconButton}
                        onClick={() => {
                          if (activeFile)
                            download(
                              new Blob([fileBytes(activeFile)], {
                                type: 'text/plain;charset=utf-8',
                              }),
                              activePath.split('/').pop() || 'source.tex',
                            )
                        }}
                      >
                        <FacetedGlyph kind="download" size={12} />
                      </button>
                    </>
                  )}
                </div>
                <div className="min-h-0 flex-1">
                  {source !== undefined ? (
                    <LatexCodeEditor
                      key={`${project.id}:${activePath}`}
                      ref={editor}
                      value={source}
                      onChange={updateSource}
                      onSelection={setSelection}
                      onCompile={() => void compile()}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center">
                      <FacetedGlyph kind="attachment" size={28} />
                      <p className="max-w-xs break-all text-xs font-semibold">{activePath}</p>
                      <p className="text-[11px] text-muted-foreground">
                        This asset is included when you compile or export the project.
                      </p>
                      {activeFile && (
                        <button
                          onClick={() =>
                            download(
                              new Blob([fileBytes(activeFile)]),
                              activePath.split('/').pop() || 'asset',
                            )
                          }
                          className="liquid-glass-btn rounded-full px-4 py-2 text-xs"
                        >
                          Download file
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
              <section className={styles.preview} aria-label="LaTeX PDF preview">
                <div className="flex min-h-10 items-center gap-2 border-b border-border/50 px-3 text-[10px] font-medium text-muted-foreground">
                  <FacetedGlyph kind="file" size={12} />
                  PDF preview
                  <span className="ml-auto">
                    {project.engine === 'xelatex' ? 'XeLaTeX' : 'pdfLaTeX'}
                  </span>
                </div>
                <div className="min-h-0 flex-1">
                  {pdf ? (
                    <PdfPreview file={pdf.blob} />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
                      <span className="liquid-glass-control flex h-16 w-16 items-center justify-center rounded-2xl text-brand-orange">
                        <FacetedGlyph kind="file" size={28} />
                      </span>
                      <h3 className="text-sm font-semibold">Your document, compiled here</h3>
                      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                        Write or import your LaTeX source, then choose Compile to create a real PDF.
                      </p>
                      <p className="max-w-xs text-[10px] leading-relaxed text-muted-foreground">
                        The first compile downloads TeX and required packages. Later compiles use
                        the browser cache.
                      </p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}
          <div className="shrink-0 border-t border-border/60">
            <button
              onClick={() => setLogsOpen(!logsOpen)}
              aria-expanded={logsOpen}
              className="flex w-full items-center gap-2 px-4 py-2 text-[10px] text-muted-foreground"
            >
              <FacetedGlyph
                kind={diagnostics.some((item) => !item.warning) ? 'alert' : 'check-circle'}
                size={11}
              />
              <span>
                {diagnostics.filter((item) => !item.warning).length} errors ·{' '}
                {diagnostics.filter((item) => item.warning).length} warnings
              </span>
              <span className="ml-auto">{logsOpen ? 'Hide log' : 'Show log'}</span>
              <FacetedGlyph kind="chevron-down" size={9} />
            </button>
            {logsOpen && (
              <div className="max-h-40 overflow-auto border-t border-border/40 px-4 py-3">
                {diagnostics.map((item, index) => (
                  <button
                    key={index}
                    onClick={() => {
                      const target = item.file
                        ? project.files.find(
                            (file) =>
                              file.path === item.file ||
                              file.path === item.file?.replace(/^\.\//, ''),
                          )?.path
                        : project.mainFile
                      if (target) {
                        setActivePath(target)
                        setView('code')
                        if (item.line) setPendingLine({ path: target, line: item.line })
                      }
                    }}
                    className="mb-2 block text-left text-[11px] text-brand-orange"
                  >
                    {item.line ? `Line ${item.line}: ` : ''}
                    {item.message}
                  </button>
                ))}
                <pre
                  dir="ltr"
                  className="whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-muted-foreground"
                >
                  {log ||
                    'Compile a document to see its TeX log here. Biber is not included; use BibTeX or provide a prebuilt .bbl file.'}
                </pre>
              </div>
            )}
          </div>
          {!embedded && !suggestion && (
            <div className="shrink-0 border-t border-border/60 bg-background/25 px-3 py-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-[10px]">
                <span className="flex items-center gap-1.5 font-semibold">
                  <FacetedGlyph kind="sparkles" size={12} className="text-brand-orange" />
                  AI editing assistant
                </span>
                {undoEdit && (
                  <button
                    onClick={() => {
                      const current = project.files.find(
                        (file) => file.path === undoEdit.path,
                      )?.text
                      if (current !== undoEdit.after) {
                        setError(
                          'The file has newer changes. Use the editor’s Undo shortcut to preserve them.',
                        )
                        return
                      }
                      updateProject((item) => ({
                        ...item,
                        files: item.files.map((file) =>
                          file.path === undoEdit.path ? { ...file, text: undoEdit.before } : file,
                        ),
                      }))
                      setUndoEdit(null)
                    }}
                    className="text-muted-foreground hover:text-brand-orange"
                  >
                    Undo AI edit
                  </button>
                )}
              </div>
              <form
                className="liquid-glass-control flex items-end gap-2 rounded-2xl px-3 py-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void askAi()
                }}
              >
                <textarea
                  aria-label="Ask AI to edit LaTeX"
                  rows={1}
                  maxLength={2000}
                  disabled={aiBusy || source === undefined}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Describe an edit, or select code and ask for a fix…"
                  className="max-h-24 min-h-8 min-w-0 flex-1 resize-y bg-transparent py-1.5 text-xs outline-none disabled:opacity-40"
                />
                {aiBusy ? (
                  <button type="button" onClick={cancelAi} className={styles.iconButton}>
                    Cancel AI
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={source === undefined || !instruction.trim()}
                    className="liquid-glass-btn-accent flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-30"
                    aria-label="Request LaTeX AI edit"
                  >
                    <FacetedGlyph kind="arrow" size={13} />
                  </button>
                )}
              </form>
              <p className="mt-2 text-[9px] leading-relaxed text-muted-foreground">
                {aiBusy
                  ? 'Preparing an edit for you to review…'
                  : !aiAvailable
                    ? aiUnavailableReason || 'Sign in to use AI. You can edit and compile locally.'
                    : `${selection.from !== selection.to ? 'Only your selected code' : 'Your current file'} and your instruction are sent to AI when you submit. Review before applying.`}
              </p>
            </div>
          )}
          <footer className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 px-4 py-2 text-[9px] text-muted-foreground">
            <span role="status">{status}</span>
            <span className="ml-auto">{project.files.length} files · Local workspace</span>
            <a
              href="/licenses/latex-engine.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              Engine & licenses
            </a>
          </footer>
        </>
      ) : (
        <div
          role="status"
          className="flex flex-1 items-center justify-center p-6 text-xs text-muted-foreground"
        >
          {error || 'Opening your local projects…'}
        </div>
      )}
    </section>
  )
}
