'use client'

import { useState, type ReactNode } from 'react'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import styles from './jelly-stage.module.css'

export type JellyStageTone = 'pdf' | 'images' | 'data' | 'text' | 'brand'

export function JellyDropStage({
  icon = 'file',
  title,
  subtitle,
  buttonLabel = 'Choose file',
  trustLabel = 'Files stay on this device',
  belowNote,
  belowActions,
  dragging = false,
  onPick,
  onDropFiles,
  children,
}: {
  tone?: JellyStageTone
  icon?: FacetedGlyphKind
  tip?: string
  title: string
  subtitle: string
  buttonLabel?: string
  showPasteHint?: boolean
  trustLabel?: string
  belowNote?: string
  belowActions?: ReactNode
  dragging?: boolean
  onPick: () => void
  onDropFiles?: (files: File[]) => void
  children?: ReactNode
}) {
  const [localDrag, setLocalDrag] = useState(false)
  const isDragging = dragging || localDrag
  const footnote = belowNote || `Drop files here · No upload · ${trustLabel}`

  return (
    <div
      className={styles.empty}
      data-dragging={isDragging || undefined}
      onDragOver={(e) => {
        if (!onDropFiles) return
        e.preventDefault()
        setLocalDrag(true)
      }}
      onDragLeave={() => setLocalDrag(false)}
      onDrop={(e) => {
        if (!onDropFiles) return
        e.preventDefault()
        setLocalDrag(false)
        const dropped = Array.from(e.dataTransfer.files || [])
        if (dropped.length) onDropFiles(dropped)
      }}
    >
      <FacetedGlyph kind={icon} size={44} />
      <h2>{title}</h2>
      <p>{subtitle}</p>
      <div className={styles.emptyActions}>
        <button
          type="button"
          className="liquid-glass-btn-accent rounded-xl px-5 py-2.5 text-sm font-semibold"
          onClick={onPick}
        >
          {buttonLabel}
        </button>
        {belowActions}
      </div>
      <p>{footnote}</p>
      {children}
    </div>
  )
}

export { styles as jellyStageStyles }
