'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import { JellyDropStage, jellyStageStyles } from './JellyDropStage'
import type { Kit } from '@/lib/kits/types'
import { takeKitFiles, validateKitFiles } from '@/lib/kits/file-handoff'
import {
  appendPdfEditorFiles,
  createBlankPdfEditorDocument,
  exportPdfEditorDocument,
  getPdfEditorFormFields,
  loadPdfEditorDocument,
  type PdfEditorDocument,
  type PdfEditorFormField,
  type PdfEditorObject,
  type PdfEditorPage,
} from '@/lib/kits/pdf-editor'
import { openRenderedPDF } from '@/lib/kits/engines/pdf'
import {
  PdfCanvasStage,
  PdfPageCanvas,
  movePdfObject,
  type PdfTool,
  type PdfObjectStyle,
  type PendingPdfImage,
} from './pdf-editor/PdfCanvasStage'
import {
  PdfEditorDialog,
  PdfSignatureDialog,
  pdfImageFromFile,
} from './pdf-editor/PdfEditorDialogs'
import { readPdfRecovery, writePdfRecovery } from './pdf-editor/recovery'
import styles from './pdf-editor/pdf-editor.module.css'

const tools: { tool: PdfTool; label: string; icon: FacetedGlyphKind }[] = [
  { tool: 'select', label: 'Select and move', icon: 'cursor' },
  { tool: 'edit-text', label: 'Edit existing text', icon: 'text-edit' },
  { tool: 'text', label: 'Add text', icon: 'type-text' },
  { tool: 'pen', label: 'Pen', icon: 'edit' },
  { tool: 'marker', label: 'Highlighter pen', icon: 'highlighter' },
  { tool: 'eraser', label: 'Eraser (removes strokes)', icon: 'eraser' },
  { tool: 'highlight', label: 'Highlight area', icon: 'sparkles' },
  { tool: 'underline', label: 'Underline', icon: 'underline' },
  { tool: 'strike', label: 'Strikethrough', icon: 'strike' },
  { tool: 'rectangle', label: 'Rectangle', icon: 'rect' },
  { tool: 'ellipse', label: 'Ellipse', icon: 'circle' },
  { tool: 'line', label: 'Line', icon: 'line-diag' },
  { tool: 'arrow', label: 'Arrow', icon: 'arrow' },
  { tool: 'comment', label: 'Comment', icon: 'message' },
  { tool: 'link', label: 'Link', icon: 'link' },
  { tool: 'redact', label: 'Redact (removes content)', icon: 'redact' },
  { tool: 'forms', label: 'Fill forms', icon: 'checklist' },
]
const initialStyle: PdfObjectStyle = {
  color: '#172554',
  fill: 'none',
  fontSize: 14,
  fontFamily: 'Helvetica',
  strokeWidth: 2,
  opacity: 1,
  bold: false,
  italic: false,
}

function downloadPdf(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function createPdfRasterizer() {
  let source: Promise<PDFDocumentProxy> | null = null
  return {
    async render(bytes: Uint8Array, index: number): Promise<Uint8Array> {
      // Reuse one PDF.js document for the complete export; reopening a large
      // source for each page would multiply parsing time and worker allocations.
      source ??= openRenderedPDF(new Blob([bytes]))
      const pdf = await source
      const page = await pdf.getPage(index + 1)
      const natural = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({
        scale: Math.min(2, 6000 / Math.max(natural.width, natural.height)),
      })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      try {
        const context = canvas.getContext('2d')
        if (!context) throw new Error('This browser cannot render secure redactions.')
        await page.render({ canvasContext: context, viewport }).promise
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (value) =>
              value ? resolve(value) : reject(new Error('Could not render the redacted page.')),
            'image/png',
          ),
        )
        return new Uint8Array(await blob.arrayBuffer())
      } finally {
        canvas.width = 0
        canvas.height = 0
        page.cleanup()
      }
    },
    async dispose() {
      if (source) await (await source).destroy()
    },
  }
}

