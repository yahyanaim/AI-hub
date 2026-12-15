/* eslint-disable @next/next/no-img-element -- Local project assets never leave the browser. */
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { cn } from '@/lib/utils'
import { LatexCompilerClient } from '@/lib/latex/compiler'
import type { PdfImportMode } from '@/lib/latex/pdf-import'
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
import { deleteLatexProject, listLatexProjects, saveLatexProject } from '@/lib/latex/storage'
import { LatexCodeEditor, type LatexEditorHandle } from './LatexCodeEditor'
import styles from './latex.module.css'

const PdfPreview = dynamic(() => import('./LatexPdfPreview'), {
  ssr: false,
  loading: () => <p className="p-6 text-xs text-muted-foreground">Opening PDF preview…</p>,
})
const KITS_OWNER = 'kits-local'
const XELATEX_REQUIRED =
  /\\(?:usepackage(?:\[[^\]]*\])?\{(?:fontspec|polyglossia|unicode-math)\}|setmainfont|setsansfont|newfontfamily)/

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

async function prepareOutput(project: LatexProject) {
  if (!project.files.some((file) => file.path === 'layout.def')) return { project, message: '' }
  const { preparePdfEdits } = await import('@/lib/latex/pdf-edits')
  const result = await preparePdfEdits(project)
  const notes: string[] = []
  if (result.native)
    notes.push(
      'Original PDF font used for ' + result.native + (result.native === 1 ? ' edit.' : ' edits.'),
    )
  if (result.fitted) notes.push('Some text was narrowed to fit.')
  if (result.fallback)
    notes.push(
      'LaTeX overlay used for ' +
        result.fallback +
        (result.fallback === 1 ? ' edit.' : ' edits.') +
        ' Fonts may differ and old text may remain accessible.',
    )
  if (!notes.length)
    notes.push('No text replacements detected. Edit the second argument of PDFText, then compile.')
  return { project: result.project, message: notes.join(' ') }
}

