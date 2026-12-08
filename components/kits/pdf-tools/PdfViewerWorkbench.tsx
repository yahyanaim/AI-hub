'use client'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Kit } from '@/lib/kits/types'
import { takeKitFiles, validateKitFiles } from '@/lib/kits/file-handoff'
import { constrainCrop, type CropRegion } from '@/lib/kits/image-tools/core'
import {
  analyzePdfComparison,
  comparePdfRasters,
  pdfExportScale,
  screenshotBounds,
  type PdfComparisonReport,
  type PdfPixelScore,
  type PdfRaster,
} from '@/lib/kits/pdf-tools/compare'
import styles from './pdf-viewer.module.css'

export const PDF_VIEWER_WORKBENCH_SLUGS = new Set([
  'pdf-viewer',
  'pdf-presentation',
  'pdf-screenshot',
  'pdf-compare',
])
type SearchHit = { page: number; start: number; end: number; snippet: string }
type PageText = {
  text: string
  items: {
    text: string
    start: number
    end: number
    transform: number[]
    width: number
    height: number
  }[]
}
type Bitmap = {
  canvas: HTMLCanvasElement
  width: number
  height: number
  displayWidth?: number
}
type Comparison = {
  first: Bitmap
  second: Bitmap
  difference: Bitmap
  score: PdfPixelScore
  missing: string
}
const emptyRegion = { x: 10, y: 10, width: 80, height: 80 }
const cancelled = () => new DOMException('Cancelled', 'AbortError')
const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function renderPage(
  pdf: PDFDocumentProxy,
  page: number,
  scale: number,
  rotation: number,
  signal: AbortSignal,
): Promise<Bitmap> {
  if (signal.aborted) throw cancelled()
  const source = await pdf.getPage(page)
  if (signal.aborted) throw cancelled()
  const viewport = source.getViewport({
      scale,
      rotation: (source.rotate + rotation) % 360,
    }),
    width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height)
  if (width > 8192 || height > 8192 || width * height > 24000000)
    throw new Error('The page is too large. Reduce zoom or export resolution.')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable.')
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  const task = source.render({
      canvasContext: context,
      viewport,
      background: '#ffffff',
    }),
    abort = () => task.cancel()
  signal.addEventListener('abort', abort, { once: true })
  try {
    await task.promise
    if (signal.aborted) throw cancelled()
    return { canvas, width, height }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
function raster(bitmap: Bitmap): PdfRaster {
  const context = bitmap.canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable.')
  return {
    width: bitmap.width,
    height: bitmap.height,
    data: context.getImageData(0, 0, bitmap.width, bitmap.height).data,
  }
}
function blank(width: number, height: number): Bitmap {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  return { canvas, width, height }
}
function differenceBitmap(data: Uint8ClampedArray, width: number, height: number): Bitmap {
  const bitmap = blank(width, height)
  bitmap.canvas.getContext('2d')!.putImageData(new ImageData(data, width, height), 0, 0)
  return bitmap
}
function BitmapCanvas({
  bitmap,
  label,
  className,
}: {
  bitmap: Bitmap
  label: string
  className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')?.drawImage(bitmap.canvas, 0, 0)
  }, [bitmap])
  return <canvas ref={ref} className={className} aria-label={label} />
}
async function pageText(page: PDFPageProxy): Promise<PageText> {
  const content = await page.getTextContent()
  let text = ''
  const items: PageText['items'] = []
  for (const item of content.items) {
    if (!('str' in item)) continue
    const start = text.length
    text += item.str
    items.push({
      text: item.str,
      start,
      end: text.length,
      transform: item.transform,
      width: item.width,
      height: item.height,
    })
    text += item.hasEOL ? '\n' : ' '
  }
  return { text, items }
}
type PdfOpener = (file: Blob, password: string) => Promise<PDFDocumentProxy>
const defaultPdfOpener: PdfOpener = async (file, password) =>
  (await import('@/lib/kits/engines/pdf')).openRenderedPDF(file, password)