export function PdfEditorWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
  onSwitchCraft,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
  onSwitchCraft?: () => void
}) {
  const [document, setDocument] = useState<PdfEditorDocument | null>(null)
  const documentRef = useRef<PdfEditorDocument | null>(null)
  const past = useRef<PdfEditorDocument[]>([]),
    future = useRef<PdfEditorDocument[]>([])
  const [historyVersion, setHistoryVersion] = useState(0)
  const [pageId, setPageId] = useState('')
  const [checkedPages, setCheckedPages] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [tool, setTool] = useState<PdfTool>(
    kit.slug === 'pdf-redact' ? 'redact' : kit.slug === 'pdf-annotate' ? 'pen' : 'select',
  )
  const [settings, setSettings] = useState<PdfObjectStyle>(initialStyle)
  const [pendingImage, setPendingImage] = useState<PendingPdfImage | null>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [forms, setForms] = useState<PdfEditorFormField[]>([])
  const [zoom, setZoom] = useState(75)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchPages, setSearchPages] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const searchCache = useRef(new WeakMap<PDFDocumentProxy, Map<number, string>>())
  const [panel, setPanel] = useState<'pages' | 'properties' | null>(null)
  const [dialog, setDialog] = useState<'signature' | 'metadata' | 'decorations' | 'help' | null>(
    null,
  )
  const [menu, setMenu] = useState<string | null>(null)
  const [recoveryEnabled, setRecoveryEnabled] = useState(false)
  const [recovery, setRecovery] = useState<PdfEditorDocument | null>(null)
  const [recoveryMessage, setRecoveryMessage] = useState('Recovery copy off')
  const [password, setPassword] = useState('')
  const [waitingFiles, setWaitingFiles] = useState<File[] | null>(null)
  const pdfInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null)
  const fileMode = useRef<'open' | 'append'>('open'),
    imageMode = useRef<'image' | 'signature'>('image')
  const workspace = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null)
  const copied = useRef<PdfEditorObject[]>([])
  const draggingPage = useRef<string | null>(null)
  const mounted = useRef(true)
  const openingGeneration = useRef(0)
  const page = document?.pages.find((item) => item.id === pageId) || document?.pages[0]
  const selectedObjects = page?.objects.filter((object) => selected.includes(object.id)) || []
  const activeObject = selectedObjects[0]
  const selectedPageIds = (document?.pages || [])
    .filter((item) => checkedPages.includes(item.id))
    .map((item) => item.id)
  const pageTargets = selectedPageIds.length ? selectedPageIds : page ? [page.id] : []

  useEffect(() => {
    const query = search.trim().toLocaleLowerCase()
    setSearchPages([])
    setSearchError('')
    if (!searchOpen || !query || !document) {
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = setTimeout(async () => {
      const matches: string[] = []
      const cache = pdf ? (searchCache.current.get(pdf) ?? new Map<number, string>()) : undefined
      if (pdf && cache) searchCache.current.set(pdf, cache)
      try {
        for (const candidate of document.pages) {
          if (cancelled) return
          let text = ''
          if (pdf && cache && candidate.sourceIndex !== null) {
            const pageNumber = candidate.sourceIndex + 1
            const cached = cache.get(pageNumber)
            if (cached !== undefined) text = cached
            else {
              const content = await (await pdf.getPage(pageNumber)).getTextContent()
              text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
              if (text.length < 50_000 && cache.size < 250) cache.set(pageNumber, text)
            }
          }
          if (
            [text, ...candidate.objects.map((object) => object.text || '')].some((value) =>
              value.toLocaleLowerCase().includes(query),
            )
          )
            matches.push(candidate.id)
        }
        if (!cancelled) setSearchPages(matches)
      } catch {
        if (!cancelled) setSearchError('Text search could not read this PDF.')
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [pdf, document, search, searchOpen])

  function jumpToMatch(direction: 1 | -1) {
    if (!searchPages.length) return
    const current = searchPages.indexOf(page?.id || '')
    const next =
      current < 0
        ? direction === 1
          ? 0
          : searchPages.length - 1
        : (current + direction + searchPages.length) % searchPages.length
    setPageId(searchPages[next]!)
    setSelected([])
  }

  const replaceDocument = useCallback((value: PdfEditorDocument | null) => {
    documentRef.current = value
    setDocument(value)
    past.current = []
    future.current = []
    setHistoryVersion((value) => value + 1)
    setPageId(value?.pages[0]?.id || '')
    setCheckedPages([])
    setSelected([])
  }, [])
  const commit = useCallback((change: (value: PdfEditorDocument) => PdfEditorDocument) => {
    const current = documentRef.current
    if (!current) return
    const next = change(current)
    if (next === current) return
    past.current = [...past.current.slice(-39), current]
    future.current = []
    documentRef.current = next
    setDocument(next)
    setHistoryVersion((value) => value + 1)
  }, [])
  const undo = useCallback(() => {
    const current = documentRef.current,
      previous = past.current.pop()
    if (!current || !previous) return
    future.current.push(current)
    documentRef.current = previous
    setDocument(previous)
    setSelected([])
    setHistoryVersion((value) => value + 1)
  }, [])
  const redo = useCallback(() => {
    const current = documentRef.current,
      next = future.current.pop()
    if (!current || !next) return
    past.current.push(current)
    documentRef.current = next
    setDocument(next)
    setSelected([])
    setHistoryVersion((value) => value + 1)
  }, [])
  const changePage = (change: (page: PdfEditorPage) => PdfEditorPage) => {
    if (page)
      commit((current) => ({
        ...current,
        pages: current.pages.map((item) => (item.id === page.id ? change(item) : item)),
      }))
  }
  const addObject = (object: PdfEditorObject) =>
    changePage((page) => ({ ...page, objects: [...page.objects, object] }))
  const updateObjects = (objects: PdfEditorObject[]) =>
    changePage((page) => ({
      ...page,
      objects: page.objects.map(
        (object) => objects.find((next) => next.id === object.id) || object,
      ),
    }))
  const deleteObjects = (ids = selected) => {
    changePage((page) => ({
      ...page,
      objects: page.objects.filter((object) => !ids.includes(object.id)),
    }))
    setSelected([])
  }
  const styleChange = (changes: Partial<PdfEditorObject>) => {
    setSettings((current) => ({ ...current, ...changes }))
    if (selectedObjects.length)
      updateObjects(selectedObjects.map((object) => ({ ...object, ...changes })))
  }
  const duplicateObjects = () => {
    const copies = selectedObjects.map((object) => ({
      ...movePdfObject(object, 12, 12),
      id: crypto.randomUUID(),
    }))
    changePage((page) => ({ ...page, objects: [...page.objects, ...copies] }))
    setSelected(copies.map((object) => object.id))
  }
  const pasteObjects = () => {
    if (!page || !copied.current.length) return
    const copies = copied.current.map((object) => ({
      ...movePdfObject(object, 16, 16),
      id: crypto.randomUUID(),
    }))
    changePage((page) => ({ ...page, objects: [...page.objects, ...copies] }))
    setSelected(copies.map((object) => object.id))
    setTool('select')
  }
  const newBlank = async () => {
    const generation = ++openingGeneration.current
    setBusy('Creating a blank page…')
    setError('')
    try {
      const next = await createBlankPdfEditorDocument()
      if (!mounted.current || generation !== openingGeneration.current) return
      replaceDocument(next)
      setTool('select')
    } catch (error) {
      if (mounted.current && generation === openingGeneration.current)
        setError(error instanceof Error ? error.message : 'Could not create the PDF.')
    } finally {
      if (mounted.current && generation === openingGeneration.current) setBusy('')
    }
  }
  const openFiles = useCallback(
    async (files: File[], append = false, suppliedPassword = '') => {
      const invalid = validateKitFiles(files)
      if (invalid) {
        setError(invalid)
        return
      }
      if (files.some((file) => !/\.pdf$/i.test(file.name) && file.type !== 'application/pdf')) {
        setError('Choose PDF files for this editor.')
        return
      }
      const generation = ++openingGeneration.current
      setBusy(append ? 'Adding PDF pages…' : 'Opening PDF…')
      setError('')
      try {
        const current = documentRef.current
        const next =
          append && current
            ? await appendPdfEditorFiles(current, files, { password: suppliedPassword })
            : await loadPdfEditorDocument(files, { password: suppliedPassword })
        if (!mounted.current || generation !== openingGeneration.current) return
        if (append && current) commit(() => next)
        else replaceDocument(next)
        setSelected([])
        setTool(
          kit.slug === 'pdf-redact' ? 'redact' : kit.slug === 'pdf-annotate' ? 'pen' : 'select',
        )
        setPanel(['pdf-organizer', 'pdf-merge', 'pdf-reorder'].includes(kit.slug) ? 'pages' : null)
        setWaitingFiles(null)
        setPassword('')
      } catch (error) {
        if (!mounted.current || generation !== openingGeneration.current) return
        const message = error instanceof Error ? error.message : 'This PDF could not be opened.'
        setError(message)
        if (/password|encrypted/i.test(message)) {
          fileMode.current = append ? 'append' : 'open'
          setWaitingFiles(files)
        }
      } finally {
        if (mounted.current && generation === openingGeneration.current) setBusy('')
      }
    },
    [commit, replaceDocument, kit.slug],
  )
  const choosePdf = (append = false) => {
    fileMode.current = append ? 'append' : 'open'
    pdfInput.current?.click()
    setMenu(null)
  }
  const chooseImage = (signature = false) => {
    imageMode.current = signature ? 'signature' : 'image'
    imageInput.current?.click()
  }
  const exportPdf = async (selectedPageOnly = false, print = false) => {
    const current = documentRef.current
    if (!current) return
    setBusy(
      current.pages.some((page) => page.objects.some((object) => object.kind === 'redact'))
        ? 'Rendering secure redactions…'
        : 'Exporting PDF…',
    )
    setError('')
    setMenu(null)
    const rasterizer = createPdfRasterizer()
    try {
      const bytes = await exportPdfEditorDocument(current, {
        pageIds: selectedPageOnly && page ? [page.id] : undefined,
        rasterizePage: rasterizer.render,
      })
      if (print) {
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        window.open(url, '_blank', 'noopener,noreferrer')
        setTimeout(() => URL.revokeObjectURL(url), 300000)
      } else
        downloadPdf(
          bytes,
          current.filename.replace(/\.pdf$/i, '') +
            (selectedPageOnly ? '-page' : '-edited') +
            '.pdf',
        )
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The PDF could not be exported.')
    } finally {
      await rasterizer.dispose().catch(() => {})
      setBusy('')
    }
  }
  const insertPage = (duplicate = false) => {
    if (!page) return
    const next: PdfEditorPage = duplicate
      ? {
          ...page,
          id: crypto.randomUUID(),
          objects: page.objects.map((object) => ({ ...object, id: crypto.randomUUID() })),
        }
      : {
          id: crypto.randomUUID(),
          sourceIndex: null,
          width: 595.28,
          height: 841.89,
          rotation: 0,
          origin: { x: 0, y: 0 },
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          objects: [],
        }
    commit((current) => {
      const pages = [...current.pages]
      pages.splice(pages.findIndex((item) => item.id === page.id) + 1, 0, next)
      return { ...current, pages }
    })
    setPageId(next.id)
    setSelected([])
  }
  function removePages(ids: string[]) {
    if (!document || !page) return
    const remove = new Set(ids)
    const remaining = document.pages.filter((item) => !remove.has(item.id))
    if (!remaining.length || remaining.length === document.pages.length) return
    commit((current) => ({
      ...current,
      pages: current.pages.filter((item) => !remove.has(item.id)),
    }))
    if (remove.has(page.id)) {
      const index = document.pages.indexOf(page)
      setPageId(remaining[Math.min(index, remaining.length - 1)]!.id)
      setSelected([])
    }
    setCheckedPages((current) => current.filter((id) => !remove.has(id)))
  }
  const removePage = () => {
    if (page) removePages([page.id])
  }
  function rotatePages(degrees: number) {
    const active = new Set(pageTargets)
    commit((current) => ({
      ...current,
      pages: current.pages.map((item) =>
        active.has(item.id) ? { ...item, rotation: (item.rotation + degrees + 360) % 360 } : item,
      ),
    }))
  }
  const movePage = (id: string, targetId: string) =>
    commit((current) => {
      const pages = [...current.pages],
        from = pages.findIndex((item) => item.id === id),
        to = pages.findIndex((item) => item.id === targetId)
      if (from < 0 || to < 0 || from === to) return current
      const [item] = pages.splice(from, 1)
      if (!item) return current
      pages.splice(to, 0, item)
      return { ...current, pages }
    })
  const fit = (kind: 'width' | 'page') => {
    if (!page || !stage.current) return
    const rotated = page.rotation % 180 !== 0,
      width = rotated ? page.height : page.width,
      height = rotated ? page.width : page.height
    setZoom(
      Math.max(
        20,
        Math.min(
          250,
          Math.floor(
            100 *
              Math.min(
                (stage.current.clientWidth - 48) / width,
                kind === 'page' ? (stage.current.clientHeight - 48) / height : 10,
              ),
          ),
        ),
      ),
    )
  }

  useEffect(() => {
    mounted.current = true
    const files = takeKitFiles(kit.slug)
    if (files.length) void openFiles(files)
    void readPdfRecovery()
      .then((value) => {
        if (mounted.current) setRecovery(value)
      })
      .catch(() => {})
    return () => {
      mounted.current = false
    }
  }, [kit.slug, openFiles])
  useEffect(() => {
    let stopped = false,
      loaded: PDFDocumentProxy | undefined
    setPdf(null)
    setForms([])
    const sourceDocument = documentRef.current
    if (!sourceDocument) return
    void openRenderedPDF(new Blob([sourceDocument.bytes]))
      .then((value) => {
        if (stopped) void value.destroy()
        else {
          loaded = value
          setPdf(value)
        }
      })
      .catch((error) => {
        if (!stopped) setError(error.message)
      })
    void getPdfEditorFormFields(sourceDocument)
      .then((value) => {
        if (!stopped) setForms(value)
      })
      .catch((error) => {
        if (!stopped) setError(error.message)
      })
    return () => {
      stopped = true
      if (loaded) void loaded.destroy()
    }
  }, [document?.bytes])
  useEffect(() => {
    if (!document || !recoveryEnabled) return
    const timer = setTimeout(() => {
      void writePdfRecovery(document)
        .then(() => {
          if (mounted.current) setRecoveryMessage('Recovery copy saved on this device')
        })
        .catch(() => {
          if (mounted.current) setRecoveryMessage('Recovery copy could not be saved')
        })
    }, 1200)
    return () => clearTimeout(timer)
  }, [document, recoveryEnabled])
  useEffect(() => {
    onStatusChange?.(
      busy ||
        (document
          ? `${document.pages.length} pages · ${past.current.length ? 'Edited' : 'Ready'}`
          : 'Ready'),
    )
  }, [busy, document, historyVersion, onStatusChange])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (
        !workspace.current?.contains(target) ||
        target.matches('input,textarea,select,[contenteditable=true]')
      )
        return
      const command = event.metaKey || event.ctrlKey
      if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (command && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void exportPdf()
      } else if (command && event.key.toLowerCase() === 'a' && page) {
        event.preventDefault()
        setSelected(page.objects.map((object) => object.id))
      } else if (command && event.key.toLowerCase() === 'c') {
        event.preventDefault()
        copied.current = selectedObjects
      } else if (command && event.key.toLowerCase() === 'v') {
        event.preventDefault()
        pasteObjects()
      } else if (command && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        duplicateObjects()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteObjects()
      } else if (event.key === 'Escape') {
        setSelected([])
        setTool('select')
        setPendingImage(null)
        setMenu(null)
      } else if (
        selectedObjects.length &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
      ) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        updateObjects(
          selectedObjects.map((object) =>
            movePdfObject(
              object,
              event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0,
              event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0,
            ),
          ),
        )
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  const headerActions = (
    <>
      {onSwitchCraft && (
        <button
          type="button"
          onClick={onSwitchCraft}
          className={styles.softButton}
          title="Switch to full PdfCraft WASM engine"
        >
          <FacetedGlyph kind="cpu" size={13} /> Pro WASM
        </button>
      )}
      <button
        type="button"
        onClick={() => choosePdf()}
        disabled={!!busy}
        className={styles.softButton}
      >
        <FacetedGlyph kind="folder" size={13} /> Open PDF
      </button>
      <button
        type="button"
        onClick={() => void exportPdf()}
        disabled={!document || !!busy}
        className={styles.primaryButton}
      >
        <FacetedGlyph kind="download" size={13} onAccent /> Export PDF
      </button>
    </>
  )
  const selectedStyle = activeObject || settings
  const hasRedactions = !!document?.pages.some((page) =>
    page.objects.some((object) => object.kind === 'redact'),
  )
  const menus: Record<string, { label: string; action: () => void; disabled?: boolean }[]> = {
    File: [
      { label: 'New blank PDF', action: () => void newBlank() },
      { label: 'Open PDF…', action: () => choosePdf() },
      { label: 'Add pages from PDF…', action: () => choosePdf(true), disabled: !document },
      { label: 'Export PDF', action: () => void exportPdf(), disabled: !document },
      { label: 'Export current page', action: () => void exportPdf(true), disabled: !document },
      {
        label: 'Open printable PDF',
        action: () => void exportPdf(false, true),
        disabled: !document,
      },
    ],
    Edit: [
      { label: 'Undo', action: undo, disabled: !past.current.length },
      { label: 'Redo', action: redo, disabled: !future.current.length },
      {
        label: 'Copy selected objects',
        action: () => {
          copied.current = selectedObjects
        },
        disabled: !selected.length,
      },
      { label: 'Paste objects', action: pasteObjects, disabled: !copied.current.length },
      { label: 'Duplicate objects', action: duplicateObjects, disabled: !selected.length },
      { label: 'Delete objects', action: () => deleteObjects(), disabled: !selected.length },
    ],
    View: [
      { label: 'Fit width', action: () => fit('width') },
      { label: 'Fit page', action: () => fit('page') },
      { label: '100% zoom', action: () => setZoom(100) },
      { label: 'Search text', action: () => setSearchOpen((value) => !value) },
      { label: 'Show pages', action: () => setPanel('pages') },
      { label: 'Show properties', action: () => setPanel('properties') },
    ],
    Page: [
      { label: 'Insert blank page after', action: () => insertPage() },
      { label: 'Duplicate page', action: () => insertPage(true) },
      {
        label: 'Delete page',
        action: removePage,
        disabled: !document || document.pages.length < 2,
      },
      {
        label: 'Rotate right',
        action: () => changePage((page) => ({ ...page, rotation: (page.rotation + 90) % 360 })),
      },
      {
        label: 'Rotate left',
        action: () => changePage((page) => ({ ...page, rotation: (page.rotation + 270) % 360 })),
      },
      { label: 'Header, footer, numbers, watermark…', action: () => setDialog('decorations') },
    ],
    Help: [{ label: 'Editor help and shortcuts', action: () => setDialog('help') }],
  }

  return (
    <div
      ref={workspace}
      className={styles.editor}
      aria-label={`${kit.name} editing workspace`}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files).filter(
          (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name),
        )
        if (!files.length) return
        event.preventDefault()
        if (!busy) void openFiles(files, !!document)
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length) {
          event.preventDefault()
          void openFiles(Array.from(event.dataTransfer.files), !!document)
        }
      }}
    >
      {toolbarTarget ? (
        createPortal(headerActions, toolbarTarget)
      ) : (
        <div className={styles.headerActions}>{headerActions}</div>
      )}
      <input
        ref={pdfInput}
        hidden
        type="file"
        accept="application/pdf,.pdf"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files || [])
          if (files.length) void openFiles(files, fileMode.current === 'append')
          event.target.value = ''
        }}
      />
      <input
        ref={imageInput}
        hidden
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file)
            void pdfImageFromFile(file, imageMode.current === 'signature')
              .then((image) => {
                setPendingImage(image)
                setTool(image.signature ? 'signature' : 'image')
                setError('')
              })
              .catch((error) => setError(error.message))
          event.target.value = ''
        }}
      />
      {error && (
        <div role="alert" className={styles.error}>
          {error}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}
      {waitingFiles && (
        <form
          className={styles.passwordPrompt}
          onSubmit={(event) => {
            event.preventDefault()
            void openFiles(waitingFiles, fileMode.current === 'append', password)
          }}
        >
          <label>
            PDF password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button className={styles.primaryButton}>Unlock and open</button>
          <button type="button" onClick={() => setWaitingFiles(null)}>
            Cancel
          </button>
        </form>
      )}
      {!document ? (
        <JellyDropStage
          tone="pdf"
          icon="file"
          title="Edit, annotate & sign PDFs locally"
          subtitle="Add or edit text, insert images and signatures, draw shapes, redact content, fill forms, and organize pages right in your browser."
          buttonLabel="Choose PDF files"
          onPick={() => choosePdf()}
          onDropFiles={(dropped) => {
            if (!busy && dropped.length) void openFiles(dropped, false)
          }}
          belowActions={
            <>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => void newBlank()}
                disabled={!!busy}
              >
                Create blank page
              </button>
              {onSwitchCraft && (
                <button
                  type="button"
                  className={jellyStageStyles.subtleBtn}
                  onClick={onSwitchCraft}
                >
                  PdfCraft WASM
                </button>
              )}
            </>
          }
          belowNote={busy || 'Drop PDF files here · No upload · All edits stay on your device'}
        >
          {recovery && (
            <div className={styles.recoveryPrompt}>
              <p>
                Recovery copy: {recovery.filename} · {recovery.pages.length} pages
              </p>
              <button
                type="button"
                onClick={() => {
                  replaceDocument(recovery)
                  setRecoveryEnabled(true)
                  setRecovery(null)
                }}
              >
                Restore recovery copy
              </button>
              <button
                type="button"
                onClick={() => {
                  void writePdfRecovery(null)
                  setRecovery(null)
                }}
              >
                Remove recovery copy
              </button>
            </div>
          )}
        </JellyDropStage>
      ) : (
        <>
          <div className={styles.menubar} aria-label="Editor menu">
            <div className={styles.menus}>
              {Object.entries(menus).map(([name, items]) => (
                <div key={name} className={styles.menuWrap}>
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={menu === name}
                    onClick={() => setMenu(menu === name ? null : name)}
                  >
                    {name}
                  </button>
                  {menu === name && (
                    <div role="menu" aria-label={name} className={styles.menu}>
                      {items.map((item) => (
                        <button
                          type="button"
                          role="menuitem"
                          key={item.label}
                          disabled={item.disabled || !!busy}
                          onClick={() => {
                            setMenu(null)
                            item.action()
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <span className={styles.menuDivider} />
            <button
              type="button"
              aria-label="Undo"
              title="Undo (⌘/Ctrl Z)"
              disabled={!past.current.length || !!busy}
              onClick={undo}
            >
              <FacetedGlyph kind="undo" size={14} />
            </button>
            <button
              type="button"
              aria-label="Redo"
              title="Redo"
              disabled={!future.current.length || !!busy}
              onClick={redo}
            >
              <FacetedGlyph kind="redo" size={14} />
            </button>
            <span className={styles.menuDivider} />
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => setZoom((value) => Math.max(20, value - 10))}
            >
              <FacetedGlyph kind="minus" size={12} />
            </button>
            <button type="button" aria-label="Reset zoom to 100%" onClick={() => setZoom(100)}>
              {zoom}%
            </button>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() => setZoom((value) => Math.min(300, value + 10))}
            >
              <FacetedGlyph kind="plus" size={12} />
            </button>
            <button type="button" aria-label="Fit width" title="Fit width" onClick={() => fit('width')}>
              <FacetedGlyph kind="fit-width" size={14} />
            </button>
            <button type="button" aria-label="Fit page" title="Fit page" onClick={() => fit('page')}>
              <FacetedGlyph kind="expand" size={13} />
            </button>
            <button
              type="button"
              aria-label="Search text"
              title="Search text"
              aria-pressed={searchOpen}
              onClick={() => setSearchOpen((value) => !value)}
            >
              <FacetedGlyph kind="search" size={14} />
            </button>
          </div>
          <div className={styles.toolbar} role="toolbar" aria-label="Editing tools">
            {tools.map((item) => (
              <button
                type="button"
                key={item.tool}
                title={item.label}
                aria-label={item.label}
                aria-pressed={tool === item.tool}
                onClick={() => {
                  setTool(item.tool)
                  setPendingImage(null)
                }}
              >
                <FacetedGlyph kind={item.icon} size={15} />
              </button>
            ))}
            <span className={styles.menuDivider} />
            <button type="button" aria-label="Insert image" title="Insert image" onClick={() => chooseImage()}>
              <FacetedGlyph kind="image-plus" size={15} />
            </button>
            <button
              type="button"
              aria-label="Add signature"
              title="Draw or type a signature"
              onClick={() => setDialog('signature')}
            >
              <FacetedGlyph kind="signature" size={15} />
            </button>
            <button
              type="button"
              aria-label="Upload signature image"
              title="Upload signature image"
              onClick={() => chooseImage(true)}
            >
              <FacetedGlyph kind="upload" size={15} />
            </button>
            <span className={styles.toolHint}>
              {pendingImage
                ? 'Click a page to place your image'
                : tool === 'edit-text'
                  ? 'Click an existing text region to replace it'
                  : tool === 'select'
                    ? 'Click to select · Shift-click for more · drag to move'
                    : tool === 'forms'
                      ? 'Fill the fields on the page or in Properties'
                      : tool === 'text' || tool === 'comment'
                        ? 'Click where the text should go'
                        : 'Drag on the page to draw'}
            </span>
          </div>
          {searchOpen && (
            <div className={styles.searchRow}>
              <FacetedGlyph kind="search" size={14} />
              <input
                autoFocus
                type="search"
                aria-label="Search PDF text"
                placeholder="Find text across pages"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    jumpToMatch(event.shiftKey ? -1 : 1)
                  }
                }}
              />
              {search.trim() && (
                <span role="status" className={styles.searchCount}>
                  {searchError ||
                    (searching ? 'Searching…' : `${searchPages.length} matching pages`)}
                </span>
              )}
              <button
                aria-label="Previous matching page"
                disabled={!searchPages.length}
                onClick={() => jumpToMatch(-1)}
              >
                ↑
              </button>
              <button
                aria-label="Next matching page"
                disabled={!searchPages.length}
                onClick={() => jumpToMatch(1)}
              >
                ↓
              </button>
              <button
                onClick={() => {
                  setSearchOpen(false)
                  setSearch('')
                }}
                aria-label="Close search"
              >
                ×
              </button>
            </div>
          )}
          <div className={styles.mobilePanels}>
            <button
              aria-pressed={panel === 'pages'}
              onClick={() => setPanel(panel === 'pages' ? null : 'pages')}
            >
              Pages ({document.pages.length})
            </button>
            <button
              aria-pressed={panel === 'properties'}
              onClick={() => setPanel(panel === 'properties' ? null : 'properties')}
            >
              Properties {selected.length ? `(${selected.length})` : ''}
            </button>
          </div>
          <div className={styles.body}>
            <aside
              className={`${styles.pages} ${panel === 'pages' ? styles.mobileOpen : ''}`}
              aria-label="Pages"
            >
              <div className={styles.panelHeading}>
                <strong>Pages · {document.pages.length}</strong>
                <button
                  aria-label="Close page panel"
                  className={styles.mobileClose}
                  onClick={() => setPanel(null)}
                >
                  ×
                </button>
              </div>
              <div className={styles.pageBatch}>
                <button
                  type="button"
                  aria-label="Rotate selected pages left"
                  disabled={!pageTargets.length || !!busy}
                  onClick={() => rotatePages(-90)}
                >
                  ↶
                </button>
                <button
                  type="button"
                  aria-label="Rotate selected pages right"
                  disabled={!pageTargets.length || !!busy}
                  onClick={() => rotatePages(90)}
                >
                  ↷
                </button>
                <button
                  type="button"
                  aria-label="Delete selected pages"
                  disabled={
                    !pageTargets.length || pageTargets.length === document.pages.length || !!busy
                  }
                  onClick={() => removePages(pageTargets)}
                >
                  Delete
                </button>
                {selectedPageIds.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear page selection"
                    onClick={() => setCheckedPages([])}
                  >
                    {selectedPageIds.length} selected · ×
                  </button>
                )}
              </div>
              <ol aria-label="Page order">
                {document.pages.map((item, index) => (
                  <li
                    key={item.id}
                    draggable
                    onDragStart={() => {
                      draggingPage.current = item.id
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      if (draggingPage.current) movePage(draggingPage.current, item.id)
                      draggingPage.current = null
                    }}
                  >
                    <input
                      type="checkbox"
                      className={styles.pageSelection}
                      aria-label={`Select page ${index + 1}`}
                      checked={checkedPages.includes(item.id)}
                      onChange={(event) =>
                        setCheckedPages((ids) =>
                          event.target.checked
                            ? [...ids, item.id]
                            : ids.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <button
                      aria-label={`Page ${index + 1}${item.id === page?.id ? ', current' : ''}`}
                      aria-current={item.id === page?.id ? 'page' : undefined}
                      onClick={(event) => {
                        if (event.shiftKey && page) {
                          const origin = document.pages.indexOf(page)
                          setCheckedPages(
                            document.pages
                              .slice(Math.min(origin, index), Math.max(origin, index) + 1)
                              .map((item) => item.id),
                          )
                          return
                        }
                        setPageId(item.id)
                        setSelected([])
                        setPanel(null)
                      }}
                      onKeyDown={(event) => {
                        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
                        event.preventDefault()
                        const target = document.pages[index + (event.key === 'ArrowUp' ? -1 : 1)]
                        if (target) movePage(item.id, target.id)
                      }}
                    >
                      <div className={styles.thumbnail}>
                        <PdfPageCanvas pdf={pdf} page={item} scale={100 / item.width} thumbnail />
                        <span>
                          {item.objects.length
                            ? `${item.objects.length} edits`
                            : item.sourceIndex === null
                              ? 'Blank'
                              : ''}
                        </span>
                      </div>
                      <span>{index + 1}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className={styles.pageButtons}>
                <button onClick={() => insertPage()} className={styles.softButton}>
                  + Blank page
                </button>
                <button onClick={() => choosePdf(true)} className={styles.softButton}>
                  + Add PDF pages
                </button>
              </div>
            </aside>
            <div
              ref={stage}
              className={styles.stage}
              onPointerDown={() => {
                if (menu) setMenu(null)
              }}
            >
              {page && (
                <PdfCanvasStage
                  pdf={pdf}
                  page={page}
                  scale={zoom / 100}
                  tool={tool}
                  settings={settings}
                  selected={selected}
                  pendingImage={pendingImage}
                  onImagePlaced={() => {
                    setPendingImage(null)
                    setTool('select')
                  }}
                  onSelect={setSelected}
                  onAdd={addObject}
                  onUpdate={updateObjects}
                  onDelete={deleteObjects}
                  forms={forms}
                  formValues={document.formValues}
                  onFormChange={(name, value) =>
                    commit((current) => ({
                      ...current,
                      formValues: { ...current.formValues, [name]: value },
                    }))
                  }
                  search={search}
                />
              )}
            </div>
            <aside
              className={`${styles.properties} ${panel === 'properties' ? styles.mobileOpen : ''}`}
              aria-label="Properties"
            >
              <div className={styles.panelHeading}>
                <strong>{activeObject ? 'Object properties' : 'Properties'}</strong>
                <button
                  aria-label="Close properties"
                  className={styles.mobileClose}
                  onClick={() => setPanel(null)}
                >
                  ×
                </button>
              </div>
              <section className={styles.propertySection}>
                <h3>
                  {activeObject?.kind.replace('-', ' ') ||
                    `${tools.find((item) => item.tool === tool)?.label || 'Drawing'} settings`}
                </h3>
                {(activeObject?.kind === 'text' ||
                  activeObject?.kind === 'replace-text' ||
                  activeObject?.kind === 'comment') && (
                  <label className={styles.field}>
                    Text
                    <textarea
                      aria-label="Selected text"
                      value={activeObject.text || ''}
                      rows={3}
                      onChange={(event) =>
                        updateObjects([{ ...activeObject, text: event.target.value }])
                      }
                    />
                  </label>
                )}
                {activeObject?.kind === 'link' && (
                  <label className={styles.field}>
                    Link URL
                    <input
                      type="url"
                      value={activeObject.url || ''}
                      onChange={(event) =>
                        updateObjects([{ ...activeObject, url: event.target.value }])
                      }
                    />
                  </label>
                )}
                <label className={styles.field}>
                  Colour
                  <div className={styles.colourRow}>
                    <input
                      type="color"
                      aria-label="Object colour"
                      value={selectedStyle.color || '#172554'}
                      onChange={(event) => styleChange({ color: event.target.value })}
                    />
                    <input
                      aria-label="Colour hex value"
                      value={selectedStyle.color || '#172554'}
                      onChange={(event) => {
                        if (/^#[a-f\d]{6}$/i.test(event.target.value))
                          styleChange({ color: event.target.value })
                      }}
                    />
                  </div>
                </label>
                <div className={styles.fieldGrid}>
                  <label className={styles.field}>
                    Font
                    <select
                      value={selectedStyle.fontFamily || 'Helvetica'}
                      onChange={(event) =>
                        styleChange({
                          fontFamily: event.target.value as PdfEditorObject['fontFamily'],
                        })
                      }
                    >
                      <option>Helvetica</option>
                      <option>Times</option>
                      <option>Courier</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    Size (pt)
                    <input
                      type="number"
                      min={4}
                      max={200}
                      value={selectedStyle.fontSize || 14}
                      onChange={(event) =>
                        styleChange({
                          fontSize: Math.max(4, Math.min(200, Number(event.target.value) || 14)),
                        })
                      }
                    />
                  </label>
                </div>
                <div className={styles.tabRow}>
                  <button
                    aria-label="Bold text"
                    aria-pressed={!!selectedStyle.bold}
                    onClick={() => styleChange({ bold: !selectedStyle.bold })}
                  >
                    <b>B</b>
                  </button>
                  <button
                    aria-label="Italic text"
                    aria-pressed={!!selectedStyle.italic}
                    onClick={() => styleChange({ italic: !selectedStyle.italic })}
                  >
                    <i>I</i>
                  </button>
                </div>
                <div className={styles.fieldGrid}>
                  <label className={styles.field}>
                    Stroke (pt)
                    <input
                      type="number"
                      min={0.5}
                      max={40}
                      step={0.5}
                      value={selectedStyle.strokeWidth || 2}
                      onChange={(event) =>
                        styleChange({ strokeWidth: Math.max(0.5, Number(event.target.value) || 2) })
                      }
                    />
                  </label>
                  <label className={styles.field}>
                    Opacity (%)
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={Math.round((selectedStyle.opacity ?? 1) * 100)}
                      onChange={(event) =>
                        styleChange({
                          opacity: Math.max(0.05, Math.min(1, Number(event.target.value) / 100)),
                        })
                      }
                    />
                  </label>
                </div>
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    checked={selectedStyle.fill !== 'none' && !!selectedStyle.fill}
                    onChange={(event) =>
                      styleChange({
                        fill: event.target.checked ? selectedStyle.color || '#172554' : 'none',
                      })
                    }
                  />{' '}
                  Fill shapes
                </label>
                {activeObject && (
                  <>
                    <div className={styles.fieldGrid}>
                      {(['x', 'y', 'width', 'height'] as const).map((key) => (
                        <label key={key} className={styles.field}>
                          {key}
                          <input
                            type="number"
                            aria-label={`Object ${key}`}
                            value={Math.round(activeObject[key] * 10) / 10}
                            min={key === 'width' || key === 'height' ? 1 : 0}
                            onChange={(event) => {
                              const value = Number(event.target.value)
                              if (!Number.isFinite(value)) return
                              updateObjects([
                                key === 'x' || key === 'y'
                                  ? movePdfObject(
                                      activeObject,
                                      key === 'x' ? value - activeObject.x : 0,
                                      key === 'y' ? value - activeObject.y : 0,
                                    )
                                  : { ...activeObject, [key]: Math.max(1, value) },
                              ])
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    {activeObject.kind === 'replace-text' && (
                      <>
                        <label className={styles.field}>
                          Cover colour
                          <input
                            type="color"
                            value={activeObject.background || '#ffffff'}
                            onChange={(event) =>
                              updateObjects([{ ...activeObject, background: event.target.value }])
                            }
                          />
                        </label>
                        <p className={styles.note}>
                          Visual replacement covers the old words. Redaction is required to
                          permanently remove the original content.
                        </p>
                      </>
                    )}
                    <div className={styles.tabRow}>
                      <button onClick={duplicateObjects}>Duplicate</button>
                      <button onClick={() => deleteObjects()}>Delete</button>
                      <button
                        onClick={() =>
                          changePage((page) => ({
                            ...page,
                            objects: [
                              ...page.objects.filter((object) => !selected.includes(object.id)),
                              ...selectedObjects,
                            ],
                          }))
                        }
                      >
                        To front
                      </button>
                      <button
                        onClick={() =>
                          changePage((page) => ({
                            ...page,
                            objects: [
                              ...selectedObjects,
                              ...page.objects.filter((object) => !selected.includes(object.id)),
                            ],
                          }))
                        }
                      >
                        To back
                      </button>
                    </div>
                  </>
                )}
              </section>
              {!!forms.length && (
                <section className={styles.propertySection}>
                  <h3>Form fields</h3>
                  <p className={styles.note}>
                    Filled fields become static content in the exported PDF.
                  </p>
                  {forms.map((field) => (
                    <label key={field.id} className={styles.field}>
                      {field.name}
                      {field.type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(document.formValues[field.name] ?? field.value)}
                          disabled={field.readOnly}
                          onChange={(event) =>
                            commit((current) => ({
                              ...current,
                              formValues: {
                                ...current.formValues,
                                [field.name]: event.target.checked,
                              },
                            }))
                          }
                        />
                      ) : field.options?.length ? (
                        <select
                          disabled={field.readOnly}
                          value={String(document.formValues[field.name] ?? field.value)}
                          onChange={(event) =>
                            commit((current) => ({
                              ...current,
                              formValues: {
                                ...current.formValues,
                                [field.name]: event.target.value,
                              },
                            }))
                          }
                        >
                          {field.options.map((value) => (
                            <option key={value}>{value}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          disabled={field.readOnly}
                          value={String(document.formValues[field.name] ?? field.value)}
                          onChange={(event) =>
                            commit((current) => ({
                              ...current,
                              formValues: {
                                ...current.formValues,
                                [field.name]: event.target.value,
                              },
                            }))
                          }
                        />
                      )}
                    </label>
                  ))}
                </section>
              )}
              {page && (
                <section className={styles.propertySection}>
                  <h3>
                    Page {document.pages.indexOf(page) + 1} of {document.pages.length}
                  </h3>
                  <p className={styles.note}>
                    {Math.round(page.width)} × {Math.round(page.height)} pt · Rotation{' '}
                    {page.rotation}°
                  </p>
                  <div className={styles.tabRow}>
                    <button
                      aria-label="Rotate page left"
                      onClick={() =>
                        changePage((page) => ({ ...page, rotation: (page.rotation + 270) % 360 }))
                      }
                    >
                      ↶ 90°
                    </button>
                    <button
                      aria-label="Rotate page right"
                      onClick={() =>
                        changePage((page) => ({ ...page, rotation: (page.rotation + 90) % 360 }))
                      }
                    >
                      ↷ 90°
                    </button>
                    <button onClick={() => insertPage(true)}>Duplicate</button>
                    <button disabled={document.pages.length < 2} onClick={removePage}>
                      Delete page
                    </button>
                  </div>
                  <h4>Crop (points trimmed from each edge)</h4>
                  <div className={styles.fieldGrid}>
                    {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
                      <label key={edge} className={styles.field}>
                        {edge}
                        <input
                          type="number"
                          aria-label={`Crop ${edge}`}
                          min={0}
                          max={
                            (edge === 'left' || edge === 'right' ? page.width : page.height) / 2 - 1
                          }
                          value={page.crop[edge]}
                          onChange={(event) => {
                            const maximum =
                              (edge === 'left' || edge === 'right' ? page.width : page.height) / 2 -
                              1
                            changePage((page) => ({
                              ...page,
                              crop: {
                                ...page.crop,
                                [edge]: Math.max(
                                  0,
                                  Math.min(maximum, Number(event.target.value) || 0),
                                ),
                              },
                            }))
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <div className={styles.tabRow}>
                    <button
                      onClick={() =>
                        commit((current) => ({
                          ...current,
                          pages: current.pages.map((item) => ({
                            ...item,
                            crop: {
                              top: Math.min(page.crop.top, item.height / 2 - 1),
                              bottom: Math.min(page.crop.bottom, item.height / 2 - 1),
                              left: Math.min(page.crop.left, item.width / 2 - 1),
                              right: Math.min(page.crop.right, item.width / 2 - 1),
                            },
                          })),
                        }))
                      }
                    >
                      Apply crop to all
                    </button>
                    <button
                      onClick={() =>
                        changePage((page) => ({
                          ...page,
                          crop: { top: 0, right: 0, bottom: 0, left: 0 },
                        }))
                      }
                    >
                      Reset crop
                    </button>
                  </div>
                  <p className={styles.note}>
                    Cropping hides content outside the visible page. Use Redact to remove it.
                  </p>
                </section>
              )}
              <section className={styles.propertySection}>
                <h3>Document</h3>
                <button className={styles.softButton} onClick={() => setDialog('decorations')}>
                  Header, footer, numbers, watermark…
                </button>
                <button className={styles.softButton} onClick={() => setDialog('metadata')}>
                  Properties and metadata…
                </button>
                {hasRedactions && (
                  <p className={styles.warning}>
                    Secure redaction rebuilds exported pages as images. Text and forms become
                    static; the hidden source content is removed.
                  </p>
                )}
              </section>
              {!!page?.objects.length && (
                <section className={styles.propertySection}>
                  <h3>Objects on this page</h3>
                  <ul className={styles.objects}>
                    {[...page.objects].reverse().map((object) => (
                      <li key={object.id}>
                        <button
                          aria-pressed={selected.includes(object.id)}
                          onClick={() => {
                            setSelected([object.id])
                            setTool('select')
                          }}
                        >
                          {object.text?.slice(0, 26) || object.kind.replace('-', ' ')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
          <div className={styles.statusbar}>
            <button
              aria-label="Previous page"
              disabled={!page || document.pages.indexOf(page) === 0}
              onClick={() => {
                const index = document.pages.indexOf(page!)
                setPageId(document.pages[index - 1]!.id)
                setSelected([])
              }}
            >
              ‹
            </button>
            <span>
              Page {page ? document.pages.indexOf(page) + 1 : 1} of {document.pages.length}
            </span>
            <button
              aria-label="Next page"
              disabled={!page || document.pages.indexOf(page) >= document.pages.length - 1}
              onClick={() => {
                const index = document.pages.indexOf(page!)
                setPageId(document.pages[index + 1]!.id)
                setSelected([])
              }}
            >
              ›
            </button>
            <span>
              {busy ||
                (pendingImage
                  ? 'Click to place image'
                  : tools.find((item) => item.tool === tool)?.label || tool)}
            </span>
            <label className={styles.recovery}>
              <input
                type="checkbox"
                checked={recoveryEnabled}
                onChange={(event) => {
                  setRecoveryEnabled(event.target.checked)
                  if (!event.target.checked) {
                    void writePdfRecovery(null)
                    setRecoveryMessage('Recovery copy off')
                  }
                }}
              />
              {recoveryMessage}
            </label>
          </div>
        </>
      )}
      {dialog === 'signature' && (
        <PdfSignatureDialog
          onClose={() => setDialog(null)}
          onApply={(image) => {
            setPendingImage(image)
            setTool('signature')
            setDialog(null)
          }}
        />
      )}
      {document && dialog === 'metadata' && (
        <PdfEditorDialog title="Properties and metadata" onClose={() => setDialog(null)}>
          {(['title', 'author', 'subject', 'keywords'] as const).map((key) => (
            <label key={key} className={styles.field}>
              {key}
              <input
                value={document.metadata[key]}
                onChange={(event) =>
                  commit((current) => ({
                    ...current,
                    metadata: { ...current.metadata, [key]: event.target.value },
                  }))
                }
              />
            </label>
          ))}
          <button
            className={styles.softButton}
            onClick={() =>
              commit((current) => ({
                ...current,
                metadata: { title: '', author: '', subject: '', keywords: '' },
              }))
            }
          >
            Remove metadata
          </button>
          <button className={styles.primaryButton} onClick={() => setDialog(null)}>
            Done
          </button>
        </PdfEditorDialog>
      )}
      {document && dialog === 'decorations' && (
        <PdfEditorDialog
          title="Header, footer and page decorations"
          onClose={() => setDialog(null)}
        >
          <p className={styles.note}>Applied to every exported page.</p>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={document.decorations.pageNumbers}
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: { ...current.decorations, pageNumbers: event.target.checked },
                }))
              }
            />{' '}
            Add page numbers
          </label>
          {document.decorations.pageNumbers && (
            <label className={styles.field}>
              Start number
              <input
                type="number"
                min={1}
                value={document.decorations.startNumber}
                onChange={(event) =>
                  commit((current) => ({
                    ...current,
                    decorations: {
                      ...current.decorations,
                      startNumber: Math.max(1, Number(event.target.value) || 1),
                    },
                  }))
                }
              />
            </label>
          )}
          {(['header', 'footer', 'watermark'] as const).map((key) => (
            <label key={key} className={styles.field}>
              {key}
              <input
                value={document.decorations[key]}
                placeholder={`Add ${key}`}
                maxLength={200}
                onChange={(event) =>
                  commit((current) => ({
                    ...current,
                    decorations: { ...current.decorations, [key]: event.target.value },
                  }))
                }
              />
            </label>
          ))}
          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              Text size
              <input
                type="number"
                min={6}
                max={100}
                value={document.decorations.fontSize}
                onChange={(event) =>
                  commit((current) => ({
                    ...current,
                    decorations: {
                      ...current.decorations,
                      fontSize: Math.max(6, Math.min(100, Number(event.target.value) || 10)),
                    },
                  }))
                }
              />
            </label>
            <label className={styles.field}>
              Colour
              <input
                type="color"
                value={document.decorations.color}
                onChange={(event) =>
                  commit((current) => ({
                    ...current,
                    decorations: { ...current.decorations, color: event.target.value },
                  }))
                }
              />
            </label>
          </div>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={document.decorations.border}
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: { ...current.decorations, border: event.target.checked },
                }))
              }
            />{' '}
            Draw a page border
          </label>
          <label className={styles.field}>
            Border colour
            <input
              type="color"
              value={document.decorations.borderColor}
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: { ...current.decorations, borderColor: event.target.value },
                }))
              }
            />
          </label>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={
                document.decorations.background !== 'none' && !!document.decorations.background
              }
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: {
                    ...current.decorations,
                    background: event.target.checked ? '#fffaf5' : 'none',
                  },
                }))
              }
            />{' '}
            Background colour
          </label>
          {document.decorations.background !== 'none' && document.decorations.background && (
            <input
              type="color"
              aria-label="Page background colour"
              value={document.decorations.background}
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: { ...current.decorations, background: event.target.value },
                }))
              }
            />
          )}
          <label className={styles.field}>
            Extra margin around every page (pt)
            <input
              type="number"
              min={0}
              max={300}
              value={document.decorations.margin}
              onChange={(event) =>
                commit((current) => ({
                  ...current,
                  decorations: {
                    ...current.decorations,
                    margin: Math.max(0, Math.min(300, Number(event.target.value) || 0)),
                  },
                }))
              }
            />
          </label>
          <button className={styles.primaryButton} onClick={() => setDialog(null)}>
            Done
          </button>
        </PdfEditorDialog>
      )}
      {dialog === 'help' && (
        <PdfEditorDialog title="PDF editor help" onClose={() => setDialog(null)}>
          <p>
            Choose a tool, then click or drag on the page. Use Select to move an object and its
            corner handle to resize. Shift-click selects more objects.
          </p>
          <p>
            Edit existing text creates a visual replacement. For permanent removal, draw a redaction
            over the content. Export rebuilds redacted documents as images so the old content cannot
            be extracted.
          </p>
          <p>
            Drag page thumbnails to reorder them, or focus a thumbnail and press Alt+↑/↓. Add PDFs
            to merge their pages. Export current page extracts the selected page.
          </p>
          <p>
            Fill forms on the canvas or in Properties. Filled form fields become static in the
            export. Signatures are visual electronic signatures.
          </p>
          <p>
            ⌘/Ctrl+Z: Undo · Shift+⌘/Ctrl+Z: Redo · ⌘/Ctrl+S: Export · ⌘/Ctrl+C/V: Copy/paste
            objects · Delete: Remove selection · Arrow keys: Move selection.
          </p>
          <p>
            Recovery copies are optional and stay in this browser. Turning recovery off removes the
            saved draft.
          </p>
          <button className={styles.primaryButton} onClick={() => setDialog(null)}>
            Done
          </button>
        </PdfEditorDialog>
      )}
    </div>
  )
}
