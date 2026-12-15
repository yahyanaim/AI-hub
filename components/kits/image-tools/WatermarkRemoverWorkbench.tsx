'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import styles from '../office/office.module.css'

/**
 * Multi-pass directional boundary diffusion + patch fill inpainting.
 * Runs 100% locally on HTML5 Canvas ImageData with zero external uploads.
 */
function inpaintMaskedRegion(imageData: ImageData, mask: Uint8Array, passes = 42): ImageData {
  const { width, height, data } = imageData
  const out = new Uint8ClampedArray(data)
  const known = new Uint8Array(width * height)
  let minX = width, minY = height, maxX = -1, maxY = -1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x
      if (mask[idx]) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      } else {
        known[idx] = 1
      }
    }
  }
  if (maxX < minX) return new ImageData(out, width, height)

  const pad = 2
  const x0 = Math.max(1, minX - pad)
  const y0 = Math.max(1, minY - pad)
  const x1 = Math.min(width - 2, maxX + pad)
  const y1 = Math.min(height - 2, maxY + pad)

  // Step 1: Inward onion-peel fill from boundary pixels so center never starts black/watermark-colored
  const workingKnown = known.slice()
  const dirs = [
    [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1],
    [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7],
  ] as const
  for (let iter = 0; iter < 160; iter++) {
    const newlyFilled: number[] = []
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * width + x
        if (workingKnown[idx]) continue
        let r = 0, g = 0, b = 0, a = 0, wSum = 0
        for (const [dx, dy, w] of dirs) {
          const ni = (y + dy) * width + (x + dx)
          if (workingKnown[ni]) {
            const p = ni * 4
            r += out[p]! * w
            g += out[p + 1]! * w
            b += out[p + 2]! * w
            a += out[p + 3]! * w
            wSum += w
          }
        }
        if (wSum > 0) {
          const p = idx * 4
          out[p] = Math.round(r / wSum)
          out[p + 1] = Math.round(g / wSum)
          out[p + 2] = Math.round(b / wSum)
          out[p + 3] = Math.round(a / wSum)
          newlyFilled.push(idx)
        }
      }
    }
    if (!newlyFilled.length) break
    for (const idx of newlyFilled) workingKnown[idx] = 1
  }

  // Step 2: Harmonic smoothing passes inside the masked region for seamless gradient transitions
  const temp = new Uint8ClampedArray(out)
  for (let pass = 0; pass < passes; pass++) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * width + x
        if (!mask[idx]) continue
        const p = idx * 4
        const n1 = (idx - 1) * 4
        const n2 = (idx + 1) * 4
        const n3 = (idx - width) * 4
        const n4 = (idx + width) * 4
        temp[p] = (out[n1]! + out[n2]! + out[n3]! + out[n4]!) >> 2
        temp[p + 1] = (out[n1 + 1]! + out[n2 + 1]! + out[n3 + 1]! + out[n4 + 1]!) >> 2
        temp[p + 2] = (out[n1 + 2]! + out[n2 + 2]! + out[n3 + 2]! + out[n4 + 2]!) >> 2
        temp[p + 3] = (out[n1 + 3]! + out[n2 + 3]! + out[n3 + 3]! + out[n4 + 3]!) >> 2
      }
    }
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * width + x
        if (!mask[idx]) continue
        const p = idx * 4
        out[p] = temp[p]!
        out[p + 1] = temp[p + 1]!
        out[p + 2] = temp[p + 2]!
        out[p + 3] = temp[p + 3]!
      }
    }
  }

  return new ImageData(out, width, height)
}

