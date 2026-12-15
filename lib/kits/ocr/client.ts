// OCR Studio page-side helpers: the worker connection, page rendering at upstream Ketab OCR's resolution, and the
// text of born-digital PDF pages. Nothing here sends document content anywhere: pixels go to a same-origin worker.
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Box, OcrLine, OcrPage } from './document'

export const MODEL_INFO = {
  reader: { bytes: 23339549, label: 'Reader (Ketab OCR v9)' },
  lines: { bytes: 4826590, label: 'Line finder' },
  english: { bytes: 7851242, label: 'English line reader' },
  couplets: { bytes: 7651657, label: 'Couplet model' },
  layout: { bytes: 171722087, label: 'Layout regions' },
} as const
export type ModelName = keyof typeof MODEL_INFO
export type OcrOptions = { english: boolean; couplets: boolean; layout: boolean }

// upstream ketab_ocr.book.source: PDF pages at 200 dpi, at most 2200 px on the long side
export const DPI = 200
export const MAX_SIDE = 2200
export const MAX_FILE_BYTES = 200 * 1024 * 1024
export const MAX_IMAGE_PIXELS = 60_000_000
export const MAX_PAGES = 2000

type WorkerMessage =
  | { type: 'models-progress'; id: number; loaded: number; total: number; names: ModelName[] }
  | { type: 'status'; id: number; message: string }
  | { type: 'progress'; id: number; stage: string; total?: number }
  | { type: 'ready'; id: number; loaded: ModelName[]; runtime: string; threads: number }
  | { type: 'models-cached'; id: number; cached: ModelName[] }
  | { type: 'cache-cleared'; id: number; ok: boolean }
  | { type: 'result'; id: number; page: Omit<OcrPage, 'page' | 'source' | 'rotation' | 'scale'> }
  | { type: 'error'; id: number; error: string; aborted?: boolean }

export type Listener = (message: WorkerMessage) => void

/** One module worker; `hardStop` terminates it (the only way to interrupt an inference already running). */
export class OcrWorkerClient {
  private worker: Worker | null = null
  private next = 1
  private listeners = new Map<number, Listener>()
  private crashHandler: ((error: string) => void) | null = null

  onCrash(handler: (error: string) => void) { this.crashHandler = handler }

