'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import styles from './office.module.css'

export type CraftAppId = 'wordcraft' | 'pdfcraft' | 'gridcraft' | 'deckcraft' | 'figcraft'

const CONFIG: Record<
  CraftAppId,
  {
    slug: string
    name: string
    accept: string
    iframeSrc: string
  }
> = {
  wordcraft: {
    slug: 'word-editor',
    name: 'WordCraft',
    accept: '.docx,.rtf,.odt,.md,.txt',
    iframeSrc: '/craft-assets/wordcraft/index.html?v=aihub3',
  },
  pdfcraft: {
    slug: 'pdf-editor',
    name: 'PdfCraft',
    accept: 'application/pdf,.pdf',
    iframeSrc: '/craft-assets/pdfcraft/index.html?v=aihub5',
  },
  gridcraft: {
    slug: 'spreadsheet-editor',
    name: 'GridCraft',
    accept: '.xlsx,.xls,.ods,.csv,.tsv',
    iframeSrc: '/craft-assets/gridcraft/index.html?v=aihub3',
  },
  deckcraft: {
    slug: 'presentation-editor',
    name: 'DeckCraft',
    accept: '.pptx,.ppt,.ppsx,.potx,.deckcraft',
    iframeSrc: '/craft-assets/deckcraft/index.html?v=aihub1&embedded=1&blank=1',
  },
  figcraft: {
    slug: 'ui-design-studio',
    name: 'FigCraft',
    accept: '.fig,.figcraft,.sketch,.svg,.json',
    iframeSrc: '/craft-assets/figcraft/index.html?v=aihub1',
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
      if (ready && hostMode) {
        void sendFileToIframe(file)
        pendingFile.current = null
      } else {
        setHostMode(true)
        setReady(false)
        onStatusChange?.(`Loading ${cfg.name} to open ${file.name}…`)
      }
    },
    [cfg.name, hostMode, onStatusChange, ready, sendFileToIframe],
  )

  useEffect(() => {
    const incoming = takeKitFiles(cfg.slug)
    if (incoming.length && incoming[0]) {
      openFile(incoming[0])
    } else {
      onStatusChange?.(`Loading ${cfg.name} locally…`)
    }
  }, [cfg.name, cfg.slug, onStatusChange, openFile])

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
                : app === 'figcraft'
                  ? 'design.figcraft'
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
      {onSwitchLite && (
        <button type="button" className={styles.btn} onClick={onSwitchLite} title={`Switch to ${liteLabel}`}>
          {liteLabel}
        </button>
      )}
    </div>
  )

  return (
    <div className={styles.root} data-empty={false} style={{ padding: 0, gap: 0 }}>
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
    </div>
  )
}
