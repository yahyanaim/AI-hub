'use client'

import { useState, type ReactNode } from 'react'
import { FacetedGlyph, type FacetedGlyphKind } from '@/components/ui/FacetedGlyph'
import styles from './jelly-stage.module.css'

export type JellyStageTone = 'pdf' | 'images' | 'data' | 'text' | 'brand'

const TONE_ACCENT: Record<JellyStageTone, string> = {
  pdf: '#e06c62',
  images: '#7c8fe8',
  data: '#10b981',
  text: '#f59e0b',
  brand: '#ff6b00',
}

export function JellyDropStage({
  tone = 'brand',
  icon = 'file',
  tip,
  title,
  subtitle,
  buttonLabel = 'Choose file',
  showPasteHint = true,
  trustLabel = 'Your files stay on this device',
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
  const [tipDismissed, setTipDismissed] = useState(false)
  const [localDrag, setLocalDrag] = useState(false)
  const accent = TONE_ACCENT[tone] ?? TONE_ACCENT.brand

  return (
    <div
      className={styles.shell}
      style={{ ['--stage-accent' as string]: accent }}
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
      {tip && !tipDismissed && (
        <div className={styles.tipBanner} role="note">
          <span className={styles.tipIcon} aria-hidden="true">
            <FacetedGlyph kind="info" size={16} />
          </span>
          <span className={styles.tipText}>{tip}</span>
          <button
            type="button"
            className={styles.tipClose}
            aria-label="Dismiss tip"
            onClick={() => setTipDismissed(true)}
          >
            <FacetedGlyph kind="close" size={13} />
          </button>
        </div>
      )}

      <div className={styles.stage}>
        <button
          type="button"
          className={styles.card}
          data-dragging={dragging || localDrag || undefined}
          onClick={onPick}
        >
          <span className={styles.iconTile} aria-hidden="true">
            <FacetedGlyph kind={icon} size={28} />
          </span>
          <strong className={styles.title}>{title}</strong>
          <p className={styles.subtitle}>{subtitle}</p>
          <div className={styles.actionsRow}>
            <span className={styles.chooseBtn}>{buttonLabel}</span>
            {showPasteHint && (
              <span className={styles.pasteHint} aria-hidden="true">
                or paste <kbd className={styles.kbd}>⌘</kbd>
                <kbd className={styles.kbd}>V</kbd>
              </span>
            )}
          </div>
          <span className={styles.localTrust}>
            <span className={styles.trustDot} aria-hidden="true" />
            {trustLabel}
          </span>
        </button>

        {(belowActions || belowNote || children) && (
          <div className={styles.belowArea}>
            {belowActions && <div className={styles.belowActions}>{belowActions}</div>}
            {belowNote && <p className={styles.belowNote}>{belowNote}</p>}
            {children}
          </div>
        )}
      </div>
    </div>
  )
}

export { styles as jellyStageStyles }