export function PdfViewerWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
  openPDF = defaultPdfOpener,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
  openPDF?: PdfOpener
}) {
  const comparing = kit.slug === 'pdf-compare',
    presentation = kit.slug === 'pdf-presentation',
    screenshot = kit.slug === 'pdf-screenshot'
  const [files, setFiles] = useState<File[]>([]),
    [pdfs, setPdfs] = useState<PDFDocumentProxy[]>([]),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState<number | null>(null),
    [rotation, setRotation] = useState(0),
    [pan, setPan] = useState({ x: 0, y: 0 })
  const [available, setAvailable] = useState({ width: 800, height: 600 }),
    [bitmap, setBitmap] = useState<Bitmap | null>(null),
    [comparison, setComparison] = useState<Comparison | null>(null),
    [mode, setMode] = useState('side-by-side'),
    [opacity, setOpacity] = useState(50),
    [blink, setBlink] = useState(false),
    [blinkSpeed, setBlinkSpeed] = useState(700)
  const [query, setQuery] = useState(''),
    [hits, setHits] = useState<SearchHit[]>([]),
    [searching, setSearching] = useState(false),
    [searchLimit, setSearchLimit] = useState(false),
    [highlights, setHighlights] = useState<
      { x: number; y: number; width: number; height: number }[]
    >([])
  const [error, setError] = useState(''),
    [opening, setOpening] = useState(false),
    [rendering, setRendering] = useState(false),
    [exporting, setExporting] = useState(false),
    [analyzing, setAnalyzing] = useState(false),
    [progress, setProgress] = useState(''),
    [report, setReport] = useState<PdfComparisonReport | null>(null)
  const [threshold, setThreshold] = useState(12),
    [renderSide, setRenderSide] = useState(1200),
    [password, setPassword] = useState(''),
    [region, setRegion] = useState<CropRegion>(emptyRegion),
    [ppi, setPpi] = useState(144),
    [selecting, setSelecting] = useState(true),
    [fullscreen, setFullscreen] = useState(false),
    [playing, setPlaying] = useState(false),
    [interval, setIntervalSeconds] = useState(5),
    [loop, setLoop] = useState(false),
    [inspector, setInspector] = useState(false)
  const root = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    selection = useRef<HTMLDivElement>(null),
    picker = useRef<HTMLInputElement>(null),
    openGeneration = useRef(0),
    opened = useRef<PDFDocumentProxy[]>([]),
    analysis = useRef<AbortController | null>(null),
    exportController = useRef<AbortController | null>(null),
    textCache = useRef<Map<string, Promise<PageText>>>(new Map()),
    gesture = useRef<{
      kind: string
      x: number
      y: number
      region: CropRegion
      pan: { x: number; y: number }
      width: number
      height: number
    } | null>(null)
  const count = Math.max(0, ...pdfs.map((pdf) => pdf.numPages)),
    boundedPage = Math.max(1, Math.min(page, count || 1))
  const openFiles = useCallback(
    async (next: File[]) => {
      const invalid = validateKitFiles(next)
      if (invalid) {
        setError(invalid)
        return
      }
      if (next.length !== (comparing ? 2 : 1)) {
        setError(comparing ? 'Choose exactly two PDF files.' : 'Choose one PDF file.')
        return
      }
      if (next.some((file) => file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name))) {
        setError('Choose PDF files.')
        return
      }
      const id = ++openGeneration.current
      analysis.current?.abort()
      exportController.current?.abort()
      setOpening(true)
      setError('')
      setPlaying(false)
      setExporting(false)
      setAnalyzing(false)
      try {
        const results = await Promise.allSettled(next.map((file) => openPDF(file, password))),
          loaded = results.flatMap((result) =>
            result.status === 'fulfilled' ? [result.value] : [],
          ),
          failed = results.find((result) => result.status === 'rejected')
        if (id !== openGeneration.current || failed) {
          loaded.forEach((pdf) => void pdf.destroy())
          if (failed?.status === 'rejected') throw failed.reason
          return
        }
        opened.current.forEach((pdf) => void pdf.destroy())
        opened.current = loaded
        setPdfs(loaded)
        setFiles(next)
        setPage(1)
        setPan({ x: 0, y: 0 })
        setZoom(null)
        setRotation(0)
        setBitmap(null)
        setComparison(null)
        setReport(null)
        setHits([])
        setQuery('')
        setRegion(emptyRegion)
        textCache.current.clear()
        setPassword('')
        root.current?.focus()
      } catch (cause) {
        if (id === openGeneration.current)
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to open this PDF. Try its password below.',
          )
      } finally {
        if (id === openGeneration.current) setOpening(false)
      }
    },
    [comparing, password, openPDF],
  )
  const openRef = useRef(openFiles)
  openRef.current = openFiles
  useEffect(() => {
    const timer = setTimeout(() => {
      const incoming = takeKitFiles(kit.slug)
      if (incoming.length) void openRef.current(incoming)
    }, 0)
    return () => clearTimeout(timer)
  }, [kit.slug])
  useEffect(
    () => () => {
      openGeneration.current++
      analysis.current?.abort()
      exportController.current?.abort()
      opened.current.forEach((pdf) => void pdf.destroy())
      opened.current = []
      textCache.current.clear()
    },
    [],
  )
  useEffect(() => {
    if (!stage.current) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setAvailable({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        })
    })
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const handler = () => setFullscreen(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])
  useEffect(() => {
    if (mode !== 'blink' || !comparison) return
    const timer = setInterval(() => setBlink((value) => !value), blinkSpeed)
    return () => clearInterval(timer)
  }, [mode, comparison, blinkSpeed])
  useEffect(() => {
    if (!playing || !count) return
    const timer = setInterval(
      () =>
        setPage((value) => {
          if (value < count) return value + 1
          if (loop) return 1
          setPlaying(false)
          return value
        }),
      Math.max(1, interval) * 1000,
    )
    return () => clearInterval(timer)
  }, [playing, count, interval, loop])
  useEffect(() => {
    setPan({ x: 0, y: 0 })
    setHighlights([])
  }, [boundedPage, rotation, pdfs])
  useEffect(() => {
    setReport(null)
    analysis.current?.abort()
    setAnalyzing(false)
  }, [threshold, renderSide, pdfs])
  const comparePage = useCallback(
    async (index: number, signal: AbortSignal) => {
      const dimensions = await Promise.all(
        pdfs.map(async (pdf) =>
          index < pdf.numPages ? (await pdf.getPage(index + 1)).getViewport({ scale: 1 }) : null,
        ),
      )
      if (signal.aborted) throw cancelled()
      const scale =
        renderSide /
        Math.max(...dimensions.flatMap((view) => (view ? [view.width, view.height] : [])))
      const first =
          index < pdfs[0]!.numPages
            ? await renderPage(pdfs[0]!, index + 1, scale, 0, signal)
            : null,
        second =
          index < pdfs[1]!.numPages ? await renderPage(pdfs[1]!, index + 1, scale, 0, signal) : null
      const width = Math.max(first?.width || 0, second?.width || 0),
        height = Math.max(first?.height || 0, second?.height || 0),
        pad = (source: Bitmap | null) => {
          const value = blank(width, height)
          if (source) value.canvas.getContext('2d')!.drawImage(source.canvas, 0, 0)
          return value
        }
      return {
        first: pad(first),
        second: pad(second),
        missing: !first
          ? 'Missing from the first PDF'
          : !second
            ? 'Missing from the second PDF'
            : '',
      }
    },
    [pdfs, renderSide],
  )
  useEffect(() => {
    if (!pdfs.length) return
    const controller = new AbortController()
    setRendering(true)
    setError('')
    void (async () => {
      if (comparing) {
        const rendered = await comparePage(boundedPage - 1, controller.signal),
          result = comparePdfRasters(raster(rendered.first), raster(rendered.second), threshold)
        if (!controller.signal.aborted)
          setComparison({
            ...rendered,
            score: result.score,
            difference: differenceBitmap(
              result.difference,
              result.score.width,
              result.score.height,
            ),
          })
      } else {
        const pdf = pdfs[0]!,
          source = await pdf.getPage(boundedPage)
        if (controller.signal.aborted) return
        const base = source.getViewport({
            scale: 1,
            rotation: (source.rotate + rotation) % 360,
          }),
          fit = Math.min(
            (available.width - 48) / base.width,
            (available.height - 48) / base.height,
          ),
          desired = Math.max(0.05, zoom ?? fit),
          dpr = Math.min(window.devicePixelRatio || 1, 2),
          safeScale = Math.min(
            desired * dpr,
            8192 / base.width,
            8192 / base.height,
            Math.sqrt(24000000 / (base.width * base.height)),
          ),
          rendered = await renderPage(pdf, boundedPage, safeScale, rotation, controller.signal)
        if (!controller.signal.aborted)
          setBitmap({ ...rendered, displayWidth: base.width * desired })
      }
    })()
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Page rendering failed.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setRendering(false)
      })
    return () => controller.abort()
  }, [pdfs, boundedPage, zoom, rotation, available, comparing, comparePage, threshold])
  useEffect(() => {
    const controller = new AbortController(),
      search = query.trim().toLocaleLowerCase()
    setHits([])
    setSearchLimit(false)
    if (!search || !pdfs.length) {
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = setTimeout(() => {
      void (async () => {
        const found: SearchHit[] = []
        for (let index = 0; index < pdfs[0]!.numPages; index++) {
          if (controller.signal.aborted) return
          const key = `0:${index}`,
            cached = textCache.current.get(key) || pdfs[0]!.getPage(index + 1).then(pageText)
          textCache.current.set(key, cached)
          const content = await cached
          let position = 0
          while ((position = content.text.toLocaleLowerCase().indexOf(search, position)) >= 0) {
            found.push({
              page: index + 1,
              start: position,
              end: position + search.length,
              snippet: content.text
                .slice(Math.max(0, position - 35), position + search.length + 65)
                .replace(/\s+/g, ' '),
            })
            position += search.length
            if (found.length >= 5000) break
          }
          if (found.length >= 5000) break
        }
        if (!controller.signal.aborted) {
          setHits(found)
          setSearchLimit(found.length >= 5000)
        }
      })()
        .catch((cause) => {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause.message : 'Search failed.')
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 250)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query, pdfs])
  useEffect(() => {
    let stopped = false
    setHighlights([])
    if (!pdfs.length || !bitmap || !query.trim() || comparing) return
    void (async () => {
      const source = await pdfs[0]!.getPage(boundedPage),
        viewport = source.getViewport({
          scale: 1,
          rotation: (source.rotate + rotation) % 360,
        }),
        key = `0:${boundedPage - 1}`,
        content = await (textCache.current.get(key) || pageText(source)),
        pageHits = hits.filter((hit) => hit.page === boundedPage),
        rects = content.items
          .filter((item) => pageHits.some((hit) => hit.start < item.end && hit.end > item.start))
          .map((item) => {
            const origin = viewport.convertToViewportPoint(item.transform[4]!, item.transform[5]!),
              end = viewport.convertToViewportPoint(
                item.transform[4]! + item.width,
                item.transform[5]! +
                  Math.max(item.height, Math.hypot(item.transform[2]!, item.transform[3]!)),
              ),
              x = Math.min(origin[0]!, end[0]!),
              y = Math.min(origin[1]!, end[1]!)
            return {
              x: (x / viewport.width) * 100,
              y: (y / viewport.height) * 100,
              width: (Math.abs(end[0]! - origin[0]!) / viewport.width) * 100,
              height: (Math.abs(end[1]! - origin[1]!) / viewport.height) * 100,
            }
          })
      if (!stopped) setHighlights(rects)
    })().catch(() => {})
    return () => {
      stopped = true
    }
  }, [pdfs, bitmap, query, hits, boundedPage, rotation, comparing])
  useEffect(() => {
    onStatusChange?.(
      opening
        ? 'Opening PDF…'
        : analyzing
          ? progress
          : rendering
            ? 'Rendering page…'
            : count
              ? `Page ${boundedPage} of ${count}`
              : 'Choose a PDF',
    )
  }, [opening, analyzing, progress, rendering, count, boundedPage, onStatusChange])
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement === root.current) await document.exitFullscreen()
      else await root.current?.requestFullscreen()
    } catch {
      setError('Fullscreen is unavailable in this window.')
    }
  }
  const exportScreenshot = async () => {
    if (!pdfs[0]) return
    const controller = new AbortController()
    exportController.current?.abort()
    exportController.current = controller
    setExporting(true)
    setError('')
    try {
      const source = await pdfs[0].getPage(boundedPage),
        view = source.getViewport({
          scale: 1,
          rotation: (source.rotate + rotation) % 360,
        }),
        scale = pdfExportScale(view.width, view.height, ppi),
        rendered = await renderPage(pdfs[0], boundedPage, scale, rotation, controller.signal),
        bounds = screenshotBounds(region, rendered.width, rendered.height),
        canvas = document.createElement('canvas')
      canvas.width = bounds.width
      canvas.height = bounds.height
      canvas
        .getContext('2d')!
        .drawImage(
          rendered.canvas,
          bounds.x,
          bounds.y,
          bounds.width,
          bounds.height,
          0,
          0,
          bounds.width,
          bounds.height,
        )
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error('PNG export failed.'))),
          'image/png',
        ),
      )
      if (!controller.signal.aborted)
        download(blob, `${files[0]!.name.replace(/\.pdf$/i, '')}-page-${boundedPage}-${ppi}dpi.png`)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Export failed.')
    } finally {
      if (!controller.signal.aborted) setExporting(false)
    }
  }
  const analyze = async () => {
    if (pdfs.length !== 2) return
    const controller = new AbortController()
    analysis.current?.abort()
    analysis.current = controller
    setAnalyzing(true)
    setReport(null)
    setError('')
    try {
      const pageCache = new Map<number, Awaited<ReturnType<typeof comparePage>>>()
      const value = await analyzePdfComparison({
        files: [
          { name: files[0]!.name, pages: pdfs[0]!.numPages },
          { name: files[1]!.name, pages: pdfs[1]!.numPages },
        ],
        tolerance: threshold,
        maximumRenderSide: renderSide,
        signal: controller.signal,
        render: async (which, index) => {
          let rendered = pageCache.get(index)
          if (!rendered) {
            pageCache.clear()
            rendered = await comparePage(index, controller.signal)
            pageCache.set(index, rendered)
          }
          return raster(which === 0 ? rendered.first : rendered.second)
        },
        progress: (current, total) => setProgress(`Comparing page ${current} of ${total}…`),
      })
      if (!controller.signal.aborted) setReport(value)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Comparison failed.')
    } finally {
      if (!controller.signal.aborted) setAnalyzing(false)
    }
  }
  const cancelAnalysis = () => {
    analysis.current?.abort()
    setAnalyzing(false)
    setProgress('Comparison cancelled.')
  }
  const pointerDown = (event: PointerEvent<HTMLDivElement>, kind: string) => {
    if (event.button !== 0) return
    const bounds =
      selection.current?.getBoundingClientRect() || stage.current?.getBoundingClientRect()
    if (!bounds) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = {
      kind,
      x: event.clientX,
      y: event.clientY,
      region,
      pan,
      width: bounds.width,
      height: bounds.height,
    }
  }
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!active) return
    const dx = event.clientX - active.x,
      dy = event.clientY - active.y
    if (active.kind === 'pan') setPan({ x: active.pan.x + dx, y: active.pan.y + dy })
    else
      setRegion(
        constrainCrop(
          active.region,
          null,
          active.kind as 'move' | 'nw' | 'ne' | 'sw' | 'se',
          (dx / active.width) * 100,
          (dy / active.height) * 100,
        ),
      )
  }
  const keys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      editable(event.target) ||
      (event.target instanceof HTMLElement &&
        event.target.tagName === 'BUTTON' &&
        [' ', 'Enter'].includes(event.key))
    )
      return
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) {
      event.preventDefault()
      setPage((value) => Math.min(count, value + 1))
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) {
      event.preventDefault()
      setPage((value) => Math.max(1, value - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setPage(1)
    } else if (event.key === 'End') {
      event.preventDefault()
      setPage(count)
    } else if (event.key.toLowerCase() === 'f') void toggleFullscreen()
    else if (event.key === 'Escape') setPlaying(false)
    else if (['+', '='].includes(event.key)) setZoom((value) => Math.min(5, (value ?? 1) * 1.25))
    else if (event.key === '-') setZoom((value) => Math.max(0.1, (value ?? 1) / 1.25))
    else if (event.key === '0') {
      setZoom(null)
      setPan({ x: 0, y: 0 })
    }
  }
  const controls = (
    <div className={styles.headerButtons}>
      <button onClick={() => picker.current?.click()} disabled={opening}>
        Open {comparing ? 'two PDFs' : 'PDF'}
      </button>
      <button
        disabled={!count}
        onClick={() => {
          setZoom(null)
          setPan({ x: 0, y: 0 })
        }}
      >
        Fit page
      </button>
      <>
        <button
          disabled={!count}
          onClick={() => setZoom((value) => Math.max(0.1, (value ?? 1) / 1.25))}
          aria-label="Zoom out"
        >
          −
        </button>
        <button
          disabled={!count}
          onClick={() => setZoom((value) => Math.min(5, (value ?? 1) * 1.25))}
          aria-label="Zoom in"
        >
          +
        </button>
        {!comparing && (
          <button disabled={!count} onClick={() => setRotation((value) => (value + 90) % 360)}>
            Rotate
          </button>
        )}
      </>
      <button disabled={!count} onClick={() => void toggleFullscreen()}>
        {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
      </button>
      {screenshot && (
        <button
          className={styles.primary}
          disabled={!count || exporting || opening}
          onClick={() => void exportScreenshot()}
        >
          {exporting ? 'Exporting…' : 'Save PNG'}
        </button>
      )}
      <button className={styles.optionsToggle} onClick={() => setInspector((value) => !value)}>
        Options
      </button>
    </div>
  )
  const singleStyle = bitmap
    ? {
        width: Math.max(1, bitmap.displayWidth || bitmap.width),
        transform: `translate(${pan.x}px, ${pan.y}px)`,
      }
    : undefined
  return (
    <div
      ref={root}
      className={styles.workspace}
      tabIndex={0}
      onKeyDown={keys}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        void openFiles(Array.from(event.dataTransfer.files))
      }}
    >
      <input
        ref={picker}
        type="file"
        accept="application/pdf,.pdf"
        multiple={comparing}
        hidden
        onChange={(event) => {
          if (event.target.files?.length) void openFiles(Array.from(event.target.files))
          event.target.value = ''
        }}
      />
      {toolbarTarget ? createPortal(controls, toolbarTarget) : controls}
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <div className={styles.body}>
        <div className={styles.main}>
          <div className={styles.status}>
            <span>
              {files.map((file) => file.name).join(' ↔ ') || 'Your PDF stays on your device'}
            </span>
            <span aria-live="polite">
              {opening
                ? 'Opening…'
                : rendering
                  ? 'Rendering…'
                  : count
                    ? `${boundedPage} / ${count}`
                    : ''}
            </span>
          </div>
          <div
            ref={stage}
            className={styles.stage}
            onPointerDown={(event) => {
              if (count && (!screenshot || !selecting)) pointerDown(event, 'pan')
            }}
            onPointerMove={pointerMove}
            onPointerUp={() => {
              gesture.current = null
            }}
            onPointerCancel={() => {
              gesture.current = null
            }}
          >
            {!count ? (
              <div className={styles.empty}>
                <span className={styles.fileIcon}>PDF</span>
                <h2>
                  {comparing
                    ? 'Compare two PDFs'
                    : screenshot
                      ? 'Capture any part of a PDF'
                      : presentation
                        ? 'Present your PDF'
                        : 'Read and search your PDF'}
                </h2>
                <p>
                  {comparing
                    ? 'Find visual differences page by page.'
                    : 'Drop a PDF here or choose one to get started.'}
                </p>
                <button className={styles.primary} onClick={() => picker.current?.click()}>
                  Choose {comparing ? 'two PDFs' : 'a PDF'}
                </button>
                <p>Files are processed in your browser.</p>
              </div>
            ) : comparing ? (
              comparison && (
                <div
                  className={styles.comparison}
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px)`,
                    width: zoom ? `${zoom * 100}%` : '100%',
                    maxWidth: zoom ? 'none' : undefined,
                  }}
                >
                  {mode === 'side-by-side' ? (
                    <div className={styles.sideBySide}>
                      <figure>
                        <BitmapCanvas bitmap={comparison.first} label="First PDF page" />
                        <figcaption>{files[0]?.name}</figcaption>
                      </figure>
                      <figure>
                        <BitmapCanvas bitmap={comparison.second} label="Second PDF page" />
                        <figcaption>{files[1]?.name}</figcaption>
                      </figure>
                    </div>
                  ) : mode === 'difference' ? (
                    <BitmapCanvas
                      bitmap={comparison.difference}
                      label="Absolute RGB pixel differences"
                    />
                  ) : (
                    <div
                      className={styles.overlay}
                      style={{
                        aspectRatio: `${Math.max(comparison.first.width, comparison.second.width)}/${Math.max(comparison.first.height, comparison.second.height)}`,
                      }}
                    >
                      <BitmapCanvas bitmap={comparison.first} label="First PDF page" />
                      <div
                        style={{
                          opacity: mode === 'blink' ? (blink ? 1 : 0) : opacity / 100,
                        }}
                      >
                        <BitmapCanvas bitmap={comparison.second} label="Second PDF page" />
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : (
              bitmap && (
                <div
                  ref={selection}
                  className={`${styles.page} ${screenshot && selecting ? styles.selecting : ''}`}
                  style={singleStyle}
                >
                  <BitmapCanvas bitmap={bitmap} label={`PDF page ${boundedPage}`} />
                  {highlights.map((highlight, index) => (
                    <span
                      key={index}
                      className={styles.highlight}
                      style={{
                        left: `${highlight.x}%`,
                        top: `${highlight.y}%`,
                        width: `${highlight.width}%`,
                        height: `${highlight.height}%`,
                      }}
                    />
                  ))}
                  {screenshot && (
                    <div
                      className={styles.region}
                      style={{
                        left: `${region.x}%`,
                        top: `${region.y}%`,
                        width: `${region.width}%`,
                        height: `${region.height}%`,
                        pointerEvents: selecting ? 'auto' : 'none',
                      }}
                      onPointerDown={(event) => pointerDown(event, 'move')}
                      onPointerMove={pointerMove}
                      onPointerUp={() => {
                        gesture.current = null
                      }}
                      role="group"
                      aria-label="Screenshot selection"
                    >
                      <span className={styles.regionLabel}>Drag to move · corners to resize</span>
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <div
                          key={corner}
                          className={`${styles.handle} ${styles[corner]}`}
                          role="slider"
                          tabIndex={0}
                          aria-label={`Resize ${corner} corner`}
                          aria-valuenow={Math.round(region.width)}
                          aria-valuemin={1}
                          aria-valuemax={100}
                          onPointerDown={(event) => pointerDown(event, corner)}
                          onKeyDown={(event) => {
                            if (
                              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(
                                event.key,
                              )
                            )
                              return
                            event.preventDefault()
                            event.stopPropagation()
                            setRegion((value) =>
                              constrainCrop(
                                value,
                                null,
                                corner,
                                event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0,
                                event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0,
                              ),
                            )
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
          {count > 0 && (
            <div className={styles.navigation}>
              <button
                disabled={boundedPage <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </button>
              <label>
                Page{' '}
                <input
                  aria-label="Page number"
                  type="number"
                  min={1}
                  max={count}
                  value={boundedPage}
                  onChange={(event) =>
                    setPage(Math.max(1, Math.min(count, Number(event.target.value) || 1)))
                  }
                />{' '}
                of {count}
              </label>
              <button
                disabled={boundedPage >= count}
                onClick={() => setPage((value) => Math.min(count, value + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
        <aside className={`${styles.inspector} ${inspector ? styles.inspectorOpen : ''}`}>
          <h3>
            {comparing
              ? 'Compare options'
              : screenshot
                ? 'Screenshot options'
                : presentation
                  ? 'Presentation'
                  : 'Reader options'}
          </h3>
          <label>
            PDF password
            <input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="For protected PDFs"
            />
          </label>
          {comparing ? (
            <>
              <label>
                Comparison view
                <select value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="side-by-side">Side by side</option>
                  <option value="overlay">Overlay</option>
                  <option value="blink">Blink</option>
                  <option value="difference">Difference</option>
                </select>
              </label>
              {mode === 'overlay' && (
                <label>
                  Second PDF opacity · {opacity}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={opacity}
                    onChange={(event) => setOpacity(Number(event.target.value))}
                  />
                </label>
              )}
              {mode === 'blink' && (
                <label>
                  Blink interval
                  <select
                    value={blinkSpeed}
                    onChange={(event) => setBlinkSpeed(Number(event.target.value))}
                  >
                    <option value={350}>350 ms</option>
                    <option value={700}>700 ms</option>
                    <option value={1400}>1400 ms</option>
                  </select>
                </label>
              )}
              <label>
                Pixel tolerance · {threshold}
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={threshold}
                  onChange={(event) => setThreshold(Number(event.target.value))}
                />
              </label>
              <label>
                Comparison resolution
                <select
                  value={renderSide}
                  onChange={(event) => setRenderSide(Number(event.target.value))}
                >
                  <option value={800}>800 px</option>
                  <option value={1200}>1200 px</option>
                  <option value={2000}>2000 px</option>
                  <option value={3000}>3000 px</option>
                </select>
              </label>
              {comparison && (
                <div className={styles.metrics}>
                  <strong>{comparison.score.changePercent.toFixed(2)}% changed pixels</strong>
                  <span>
                    {comparison.score.changedPixels.toLocaleString()} /{' '}
                    {comparison.score.totalPixels.toLocaleString()} pixels
                  </span>
                  {comparison.missing && <span>{comparison.missing}</span>}
                </div>
              )}
              <p className={styles.help}>
                Pixel comparison uses the same physical page scale, a white background and the
                selected tolerance. It detects visual changes, including rendering differences.
              </p>
              <button
                className={styles.primary}
                disabled={pdfs.length !== 2 || analyzing || opening}
                onClick={() => void analyze()}
              >
                {analyzing ? progress : 'Analyze all pages'}
              </button>
              {analyzing && <button onClick={cancelAnalysis}>Cancel analysis</button>}
              {report && (
                <>
                  <div className={styles.metrics}>
                    <strong>
                      {report.summary.pagesChanged} of {report.summary.pagesCompared} pages changed
                    </strong>
                    <span>{report.summary.missingPages} missing pages</span>
                  </div>
                  <button
                    onClick={() =>
                      download(
                        new Blob([JSON.stringify(report, null, 2)], {
                          type: 'application/json',
                        }),
                        'pdf-comparison.json',
                      )
                    }
                  >
                    Download JSON report
                  </button>
                  <div className={styles.results}>
                    {report.pages.map((result) => (
                      <button key={result.page} onClick={() => setPage(result.page)}>
                        Page {result.page}
                        <span>
                          {result.missing ? 'Missing' : `${result.score.changePercent.toFixed(2)}%`}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {comparison && (
                <button
                  disabled={rendering || opening}
                  onClick={() =>
                    comparison.difference.canvas.toBlob((blob) => {
                      if (blob) download(blob, `pdf-difference-page-${boundedPage}.png`)
                    }, 'image/png')
                  }
                >
                  Save difference PNG
                </button>
              )}
            </>
          ) : (
            <>
              <label>
                Search all pages
                <input
                  type="search"
                  placeholder="Find text in this PDF"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              {query.trim() && (
                <div className={styles.searchStatus} role="status">
                  {searching
                    ? 'Searching all pages…'
                    : `${hits.length}${searchLimit ? '+' : ''} matches`}
                </div>
              )}
              <div className={styles.results}>
                {hits.slice(0, 200).map((hit, index) => (
                  <button
                    key={`${hit.page}-${hit.start}`}
                    onClick={() => setPage(hit.page)}
                    title={hit.snippet}
                  >
                    <strong>
                      Page {hit.page} · {index + 1}
                    </strong>
                    <span>{hit.snippet}</span>
                  </button>
                ))}
                {hits.length > 200 && (
                  <p className={styles.help}>Showing the first 200 matches. Refine your search.</p>
                )}
              </div>
              <p className={styles.help}>
                Search requires embedded text. Scanned images need OCR first.
              </p>
              {presentation && (
                <>
                  <button
                    className={styles.primary}
                    disabled={!count}
                    onClick={() => setPlaying((value) => !value)}
                  >
                    {playing ? 'Pause presentation' : 'Play presentation'}
                  </button>
                  <label>
                    Seconds per slide
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={interval}
                      onChange={(event) =>
                        setIntervalSeconds(
                          Math.max(1, Math.min(120, Number(event.target.value) || 5)),
                        )
                      }
                    />
                  </label>
                  <label className={styles.checkbox}>
                    <input
                      type="checkbox"
                      checked={loop}
                      onChange={(event) => setLoop(event.target.checked)}
                    />
                    Loop presentation
                  </label>
                  <p className={styles.help}>
                    Arrow keys / Space: next or previous · Home / End: first or last · F: fullscreen
                    · Escape: pause.
                  </p>
                </>
              )}
              {screenshot && (
                <>
                  <label>
                    Export resolution
                    <select value={ppi} onChange={(event) => setPpi(Number(event.target.value))}>
                      <option value={72}>72 dpi</option>
                      <option value={144}>144 dpi · 2×</option>
                      <option value={216}>216 dpi · 3×</option>
                      <option value={300}>300 dpi</option>
                    </select>
                  </label>
                  <label className={styles.checkbox}>
                    <input
                      type="checkbox"
                      checked={selecting}
                      onChange={(event) => setSelecting(event.target.checked)}
                    />
                    Drag selection (disable to pan)
                  </label>
                  <button onClick={() => setRegion({ x: 0, y: 0, width: 100, height: 100 })}>
                    Select full page
                  </button>
                  <button onClick={() => setRegion(emptyRegion)}>Reset selection</button>
                  <div className={styles.regionFields}>
                    {(['x', 'y', 'width', 'height'] as const).map((key) => (
                      <label key={key}>
                        {key} %
                        <input
                          type="number"
                          min={key === 'width' || key === 'height' ? 1 : 0}
                          max={100}
                          value={Number(region[key].toFixed(2))}
                          onChange={(event) =>
                            setRegion((value) => {
                              const next = {
                                ...value,
                                [key]: Math.max(
                                  key === 'width' || key === 'height' ? 1 : 0,
                                  Math.min(100, Number(event.target.value) || 0),
                                ),
                              }
                              return {
                                ...next,
                                x: Math.min(next.x, 100 - next.width),
                                y: Math.min(next.y, 100 - next.height),
                              }
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <p className={styles.help}>
                    Exports rerender the PDF at the selected resolution, preserving crisp text.
                    Maximum 8192 px per side and 24 megapixels.
                  </p>
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
