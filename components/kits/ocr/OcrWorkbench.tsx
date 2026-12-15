'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { openRenderedPDF } from '@/lib/kits/engines/pdf'
import {
  MODEL_INFO, MAX_FILE_BYTES, MAX_PAGES, OcrWorkerClient, downloadBlob, formatBytes, isImage, isPdf, nativePageText,
  parsePageRange, renderImage, renderPdfPage, sniff, type ModelName, type OcrOptions, type Rendered,
} from '@/lib/kits/ocr/client'
import {
  ROLE_LABELS, arabicLetterForms, htmlDocument, jsonDocument, markdown, plainText, readingOrder, type OcrLine, type OcrPage,
} from '@/lib/kits/ocr/document'
import styles from './ocr.module.css'

type Rotation = 0 | 90 | 180 | 270
type View = 'text' | 'lines' | 'markdown' | 'json'
type Doc = { file: File; kind: 'pdf' | 'png' | 'jpg' | 'webp'; pages: number; pdf: PDFDocumentProxy | null }
type Job = { pages: number[]; done: number; current: number | null; stage: string; started: number }
type ModelState = { cached: ModelName[]; loading: { loaded: number; total: number } | null; ready: boolean; threads: number }
type FullOcrOptions = OcrOptions & { native: boolean; autoOrient: boolean; arabicForms: boolean }

const CORE: ModelName[] = ['reader', 'lines']
const COLUMN_COLORS = ['#ff6b00', '#0d9488', '#7c3aed', '#2563eb', '#db2777']
const ROLE_COLORS: Partial<Record<OcrLine['role'], string>> = {
  heading: '#2563eb', footnote: '#7c3aed', header: '#64748b', pagenum: '#64748b', caption: '#0891b2', table: '#ca8a04',
  poetry: '#db2777', code: '#16a34a', figure_text: '#94a3b8', other: '#94a3b8',
}
const btn = 'liquid-glass-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40'
const accent = 'liquid-glass-btn-accent inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40'
const lowMemoryDevice = () => {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return (mem !== undefined && mem < 4) || window.matchMedia('(max-width: 760px)').matches
}

function confidenceTone(value: number | null): 'high' | 'mid' | 'low' | 'native' {
  if (value === null) return 'native'
  if (value >= 0.9) return 'high'
  if (value >= 0.75) return 'mid'
  return 'low'
}

