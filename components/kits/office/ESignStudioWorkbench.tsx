/* eslint-disable @next/next/no-img-element -- Signatures and stamps are local data URLs. */
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import { openRenderedPDF } from '@/lib/kits/engines/pdf'
import styles from './office.module.css'

type VaultAsset = {
  id: string
  kind: 'signature' | 'stamp' | 'field'
  label: string
  dataUrl: string
  aspect: number
}

type PlacedOverlay = {
  id: string
  page: number // 1-based
  label: string
  dataUrl: string
  x: number // fraction 0..1 of page width
  y: number // fraction 0..1 of page height (top-down)
  w: number // fraction 0..1 of page width
  h: number // fraction 0..1 of page height
}

const VAULT_KEY = 'aihub-esign-vault-v1'

function renderTypedSignatureDataUrl(text: string, fontCss: string, color: string): { dataUrl: string; aspect: number } {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 180
  const g = c.getContext('2d')!
  g.clearRect(0, 0, c.width, c.height)
  g.fillStyle = color
  g.font = `italic 64px ${fontCss}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text.trim() || 'Signature', c.width / 2, c.height / 2 + 6)
  return { dataUrl: c.toDataURL('image/png'), aspect: c.width / c.height }
}

function renderStampDataUrl(opts: {
  org: string
  sub: string
  date: string
  shape: 'circle' | 'rect'
  color: string
}): { dataUrl: string; aspect: number } {
  const c = document.createElement('canvas')
  if (opts.shape === 'circle') {
    c.width = 360
    c.height = 360
    const g = c.getContext('2d')!
    const cx = 180, cy = 180
    g.strokeStyle = opts.color
    g.fillStyle = opts.color
    g.lineWidth = 8
    g.beginPath(); g.arc(cx, cy, 162, 0, Math.PI * 2); g.stroke()
    g.lineWidth = 2.5
    g.beginPath(); g.arc(cx, cy, 148, 0, Math.PI * 2); g.stroke()
    g.beginPath(); g.arc(cx, cy, 102, 0, Math.PI * 2); g.stroke()

    // Upper & lower curved/centered text
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '800 22px system-ui, sans-serif'
    g.fillText((opts.org || 'OFFICIAL STAMP').toUpperCase().slice(0, 22), cx, cy - 122, 230)
    g.font = '700 18px system-ui, sans-serif'
    g.fillText((opts.sub || 'APPROVED').toUpperCase().slice(0, 20), cx, cy - 12, 185)
    g.font = '700 16px ui-monospace, monospace'
    g.fillText(opts.date || new Date().toISOString().slice(0, 10), cx, cy + 22, 185)
    g.font = '700 16px system-ui, sans-serif'
    g.fillText('★  VERIFIED  ★', cx, cy + 124, 210)
    return { dataUrl: c.toDataURL('image/png'), aspect: 1 }
  }
  c.width = 480
  c.height = 190
  const g = c.getContext('2d')!
  g.strokeStyle = opts.color
  g.fillStyle = opts.color
  g.lineWidth = 7
  g.strokeRect(10, 10, 460, 170)
  g.lineWidth = 2
  g.strokeRect(20, 20, 440, 150)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '800 30px system-ui, sans-serif'
  g.fillText((opts.org || 'APPROVED').toUpperCase().slice(0, 24), 240, 68, 410)
  g.font = '700 20px system-ui, sans-serif'
  g.fillText((opts.sub || 'OFFICIAL DOCUMENT').slice(0, 32), 240, 108, 410)
  g.font = '600 17px ui-monospace, monospace'
  g.fillText(opts.date || new Date().toISOString().slice(0, 10), 240, 144, 410)
  return { dataUrl: c.toDataURL('image/png'), aspect: c.width / c.height }
}

function renderFieldBadgeDataUrl(text: string, color = '#111827'): { dataUrl: string; aspect: number } {
  const c = document.createElement('canvas')
  c.width = 420
  c.height = 96
  const g = c.getContext('2d')!
  g.clearRect(0, 0, c.width, c.height)
  g.fillStyle = color
  g.font = '600 36px system-ui, sans-serif'
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillText(text, 12, 48)
  return { dataUrl: c.toDataURL('image/png'), aspect: c.width / c.height }
}

async function createSampleContractPdf(): Promise<File> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const p1 = doc.addPage([595.28, 841.89])
  p1.drawText('SERVICE AGREEMENT (SAMPLE)', { x: 56, y: 760, size: 20, font: bold, color: rgb(0.1, 0.1, 0.12) })
  p1.drawText('Date: ' + new Date().toISOString().slice(0, 10), { x: 56, y: 730, size: 11, font, color: rgb(0.35, 0.35, 0.4) })
  const body = [
    '1. Scope of Work',
    'This sample contract lets you test drawing signatures, adding company stamps,',
    'inserting dates/initials, and downloading a signed PDF completely offline.',
    '',
    '2. Privacy Guarantee',
    'Your PDF and signatures never leave your device. All rendering and PDF',
    'embedding run 100% locally inside your web browser.',
    '',
    '3. Authorization & Signature',
    'By signing below, both parties confirm the terms of this agreement.',
  ]
  body.forEach((line, i) => {
    const isHead = /^\d\./.test(line)
    p1.drawText(line, { x: 56, y: 675 - i * 24, size: isHead ? 13 : 11, font: isHead ? bold : font, color: rgb(0.15, 0.15, 0.18) })
  })
  p1.drawLine({ start: { x: 56, y: 210 }, end: { x: 256, y: 210 }, thickness: 1, color: rgb(0.5, 0.5, 0.55) })
  p1.drawText('Authorized Signature', { x: 56, y: 192, size: 10, font, color: rgb(0.4, 0.4, 0.45) })
  p1.drawLine({ start: { x: 330, y: 210 }, end: { x: 530, y: 210 }, thickness: 1, color: rgb(0.5, 0.5, 0.55) })
  p1.drawText('Official Stamp & Date', { x: 330, y: 192, size: 10, font, color: rgb(0.4, 0.4, 0.45) })

  const p2 = doc.addPage([595.28, 841.89])
  p2.drawText('PAGE 2 — SCHEDULE & INITIALS', { x: 56, y: 760, size: 16, font: bold, color: rgb(0.1, 0.1, 0.12) })
  p2.drawText('Try "Apply to all pages" to stamp or initial every page in one click.', { x: 56, y: 720, size: 11, font, color: rgb(0.25, 0.25, 0.3) })

  const bytes = await doc.save()
  return new File([bytes.slice().buffer], 'sample-agreement.pdf', { type: 'application/pdf' })
}

export function ESignStudioWorkbench({
  toolbarTarget,
  onStatusChange,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 595, h: 842 })
  const [tab, setTab] = useState<'draw' | 'type' | 'stamp' | 'fields'>('draw')
  const [vault, setVault] = useState<VaultAsset[]>([])
  const [overlays, setOverlays] = useState<PlacedOverlay[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inkColor, setInkColor] = useState('#0f172a')
  const [typedText, setTypedText] = useState('Your Name')
  const [typedFont, setTypedFont] = useState("'Brush Script MT', 'Segoe Script', cursive")
  const [stampOrg, setStampOrg] = useState('AIHUBTOOLS STUDIO')
  const [stampSub, setStampSub] = useState('APPROVED')
  const [stampDate, setStampDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [stampShape, setStampShape] = useState<'circle' | 'rect'>('circle')
  const [stampColor, setStampColor] = useState('#1d4ed8')
  const [customField, setCustomField] = useState('')
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  const pdfInput = useRef<HTMLInputElement>(null)
  const sigImgInput = useRef<HTMLInputElement>(null)
  const pdfCanvas = useRef<HTMLCanvasElement>(null)
  const padCanvas = useRef<HTMLCanvasElement>(null)
  const stageBox = useRef<HTMLDivElement>(null)
  const drawing = useRef(false)
  const lastPad = useRef<{ x: number; y: number } | null>(null)
  const dragState = useRef<{
    id: string
    mode: 'move' | 'resize'
    startX: number
    startY: number
    orig: PlacedOverlay
  } | null>(null)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VAULT_KEY)
      if (saved) setVault(JSON.parse(saved) as VaultAsset[])
    } catch {
      // Ignore invalid localStorage
    }
  }, [])

  const saveVault = useCallback((next: VaultAsset[]) => {
    setVault(next)
    try {
      localStorage.setItem(VAULT_KEY, JSON.stringify(next.slice(0, 12)))
    } catch {
      // Ignore quota errors
    }
  }, [])

  const openPdf = useCallback(async (file: File) => {
    setError('')
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const pdf = await openRenderedPDF(file)
      setPdfFile(file)
      setPdfBytes(bytes)
      setNumPages(pdf.numPages)
      setPage(1)
      setOverlays([])
      setSelectedId(null)
      await pdf.destroy()
      onStatusChange?.(`Opened ${file.name} (${pdf.numPages} page${pdf.numPages > 1 ? 's' : ''})`)
    } catch (err) {
      setError((err as Error).message || 'Could not open PDF file.')
    }
  }, [onStatusChange])

  useEffect(() => {
    const incoming = takeKitFiles('esign-studio')
    if (incoming.length) void openPdf(incoming[0]!)
  }, [openPdf])

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!pdfFile) return
    let cancelled = false
    void (async () => {
      try {
        const pdf = await openRenderedPDF(pdfFile)
        if (cancelled) { await pdf.destroy(); return }
        const p = await pdf.getPage(page)
        const vp = p.getViewport({ scale: 1.45 })
        const c = pdfCanvas.current
        if (c && !cancelled) {
          c.width = vp.width
          c.height = vp.height
          setPageSize({ w: vp.width, h: vp.height })
          const g = c.getContext('2d')!
          await p.render({ canvasContext: g, viewport: vp }).promise
        }
        await pdf.destroy()
      } catch (err) {
        if (!cancelled) setError((err as Error).message)
      }
    })()
    return () => { cancelled = true }
  }, [pdfFile, page])

  function placeAsset(asset: { label: string; dataUrl: string; aspect: number }, widthFraction = 0.24) {
    const w = widthFraction
    const h = (w * pageSize.w) / Math.max(0.4, asset.aspect) / Math.max(1, pageSize.h)
    const id = `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const item: PlacedOverlay = {
      id,
      page,
      label: asset.label,
      dataUrl: asset.dataUrl,
      x: 0.12,
      y: 0.68,
      w,
      h: Math.min(0.45, Math.max(0.03, h)),
    }
    setOverlays((prev) => [...prev, item])
    setSelectedId(id)
    onStatusChange?.(`Placed ${asset.label} on page ${page} · Drag to move or resize`)
  }

  function clearDrawPad() {
    const c = padCanvas.current
    if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
  }

  function saveDrawnSignature() {
    const c = padCanvas.current
    if (!c) return
    const g = c.getContext('2d', { willReadFrequently: true })!
    const img = g.getImageData(0, 0, c.width, c.height)
    let minX = c.width, minY = c.height, maxX = -1, maxY = -1
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (img.data[(y * c.width + x) * 4 + 3]! > 10) {
          if (x < minX) minX = x
          if (y < minY) minY = y
          if (x > maxX) maxX = x
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < minX) {
      setError('Draw your signature in the pad first.')
      return
    }
    setError('')
    const pad = 12
    const sx = Math.max(0, minX - pad), sy = Math.max(0, minY - pad)
    const sw = Math.min(c.width - sx, maxX - minX + pad * 2)
    const sh = Math.min(c.height - sy, maxY - minY + pad * 2)
    const trim = document.createElement('canvas')
    trim.width = Math.max(1, sw)
    trim.height = Math.max(1, sh)
    trim.getContext('2d')!.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh)
    const asset: VaultAsset = {
      id: `sig-${Date.now()}`,
      kind: 'signature',
      label: 'Drawn Signature',
      dataUrl: trim.toDataURL('image/png'),
      aspect: sw / Math.max(1, sh),
    }
    saveVault([asset, ...vault])
    if (pdfFile) placeAsset(asset, 0.25)
    clearDrawPad()
  }

  async function uploadSignaturePhoto(file: File) {
    setError('')
    const url = URL.createObjectURL(file)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => { URL.revokeObjectURL(url); resolve(el) }
        el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open signature image.')) }
        el.src = url
      })
      const c = document.createElement('canvas')
      const s = Math.min(1, 640 / Math.max(img.width, img.height))
      c.width = Math.max(1, Math.round(img.width * s))
      c.height = Math.max(1, Math.round(img.height * s))
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0, c.width, c.height)
      // Automatically remove light/white paper background
      const d = g.getImageData(0, 0, c.width, c.height)
      for (let i = 0; i < d.data.length; i += 4) {
        const lum = 0.299 * d.data[i]! + 0.587 * d.data[i + 1]! + 0.114 * d.data[i + 2]!
        if (lum > 205) d.data[i + 3] = 0
      }
      g.putImageData(d, 0, 0)
      const asset: VaultAsset = {
        id: `imgsig-${Date.now()}`,
        kind: 'signature',
        label: 'Uploaded Signature',
        dataUrl: c.toDataURL('image/png'),
        aspect: c.width / Math.max(1, c.height),
      }
      saveVault([asset, ...vault])
      if (pdfFile) placeAsset(asset, 0.25)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  function applySelectedToAllPages() {
    const sel = overlays.find((o) => o.id === selectedId)
    if (!sel || numPages <= 1) return
    const additions: PlacedOverlay[] = []
    for (let p = 1; p <= numPages; p++) {
      if (p === sel.page) continue
      additions.push({ ...sel, id: `ov-${Date.now()}-${p}`, page: p })
    }
    setOverlays((prev) => [...prev, ...additions])
    onStatusChange?.(`Applied "${sel.label}" across all ${numPages} pages`)
  }

  async function exportSignedPdf() {
    if (!pdfBytes || !pdfFile) return
    setExporting(true)
    setError('')
    try {
      const doc = await PDFDocument.load(pdfBytes)
      const pngCache = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>()
      for (const item of overlays) {
        const targetPage = doc.getPage(item.page - 1)
        if (!targetPage) continue
        let embedded = pngCache.get(item.dataUrl)
        if (!embedded) {
          const res = await fetch(item.dataUrl)
          embedded = await doc.embedPng(new Uint8Array(await res.arrayBuffer()))
          pngCache.set(item.dataUrl, embedded)
        }
        const { width, height } = targetPage.getSize()
        const drawW = item.w * width
        const drawH = item.h * height
        const drawX = item.x * width
        const drawY = height - (item.y + item.h) * height
        targetPage.drawImage(embedded, { x: drawX, y: drawY, width: drawW, height: drawH })
      }
      const saved = await doc.save()
      const blob = new Blob([saved.slice().buffer], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${pdfFile.name.replace(/\.pdf$/i, '')}-signed.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      onStatusChange?.(`Signed PDF downloaded (${overlays.length} signature/stamp item${overlays.length === 1 ? '' : 's'})`)
    } catch (err) {
      setError((err as Error).message || 'Could not export signed PDF.')
    } finally {
      setExporting(false)
    }
  }

  const pageOverlays = overlays.filter((o) => o.page === page)

  const headerBar = (
    <div className={styles.headerActions}>
      <button type="button" className={styles.btn} onClick={() => pdfInput.current?.click()}>
        <FacetedGlyph kind="upload" size={13} />
        Open PDF
      </button>
      {pdfFile && (
        <button type="button" className={styles.btnAccent} disabled={exporting || !overlays.length} onClick={() => void exportSignedPdf()}>
          <FacetedGlyph kind="download" size={13} onAccent />
          {exporting ? 'Saving…' : 'Download Signed PDF'}
        </button>
      )}
    </div>
  )

  return (
    <div className={styles.root}>
      {toolbarTarget ? createPortal(headerBar, toolbarTarget) : null}
      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void openPdf(f)
          e.target.value = ''
        }}
      />
      <input
        ref={sigImgInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void uploadSignaturePhoto(f)
          e.target.value = ''
        }}
      />

      {error && <p role="alert" className={styles.error}>{error}</p>}

      {!pdfFile ? (
        <div className={styles.dropWrap}>
          <div
            className={styles.dropZone}
            role="button"
            tabIndex={0}
            onClick={() => pdfInput.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') pdfInput.current?.click() }}
          >
            <span className={styles.orb}>
              <FacetedGlyph kind="edit" size={24} onAccent />
            </span>
            <strong className="text-lg font-bold">Drop a PDF to sign &amp; stamp locally</strong>
            <p className="max-w-md text-xs text-muted-foreground">
              Draw or type your electronic signature, design an official company stamp, add dates or initials, and sign multiple pages in seconds — zero uploads, no account.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <span className={styles.btnAccent}>Choose a PDF</span>
              <button
                type="button"
                className={styles.btn}
                onClick={(e) => {
                  e.stopPropagation()
                  void createSampleContractPdf().then(openPdf)
                }}
              >
                Try sample contract
              </button>
            </div>
          </div>

          <div className={`${styles.surface} ${styles.sideCard}`}>
            <strong className="text-sm font-bold">What you can do here</strong>
            <div className={styles.stepList}>
              {[
                ['1', 'Draw, type, or upload signature', 'Upload a photo on paper and we auto-remove the white background.'],
                ['2', 'Create official company stamps', 'Design round or rectangular stamps with your name, role, and date.'],
                ['3', 'Drag, resize & sign all pages', 'Place signatures visually and download a clean signed PDF locally.'],
              ].map(([n, t, d]) => (
                <div key={n} className={styles.stepItem}>
                  <span className={styles.stepBadge}>{n}</span>
                  <div>
                    <div className="text-xs font-bold">{t}</div>
                    <div className="text-[11px] text-muted-foreground">{d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.splitStudio}>
          {/* Left Signature & Stamp Creator Sidebar */}
          <aside className={`${styles.surface} ${styles.sidebarPane}`}>
            <div className={styles.tabStrip}>
              {([['draw', 'Draw'], ['type', 'Type'], ['stamp', 'Stamp'], ['fields', 'Fields']] as const).map(([id, label]) => (
                <button key={id} type="button" className={styles.btn} data-active={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>

            {tab === 'draw' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Draw your signature</span>
                  <div className="flex gap-1.5">
                    {['#0f172a', '#1d4ed8', '#b91c1c'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Ink ${c}`}
                        onClick={() => setInkColor(c)}
                        style={{
                          width: '1.25rem',
                          height: '1.25rem',
                          borderRadius: '999px',
                          background: c,
                          border: inkColor === c ? '2px solid #ff6b00' : '1px solid #cbd5e1',
                        }}
                      />
                    ))}
                  </div>
                </div>
                <canvas
                  ref={padCanvas}
                  width={320}
                  height={130}
                  className="w-full cursor-crosshair rounded-xl border border-dashed border-border bg-white touch-none"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    drawing.current = true
                    const rect = e.currentTarget.getBoundingClientRect()
                    lastPad.current = {
                      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
                      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!drawing.current || !lastPad.current) return
                    const c = padCanvas.current!
                    const rect = c.getBoundingClientRect()
                    const next = {
                      x: ((e.clientX - rect.left) / rect.width) * c.width,
                      y: ((e.clientY - rect.top) / rect.height) * c.height,
                    }
                    const g = c.getContext('2d')!
                    g.strokeStyle = inkColor
                    g.lineWidth = 3.2
                    g.lineCap = 'round'
                    g.lineJoin = 'round'
                    g.beginPath()
                    g.moveTo(lastPad.current.x, lastPad.current.y)
                    g.lineTo(next.x, next.y)
                    g.stroke()
                    lastPad.current = next
                  }}
                  onPointerUp={() => { drawing.current = false; lastPad.current = null }}
                />
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={styles.btnAccent} onClick={saveDrawnSignature}>Add to PDF</button>
                  <button type="button" className={styles.btn} onClick={clearDrawPad}>Clear</button>
                  <button type="button" className={styles.btn} onClick={() => sigImgInput.current?.click()}>Upload photo</button>
                </div>
              </div>
            )}

            {tab === 'type' && (
              <div className="flex flex-col gap-2">
                <input
                  className={styles.input}
                  value={typedText}
                  placeholder="Type your full name"
                  onChange={(e) => setTypedText(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    ["'Brush Script MT', 'Segoe Script', cursive", 'Classic Script'],
                    ["'Snell Roundhand', 'Apple Chancery', cursive", 'Formal'],
                    ["Georgia, 'Times New Roman', serif", 'Executive'],
                    ["'Marker Felt', 'Comic Sans MS', cursive", 'Casual'],
                  ] as const).map(([font, name]) => (
                    <button
                      key={name}
                      type="button"
                      className="rounded-lg border border-border bg-white px-2 py-2 text-center text-base text-slate-900"
                      style={{
                        fontFamily: font,
                        fontStyle: 'italic',
                        borderColor: typedFont === font ? '#ff6b00' : undefined,
                      }}
                      onClick={() => setTypedFont(font)}
                    >
                      {typedText || name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.btnAccent}
                  onClick={() => {
                    const out = renderTypedSignatureDataUrl(typedText, typedFont, inkColor)
                    const asset: VaultAsset = {
                      id: `type-${Date.now()}`,
                      kind: 'signature',
                      label: typedText || 'Typed Signature',
                      ...out,
                    }
                    saveVault([asset, ...vault])
                    placeAsset(asset, 0.28)
                  }}
                >
                  Place Typed Signature
                </button>
              </div>
            )}

            {tab === 'stamp' && (
              <div className="flex flex-col gap-2">
                <input className={styles.input} value={stampOrg} placeholder="Company / Organization" onChange={(e) => setStampOrg(e.target.value)} />
                <input className={styles.input} value={stampSub} placeholder="Status (e.g. APPROVED, PAID)" onChange={(e) => setStampSub(e.target.value)} />
                <div className="grid grid-cols-2 gap-1.5">
                  <input className={styles.input} type="date" value={stampDate} onChange={(e) => setStampDate(e.target.value)} />
                  <select className={styles.select} value={stampShape} onChange={(e) => setStampShape(e.target.value as 'circle' | 'rect')}>
                    <option value="circle">Round Stamp</option>
                    <option value="rect">Box Stamp</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Color:</span>
                  {['#1d4ed8', '#b91c1c', '#047857', '#0f172a'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setStampColor(c)}
                      style={{
                        width: '1.25rem',
                        height: '1.25rem',
                        borderRadius: '999px',
                        background: c,
                        border: stampColor === c ? '2px solid #ff6b00' : '1px solid #cbd5e1',
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.btnAccent}
                  onClick={() => {
                    const out = renderStampDataUrl({
                      org: stampOrg,
                      sub: stampSub,
                      date: stampDate,
                      shape: stampShape,
                      color: stampColor,
                    })
                    const asset: VaultAsset = {
                      id: `stamp-${Date.now()}`,
                      kind: 'stamp',
                      label: `${stampOrg} Stamp`,
                      ...out,
                    }
                    saveVault([asset, ...vault])
                    placeAsset(asset, stampShape === 'circle' ? 0.22 : 0.28)
                  }}
                >
                  Place Official Stamp
                </button>
              </div>
            )}

            {tab === 'fields' && (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => placeAsset({ label: 'Date', ...renderFieldBadgeDataUrl(new Date().toISOString().slice(0, 10)) }, 0.2)}
                  >
                    + Today&apos;s Date
                  </button>
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => placeAsset({ label: 'Checkmark', ...renderFieldBadgeDataUrl('✓', '#047857') }, 0.08)}
                  >
                    + Checkmark ✓
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    className={styles.input}
                    style={{ flex: 1 }}
                    value={customField}
                    placeholder="Initials, Name, or Title…"
                    onChange={(e) => setCustomField(e.target.value)}
                  />
                  <button
                    type="button"
                    className={styles.btnAccent}
                    disabled={!customField.trim()}
                    onClick={() => {
                      placeAsset({ label: customField.trim(), ...renderFieldBadgeDataUrl(customField.trim(), inkColor) }, 0.22)
                      setCustomField('')
                    }}
                  >
                    Add
                  </button>
                </div>
              </div>
            )}

            {/* Saved Signature Vault */}
            <div className="mt-1 border-t border-border/60 pt-2">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">Saved on this device ({vault.length})</span>
                {vault.length > 0 && (
                  <button type="button" className="text-[11px] text-muted-foreground hover:text-brand-orange" onClick={() => saveVault([])}>
                    Clear vault
                  </button>
                )}
              </div>
              {vault.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Your created signatures &amp; stamps appear here for 1-click reuse.</p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {vault.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="flex flex-col items-center justify-center rounded-lg border border-border bg-white p-1.5 hover:border-brand-orange"
                      onClick={() => placeAsset(asset, asset.kind === 'stamp' ? 0.22 : 0.25)}
                    >
                      <img src={asset.dataUrl} alt={asset.label} className="max-h-11 max-w-full object-contain" />
                      <span className="mt-1 max-w-full truncate text-[10px] font-medium text-slate-600">{asset.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>

          {/* Right Live PDF Signing Canvas */}
          <div className={`${styles.surface} ${styles.canvasPane}`}>
            <div className={styles.toolbar} style={{ borderBottom: '1px solid hsl(var(--border) / 0.6)' }}>
              <div className={styles.toolbarGroup}>
                <button type="button" className={styles.btn} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹ Prev</button>
                <span className="text-xs font-semibold tabular-nums">Page {page} / {numPages}</span>
                <button type="button" className={styles.btn} disabled={page >= numPages} onClick={() => setPage((p) => p + 1)}>Next ›</button>
              </div>
              {selectedId && numPages > 1 && (
                <button type="button" className={styles.btn} onClick={applySelectedToAllPages}>
                  Apply selected to all {numPages} pages
                </button>
              )}
              <span className={styles.spacer} />
              <span className="text-xs font-semibold text-muted-foreground">{overlays.length} placed</span>
            </div>

            <div className={styles.canvasStage}>
              <div
                ref={stageBox}
                className="relative inline-block shadow-2xl"
                style={{ lineHeight: 0 }}
                onPointerMove={(e) => {
                  const st = dragState.current
                  const box = stageBox.current
                  if (!st || !box) return
                  const rect = box.getBoundingClientRect()
                  const dx = (e.clientX - st.startX) / rect.width
                  const dy = (e.clientY - st.startY) / rect.height
                  setOverlays((prev) =>
                    prev.map((item) => {
                      if (item.id !== st.id) return item
                      if (st.mode === 'move') {
                        return {
                          ...item,
                          x: Math.max(0, Math.min(1 - item.w, st.orig.x + dx)),
                          y: Math.max(0, Math.min(1 - item.h, st.orig.y + dy)),
                        }
                      }
                      const nextW = Math.max(0.05, Math.min(0.85, st.orig.w + dx))
                      const ratio = st.orig.h / Math.max(0.01, st.orig.w)
                      return { ...item, w: nextW, h: Math.max(0.025, Math.min(0.6, nextW * ratio)) }
                    }),
                  )
                }}
                onPointerUp={() => { dragState.current = null }}
              >
                <canvas ref={pdfCanvas} className="block max-h-[68vh] max-w-full rounded bg-white" />
                {pageOverlays.map((item) => (
                  <div
                    key={item.id}
                    className={styles.overlayItem}
                    data-selected={selectedId === item.id}
                    style={{
                      left: `${item.x * 100}%`,
                      top: `${item.y * 100}%`,
                      width: `${item.w * 100}%`,
                      height: `${item.h * 100}%`,
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedId(item.id)
                      dragState.current = { id: item.id, mode: 'move', startX: e.clientX, startY: e.clientY, orig: item }
                      stageBox.current?.setPointerCapture(e.pointerId)
                    }}
                  >
                    <img src={item.dataUrl} alt={item.label} className="h-full w-full object-contain pointer-events-none" />
                    <button
                      type="button"
                      className={styles.overlayDelete}
                      aria-label={`Remove ${item.label}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        setOverlays((prev) => prev.filter((o) => o.id !== item.id))
                        if (selectedId === item.id) setSelectedId(null)
                      }}
                    >
                      ×
                    </button>
                    <span
                      className={styles.overlayResize}
                      aria-label="Resize"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        setSelectedId(item.id)
                        dragState.current = { id: item.id, mode: 'resize', startX: e.clientX, startY: e.clientY, orig: item }
                        stageBox.current?.setPointerCapture(e.pointerId)
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