  private ensure() {
    if (this.worker) return this.worker
    // A tiny blob module that imports the engine: blob workers are controlled by the page's service worker, so the
    // engine also starts offline (a worker created from its own URL is not controlled in Chrome).
    const boot = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('/ocr-studio/worker.mjs', location.href).href)}`], { type: 'text/javascript' }))
    const w = new Worker(boot, { type: 'module', name: 'ocr-studio' })
    setTimeout(() => URL.revokeObjectURL(boot), 30_000)
    w.onmessage = (event: MessageEvent<WorkerMessage>) => this.listeners.get(event.data.id)?.(event.data)
    w.onerror = (event) => {
      event.preventDefault()
      const message = navigator.onLine === false
        ? 'The OCR engine could not start offline. Open OCR Studio once while online so it is saved on this device.'
        : 'The local OCR engine stopped unexpectedly (the page may be too large for this device).'
      for (const l of this.listeners.values()) l({ type: 'error', id: -1, error: message })
      this.listeners.clear()
      this.worker?.terminate()
      this.worker = null
      this.crashHandler?.(message)
    }
    this.worker = w
    return w
  }

  request(message: Record<string, unknown>, listener: Listener, transfer: Transferable[] = []) {
    const id = this.next++
    this.listeners.set(id, (m) => {
      listener(m)
      if (m.type === 'result' || m.type === 'error' || m.type === 'ready' || m.type === 'models-cached' || m.type === 'cache-cleared') this.listeners.delete(id)
    })
    this.ensure().postMessage({ ...message, id }, transfer)
    return id
  }

  cancel(id: number) { this.worker?.postMessage({ type: 'cancel', id }) }

  hardStop() {
    this.worker?.terminate()
    this.worker = null
    for (const l of this.listeners.values()) l({ type: 'error', id: -1, error: 'Cancelled.', aborted: true })
    this.listeners.clear()
  }

  dispose() { this.hardStop() }
}

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
export const isImage = (file: File) => /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)

/** Magic-number check: the bytes must really be a PDF, PNG, JPEG or WebP. */
export async function sniff(file: File): Promise<'pdf' | 'png' | 'jpg' | 'webp' | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const ascii = String.fromCharCode(...head)
  if (ascii.startsWith('%PDF-')) return 'pdf'
  if (head[0] === 0x89 && ascii.slice(1, 4) === 'PNG') return 'png'
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg'
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp'
  return null
}

/** Upstream's render scale for a PDF page: 200 dpi, at most 2200 px on the long side. */
export function pdfScale(page: PDFPageProxy) {
  const v = page.getViewport({ scale: 1, rotation: 0 })
  return Math.min(DPI / 72, MAX_SIDE / Math.max(v.width, v.height))
}

export type Rendered = { canvas: HTMLCanvasElement; transform: number[]; scale: number; rotation: number }

/** Render a PDF page for OCR (and preview) with the page's own rotation plus `extra` degrees. */
export async function renderPdfPage(pdf: PDFDocumentProxy, number: number, extra: number, signal?: AbortSignal): Promise<Rendered> {
  const page = await pdf.getPage(number)
  try {
    const scale = pdfScale(page)
    const rotation = (page.rotate + extra) % 360
    const viewport = page.getViewport({ scale, rotation })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas is not available in this browser.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const task = page.render({ canvasContext: ctx, viewport, background: '#ffffff' } as Parameters<PDFPageProxy['render']>[0])
    const abort = () => task.cancel()
    signal?.addEventListener('abort', abort, { once: true })
    try { await task.promise } finally { signal?.removeEventListener('abort', abort) }
    return { canvas, transform: viewport.transform, scale, rotation }
  } finally {
    page.cleanup()
  }
}

/** Draw an image file onto a canvas, rotated clockwise by `rotation`; longest side at most MAX_SIDE (as upstream). */
export async function renderImage(file: File, rotation: number): Promise<Rendered & { original: { width: number; height: number } }> {
  const bitmap = await createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'from-image' } as ImageBitmapOptions)
  try {
    if (bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) throw new Error('This image is too large to process in the browser (60 megapixels at most).')
    const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k))
    const quarter = rotation === 90 || rotation === 270
    const canvas = document.createElement('canvas')
    canvas.width = quarter ? h : w
    canvas.height = quarter ? w : h
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas is not available in this browser.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
    return { canvas, transform: [1, 0, 0, 1, 0, 0], scale: k, rotation, original: { width: w, height: h } }
  } finally {
    bitmap.close()
  }
}

/**
 * The text a born-digital PDF page already carries, as lines in the same shape as OCR lines.
 * Returns null for a scan (one image covering the page) or a page with almost no text (upstream: 20 characters).
 */
export async function nativePageText(pdf: PDFDocumentProxy, number: number, rendered: Rendered): Promise<Omit<OcrPage, 'page' | 'rotation' | 'scale'> | null> {
  const page = await pdf.getPage(number)
  try {
    const content = await page.getTextContent({ includeMarkedContent: false } as Parameters<PDFPageProxy['getTextContent']>[0])
    type Item = { str: string; transform: number[]; width: number; height: number; dir: string }
    const items = (content.items as Item[]).filter((i) => typeof i.str === 'string' && i.str.trim())
    const chars = items.reduce((n, i) => n + i.str.trim().length, 0)
    if (chars <= 20 || (await isScan(page))) return null
    const t = rendered.transform as [number, number, number, number, number, number]
    const toPx = (x: number, y: number): [number, number] => [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]]
    const spans = items.map((i) => {
      const [a, b, c, d, e, f] = i.transform as [number, number, number, number, number, number]
      const h = Math.hypot(c, d) || i.height || 1, n = Math.hypot(a, b) || 1
      const ux = a / n, uy = b / n, vx = -uy, vy = ux // along the baseline, and up
      const at = (s: number, u: number) => toPx(e + ux * s + vx * u, f + uy * s + vy * u)
      const corners = [at(0, -0.2 * h), at(i.width, -0.2 * h), at(i.width, 0.8 * h), at(0, 0.8 * h)]
      const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1])
      return { text: i.str.normalize('NFKC'), rtl: i.dir === 'rtl' || /[֐-ࣿ]/.test(i.str), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as Box }
    })
    // group spans into lines by vertical overlap, then order spans right to left (RTL) or left to right
    spans.sort((p, q) => (p.box[1] + p.box[3]) / 2 - (q.box[1] + q.box[3]) / 2)
    const groups: (typeof spans)[] = []
    for (const s of spans) {
      const g = groups[groups.length - 1], cy = (s.box[1] + s.box[3]) / 2
      if (g && Math.abs(cy - (g[0]!.box[1] + g[0]!.box[3]) / 2) < 0.5 * Math.max(4, g[0]!.box[3] - g[0]!.box[1])) g.push(s)
      else groups.push([s])
    }
    const lines: OcrLine[] = groups.map((g) => {
      const rtl = g.filter((s) => s.rtl).length >= g.length / 2
      g.sort((p, q) => (rtl ? q.box[0] - p.box[0] : p.box[0] - q.box[0]))
      const text = g.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim()
      const box: Box = [Math.min(...g.map((s) => s.box[0])), Math.min(...g.map((s) => s.box[1])), Math.max(...g.map((s) => s.box[2])), Math.max(...g.map((s) => s.box[3]))]
      const line: OcrLine = { box: box.map(Math.round) as Box, text, visual: text, role: 'body', start: false, reader: 'pdf-text', confidence: null }
      return line
    }).filter((l) => l.text)
    return {
      width: rendered.canvas.width, height: rendered.canvas.height, lines, order: lines.map((_, i) => i), pairs: [], entries: [], assets: [],
      columns: 1, elapsed: 0, source: 'pdf-text',
    }
  } finally {
    page.cleanup()
  }
}

/** Upstream's scan test: an image covering at least 80% of the page. */
async function isScan(page: PDFPageProxy) {
  const pdfjs = await import('pdfjs-dist')
  const ops = await page.getOperatorList()
  const view = page.view, area = Math.abs((view[2]! - view[0]!) * (view[3]! - view[1]!))
  const stack: number[][] = []
  let m = [1, 0, 0, 1, 0, 0]
  const mul = (p: number[], q: number[]) => [p[0]! * q[0]! + p[1]! * q[2]!, p[0]! * q[1]! + p[1]! * q[3]!, p[2]! * q[0]! + p[3]! * q[2]!, p[2]! * q[1]! + p[3]! * q[3]!, p[4]! * q[0]! + p[5]! * q[2]! + q[4]!, p[4]! * q[1]! + p[5]! * q[3]! + q[5]!]
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], args = ops.argsArray[i] as unknown[]
    if (fn === pdfjs.OPS.save) stack.push(m)
    else if (fn === pdfjs.OPS.restore) m = stack.pop() ?? [1, 0, 0, 1, 0, 0]
    else if (fn === pdfjs.OPS.transform) m = mul(args as number[], m)
    else if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject || fn === pdfjs.OPS.paintImageXObjectRepeat) {
      if (Math.abs(m[0]! * m[3]! - m[1]! * m[2]!) >= 0.8 * area) return true
    }
  }
  return false
}

/** '1-5, 8' -> [1, 2, 3, 4, 5, 8] within 1..max; throws on a malformed range. */
export function parsePageRange(spec: string, max: number): number[] {
  const out = new Set<number>()
  for (const part of spec.split(',').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part)
    if (!m) throw new Error(`“${part}” is not a page or a range like 3-7.`)
    const a = Number(m[1]), b = Number(m[2] ?? m[1])
    if (a < 1 || b < a || b > max) throw new Error(`Pages must be between 1 and ${max}.`)
    for (let k = a; k <= b; k++) out.add(k)
  }
  return [...out].sort((x, y) => x - y)
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function formatBytes(n: number) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} MB` : `${Math.round(n / 1e3)} kB`
}
