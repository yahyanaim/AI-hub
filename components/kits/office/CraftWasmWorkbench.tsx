'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import { JellyDropStage, jellyStageStyles } from '../JellyDropStage'
import styles from './office.module.css'

export type CraftAppId = 'wordcraft' | 'pdfcraft' | 'gridcraft' | 'deckcraft'

const CONFIG: Record<
  CraftAppId,
  {
    slug: string
    name: string
    tone: 'text' | 'pdf' | 'data' | 'brand'
    icon: 'edit' | 'file' | 'table' | 'slides'
    accept: string
    tip: string
    title: string
    subtitle: string
    buttonLabel: string
    blankLabel: string
    belowNote: string
    iframeSrc: string
  }
> = {
  wordcraft: {
    slug: 'word-editor',
    name: 'WordCraft',
    tone: 'text',
    icon: 'edit',
    accept: '.docx,.rtf,.odt,.md,.txt',
    tip: '',
    title: 'Edit Word documents right in your browser',
    subtitle:
      'Open an existing .docx, RTF, or Markdown file, or start a blank document with full Word-style formatting, tables, styles, and PDF export.',
    buttonLabel: 'Choose document',
    blankLabel: 'Create blank document',
    belowNote: 'Drop .docx, RTF, ODT, or Markdown files here · No upload · AIHubTools Liquid Glass Edition',
    iframeSrc: '/craft-assets/wordcraft/index.html?v=aihub3',
  },
  pdfcraft: {
    slug: 'pdf-editor',
    name: 'PdfCraft',
    tone: 'pdf',
    icon: 'file',
    accept: 'application/pdf,.pdf',
    tip: '',
    title: 'Edit, annotate & sign PDFs locally',
    subtitle:
      'Open any PDF to edit text, annotate, fill forms, sign, organize pages, or run local OCR directly in your browser.',
    buttonLabel: 'Choose PDF',
    blankLabel: 'Open blank workspace',
    belowNote: 'Drop a PDF here · No upload · AIHubTools Liquid Glass Edition',
    iframeSrc: '/craft-assets/pdfcraft/index.html?v=aihub5',
  },
  gridcraft: {
    slug: 'spreadsheet-editor',
    name: 'GridCraft',
    tone: 'data',
    icon: 'table',
    accept: '.xlsx,.xls,.ods,.csv,.tsv',
    tip: '',
    title: 'Edit Excel spreadsheets & formulas locally',
    subtitle:
      'Open any .xlsx, .xls, ODS, or CSV workbook, or start a blank spreadsheet with full Excel formulas, charts, pivot tables, and PDF export.',
    buttonLabel: 'Choose spreadsheet',
    blankLabel: 'Create blank workbook',
    belowNote: 'Drop .xlsx, .xls, .ods, or .csv files here · No upload · AIHubTools Liquid Glass Edition',
    iframeSrc: '/craft-assets/gridcraft/index.html?v=aihub3',
  },
  deckcraft: {
    slug: 'presentation-editor',
    name: 'DeckCraft',
    tone: 'brand',
    icon: 'slides',
    accept: '.pptx,.ppt,.ppsx,.potx,.deckcraft',
    tip: '',
    title: 'Edit PowerPoint presentations right in your browser',
    subtitle:
      'Open any .pptx or .ppt deck, or start a blank presentation with themes, shapes, charts, speaker notes, presenter mode, and PDF export.',
    buttonLabel: 'Choose presentation',
    blankLabel: 'Create blank presentation',
    belowNote: 'Drop .pptx, .ppt, .ppsx, or .potx files here · No upload · AIHubTools Liquid Glass Edition',
    iframeSrc: '/craft-assets/deckcraft/index.html?v=aihub1&embedded=1&blank=1',
  },
}

