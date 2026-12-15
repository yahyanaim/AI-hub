'use client'

import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'

export default function LatexPdfPreview({ file }: { file: Blob }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(100)
  const [error, setError] = useState('')
  useEffect(() => {
    let closed = false
    let task: { destroy: () => Promise<void> } | undefined
    setDocument(null)
    setPage(1)
    setError('')
    void (async () => {
      const pdf = await import('pdfjs-dist')
      pdf.GlobalWorkerOptions.workerSrc = '/kits-assets/pdf.worker.min.mjs'
      const data = new Uint8Array(await file.arrayBuffer())
      if (closed) return
      const loading = pdf.getDocument({
        data,
        isEvalSupported: false,
        cMapUrl: '/kits-assets/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/kits-assets/standard_fonts/',
      })
      task = loading
      const opened = await loading.promise
      if (!closed) setDocument(opened)
    })().catch(() => {
      if (!closed) setError('Preview unavailable. Download the PDF to open it in a reader.')
    })
    return () => {
      closed = true
      void task?.destroy()
    }
  }, [file])
  useEffect(() => {
    let cancelled = false
    let rendering: { cancel: () => void } | undefined
    if (document)
      void document
        .getPage(page)
        .then((pdfPage) => {
          if (cancelled || !canvas.current) return
          const viewport = pdfPage.getViewport({ scale: (1.6 * zoom) / 100 })
          const output = canvas.current
          output.width = viewport.width
          output.height = viewport.height
          const context = output.getContext('2d')
          if (context) {
            const task = pdfPage.render({ canvasContext: context, viewport })
            rendering = task
            void task.promise.catch(() => {})
          }
        })
        .catch(() => {
          if (!cancelled) setError('This page could not be rendered.')
        })
    return () => {
      cancelled = true
      rendering?.cancel()
    }
  }, [document, page, zoom])
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-center gap-2 border-b border-border/60 px-3 py-2 text-[11px]">
        <button
          aria-label="Previous PDF page"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
          className="rounded-lg p-1.5 hover:bg-secondary disabled:opacity-30"
        >
          <FacetedGlyph kind="chevron-left" size={11} />
        </button>
        <span className="tabular-nums">
          {page} / {document?.numPages || '…'}
        </span>
        <button
          aria-label="Next PDF page"
          disabled={!document || page >= document.numPages}
          onClick={() => setPage(page + 1)}
          className="rounded-lg p-1.5 hover:bg-secondary disabled:opacity-30"
        >
          <FacetedGlyph kind="chevron-right" size={11} />
        </button>
        <span className="mx-1 h-4 border-l border-border" />
        <button
          aria-label="Zoom PDF out"
          disabled={zoom <= 50}
          onClick={() => setZoom(zoom - 25)}
          className="px-2 py-1 disabled:opacity-30"
        >
          −
        </button>
        <span className="tabular-nums">{zoom}%</span>
        <button
          aria-label="Zoom PDF in"
          disabled={zoom >= 200}
          onClick={() => setZoom(zoom + 25)}
          className="px-2 py-1 disabled:opacity-30"
        >
          +
        </button>
      </div>
      <div className="flex-1 overflow-auto bg-secondary/35 p-4">
        {error ? (
          <p role="alert" className="p-5 text-xs text-muted-foreground">
            {error}
          </p>
        ) : (
          <canvas
            ref={canvas}
            aria-label={`PDF preview, page ${page}`}
            className="mx-auto h-auto bg-white shadow-lg"
            style={{ width: `${zoom}%`, maxWidth: zoom === 100 ? '100%' : 'none' }}
          />
        )}
      </div>
    </div>
  )
}