export function LatexWorkspace({ legacyOwner }: { legacyOwner: string }) {
  const [project, setProject] = useState<LatexProject | null>(null)
  const [projects, setProjects] = useState<LatexProject[]>([])
  const [activePath, setActivePath] = useState('')
  const [pendingLine, setPendingLine] = useState<{ path: string; line: number } | null>(null)
  const [filesOpen, setFilesOpen] = useState(true)
  const [view, setView] = useState<'split' | 'code' | 'preview'>('split')
  const [status, setStatus] = useState('Opening your local workspace…')
  const [storageError, setStorageError] = useState('')
  const [error, setError] = useState('')
  const [pdfImportMessage, setPdfImportMessage] = useState('')
  const [pdfImportMode, setPdfImportMode] = useState<PdfImportMode>('layout')
  const [busy, setBusy] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [log, setLog] = useState('')
  const [logsOpen, setLogsOpen] = useState(false)
  const [pdf, setPdf] = useState<{ blob: Blob; revision: number } | null>(null)
  const [fileAction, setFileAction] = useState<{ path: string; rename?: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pdfInput = useRef<HTMLInputElement>(null)
  const workspace = useRef<HTMLElement>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const editor = useRef<LatexEditorHandle>(null)
  const projectRef = useRef(project)
  projectRef.current = project
  const legacyProjects = useRef(new Set<string>())
  const deletedIds = useRef(new Set<string>())
  const compiler = useRef<LatexCompilerClient | null>(null)
  const compileId = useRef(0)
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
    }
  }, [])
  useEffect(() => {
    let cancelled = false
    void (async () => {
      let saved: LatexProject[] = []
      try {
        const [kits, legacy] = await Promise.all([
          listLatexProjects(KITS_OWNER),
          listLatexProjects(legacyOwner),
        ])
        if (cancelled) return
        legacyProjects.current = new Set(legacy.map(({ id }) => id))
        saved = [...kits, ...legacy].sort((a, b) => b.updatedAt - a.updatedAt)
      } catch {
        if (!cancelled)
          setStorageError('Local saving is unavailable. Export your project to keep a copy.')
      }
      const initial = saved[0] || (await newLatexTemplate())
      if (cancelled) return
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
    }
  }, [legacyOwner])
  useEffect(() => {
    if (!project || deletedIds.current.has(project.id)) return
    const owner = legacyProjects.current.has(project.id) ? legacyOwner : KITS_OWNER
    setStatus('Saving locally…')
    const timeout = setTimeout(() => {
      if (deletedIds.current.has(project.id)) return
      void saveLatexProject(owner, project)
        .then(() => {
          if (!mounted.current || projectRef.current !== project || deletedIds.current.has(project.id))
            return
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
  }, [project, legacyOwner])
  // Flush the latest edit on close instead of losing the last debounce interval.
  useEffect(
    () => () => {
      const latest = projectRef.current
      if (latest && !deletedIds.current.has(latest.id)) {
        const owner = legacyProjects.current.has(latest.id) ? legacyOwner : KITS_OWNER
        void saveLatexProject(owner, latest).catch(() => {})
      }
    },
    [legacyOwner],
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
  function cancelCompile() {
    compileId.current++
    compiler.current?.cancel()
    setBusy(false)
    setProgress('')
    setStatus('Compilation cancelled')
  }
  async function activate(next: LatexProject, skipSavingPrevious = false) {
    cancelCompile()
    const previous = projectRef.current
    if (!skipSavingPrevious && previous && !deletedIds.current.has(previous.id)) {
      const owner = legacyProjects.current.has(previous.id) ? legacyOwner : KITS_OWNER
      await saveLatexProject(owner, previous).catch(() => {})
    }
    if (!mounted.current) return
    setProject(next)
    setActivePath(next.mainFile)
    setPdf(null)
    setLog('')
    setError('')
    setPdfImportMessage('')
    setFileAction(null)
  }
  async function removeDocument(target: LatexProject) {
    if (busy || actionBusy) return
    const label = target.name || 'Untitled document'
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${label}" from this device?`)) {
      return
    }
    setActionBusy(true)
    setError('')
    try {
      deletedIds.current.add(target.id)
      const owner = legacyProjects.current.has(target.id) ? legacyOwner : KITS_OWNER
      await Promise.all([
        deleteLatexProject(owner, target.id).catch(() => {}),
        deleteLatexProject(KITS_OWNER, target.id).catch(() => {}),
      ])
      legacyProjects.current.delete(target.id)
      const remaining = projects.filter((item) => item.id !== target.id)
      if (!mounted.current) return
      setProjects(remaining)
      if (projectRef.current?.id === target.id) {
        const next = remaining[0] || (await newLatexTemplate())
        if (!mounted.current) return
        await activate(next, true)
      }
      setStatus(`Deleted "${label}"`)
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setActionBusy(false)
    }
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
  async function convertPdf(file: File) {
    setActionBusy(true)
    setError('')
    setPdfImportMessage('Converting the PDF on your device…')
    try {
      const { importPdfAsLatex } = await import('@/lib/latex/pdf-import')
      const { project, embeddedPages, pages } = await importPdfAsLatex(
        file, undefined, pdfImportMode,
      )
      if (!mounted.current) return
      await activate(project)
      if (!mounted.current) return
      const originalPdf = project.files.find((item) => item.path === 'original.pdf')?.bytes
      if (pdfImportMode === 'layout' && originalPdf) {
        setPdf({
          blob: new Blob([new Uint8Array(originalPdf)], { type: 'application/pdf' }),
          revision: project.updatedAt,
        })
      }
      setView((current) => (current === 'preview' && !originalPdf ? 'code' : current))
      if (pdfImportMode === 'layout') {
        setPdfImportMessage(
          'Edit the second argument of PDFText and compile. Compatible edits reuse the original PDF font. Export the ZIP to keep the layout. Never use this for redaction.' +
            (embeddedPages ? ' Image-only pages stay as images.' : ''),
        )
      } else {
        setPdfImportMessage(
          embeddedPages === pages
            ? 'This PDF has no selectable text. Pages are included as images. Use OCR first to get editable LaTeX.'
            : 'Edit main.tex, then choose Compile and Download PDF.' +
              (embeddedPages ? ' Pages without selectable text remain as images.' : '') +
              ' Review equations, images and tables before downloading.',
        )
      }
    } catch (e) {
      if (mounted.current) {
        setError((e as Error).message)
        setPdfImportMessage('')
      }
    } finally {
      if (mounted.current) setActionBusy(false)
    }
  }

  async function importFiles(files: File[], add = false) {
    const first = files[0]
    if (!first) return
    if (!add && files.length === 1 && (first.type === 'application/pdf' || /\.pdf$/i.test(first.name))) {
      return convertPdf(first)
    }
    setActionBusy(true)
    setError('')
    setPdfImportMessage('')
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
        await activate(createLatexProject(imported, first.name.replace(/\.(zip|tex)$/i, '')))
    } catch (e) {
      if (mounted.current) {
        setError((e as Error).message)
        setPdfImportMessage('')
      }
    } finally {
      if (mounted.current) setActionBusy(false)
    }
  }
  const compile = useCallback(async () => {
    const rawSnapshot = projectRef.current
    if (!rawSnapshot || busy || actionBusy) return
    const mainSource =
      rawSnapshot.files.find((file) => file.path === rawSnapshot.mainFile)?.text || ''
    const autoXeLaTeX = rawSnapshot.engine === 'pdflatex' && XELATEX_REQUIRED.test(mainSource)
    const snapshot: LatexProject = autoXeLaTeX
      ? { ...rawSnapshot, engine: 'xelatex' }
      : rawSnapshot
    if (autoXeLaTeX) {
      setProject((current) =>
        current && current.id === rawSnapshot.id ? { ...current, engine: 'xelatex' } : current,
      )
    }
    const requestId = ++compileId.current
    setBusy(true)
    setError('')
    setLog('')
    setProgress(
      autoXeLaTeX
        ? 'Switched to XeLaTeX for Unicode/font support. Preparing your project…'
        : 'Preparing your project…',
    )
    try {
      const output = await prepareOutput(snapshot)
      if (!mounted.current || compileId.current !== requestId) return
      compiler.current ||= new LatexCompilerClient()
      const result = await compiler.current.compile(output.project, (message) => {
        if (mounted.current && compileId.current === requestId) setProgress(message)
      })
      if (!mounted.current || compileId.current !== requestId) return
      setLog((result.log || result.error || '').slice(-160000))
      if (result.success && result.pdf) {
        setPdf({
          blob: new Blob([new Uint8Array(result.pdf)], { type: 'application/pdf' }),
          revision: snapshot.updatedAt,
        })
        if (output.message) setPdfImportMessage(output.message)
        setStatus('PDF compiled on your device')
        const narrow = (workspace.current?.clientWidth || window.innerWidth) <= 850
        setView((current) => (narrow ? 'preview' : current === 'code' ? 'split' : current))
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
  }, [busy, actionBusy])
  async function exportProject(snapshot: LatexProject) {
    setActionBusy(true)
    setError('')
    try {
      const output = await prepareOutput(snapshot)
      if (!mounted.current) return
      download(exportLatexZip(output.project), projectFilename(snapshot.name) + '.zip')
      if (output.message) setPdfImportMessage(output.message)
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setActionBusy(false)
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
            <button
              type="button"
              title={`Delete "${project.name || 'current document'}"`}
              aria-label={`Delete "${project.name || 'current document'}"`}
              disabled={busy || actionBusy}
              onClick={() => void removeDocument(project)}
              className={cn(styles.iconButton, 'text-muted-foreground hover:text-red-500')}
            >
              <FacetedGlyph kind="close" size={11} />
              Delete
            </button>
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
            <div className="inline-flex items-center gap-1" role="group" aria-label="PDF conversion">
              <select
                aria-label="PDF import mode"
                value={pdfImportMode}
                disabled={busy || actionBusy}
                onChange={(event) => setPdfImportMode(event.target.value as PdfImportMode)}
                className="liquid-glass-control rounded-lg px-2 py-1.5 text-[11px]"
              >
                <option value="layout">Keep original style</option>
                <option value="flow">Plain LaTeX article</option>
              </select>
              <button
                type="button"
                className={cn(styles.iconButton, 'text-brand-orange')}
                disabled={busy || actionBusy}
                onClick={() => pdfInput.current?.click()}
              >
                <FacetedGlyph kind="attachment" size={13} />
                Upload PDF
              </button>
            </div>
            <button
              className={styles.iconButton}
              disabled={busy || actionBusy}
              onClick={() => void exportProject(project)}
            >
              <FacetedGlyph kind="download" size={13} />
              ZIP
            </button>
            <input
              ref={pdfInput}
              type="file"
              accept=".pdf,application/pdf"
              aria-label="Choose a PDF to convert to LaTeX"
              className="sr-only"
              tabIndex={-1}
              disabled={busy || actionBusy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void convertPdf(file)
                e.target.value = ''
              }}
            />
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
                  {tab === 'code' ? 'Code' : tab === 'preview' ? 'Preview' : 'Split'}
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
              disabled={!pdf || pdf.revision !== project.updatedAt || busy || actionBusy}
              onClick={() => {
                if (pdf) download(pdf.blob, projectFilename(project.name) + '.pdf')
              }}
              className={cn(styles.iconButton, 'disabled:opacity-30')}
            >
              <FacetedGlyph kind="download" size={13} />
              Download PDF
            </button>
          </div>
          {pdfImportMessage && (
            <p role="status" className="shrink-0 border-b border-border/60 px-4 py-2 text-[11px] text-muted-foreground">
              {pdf?.revision === project.updatedAt && !project.files.some(f => f.path === 'layout.def')
                ? 'Your PDF is ready. Choose Download PDF to save it.'
                : pdfImportMessage}
            </p>
          )}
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
          <div className={styles.columns} data-files={filesOpen} data-view={view}>
            {filesOpen && (
              <aside className={styles.files} aria-label="LaTeX project files">
                {projects.length > 0 && (
                  <div className="mb-3 border-b border-border/60 pb-2.5">
                    <div className="flex items-center justify-between gap-1 px-3 py-2">
                      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Saved docs ({projects.length})
                      </h3>
                    </div>
                    <ul className="max-h-36 space-y-0.5 overflow-y-auto px-2">
                      {projects.map((item) => {
                        const isCurrent = item.id === project.id
                        return (
                          <li
                            key={item.id}
                            className={cn(
                              'group flex items-center gap-1 rounded-lg pr-1',
                              isCurrent && styles.fileActive,
                            )}
                          >
                            <button
                              type="button"
                              title={item.name}
                              disabled={busy || actionBusy}
                              onClick={() => {
                                if (!isCurrent) void activate(item)
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[11px]"
                            >
                              <FacetedGlyph kind="file" size={11} className="shrink-0" />
                              <span className="min-w-0 flex-1 truncate">{item.name}</span>
                            </button>
                            <button
                              type="button"
                              title={`Delete ${item.name}`}
                              aria-label={`Delete ${item.name}`}
                              disabled={busy || actionBusy}
                              onClick={() => void removeDocument(item)}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-70 transition-colors hover:bg-red-500/10 hover:text-red-500 hover:opacity-100 disabled:opacity-30"
                            >
                              <FacetedGlyph kind="close" size={10} />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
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
                  {project.files.map((file) => {
                    const isMain = file.path === project.mainFile
                    return (
                      <li
                        key={file.path}
                        className={cn(
                          'group flex items-center gap-1 rounded-lg pr-1',
                          file.path === activePath && styles.fileActive,
                        )}
                      >
                        <button
                          type="button"
                          title={file.path}
                          onClick={() => {
                            setActivePath(file.path)
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-[11px]"
                        >
                          <FacetedGlyph
                            kind={file.text !== undefined ? 'file' : 'attachment'}
                            size={12}
                            className="shrink-0"
                          />
                          <span className="min-w-0 flex-1 break-all">{file.path}</span>
                          {isMain && (
                            <span
                              title="Main file"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-orange"
                            />
                          )}
                        </button>
                        {!isMain && (
                          <button
                            type="button"
                            title={`Remove ${file.path}`}
                            aria-label={`Remove ${file.path}`}
                            disabled={busy}
                            onClick={() => {
                              updateProject((item) => ({
                                ...item,
                                files: item.files.filter((f) => f.path !== file.path),
                              }))
                              if (activePath === file.path) setActivePath(project.mainFile)
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-70 transition-colors hover:bg-red-500/10 hover:text-red-500 hover:opacity-100 disabled:opacity-30"
                          >
                            <FacetedGlyph kind="close" size={10} />
                          </button>
                        )}
                      </li>
                    )
                  })}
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
                      {activePath.endsWith('.tex') && '.tex'}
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
                      Upload a PDF or edit the LaTeX code, then choose Compile to preview your document.
                    </p>
                    <p className="max-w-xs text-[10px] leading-relaxed text-muted-foreground">
                      The first compile downloads TeX and required packages. Later compiles use
                      the browser cache.
                    </p>
                    <button
                      type="button"
                      onClick={() => void compile()}
                      disabled={busy || actionBusy}
                      className="liquid-glass-btn-accent inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-40"
                    >
                      <FacetedGlyph kind="wrench" size={13} />
                      {busy ? 'Compiling…' : 'Compile & Preview PDF'}
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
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