export function CraftWasmWorkbench({
  app,
  toolbarTarget,
  onStatusChange,
  onSwitchLite,
  liteLabel = 'Quick Lite Editor',
}: {
  app: CraftAppId
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
  onSwitchLite?: () => void
  liteLabel?: string
}) {
  const cfg = CONFIG[app]
  const [launched, setLaunched] = useState(false)
  const [hostMode, setHostMode] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  const pendingFile = useRef<File | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const sendFileToIframe = useCallback(
    async (file: File) => {
      const win = iframeRef.current?.contentWindow
      if (!win) return
      try {
        const bytes = await file.arrayBuffer()
        win.postMessage(
          { type: `${app}:open`, name: file.name, bytes },
          window.location.origin,
          [bytes],
        )
        onStatusChange?.(`Opened ${file.name} in ${cfg.name}`)
      } catch (err) {
        setError((err as Error).message || `Could not open ${file.name}.`)
      }
    },
    [app, cfg.name, onStatusChange],
  )

  const openFile = useCallback(
    (file: File) => {
      setError('')
      pendingFile.current = file
      if (launched && ready && hostMode) {
        void sendFileToIframe(file)
        pendingFile.current = null
      } else {
        setHostMode(true)
        setReady(false)
        setLaunched(true)
        onStatusChange?.(`Loading ${cfg.name} to open ${file.name}…`)
      }
    },
    [cfg.name, hostMode, launched, onStatusChange, ready, sendFileToIframe],
  )

  useEffect(() => {
    const incoming = takeKitFiles(cfg.slug)
    if (incoming.length && incoming[0]) openFile(incoming[0])
  }, [cfg.slug, openFile])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (launched) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      const file = Array.from(event.clipboardData?.files ?? [])[0]
      if (file) {
        event.preventDefault()
        openFile(file)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [launched, openFile])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      const msg = event.data as { type?: string; name?: string; bytes?: ArrayBuffer | Uint8Array; dirty?: boolean; error?: string } | null
      if (!msg || typeof msg.type !== 'string') return

      if (msg.type === `${app}:loaded`) {
        onStatusChange?.(`${cfg.name} ready · Running locally via WebAssembly`)
      } else if (msg.type === `${app}:ready`) {
        setReady(true)
        onStatusChange?.(`${cfg.name} ready · Running locally via WebAssembly`)
        if (pendingFile.current) {
          const f = pendingFile.current
          pendingFile.current = null
          void sendFileToIframe(f)
        }
      } else if (msg.type === `${app}:save` && msg.bytes) {
        const buffer = msg.bytes instanceof Uint8Array ? msg.bytes.slice().buffer : msg.bytes
        const blob = new Blob([buffer])
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download =
          msg.name ||
          (app === 'wordcraft'
            ? 'document.docx'
            : app === 'gridcraft'
              ? 'workbook.xlsx'
              : app === 'deckcraft'
                ? 'presentation.pptx'
                : 'document.pdf')
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        onStatusChange?.(`Saved ${a.download} locally`)
      } else if (msg.type === `${app}:dirty`) {
        setDirty(Boolean(msg.dirty))
      } else if (msg.type === `${app}:failed`) {
        setError(msg.error || `${cfg.name} failed to start (requires WebGL2 or WebGPU).`)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [app, cfg.name, onStatusChange, sendFileToIframe])

  const headerControls = (
    <div className={styles.headerActions}>
      <button type="button" className={styles.btn} onClick={() => fileInput.current?.click()}>
        <FacetedGlyph kind="folder" size={13} />
        Open file
      </button>
      {launched && (
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            const el = iframeRef.current
            if (el?.requestFullscreen) void el.requestFullscreen().catch(() => {})
          }}
        >
          <FacetedGlyph kind="expand" size={12} />
          Fullscreen
        </button>
      )}
      {onSwitchLite && (
        <button type="button" className={styles.btn} onClick={onSwitchLite} title={`Switch to ${liteLabel}`}>
          {liteLabel}
        </button>
      )}
    </div>
  )

  return (
    <div className={styles.root} data-empty={!launched} style={launched ? { padding: 0, gap: 0 } : undefined}>
      {toolbarTarget ? createPortal(headerControls, toolbarTarget) : null}
      <input
        ref={fileInput}
        type="file"
        accept={cfg.accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) openFile(f)
          e.target.value = ''
        }}
      />

      {error && (
        <div className="p-3">
          <p role="alert" className={styles.error}>
            {error}{' '}
            {onSwitchLite && (
              <button type="button" className="ml-2 underline font-semibold" onClick={onSwitchLite}>
                Switch to {liteLabel}
              </button>
            )}
          </p>
        </div>
      )}

      {!launched ? (
        <JellyDropStage
          tone={cfg.tone}
          icon={cfg.icon}
          tip={cfg.tip}
          title={cfg.title}
          subtitle={cfg.subtitle}
          buttonLabel={cfg.buttonLabel}
          onPick={() => fileInput.current?.click()}
          onDropFiles={(dropped) => {
            if (dropped[0]) openFile(dropped[0])
          }}
          belowActions={
            <>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => {
                  setError('')
                  setHostMode(false)
                  setReady(false)
                  setLaunched(true)
                  onStatusChange?.(`Loading ${cfg.name} locally…`)
                }}
              >
                {cfg.blankLabel}
              </button>
              {onSwitchLite && (
                <button type="button" className={jellyStageStyles.subtleBtn} onClick={onSwitchLite}>
                  {liteLabel}
                </button>
              )}
            </>
          }
          belowNote={cfg.belowNote}
        />
      ) : (
        <iframe
          ref={iframeRef}
          key={`${app}-${hostMode ? 'host' : 'standalone'}`}
          src={hostMode ? `${cfg.iframeSrc}&host=parent` : cfg.iframeSrc}
          title={`${cfg.name}${dirty ? ' (unsaved changes)' : ''}`}
          className="h-full w-full flex-1 border-0"
          style={{ minHeight: 'calc(100dvh - 9.5rem)' }}
          sandbox="allow-scripts allow-same-origin allow-downloads allow-popups"
          allow="fullscreen; clipboard-read; clipboard-write"
          allowFullScreen
        />
      )}
    </div>
  )
}
