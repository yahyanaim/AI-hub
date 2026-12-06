'use client'

import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export default function PDFPreview({ file }: { file: Blob }) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null),
    [page, setPage] = useState(1),
    [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    let cancelled = false,
      opened: PDFDocumentProxy | null = null
    setError('')
    setPage(1)
    import('@/lib/kits/engines/pdf')
      .then((m) => m.openRenderedPDF(file))
      .then((pdf) => {
        opened = pdf
        if (cancelled) void pdf.destroy()
        else setDocument(pdf)
      })
      .catch(() => {
        if (!cancelled) setError('Preview unavailable. Download the PDF to open it in a reader.')
      })
    return () => {
      cancelled = true
      setDocument(null)
      if (opened) void opened.destroy()
    }
  }, [file])
  useEffect(() => {
    let cancelled = false,
      render: { cancel: () => void } | undefined
    if (document && canvas.current)
      document
        .getPage(page)
        .then((pdfPage) => {
          if (cancelled || !canvas.current) return
          const viewport = pdfPage.getViewport({
              scale: Math.min(1.5, 1000 / pdfPage.getViewport({ scale: 1 }).width),
            }),
            c = canvas.current
          c.width = viewport.width
          c.height = viewport.height
          const context = c.getContext('2d')
          if (!context) return
          const task = pdfPage.render({ canvasContext: context, viewport })
          render = task
          task.promise.catch(() => {})
        })
        .catch(() => {})
    return () => {
      cancelled = true
      render?.cancel()
    }
  }, [document, page])
  return (
    <div className="mb-5">
      {error ? (
        <p className="text-xs text-muted-foreground">{error}</p>
      ) : (
        <>
          <canvas
            ref={canvas}
            className="max-h-[600px] w-full rounded-lg bg-white object-contain"
          />
          {document && (
            <div className="mt-3 flex items-center justify-center gap-4 text-xs">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="liquid-glass-btn rounded-full px-3 py-2 disabled:opacity-30"
              >
                Previous
              </button>
              <span>
                {page} / {document.numPages}
              </span>
              <button
                disabled={page >= document.numPages}
                onClick={() => setPage((p) => p + 1)}
                className="liquid-glass-btn rounded-full px-3 py-2 disabled:opacity-30"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
