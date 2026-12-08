'use client'

import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { PendingPdfImage } from './PdfCanvasStage'
import styles from './pdf-editor.module.css'

export function PdfEditorDialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.dialogHeader}>
        <h2>{title}</h2>
        <button type="button" aria-label="Close dialog" onClick={onClose}>
          ×
        </button>
      </div>
      <div className={styles.dialogBody}>{children}</div>
    </dialog>,
    document.body,
  )
}

export async function pdfImageFromFile(file: File, signature = false): Promise<PendingPdfImage> {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose an image below 20 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('This image could not be opened.'))
      image.src = url
    })
    const factor = Math.min(1, 4096 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, image.naturalWidth * factor)
    canvas.height = Math.max(1, image.naturalHeight * factor)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image rendering is unavailable.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      signature,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function PdfSignatureDialog({
  onClose,
  onApply,
}: {
  onClose: () => void
  onApply: (image: PendingPdfImage) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const hasDrawing = useRef(false)
  const [mode, setMode] = useState<'draw' | 'type'>('draw')
  const [name, setName] = useState('')
  const [color, setColor] = useState('#172554')
  const [error, setError] = useState('')
  const coordinate = (event: PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - bounds.left) * 600) / bounds.width,
      y: ((event.clientY - bounds.top) * 180) / bounds.height,
    }
  }
  return (
    <PdfEditorDialog title="Add a signature" onClose={onClose}>
      <div className={styles.tabRow}>
        <button aria-pressed={mode === 'draw'} onClick={() => setMode('draw')}>
          Draw
        </button>
        <button aria-pressed={mode === 'type'} onClick={() => setMode('type')}>
          Type
        </button>
      </div>
      <label className={styles.field}>
        Signature colour
        <input type="color" value={color} onChange={(event) => setColor(event.target.value)} />
      </label>
      {mode === 'draw' ? (
        <>
          <canvas
            ref={canvas}
            width={600}
            height={180}
            className={styles.signatureCanvas}
            aria-label="Draw signature"
            style={{ touchAction: 'none' }}
            onPointerDown={(event) => {
              drawing.current = true
              hasDrawing.current = true
              event.currentTarget.setPointerCapture(event.pointerId)
              const p = coordinate(event),
                context = event.currentTarget.getContext('2d')!
              context.beginPath()
              context.moveTo(p.x, p.y)
              context.strokeStyle = color
              context.lineWidth = 3
              context.lineCap = 'round'
              context.lineJoin = 'round'
            }}
            onPointerMove={(event) => {
              if (!drawing.current) return
              const p = coordinate(event),
                context = event.currentTarget.getContext('2d')!
              context.lineTo(p.x, p.y)
              context.stroke()
            }}
            onPointerUp={() => {
              drawing.current = false
            }}
            onPointerCancel={() => {
              drawing.current = false
            }}
          />
          <button
            className={styles.softButton}
            onClick={() => {
              canvas.current?.getContext('2d')?.clearRect(0, 0, 600, 180)
              hasDrawing.current = false
            }}
          >
            Clear signature
          </button>
        </>
      ) : (
        <label className={styles.field}>
          Your name
          <input
            autoFocus
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            placeholder="Type your signature"
            style={{ fontFamily: 'cursive', fontSize: 28 }}
          />
        </label>
      )}
      <p className={styles.note}>A visual electronic signature, drawn onto the document.</p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button
        className={styles.primaryButton}
        onClick={() => {
          let result = canvas.current
          if (mode === 'type') {
            if (!name.trim()) {
              setError('Type a name first.')
              return
            }
            result = document.createElement('canvas')
            result.width = 600
            result.height = 180
            const context = result.getContext('2d')!
            context.font = 'italic 58px cursive'
            context.fillStyle = color
            context.fillText(name.trim(), 20, 110, 560)
          } else if (!hasDrawing.current) {
            setError('Draw a signature first.')
            return
          }
          if (result)
            onApply({
              dataUrl: result.toDataURL('image/png'),
              width: 600,
              height: 180,
              signature: true,
            })
        }}
      >
        Place signature
      </button>
    </PdfEditorDialog>
  )
}