export function OcrWorkbench({ toolbarTarget, onStatusChange }: { toolbarTarget?: HTMLElement | null; onStatusChange: (status: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const previewHost = useRef<HTMLDivElement>(null)
  const pageFrame = useRef<HTMLDivElement>(null)
  const linesBox = useRef<HTMLDivElement>(null)
  const client = useRef<OcrWorkerClient | null>(null)
  const rendered = useRef<{ key: string; data: Rendered } | null>(null)
  const runId = useRef(0)
  const [doc, setDoc] = useState<Doc | null>(null)
  const [page, setPage] = useState(1)
  const [rotations, setRotations] = useState<Record<number, Rotation>>({})
  const [results, setResults] = useState<Record<number, OcrPage>>({})
  const [matrices, setMatrices] = useState<Record<number, { transform: number[]; rotation: number }>>({})
  const [previewKey, setPreviewKey] = useState('')
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 })
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [view, setView] = useState<View>('lines')
  const [lineQuery, setLineQuery] = useState('')
  const [zoom, setZoom] = useState<'fit' | number>('fit')
  const [showBoxes, setShowBoxes] = useState(true)
  const [heatmap, setHeatmap] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<'document' | 'text'>('document')
  const [rangeSpec, setRangeSpec] = useState('')
  const [options, setOptions] = useState<FullOcrOptions>({
    english: false, couplets: false, layout: false, native: true, autoOrient: false, arabicForms: false,
  })
  const [models, setModels] = useState<ModelState>({ cached: [], loading: null, ready: false, threads: 1 })
  const [dragging, setDragging] = useState(false)
  const [lowMemory, setLowMemory] = useState(false)
  const [offline, setOffline] = useState<'off' | 'ready' | 'unsupported'>('off')
  const [exporting, setExporting] = useState('')
  const [portalReady, setPortalReady] = useState(false)

  const result = results[page] ?? null
  const rotation = rotations[page] ?? 0
  const form = useCallback((t: string) => (options.arabicForms ? arabicLetterForms(t) : t), [options.arabicForms])
  const pagesDone = useMemo(() => Object.keys(results).map(Number).sort((a, b) => a - b), [results])
  const activeOptionCount = useMemo(
    () => [options.english, options.couplets, options.layout, options.autoOrient].filter(Boolean).length,
    [options],
  )

  // ---------------------------------------------------------------- worker lifecycle
  const getClient = useCallback(() => {
    if (!client.current) {
      client.current = new OcrWorkerClient()
      client.current.onCrash((message) => { setError(message); setJob(null); setModels((m) => ({ ...m, ready: false, loading: null })) })
    }
    return client.current
  }, [])
  useEffect(() => {
    setPortalReady(true)
    setLowMemory(lowMemoryDevice())
    if (!('serviceWorker' in navigator) || !('caches' in window)) setOffline('unsupported')
    else navigator.serviceWorker.getRegistration('/kits/pdf/ocr-studio').then((r) => { if (r?.active) setOffline('ready') }).catch(() => {})
    getClient().request({ type: 'status-models' }, (m) => { if (m.type === 'models-cached') setModels((s) => ({ ...s, cached: m.cached })) })
    const run = runId, worker = client
    return () => { run.current++; worker.current?.dispose(); worker.current = null }
  }, [getClient])
  useEffect(() => () => { void doc?.pdf?.destroy() }, [doc])
  useEffect(() => {
    if (!settingsOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSettingsOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settingsOpen])

  // Paste-to-OCR (Mathpix-style Ctrl+V / Cmd+V screenshot ingestion)
  const openRef = useRef<(file?: File | null) => Promise<void>>(async () => {})
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return
      const items = Array.from(e.clipboardData?.items ?? [])
      const media = items.find((item) => item.kind === 'file' && (item.type.startsWith('image/') || item.type === 'application/pdf'))
      const pasted = media?.getAsFile()
      if (pasted) {
        e.preventDefault()
        void openRef.current(pasted)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  // ---------------------------------------------------------------- status line
  const status = useMemo(() => {
    if (error) return error
    if (models.loading) return `Downloading OCR models · ${formatBytes(models.loading.loaded)} / ${formatBytes(models.loading.total)}`
    if (job) return `Page ${job.current ?? '…'} · ${job.stage} · ${job.done}/${job.pages.length} pages done`
    if (notice) return notice
    if (!doc) return 'Open a scanned PDF or a page image'
    return result ? `Page ${page}: ${result.lines.length} lines` : `Page ${page} of ${doc.pages} · ready to extract`
  }, [error, models.loading, job, notice, doc, result, page])
  useEffect(() => { onStatusChange(status) }, [status, onStatusChange])

  // ---------------------------------------------------------------- opening files
  async function open(file?: File | null) {
    if (!file) return
    setError(''); setNotice(''); setSettingsOpen(false); setLineQuery('')
    if (job) stop()
    if (file.size > MAX_FILE_BYTES) { setError(`This file is ${formatBytes(file.size)}; OCR Studio opens files up to ${formatBytes(MAX_FILE_BYTES)}.`); return }
    if (!isPdf(file) && !isImage(file)) { setError('Choose a PDF, PNG, JPEG or WebP file.'); return }
    const kind = await sniff(file)
    if (!kind) { setError('This file is not a valid PDF, PNG, JPEG or WebP document.'); return }
    try {
      let pdf: PDFDocumentProxy | null = null, pages = 1
      if (kind === 'pdf') {
        pdf = await openRenderedPDF(file)
        pages = pdf.numPages
        if (pages > MAX_PAGES) { await pdf.destroy(); setError(`This PDF has ${pages} pages; OCR Studio processes up to ${MAX_PAGES}.`); return }
      }
      void doc?.pdf?.destroy()
      rendered.current = null
      setDoc({ file, kind, pages, pdf }); setPage(1); setRotations({}); setResults({}); setMatrices({}); setSelected(null)
      setRangeSpec(pages > 1 ? `1-${Math.min(pages, 10)}` : '1'); setMobilePanel('document'); setZoom('fit')
    } catch (e) {
      setError(e instanceof Error && /password/i.test(e.message) ? 'This PDF is password-protected. Unlock it with the PDF Unlock tool first.' : 'This document could not be opened.')
    }
  }
  openRef.current = open
  function onDrop(event: DragEvent) {
    event.preventDefault(); setDragging(false)
    void open(event.dataTransfer.files?.[0])
  }

  // ---------------------------------------------------------------- rendering
  const render = useCallback(async (n: number, rot: Rotation, signal?: AbortSignal): Promise<Rendered> => {
    if (!doc) throw new Error('No document is open.')
    const key = `${doc.file.name}:${doc.file.size}:${n}:${rot}`
    if (rendered.current?.key === key) return rendered.current.data
    const data = doc.pdf ? await renderPdfPage(doc.pdf, n, rot, signal) : await renderImage(doc.file, rot)
    return data
  }, [doc])

  useEffect(() => {
    if (!doc) return
    let stale = false
    const key = `${doc.file.name}:${doc.file.size}:${page}:${rotation}`
    if (rendered.current?.key === key) return
    const controller = new AbortController()
    render(page, rotation, controller.signal).then((data) => {
      if (stale) return
      if (rendered.current && rendered.current.key !== key) { rendered.current.data.canvas.width = 0 }
      rendered.current = { key, data }
      const host = previewHost.current
      if (host) { host.replaceChildren(data.canvas); data.canvas.className = styles.canvas ?? '' }
      setPreviewKey(key); setPreviewSize({ width: data.canvas.width, height: data.canvas.height })
      setMatrices((m) => ({ ...m, [page]: { transform: data.transform, rotation: data.rotation } }))
    }).catch((e) => { if (!stale && !controller.signal.aborted) setError(e instanceof Error ? e.message : 'This page could not be rendered.') })
    return () => { stale = true; controller.abort() }
  }, [doc, page, rotation, render])

  // ---------------------------------------------------------------- OCR runs
  const ensureModels = useCallback((opts: OcrOptions) => new Promise<void>((resolve, reject) => {
    getClient().request({ type: 'load', options: opts }, (m) => {
      if (m.type === 'models-progress') setModels((s) => ({ ...s, loading: { loaded: m.loaded, total: m.total } }))
      else if (m.type === 'ready') { setModels((s) => ({ ...s, ready: true, loading: null, threads: m.threads, cached: [...new Set([...s.cached, ...m.loaded])] })); resolve() }
      else if (m.type === 'error') { setModels((s) => ({ ...s, loading: null })); reject(new Error(m.error)) }
    })
  }), [getClient])

  const ocrCanvas = useCallback((canvas: HTMLCanvasElement, opts: FullOcrOptions, onStage: (s: string) => void) => new Promise<Omit<OcrPage, 'page' | 'source' | 'rotation' | 'scale'> & { autoRotation?: number }>(async (resolve, reject) => {
    try {
      const bitmap = await createImageBitmap(canvas)
      getClient().request({ type: 'page', bitmap, options: { english: opts.english, couplets: opts.couplets, layout: opts.layout, autoOrient: opts.autoOrient } }, (m) => {
        if (m.type === 'progress') onStage(m.stage === 'lines' ? 'finding lines' : m.stage === 'read' ? `reading ${m.total ?? ''} lines` : m.stage === 'regions' ? 'layout regions' : m.stage === 'orientation' ? 'checking orientation' : m.stage)
        else if (m.type === 'result') resolve(m.page as never)
        else if (m.type === 'error') reject(Object.assign(new Error(m.error), { aborted: m.aborted }))
      }, [bitmap])
    } catch (e) { reject(e) }
  }), [getClient])

  async function run(pages: number[]) {
    if (!doc || job || !pages.length) return
    const id = ++runId.current
    setError(''); setNotice(''); setSettingsOpen(false)
    const opts = { ...options }
    const state: Job = { pages, done: 0, current: null, stage: 'starting', started: performance.now() }
    setJob({ ...state })
    const update = (patch: Partial<Job>) => { Object.assign(state, patch); if (runId.current === id) setJob({ ...state }) }
    try {
      let modelsReady = false
      for (const n of pages) {
        if (runId.current !== id) return
        const rot = (rotations[n] ?? 0) as Rotation
        update({ current: n, stage: 'rendering' })
        const data = await render(n, rot)
        const keepCanvas = rendered.current?.data === data
        try {
          if (doc.pdf && opts.native) {
            update({ stage: 'reading embedded text' })
            const native = await nativePageText(doc.pdf, n, data)
            if (native) {
              if (runId.current !== id) return
              setResults((r) => ({ ...r, [n]: { ...native, page: n, rotation: rot, scale: data.scale } }))
              setMatrices((m) => ({ ...m, [n]: { transform: data.transform, rotation: data.rotation } }))
              update({ done: state.done + 1 })
              continue
            }
          }
          if (!modelsReady) { update({ stage: 'loading models' }); await ensureModels(opts); modelsReady = true }
          update({ stage: 'finding lines' })
          const out = await ocrCanvas(data.canvas, opts, (stage) => update({ stage }))
          if (runId.current !== id) return
          const auto = ((out.autoRotation ?? 0) % 360) as Rotation
          const finalRotation = ((rot + auto) % 360) as Rotation
          const { autoRotation: _ignored, ...pageData } = out
          void _ignored
          setResults((r) => ({ ...r, [n]: { ...pageData, page: n, source: 'ocr', rotation: finalRotation, scale: data.scale } }))
          if (auto) setRotations((r) => ({ ...r, [n]: finalRotation }))
          else setMatrices((m) => ({ ...m, [n]: { transform: data.transform, rotation: data.rotation } }))
          update({ done: state.done + 1 })
        } finally {
          if (!keepCanvas) data.canvas.width = 0
        }
      }
      if (runId.current === id) {
        setNotice(`${pages.length === 1 ? `Page ${pages[0]}` : `${pages.length} pages`} done in ${((performance.now() - state.started) / 1000).toFixed(1)} s`)
        if (pages.includes(page)) setMobilePanel('text')
        void enableOffline()
      }
    } catch (e) {
      if (runId.current !== id) return
      const aborted = (e as { aborted?: boolean }).aborted
      setError(aborted ? '' : e instanceof Error ? e.message : 'OCR failed on this page.')
      if (aborted) setNotice('Stopped. Pages already read are kept.')
    } finally {
      if (runId.current === id) setJob(null)
    }
  }

  function stop() {
    runId.current++
    client.current?.hardStop()
    setModels((m) => ({ ...m, ready: false, loading: null }))
    setJob(null)
    setNotice('Stopped. Pages already read are kept.')
  }

  async function enableOffline() {
    if (offline !== 'off' || !('serviceWorker' in navigator)) return
    try {
      const reg = await navigator.serviceWorker.register('/ocr-studio/sw.js', { scope: '/kits/pdf/ocr-studio', type: 'classic' })
      const sw = reg.active ?? reg.installing ?? reg.waiting
      const runtime = ['/kits-assets/ocr/ort.wasm.min.mjs', '/kits-assets/ocr/ort-wasm-simd-threaded.mjs', '/kits-assets/ocr/ort-wasm-simd-threaded.wasm', '/kits-assets/pdf.worker.min.mjs',
        ...['worker', 'imgproc', 'page', 'reader', 'extras', 'models', 'detector', 'layout', 'bidi', 'bidi-classes'].map((m) => `/ocr-studio/${m}.mjs`)]
      const urls = [location.pathname, ...runtime, ...performance.getEntriesByType('resource').map((r) => r.name)]
      const send = (w: ServiceWorker) => w.postMessage({ type: 'precache', urls })
      if (sw?.state === 'activated') send(sw)
      else sw?.addEventListener('statechange', () => { if (sw.state === 'activated') send(sw) })
      setOffline('ready')
    } catch {
      setOffline('unsupported')
    }
  }

  function clearModels() {
    getClient().request({ type: 'clear-cache' }, (m) => {
      if (m.type === 'cache-cleared') { setModels({ cached: [], loading: null, ready: false, threads: 1 }); setNotice('Downloaded OCR models were removed from this browser.') }
    })
  }

  // ---------------------------------------------------------------- selection & editing
  const selectLine = useCallback((i: number, from: 'box' | 'text') => {
    setSelected(i)
    if (from === 'box') {
      setMobilePanel('text')
      if (view !== 'lines') setView('lines')
      requestAnimationFrame(() => document.getElementById(`ocr-line-${i}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
    } else {
      requestAnimationFrame(() => document.getElementById(`ocr-box-${i}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }))
    }
  }, [view])

  async function edit(i: number, text: string) {
    setResults((r) => {
      const p = r[page]
      if (!p) return r
      const lines = p.lines.map((l, k) => (k === i ? { ...l, text, visual: l.reader === 'pdf-text' ? text : l.visual } : l))
      return { ...r, [page]: { ...p, lines } }
    })
    try {
      const bidi = (await import(/* webpackIgnore: true */ '/ocr-studio/bidi.mjs' as string)) as { visualLabel: (t: string, base?: number) => string }
      const visual = bidi.visualLabel(text, 1)
      setResults((r) => {
        const p = r[page]
        if (!p || p.lines[i]?.text !== text) return r
        return { ...r, [page]: { ...p, lines: p.lines.map((l, k) => (k === i ? { ...l, visual } : l)) } }
      })
    } catch { /* keep the previous visual text */ }
  }

  function copy(text: string, what: string) {
    navigator.clipboard.writeText(text).then(() => setNotice(`${what} copied`), () => setError('Copying was blocked by the browser. Use an export instead.'))
  }

  // ---------------------------------------------------------------- exports
  const baseName = (doc?.file.name ?? 'document').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'document'
  const donePages = () => pagesDone.map((n) => results[n]!).map((p) => (options.arabicForms ? { ...p, lines: p.lines.map((l) => ({ ...l, text: arabicLetterForms(l.text) })) } : p))
  async function exportAs(format: 'txt' | 'md' | 'json' | 'html' | 'docx' | 'epub' | 'pdf') {
    if (!pagesDone.length || !doc) return
    setExporting(format); setError('')
    try {
      const pages = donePages(), lang = options.arabicForms ? 'ar' : 'fa'
      if (format === 'txt') downloadBlob(new Blob([plainText(pages)], { type: 'text/plain;charset=utf-8' }), `${baseName}.txt`)
      else if (format === 'md') downloadBlob(new Blob([markdown(pages, baseName)], { type: 'text/markdown;charset=utf-8' }), `${baseName}.md`)
      else if (format === 'json') downloadBlob(new Blob([jsonDocument(pages, { file: doc.file.name, models: 'iw4p/ketab-ocr@be242846 (v9 reader, PP-OCRv5 line finder)', confidence_note: 'confidence is the model’s mean per-letter probability, not measured accuracy' })], { type: 'application/json' }), `${baseName}.json`)
      else if (format === 'html') downloadBlob(new Blob([htmlDocument(pages, baseName, lang)], { type: 'text/html;charset=utf-8' }), `${baseName}.html`)
      else if (format === 'docx') { const { docxBlob } = await import('@/lib/kits/ocr/exports'); downloadBlob(await docxBlob(pages, baseName, options.arabicForms ? 'ar-SA' : 'fa-IR'), `${baseName}.docx`) }
      else if (format === 'epub') { const { epubBlob } = await import('@/lib/kits/ocr/exports'); downloadBlob(await epubBlob(pages, baseName, lang), `${baseName}.epub`) }
      else if (format === 'pdf') await exportSearchablePdf()
    } catch (e) {
      setError(e instanceof Error ? `Export failed: ${e.message}` : 'Export failed.')
    } finally { setExporting('') }
  }

  async function exportSearchablePdf() {
    if (!doc) return
    const { searchablePdf, invertViewport, imagePageMatrix } = await import('@/lib/kits/ocr/exports')
    if (doc.pdf) {
      const total = doc.pdf.numPages
      const list = await Promise.all(Array.from({ length: total }, async (_, k) => {
        const n = k + 1, r = results[n], m = matrices[n]
        if (!r || !m) return { result: null, matrix: null }
        const pdfPage = await doc.pdf!.getPage(n)
        const vp = pdfPage.getViewport({ scale: r.scale, rotation: (pdfPage.rotate + r.rotation) % 360 })
        return { result: r, matrix: invertViewport(vp.transform), rotate: (pdfPage.rotate + r.rotation) % 360 }
      }))
      const blob = await searchablePdf({ pdfBytes: new Uint8Array(await doc.file.arrayBuffer()) }, list)
      downloadBlob(blob, `${baseName}-searchable.pdf`)
    } else {
      const r = results[1]
      if (!r) return
      const { canvas, original } = await renderImage(doc.file, 0)
      const usable = doc.kind === 'jpg' || doc.kind === 'png'
      let bytes: Uint8Array, type: 'png' | 'jpg' = doc.kind === 'png' ? 'png' : 'jpg'
      if (usable && original.width === canvas.width && original.height === canvas.height) bytes = new Uint8Array(await doc.file.arrayBuffer())
      else {
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92))
        if (!blob) throw new Error('The page image could not be encoded.')
        bytes = new Uint8Array(await blob.arrayBuffer()); type = 'jpg'
      }
      canvas.width = 0
      const pdf = await searchablePdf({ images: [{ bytes, type, width: original.width, height: original.height, rotation: r.rotation }] },
        [{ result: r, matrix: imagePageMatrix(original.width, original.height, r.rotation) }])
      downloadBlob(pdf, `${baseName}-searchable.pdf`)
    }
  }

  // ---------------------------------------------------------------- derived view data
  const order = useMemo(() => (result ? readingOrder(result) : []), [result])
  const filteredOrder = useMemo(() => {
    const q = lineQuery.trim().toLowerCase()
    if (!q || !result) return order
    return order.filter((i) => form(result.lines[i]?.text ?? '').toLowerCase().includes(q))
  }, [order, lineQuery, result, form])

  const stats = result ? (() => {
    const scored = result.lines.filter((l) => l.confidence !== null)
    return {
      lines: result.lines.length,
      columns: result.columns,
      confidence: scored.length ? scored.reduce((s, l) => s + (l.confidence ?? 0), 0) / scored.length : null,
      time: result.elapsed,
    }
  })() : null
  const fullText = result ? order.map((i) => form(result.lines[i]!.text)).filter(Boolean).join('\n') : ''
  const coreBytes = CORE.reduce((s, n) => s + MODEL_INFO[n].bytes, 0)
  const extraBytes = (['english', 'couplets', 'layout'] as ModelName[]).filter((n) => options[n as keyof OcrOptions]).reduce((s, n) => s + MODEL_INFO[n].bytes, 0)
  const toDownload = [...CORE, ...(['english', 'couplets', 'layout'] as ModelName[]).filter((n) => options[n as keyof OcrOptions])].filter((n) => !models.cached.includes(n)).reduce((s, n) => s + MODEL_INFO[n].bytes, 0)
  const zoomStyle = zoom === 'fit' ? { width: '100%' } : { width: `${(previewSize.width * zoom) / 100}px` }
  const progress = job ? Math.round(((job.done + (job.stage === 'rendering' ? 0 : 0.5)) / job.pages.length) * 100) : null
  const activePercent = models.loading
    ? Math.round((models.loading.loaded / Math.max(1, models.loading.total)) * 100)
    : progress ?? 0

  async function fullscreen() {
    const el = pageFrame.current?.closest(`.${styles.panel}`) as HTMLElement | null
    if (!el) return
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    else await el.requestFullscreen?.().catch(() => setError('Fullscreen is not available here.'))
  }

  const headerControls: ReactNode = (
    <div className={styles.headerButtons}>
      <button type="button" className={btn} onClick={() => fileInput.current?.click()} disabled={!!job}>
        <FacetedGlyph kind="folder" size={13} />
        Open
      </button>
      {job ? (
        <button type="button" className={btn} onClick={stop}>
          <FacetedGlyph kind="close" size={12} />
          Stop
        </button>
      ) : (
        <button type="button" className={accent} disabled={!doc || !previewKey} onClick={() => run([page])}>
          <FacetedGlyph kind="sparkles" size={13} onAccent />
          Extract page
        </button>
      )}
    </div>
  )

  return (
    <div
      className={styles.root}
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false) }}
      onDrop={onDrop}
      data-dragging={dragging}
    >
      {toolbarTarget ? createPortal(headerControls, toolbarTarget) : headerControls}
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }}
      />

      {!doc ? (
        <div className={styles.empty}>
          <div className={styles.launchLeft}>
            <button type="button" className={styles.dropZone} onClick={() => fileInput.current?.click()}>
              <span className={styles.scannerOrb} aria-hidden="true">
                <FacetedGlyph kind="file" size={28} onAccent />
              </span>
              <span className={styles.dropEyebrow}>Free PDF &amp; Image to Text</span>
              <strong className={styles.dropTitle}>Drop a scanned PDF or a page image</strong>
              <span className={styles.dropSub}>
                Drag a file here, click below to choose one, or press{' '}
                <span className={styles.kbdGroup}>
                  <kbd className={styles.kbd}>⌘V</kbd> / <kbd className={styles.kbd}>Ctrl+V</kbd>
                </span>{' '}
                to paste a screenshot.
              </span>
              <span className={styles.dropCta} aria-hidden="true">
                <FacetedGlyph kind="upload" size={14} onAccent />
                Choose a PDF or image
              </span>
              <div className={styles.formatPills} aria-hidden="true">
                <span>PDF</span>
                <span>PNG · JPG · WebP</span>
                <span>Up to {formatBytes(MAX_FILE_BYTES)}</span>
                <span>100% Private</span>
              </div>
            </button>

            <div className={styles.studioShowcase}>
              <div className={styles.pipelineStrip} aria-label="How it works">
                {[
                  ['1', 'Add a file', 'PDF, photo, or paste'],
                  ['2', 'Extract text', 'Reads every line for you'],
                  ['3', 'Edit & save', 'Copy or export to Word/PDF'],
                ].map(([num, label, sub]) => (
                  <div key={num} className={styles.pipeStep}>
                    <span className={styles.pipeNum}>{num}</span>
                    <div>
                      <strong>{label}</strong>
                      <small>{sub}</small>
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.previewMock} aria-hidden="true">
                <div className={styles.mockDoc}>
                  <div className={styles.mockHeader}>
                    <span>Your Scan or Photo</span>
                    <em>PDF / Image</em>
                  </div>
                  <div className={styles.mockLines}>
                    <span style={{ width: '78%', borderColor: '#2563eb' }} />
                    <span style={{ width: '94%', borderColor: '#ff6b00' }} />
                    <span style={{ width: '88%', borderColor: '#ff6b00' }} />
                    <span style={{ width: '64%', borderColor: '#0d9488' }} />
                  </div>
                </div>
                <div className={styles.mockArrow}>
                  <FacetedGlyph kind="arrow" size={14} />
                </div>
                <div className={styles.mockOut}>
                  <div className={styles.mockHeader}>
                    <span>Editable Text</span>
                    <em data-ok="true">Ready in seconds</em>
                  </div>
                  <div className={styles.mockOutRows}>
                    <div><i>1</i><span>Click any line to fix a word</span></div>
                    <div><i>2</i><span>Copy all text in one click</span></div>
                    <div><i>3</i><span>Download as Word, PDF, or Text</span></div>
                  </div>
                </div>
              </div>
            </div>

            <p className={styles.note}>
              Best for printed Arabic, Persian, and English pages (books, contracts, forms, screenshots). Not designed for handwriting.
            </p>
          </div>

          <div className={styles.launchRight}>
            <ModelsCard
              models={models}
              options={options}
              setOptions={setOptions}
              lowMemory={lowMemory}
              coreBytes={coreBytes}
              extraBytes={extraBytes}
              toDownload={toDownload}
              onClear={clearModels}
              offline={offline}
            />
            <div className={styles.exportRibbon} aria-label="Best document types">
              <span className={styles.exportRibbonTitle}>
                <FacetedGlyph kind="sparkles" size={13} />
                Works great on
              </span>
              <div className={styles.useCaseList}>
                <span>Scanned books &amp; PDFs</span>
                <span>Contracts &amp; forms</span>
                <span>Screenshots &amp; slides</span>
                <span>Arabic, Persian &amp; English</span>
              </div>
            </div>
            <div className={styles.exportRibbon} aria-label="Download formats">
              <span className={styles.exportRibbonTitle}>
                <FacetedGlyph kind="download" size={13} />
                Download your text as
              </span>
              <div className={styles.exportRibbonPills}>
                {['Word (.docx)', 'Searchable PDF', 'Plain Text (.txt)', 'eBook (.epub)', 'Markdown', 'HTML', 'JSON'].map((fmt) => (
                  <span key={fmt}>{fmt}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.toolbar}>
            <div className={styles.fileChip}>
              <span className={styles.fileBadge}>{doc.kind.toUpperCase()}</span>
              <span className={styles.fileName} title={doc.file.name}>{doc.file.name}</span>
              <span className={styles.fileMeta}>
                {doc.pages} {doc.pages === 1 ? 'page' : 'pages'} · {formatBytes(doc.file.size)}
              </span>
            </div>

            <div className={styles.runGroup}>
              <button type="button" className={accent} disabled={!!job || !previewKey} onClick={() => run([page])}>
                <FacetedGlyph kind="sparkles" size={13} onAccent />
                {results[page] ? 'Re-read page' : 'Extract page'}
                {!models.ready && toDownload ? ` · ${formatBytes(toDownload)} once` : ''}
              </button>
              {doc.pages > 1 && (
                <div className={styles.rangeCapsule}>
                  <label className={styles.range}>
                    <span className="sr-only">Pages to extract</span>
                    <input
                      value={rangeSpec}
                      onChange={(e) => setRangeSpec(e.target.value)}
                      placeholder="1-5, 8"
                      inputMode="numeric"
                      aria-label="Pages to extract, for example 1-5, 8"
                    />
                  </label>
                  <button
                    type="button"
                    className={btn}
                    disabled={!!job}
                    onClick={() => {
                      try { void run(parsePageRange(rangeSpec, doc.pages)) } catch (e) { setError((e as Error).message) }
                    }}
                  >
                    Extract pages
                  </button>
                  <button
                    type="button"
                    className={btn}
                    disabled={!!job}
                    onClick={() => run(Array.from({ length: doc.pages }, (_, k) => k + 1))}
                  >
                    All {doc.pages}
                  </button>
                </div>
              )}
              {job && (
                <button type="button" className={btn} onClick={stop}>
                  <FacetedGlyph kind="close" size={12} />
                  Stop
                </button>
              )}
            </div>

            <button
              type="button"
              className={btn}
              data-active={settingsOpen}
              aria-expanded={settingsOpen}
              aria-haspopup="dialog"
              onClick={() => setSettingsOpen((openState) => !openState)}
            >
              <FacetedGlyph kind="sliders" size={13} />
              Settings
              {activeOptionCount > 0 && <span className={styles.countDot}>{activeOptionCount}</span>}
            </button>
          </div>

          {(job || models.loading) && (
            <div className={styles.progressWrap}>
              <div className={styles.progressInfo}>
                <span className={styles.progressStage}>
                  <FacetedGlyph kind="spinner" size={12} className="animate-spin text-brand-orange" />
                  {status}
                </span>
                <div className={styles.stagePills} aria-hidden="true">
                  {(['rendering', 'loading models', 'finding lines', 'reading'] as const).map((step) => {
                    const active = job?.stage.toLowerCase().includes(step.split(' ')[0]!)
                    return (
                      <span key={step} data-active={active || undefined}>
                        {step === 'rendering' ? 'Loading page' : step === 'loading models' ? 'Preparing' : step === 'finding lines' ? 'Finding lines' : 'Reading text'}
                      </span>
                    )
                  })}
                </div>
                <span className="tabular-nums font-semibold">{activePercent}%</span>
              </div>
              <div
                className={styles.progress}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={activePercent}
                aria-label={status}
              >
                <span style={{ width: `${activePercent}%` }} />
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              <FacetedGlyph kind="info" size={14} />
              <span>{error}</span>
            </p>
          )}

          <div className={styles.mobileTabs} role="tablist" aria-label="Panels">
            {(['document', 'text'] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={mobilePanel === p}
                className={btn}
                data-active={mobilePanel === p}
                onClick={() => setMobilePanel(p)}
              >
                {p === 'document' ? 'Document' : `Extracted text${result ? ` · ${result.lines.length}` : ''}`}
              </button>
            ))}
          </div>

          <div className={styles.panels}>
            <section className={styles.panel} data-mobile-hidden={mobilePanel !== 'document'} aria-label="Document preview">
              <div className={styles.panelHeader}>
                <span className={styles.panelTitle}>
                  <FacetedGlyph kind="file" size={14} />
                  <strong>Document</strong>
                </span>
                <span className={styles.legend} aria-hidden>
                  {result && result.columns > 1 && Array.from({ length: Math.min(result.columns, COLUMN_COLORS.length) }, (_, k) => (
                    <i key={k} style={{ background: COLUMN_COLORS[k] }}>Col {k + 1}</i>
                  ))}
                  {result && [...new Set(result.lines.map((l) => l.role))].filter((r) => ROLE_COLORS[r]).slice(0, 4).map((r) => (
                    <i key={r} style={{ background: ROLE_COLORS[r] }}>{ROLE_LABELS[r]}</i>
                  ))}
                </span>
                <label className={styles.togglePill} data-checked={showBoxes}>
                  <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} />
                  <span>Boxes</span>
                </label>
                {result && (
                  <label className={styles.togglePill} data-checked={heatmap} title="Color boxes and lines by model confidence (green >=90%, amber 75–89%, red <75%)">
                    <input type="checkbox" checked={heatmap} onChange={(e) => setHeatmap(e.target.checked)} />
                    <span>Heatmap</span>
                  </label>
                )}
              </div>
              <div className={styles.canvasScroll}>
                {!previewKey && <p className={styles.placeholder}>Rendering page…</p>}
                <div ref={pageFrame} className={styles.page} style={{ ...zoomStyle, display: previewKey ? 'block' : 'none' }}>
                  <div ref={previewHost} />
                  {showBoxes && result && result.width === previewSize.width && result.height === previewSize.height && result.lines.map((line, i) => {
                    const [x0, y0, x1, y1] = line.box
                    const tone = confidenceTone(line.confidence)
                    const heatColor = tone === 'high' ? '#10b981' : tone === 'mid' ? '#f59e0b' : tone === 'low' ? '#ef4444' : '#3b82f6'
                    const color = heatmap
                      ? heatColor
                      : ROLE_COLORS[line.role] ?? COLUMN_COLORS[Math.max(0, (line as OcrLine & { column?: number }).column ?? 0) % COLUMN_COLORS.length]
                    return (
                      <button
                        type="button"
                        key={i}
                        id={`ocr-box-${i}`}
                        className={styles.lineBox}
                        data-selected={selected === i}
                        data-heatmap={heatmap || undefined}
                        aria-label={`Line ${i + 1}: ${line.text.slice(0, 60)}`}
                        title={`${ROLE_LABELS[line.role]}${line.confidence !== null ? ` · ${(line.confidence * 100).toFixed(1)}%` : ''}`}
                        onClick={() => selectLine(i, 'box')}
                        style={{
                          left: `${(x0 / result.width) * 100}%`,
                          top: `${(y0 / result.height) * 100}%`,
                          width: `${((x1 - x0) / result.width) * 100}%`,
                          height: `${((y1 - y0) / result.height) * 100}%`,
                          ['--box' as string]: color,
                        }}
                      />
                    )
                  })}
                </div>
              </div>
              <div className={styles.panelFooter}>
                <div className={styles.controlGroup}>
                  <button type="button" className={btn} aria-label="Previous page" disabled={page <= 1} onClick={() => { setPage((p) => p - 1); setSelected(null) }}>‹</button>
                  <label className={styles.pageInput}>
                    <input
                      type="number"
                      min={1}
                      max={doc.pages}
                      value={page}
                      aria-label="Page number"
                      onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= doc.pages) { setPage(v); setSelected(null) } }}
                    />
                    <span>/ {doc.pages}</span>
                  </label>
                  <button type="button" className={btn} aria-label="Next page" disabled={page >= doc.pages} onClick={() => { setPage((p) => p + 1); setSelected(null) }}>›</button>
                </div>
                <span className={styles.spacer} />
                <div className={styles.controlGroup}>
                  <button type="button" className={btn} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(10, (z === 'fit' ? 50 : z) - 10))}>−</button>
                  <button type="button" className={btn} onClick={() => setZoom('fit')} aria-label="Fit width">{zoom === 'fit' ? 'Fit' : `${zoom}%`}</button>
                  <button type="button" className={btn} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(200, (z === 'fit' ? 50 : z) + 10))}>+</button>
                  <button
                    type="button"
                    className={btn}
                    aria-label="Rotate page clockwise"
                    disabled={!!job}
                    title="Rotate the page (it is read the way it is shown)"
                    onClick={() => {
                      setRotations((r) => ({ ...r, [page]: (((r[page] ?? 0) + 90) % 360) as Rotation }))
                      setResults((r) => { const { [page]: _drop, ...rest } = r; void _drop; return rest })
                      setSelected(null)
                    }}
                  >
                    ⟳
                  </button>
                  <button type="button" className={btn} aria-label="Fullscreen preview" onClick={fullscreen}>⛶</button>
                </div>
              </div>
            </section>

            <section className={styles.panel} data-mobile-hidden={mobilePanel !== 'text'} aria-label="Extracted text">
              <div className={styles.panelHeader}>
                <span className={styles.panelTitle}>
                  <FacetedGlyph kind="edit" size={14} />
                  <strong>Extracted text</strong>
                </span>
                <span className={styles.spacer} />
                <button type="button" className={btn} disabled={!result} onClick={() => copy(fullText, 'Page text')}>
                  <FacetedGlyph kind="copy" size={12} />
                  Copy page
                </button>
                {pagesDone.length > 1 && (
                  <button type="button" className={btn} onClick={() => copy(plainText(donePages()), 'All pages')}>
                    <FacetedGlyph kind="copy" size={12} />
                    Copy all
                  </button>
                )}
              </div>

              <dl className={styles.stats} aria-label="Page statistics">
                <Stat label="Lines" value={stats ? String(stats.lines) : '—'} />
                <Stat label="Columns" value={stats ? String(stats.columns) : '—'} />
                <Stat
                  label="Model confidence"
                  value={stats ? (stats.confidence === null ? 'PDF text' : `${(stats.confidence * 100).toFixed(1)}%`) : '—'}
                  tone={stats ? confidenceTone(stats.confidence) : undefined}
                  hint="Mean per-letter probability from the model. It is not measured accuracy."
                />
                <Stat label="Time" value={stats ? (result?.source === 'pdf-text' ? 'embedded' : `${(stats.time / 1000).toFixed(2)} s`) : '—'} />
                <Stat label="Page" value={`${page} / ${doc.pages}`} />
                <Stat label="Progress" value={job ? `${job.done}/${job.pages.length}` : `${pagesDone.length} read`} />
              </dl>

              <div className={styles.tabs} role="tablist" aria-label="Text views">
                <div className={styles.segmented}>
                  {(['lines', 'text', 'markdown', 'json'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={view === v}
                      className={styles.segBtn}
                      data-active={view === v}
                      onClick={() => setView(v)}
                    >
                      {v === 'text' ? 'Full text' : v === 'lines' ? 'Line by line' : v === 'markdown' ? 'Markdown' : 'JSON'}
                    </button>
                  ))}
                </div>
                <label className={styles.togglePill} data-checked={options.arabicForms} title="Show ك and ي (Arabic) instead of the model's Persian ک and ی">
                  <input type="checkbox" checked={options.arabicForms} onChange={(e) => setOptions((o) => ({ ...o, arabicForms: e.target.checked }))} />
                  <span>Arabic letters</span>
                </label>
                {view === 'lines' && result && result.lines.length > 0 && (
                  <label className={styles.lineSearch}>
                    <FacetedGlyph kind="search" size={12} />
                    <input
                      type="search"
                      value={lineQuery}
                      onChange={(e) => setLineQuery(e.target.value)}
                      placeholder="Filter lines…"
                      aria-label="Filter extracted lines"
                    />
                  </label>
                )}
              </div>

              <div className={styles.output} ref={linesBox}>
                {!result ? (
                  <div className={styles.emptyOutput}>
                    <span className={styles.emptyOutputIcon}>
                      <FacetedGlyph kind="sparkles" size={20} />
                    </span>
                    <strong className={styles.emptyOutputTitle}>
                      {job?.current === page ? `Reading page ${page}…` : `Ready to read page ${page}`}
                    </strong>
                    <p className={styles.placeholder}>
                      {job?.current === page ? `${job.stage}…` : 'Click the button below to turn this page into editable text.'}
                    </p>
                    {!job && previewKey && (
                      <button type="button" className={accent} onClick={() => run([page])}>
                        Extract page {page}
                      </button>
                    )}
                  </div>
                ) : result.lines.length === 0 ? (
                  <p className={styles.placeholder}>No text lines were found on this page.</p>
                ) : view === 'lines' ? (
                  filteredOrder.length === 0 ? (
                    <p className={styles.placeholder}>No lines match “{lineQuery}”.</p>
                  ) : (
                    filteredOrder.map((i) => {
                      const line = result.lines[i]!
                      const tone = confidenceTone(line.confidence)
                      const accentColor = ROLE_COLORS[line.role] ?? COLUMN_COLORS[Math.max(0, (line as OcrLine & { column?: number }).column ?? 0) % COLUMN_COLORS.length]
                      return (
                        <div
                          key={i}
                          id={`ocr-line-${i}`}
                          className={styles.line}
                          data-selected={selected === i}
                          data-heat={heatmap ? tone : undefined}
                          style={{ ['--line-accent' as string]: accentColor }}
                          onClick={() => selectLine(i, 'text')}
                        >
                          <div className={styles.lineMeta}>
                            <span className={styles.lineIndex}>#{i + 1}</span>
                            <span className={styles.roleTag} style={{ color: ROLE_COLORS[line.role] }}>{ROLE_LABELS[line.role]}</span>
                            {line.reader === 'english' && <span className={styles.readerTag}>English</span>}
                            <span className={styles.spacer} />
                            <span className={styles.confBadge} data-tone={tone} title="Model confidence (not measured accuracy)">
                              {line.confidence === null ? 'PDF text' : `${(line.confidence * 100).toFixed(1)}%`}
                            </span>
                            <button
                              type="button"
                              className={styles.miniButton}
                              aria-label={`Copy line ${i + 1}`}
                              onClick={(e) => { e.stopPropagation(); copy(form(line.text), `Line ${i + 1}`) }}
                            >
                              Copy
                            </button>
                          </div>
                          <textarea
                            aria-label={`Edit line ${i + 1}`}
                            dir="auto"
                            rows={1}
                            value={form(line.text)}
                            onFocus={() => selectLine(i, 'text')}
                            onChange={(e) => void edit(i, e.target.value)}
                            className={styles.lineText}
                            lang={options.arabicForms ? 'ar' : 'fa'}
                          />
                        </div>
                      )
                    })
                  )
                ) : (
                  <pre dir={view === 'json' ? 'ltr' : 'rtl'} className={styles.fullText} lang={view === 'json' ? undefined : options.arabicForms ? 'ar' : 'fa'}>
                    {view === 'text'
                      ? fullText
                      : view === 'markdown'
                        ? markdown([options.arabicForms ? { ...result, lines: result.lines.map((l) => ({ ...l, text: arabicLetterForms(l.text) })) } : result])
                        : JSON.stringify({ ...result, lines: result.lines.map((l) => ({ ...l, text: form(l.text) })) }, null, 2)}
                  </pre>
                )}
              </div>

              <div className={styles.panelFooter}>
                <span className={styles.exportLabel}>
                  <FacetedGlyph kind="download" size={12} />
                  Export {pagesDone.length ? `${pagesDone.length} page${pagesDone.length > 1 ? 's' : ''}` : ''}
                </span>
                {([['txt', 'TXT'], ['md', 'MD'], ['json', 'JSON'], ['html', 'HTML'], ['docx', 'DOCX'], ['epub', 'EPUB'], ['pdf', 'Searchable PDF']] as const).map(([f, label]) => (
                  <button
                    key={f}
                    type="button"
                    className={f === 'pdf' ? accent : btn}
                    disabled={!pagesDone.length || !!exporting || (f === 'pdf' && !pagesDone.some((n) => results[n]?.source === 'ocr'))}
                    onClick={() => exportAs(f)}
                  >
                    {exporting === f ? '…' : label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {portalReady && settingsOpen && createPortal(
        <div
          className={styles.drawerBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="OCR Studio settings"
          onClick={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false) }}
        >
          <div className={styles.drawerCard}>
            <div className={styles.drawerHeader}>
              <div className={styles.drawerTitle}>
                <FacetedGlyph kind="sliders" size={16} />
                <div>
                  <strong>Reading Options</strong>
                  <small>Changes apply the next time you extract a page</small>
                </div>
              </div>
              <button
                type="button"
                className={btn}
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
              >
                <FacetedGlyph kind="close" size={13} />
                Close
              </button>
            </div>
            <ModelsCard
              models={models}
              options={options}
              setOptions={setOptions}
              lowMemory={lowMemory}
              coreBytes={coreBytes}
              extraBytes={extraBytes}
              toDownload={toDownload}
              onClear={clearModels}
              offline={offline}
              compact
            />
          </div>
        </div>,
        document.body,
      )}

      <p className={styles.privacy}>
        <FacetedGlyph kind="lock" size={11} /> Private by design: your documents and text stay on your device and are never uploaded.
      </p>
    </div>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'high' | 'mid' | 'low' | 'native' }) {
  return (
    <div className={styles.statTile} title={hint} data-tone={tone}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function ModelsCard({ models, options, setOptions, lowMemory, coreBytes, toDownload, onClear, offline, compact }: {
  models: ModelState
  options: FullOcrOptions
  setOptions: (fn: (o: FullOcrOptions) => FullOcrOptions) => void
  lowMemory: boolean
  coreBytes: number
  extraBytes: number
  toDownload: number
  onClear: () => void
  offline: 'off' | 'ready' | 'unsupported'
  compact?: boolean
}) {
  const [showAdvanced, setShowAdvanced] = useState(!!compact)
  const opt = (key: keyof FullOcrOptions, label: string, detail: string, badge?: string, disabled = false) => (
    <label className={styles.option} data-checked={!!options[key]} data-disabled={disabled}>
      <input
        type="checkbox"
        checked={!!options[key]}
        disabled={disabled}
        onChange={(e) => setOptions((o) => ({ ...o, [key]: e.target.checked }))}
      />
      <span className={styles.switchTrack} aria-hidden="true">
        <i />
      </span>
      <span className={styles.optionText}>
        <span className={styles.optionHead}>
          <strong>{label}</strong>
          {badge && <em className={styles.sizePill}>{badge}</em>}
        </span>
        <small>{detail}</small>
      </span>
    </label>
  )
  const cachedAll = models.cached.includes('reader') && models.cached.includes('lines')
  const advancedActive = [options.couplets, options.layout].filter(Boolean).length
  return (
    <div className={compact ? styles.modelsCompact : styles.models}>
      <div className={styles.modelsHead}>
        <div className={styles.modelsHeadRow}>
          <span className={styles.modelsTitle}>
            <FacetedGlyph kind="sliders" size={15} />
            <strong>Quick Options</strong>
          </span>
          <span className={styles.cachePill} data-ready={cachedAll || offline === 'ready'}>
            {cachedAll ? 'Ready offline' : 'Free · No sign-up'}
          </span>
        </div>
        <span>Works automatically — adjust only if your page needs it.</span>
      </div>

      <div className={styles.optionList}>
        {opt('english', 'Include English / French text', 'Turn on if your page has Latin or English words.')}
        {opt('autoOrient', 'Fix sideways or upside-down pages', 'Automatically rotates tilted scans before reading.')}
        {opt('arabicForms', 'Use Arabic letter style (ك، ي)', 'Format output with Arabic letters instead of Persian.')}

        <button
          type="button"
          className={styles.advancedToggle}
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
        >
          <span>
            Advanced options{advancedActive > 0 ? ` (${advancedActive} on)` : ''}
          </span>
          <FacetedGlyph kind="chevron-right" size={11} className={showAdvanced ? 'rotate-90 transition-transform' : 'transition-transform'} />
        </button>

        {showAdvanced && (
          <div className={styles.advancedGroup}>
            {opt('native', 'Fast mode for digital PDFs', 'Reads selectable PDF text instantly without scanning.', 'Fast')}
            {opt('couplets', 'Format poetry verses', 'Pairs Arabic or Persian verse halves side by side.', formatBytes(MODEL_INFO.couplets.bytes))}
            {opt(
              'layout',
              'Detect tables & figures',
              lowMemory ? 'Needs a desktop computer with at least 4 GB RAM.' : 'Identifies tables, captions, and images (slower).',
              formatBytes(MODEL_INFO.layout.bytes),
              lowMemory,
            )}
          </div>
        )}
      </div>

      <div className={styles.modelsFoot}>
        <span>
          {cachedAll
            ? (toDownload ? `Extra pack downloads ${formatBytes(toDownload)} once.` : 'Saved on this device — works offline.')
            : `First run downloads a ${formatBytes(toDownload || coreBytes)} pack once, then works offline.`}
        </span>
        {models.cached.length > 0 && (
          <button type="button" className={btn} onClick={onClear}>
            Clear saved data
          </button>
        )}
      </div>
    </div>
  )
}