export function WatermarkRemoverWorkbench({
  toolbarTarget,
  onStatusChange,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const [imageName, setImageName] = useState('')
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null)
  const [brushSize, setBrushSize] = useState(26)
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png')
  const [showOriginal, setShowOriginal] = useState(false)
  const [hasMask, setHasMask] = useState(false)
  const [historyLen, setHistoryLen] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const fileInput = useRef<HTMLInputElement>(null)
  const displayCanvas = useRef<HTMLCanvasElement>(null)
  const maskCanvas = useRef<HTMLCanvasElement>(null)
  const originalData = useRef<ImageData | null>(null)
  const currentData = useRef<ImageData | null>(null)
  const history = useRef<ImageData[]>([])
  const painting = useRef(false)
  const lastPt = useRef<{ x: number; y: number } | null>(null)

  const redraw = useCallback((showOrig = showOriginal) => {
    const c = displayCanvas.current
    const data = showOrig ? originalData.current : currentData.current
    if (!c || !data) return
    const g = c.getContext('2d')
    if (g) g.putImageData(data, 0, 0)
  }, [showOriginal])

  useEffect(() => {
    redraw(showOriginal)
  }, [showOriginal, redraw])

  const loadImageFile = useCallback(async (file: File) => {
    setError('')
    try {
      const url = URL.createObjectURL(file)
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => { URL.revokeObjectURL(url); resolve(el) }
        el.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open image. Try PNG, JPG, or WebP.')) }
        el.src = url
      })
      // Cap working canvas at 2400px longest side for responsive real-time brush inpainting
      const scale = Math.min(1, 2400 / Math.max(img.width, img.height))
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      setDims({ width: w, height: h })
      setImageName(file.name.replace(/\.[^.]+$/, '') || 'cleaned-image')
      setShowOriginal(false)
      setHasMask(false)
      requestAnimationFrame(() => {
        const c = displayCanvas.current
        const mc = maskCanvas.current
        if (!c || !mc) return
        c.width = w
        c.height = h
        mc.width = w
        mc.height = h
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0, w, h)
        const snap = g.getImageData(0, 0, w, h)
        originalData.current = new ImageData(new Uint8ClampedArray(snap.data), w, h)
        currentData.current = new ImageData(new Uint8ClampedArray(snap.data), w, h)
        history.current = []
        setHistoryLen(0)
        mc.getContext('2d')?.clearRect(0, 0, w, h)
        onStatusChange?.(`Loaded ${w}×${h} · Paint over any watermark, then click Remove`)
      })
    } catch (err) {
      setError((err as Error).message)
    }
  }, [onStatusChange])

  useEffect(() => {
    const incoming = takeKitFiles('image-watermark-remover')
    if (incoming.length) void loadImageFile(incoming[0]!)
  }, [loadImageFile])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith('image/'))
      if (f) {
        e.preventDefault()
        void loadImageFile(f)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loadImageFile])

  function loadSamplePhoto() {
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 600
    const g = c.getContext('2d')!
    const grad = g.createLinearGradient(0, 0, 960, 600)
    grad.addColorStop(0, '#0ea5e9')
    grad.addColorStop(0.55, '#38bdf8')
    grad.addColorStop(1, '#fde68a')
    g.fillStyle = grad
    g.fillRect(0, 0, 960, 600)
    // Soft sun & mountain silhouettes
    g.fillStyle = '#fef3c7'
    g.beginPath(); g.arc(730, 150, 58, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#1e3a5f'
    g.beginPath(); g.moveTo(0, 600); g.lineTo(260, 310); g.lineTo(520, 600); g.closePath(); g.fill()
    g.fillStyle = '#0f2942'
    g.beginPath(); g.moveTo(320, 600); g.lineTo(640, 270); g.lineTo(960, 600); g.closePath(); g.fill()
    // Simulated watermark & date stamp to remove
    g.save()
    g.fillStyle = 'rgba(255,255,255,0.68)'
    g.font = '700 44px system-ui, sans-serif'
    g.translate(480, 240)
    g.rotate(-0.18)
    g.textAlign = 'center'
    g.fillText('SAMPLE WATERMARK', 0, 0)
    g.restore()
    g.fillStyle = 'rgba(255,255,255,0.85)'
    g.font = '600 22px ui-monospace, monospace'
    g.fillText('2026-12-15', 790, 560)
    c.toBlob((blob) => {
      if (blob) void loadImageFile(new File([blob], 'sample-watermarked.png', { type: 'image/png' }))
    }, 'image/png')
  }

  function canvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const mc = maskCanvas.current!
    const rect = mc.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * mc.width,
      y: ((e.clientY - rect.top) / rect.height) * mc.height,
    }
  }

  function paintStroke(from: { x: number; y: number }, to: { x: number; y: number }) {
    const mc = maskCanvas.current
    if (!mc) return
    const g = mc.getContext('2d')!
    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = 'rgba(255, 107, 0, 0.55)'
    g.lineWidth = brushSize
    g.beginPath()
    g.moveTo(from.x, from.y)
    g.lineTo(to.x, to.y)
    g.stroke()
    g.restore()
    setHasMask(true)
  }

  function clearMask() {
    const mc = maskCanvas.current
    if (!mc) return
    mc.getContext('2d')?.clearRect(0, 0, mc.width, mc.height)
    setHasMask(false)
  }

  function applyRemoval() {
    const mc = maskCanvas.current
    const cur = currentData.current
    if (!mc || !cur) return
    setBusy(true)
    onStatusChange?.('Removing watermark locally…')
    setTimeout(() => {
      try {
        const mCtx = mc.getContext('2d', { willReadFrequently: true })!
        const mPixels = mCtx.getImageData(0, 0, mc.width, mc.height).data
        const mask = new Uint8Array(mc.width * mc.height)
        let count = 0
        for (let i = 0; i < mask.length; i++) {
          if (mPixels[i * 4 + 3]! > 20) {
            mask[i] = 1
            count++
          }
        }
        if (count === 0) {
          setBusy(false)
          return
        }
        history.current.push(new ImageData(new Uint8ClampedArray(cur.data), cur.width, cur.height))
        if (history.current.length > 20) history.current.shift()
        setHistoryLen(history.current.length)

        const next = inpaintMaskedRegion(cur, mask, 48)
        currentData.current = next
        setShowOriginal(false)
        redraw(false)
        clearMask()
        onStatusChange?.('Watermark removed · Paint again to refine or download')
      } finally {
        setBusy(false)
      }
    }, 16)
  }

  function undo() {
    const prev = history.current.pop()
    if (!prev) return
    currentData.current = prev
    setHistoryLen(history.current.length)
    setShowOriginal(false)
    redraw(false)
    onStatusChange?.('Undid last removal')
  }

  function resetAll() {
    if (!originalData.current) return
    currentData.current = new ImageData(
      new Uint8ClampedArray(originalData.current.data),
      originalData.current.width,
      originalData.current.height,
    )
    history.current = []
    setHistoryLen(0)
    clearMask()
    setShowOriginal(false)
    redraw(false)
    onStatusChange?.('Reset to original image')
  }

  function download() {
    const c = displayCanvas.current
    if (!c || !currentData.current) return
    redraw(false)
    const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png'
    c.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${imageName}-clean.${format === 'jpeg' ? 'jpg' : format}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, mime, 0.92)
  }

  const headerBar = (
    <div className={styles.headerActions}>
      <button type="button" className={styles.btn} onClick={() => fileInput.current?.click()}>
        <FacetedGlyph kind="upload" size={13} />
        Open image
      </button>
      {dims && (
        <button type="button" className={styles.btnAccent} onClick={download}>
          <FacetedGlyph kind="download" size={13} onAccent />
          Download
        </button>
      )}
    </div>
  )

  return (
    <div className={styles.root}>
      {toolbarTarget ? createPortal(headerBar, toolbarTarget) : null}
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/bmp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void loadImageFile(f)
          e.target.value = ''
        }}
      />

      {error && <p role="alert" className={styles.error}>{error}</p>}

      {!dims ? (
        <div className={styles.dropWrap}>
          <div className={styles.dropZone} onClick={() => fileInput.current?.click()} role="button" tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.current?.click() }}>
            <span className={styles.orb}>
              <FacetedGlyph kind="sparkles" size={24} onAccent />
            </span>
            <strong className="text-lg font-bold">Drop an image to erase watermarks or objects</strong>
            <p className="max-w-md text-xs text-muted-foreground">
              Click to pick a photo, drag &amp; drop, or paste with ⌘V / Ctrl+V. Paint over any text, date stamp, or logo to erase it cleanly on your device.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <span className={styles.btnAccent}>Choose an image</span>
              <button
                type="button"
                className={styles.btn}
                onClick={(e) => { e.stopPropagation(); loadSamplePhoto() }}
              >
                Try sample photo
              </button>
            </div>
          </div>

          <div className={`${styles.surface} ${styles.sideCard}`}>
            <strong className="text-sm font-bold">How it works (3 easy steps)</strong>
            <div className={styles.stepList}>
              {[
                ['1', 'Open or paste a photo', 'PNG, JPG, and WebP stay 100% on your device.'],
                ['2', 'Brush over the watermark', 'Adjust brush size and paint over text, logos, or date stamps.'],
                ['3', 'Erase & download', 'Click Remove Watermark — repeat for fine touch-ups, then save.'],
              ].map(([n, title, desc]) => (
                <div key={n} className={styles.stepItem}>
                  <span className={styles.stepBadge}>{n}</span>
                  <div>
                    <div className="text-xs font-bold">{title}</div>
                    <div className="text-[11px] text-muted-foreground">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={`${styles.surface} ${styles.toolbar}`}>
            <div className={styles.toolbarGroup}>
              <label className="flex items-center gap-2 text-xs font-semibold">
                Brush: {brushSize}px
                <input
                  type="range"
                  min={6}
                  max={100}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-28 accent-orange-500"
                />
              </label>
              <button
                type="button"
                className={styles.btnAccent}
                disabled={!hasMask || busy}
                onClick={applyRemoval}
              >
                <FacetedGlyph kind="sparkles" size={13} onAccent />
                {busy ? 'Removing…' : 'Remove Watermark'}
              </button>
              <button type="button" className={styles.btn} disabled={!hasMask} onClick={clearMask}>
                Clear brush
              </button>
            </div>

            <span className={styles.divider} />

            <div className={styles.toolbarGroup}>
              <button type="button" className={styles.btn} disabled={!historyLen} onClick={undo}>
                Undo ({historyLen})
              </button>
              <button
                type="button"
                className={styles.btn}
                data-active={showOriginal}
                onMouseDown={() => setShowOriginal(true)}
                onMouseUp={() => setShowOriginal(false)}
                onMouseLeave={() => setShowOriginal(false)}
                onClick={() => setShowOriginal((v) => !v)}
              >
                {showOriginal ? 'Showing Original' : 'Compare Original'}
              </button>
              <button type="button" className={styles.btn} disabled={!historyLen} onClick={resetAll}>
                Reset
              </button>
            </div>

            <span className={styles.spacer} />

            <div className={styles.toolbarGroup}>
              <select
                className={styles.select}
                value={format}
                aria-label="Download format"
                onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg' | 'webp')}
              >
                <option value="png">PNG</option>
                <option value="jpeg">JPG</option>
                <option value="webp">WebP</option>
              </select>
            </div>
          </div>

          <div className={`${styles.surface} ${styles.canvasPane}`} style={{ flex: 1 }}>
            <div className={styles.canvasStage}>
              <div className="relative inline-block max-w-full shadow-xl" style={{ lineHeight: 0 }}>
                <canvas
                  ref={displayCanvas}
                  className="block max-h-[65vh] max-w-full rounded-lg"
                />
                <canvas
                  ref={maskCanvas}
                  className="absolute inset-0 h-full w-full cursor-crosshair rounded-lg touch-none"
                  style={{ opacity: showOriginal ? 0 : 1 }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    painting.current = true
                    const pt = canvasPoint(e)
                    lastPt.current = pt
                    paintStroke(pt, pt)
                  }}
                  onPointerMove={(e) => {
                    if (!painting.current || !lastPt.current) return
                    const pt = canvasPoint(e)
                    paintStroke(lastPt.current, pt)
                    lastPt.current = pt
                  }}
                  onPointerUp={() => {
                    painting.current = false
                    lastPt.current = null
                  }}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
