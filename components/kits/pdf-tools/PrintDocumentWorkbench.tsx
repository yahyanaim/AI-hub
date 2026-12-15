'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import type { Kit } from '@/lib/kits/types'
import { preparePrintDocument, type PrintDocument } from '@/lib/kits/pdf-tools/print-document'
import { JellyDropStage } from '../JellyDropStage'
import styles from './print-document.module.css'

export function PrintDocumentWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (message: string) => void
}) {
  const [source, setSource] = useState(
      kit.slug === 'text-to-pdf'
        ? 'Write your document here.'
        : kit.slug === 'markdown-to-pdf'
          ? '# My document\n\nWrite your document here.\n\n| Item | Value |\n| --- | --- |\n| Example | 42 |'
          : '<h1>My document</h1>\n<p>Write your document here.</p>',
    ),
    [file, setFile] = useState<File | null>(null),
    [paper, setPaper] = useState('A4'),
    [landscape, setLandscape] = useState(false),
    [margin, setMargin] = useState(18),
    [fontSize, setFontSize] = useState(12),
    [document, setDocument] = useState<PrintDocument | null>(null),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState('')
  const frame = useRef<HTMLIFrameElement>(null),
    pickerRef = useRef<HTMLInputElement>(null),
    generation = useRef(0),
    docx = kit.slug === 'docx-to-pdf',
    xlsx = kit.slug === 'xlsx-to-pdf',
    binaryDoc = docx || xlsx
  useEffect(() => {
    const operations = generation
    const incoming = takeKitFiles(kit.slug)
    if (incoming.length) void openFile(incoming[0])
    return () => {
      operations.current++
    }
    // The keyed workbench owns the one-time file handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    onStatusChange?.(
      busy
        ? 'Preparing document…'
        : error
          ? 'Check the document'
          : document
            ? 'Preview ready · Print to save as PDF'
            : 'Ready',
    )
  }, [busy, error, document, onStatusChange])
  function invalidate() {
    generation.current++
    setDocument(null)
    setReady(false)
    setBusy(false)
  }
  async function preview() {
    const id = ++generation.current
    setBusy(true)
    setError('')
    setReady(false)
    try {
      const result = await preparePrintDocument(
        kit.slug,
        { text: source, secondary: '', files: binaryDoc && file ? [file] : [], options: {} },
        { paper, landscape, margin, fontSize },
      )
      if (generation.current === id) setDocument(result)
    } catch (reason) {
      if (generation.current === id) {
        setDocument(null)
        setError((reason as Error).message)
      }
    } finally {
      if (generation.current === id) setBusy(false)
    }
  }
  async function openFile(value: File | undefined) {
    invalidate()
    setError('')
    setFile(value || null)
    if (value && binaryDoc) {
      const id = ++generation.current
      setBusy(true)
      try {
        const result = await preparePrintDocument(
          kit.slug,
          { text: '', secondary: '', files: [value], options: {} },
          { paper, landscape, margin, fontSize },
        )
        if (generation.current === id) setDocument(result)
      } catch (reason) {
        if (generation.current === id) setError((reason as Error).message)
      } finally {
        if (generation.current === id) setBusy(false)
      }
      return
    }
    if (value && !binaryDoc) {
      const id = generation.current
      try {
        if (value.size > 2_000_000) throw new Error('Keep source files under 2 MB.')
        const text = await value.text()
        if (id === generation.current) setSource(text)
      } catch (reason) {
        if (id === generation.current) setError((reason as Error).message)
      }
    }
  }
  async function print() {
    const target = frame.current?.contentWindow
    if (!target || !ready) return
    try {
      await target.document.fonts?.ready
      await Promise.all(
        Array.from(target.document.images, (image) => image.decode?.().catch(() => {})),
      )
      target.focus()
      target.print()
    } catch {
      setError(
        'Printing is unavailable in this browser. Download HTML and print it from your browser.',
      )
    }
  }
  function download() {
    if (!document) return
    const url = URL.createObjectURL(new Blob([document.html], { type: 'text/html' })),
      anchor = window.document.createElement('a')
    anchor.href = url
    anchor.download = `${document.title.replace(/[^\p{L}\p{N}._ -]/gu, '_') || 'document'}.html`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const toolbar = (
    <div className={styles.toolbar}>
      <button disabled={busy || (binaryDoc && !file)} onClick={() => void preview()}>
        {busy ? 'Preparing…' : 'Preview'}
      </button>
      <button disabled={!document || !ready || busy} onClick={() => void print()}>
        Print / Save PDF
      </button>
      <button disabled={!document || busy} onClick={download}>
        Download HTML
      </button>
    </div>
  )
  return (
    <section className={styles.workspace} aria-label={`${kit.name} document preview`}>
      {toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar}
      {binaryDoc && !file ? (
        <>
          <input
            ref={pickerRef}
            type="file"
            className="hidden"
            accept={docx ? '.docx' : '.xlsx,.csv,.tsv'}
            onChange={(event) => void openFile(event.target.files?.[0])}
          />
          <JellyDropStage
            tone="pdf"
            icon="file"
            tip={
              xlsx
                ? 'Reads multi-sheet .xlsx workbooks and CSV files with live formula evaluation. Choose paper size, landscape orientation, and margins after opening.'
                : 'Converts Word (.docx) documents into clean, printable PDF pages locally in your browser.'
            }
            title={xlsx ? 'Drop Excel (.xlsx) or CSV files' : 'Drop a Word (.docx) document'}
            subtitle={
              xlsx
                ? 'Convert spreadsheets and tables into clean printable PDFs. Nothing is uploaded.'
                : 'Convert Word documents into clean printable PDFs directly in your browser. Nothing is uploaded.'
            }
            buttonLabel="Choose file"
            showPasteHint={false}
            onPick={() => pickerRef.current?.click()}
            onDropFiles={(dropped) => { if (dropped[0]) void openFile(dropped[0]) }}
          />
        </>
      ) : (
      <div className={styles.columns}>
        <div className={styles.settings}>
          <label className={styles.field}>
            Open {docx ? 'Word document (.docx)' : xlsx ? 'Excel or CSV file (.xlsx, .csv)' : 'source file'}
            <input
              type="file"
              accept={
                docx
                  ? '.docx'
                  : xlsx
                    ? '.xlsx,.csv,.tsv'
                    : kit.slug === 'text-to-pdf'
                      ? '.txt'
                      : kit.slug === 'markdown-to-pdf'
                        ? '.md,.markdown,.txt'
                        : '.html,.htm,.txt'
              }
              onChange={(event) => void openFile(event.target.files?.[0])}
            />
          </label>
          {!binaryDoc && (
            <label className={styles.field}>
              {kit.slug === 'text-to-pdf'
                ? 'Text'
                : kit.slug === 'markdown-to-pdf'
                  ? 'Markdown'
                  : 'HTML'}
              <textarea
                aria-label="Document source"
                value={source}
                spellCheck={false}
                onChange={(event) => {
                  invalidate()
                  setSource(event.target.value)
                }}
              />
            </label>
          )}
          <div className={styles.row}>
            <label className={styles.field}>
              Paper
              <select
                value={paper}
                onChange={(event) => {
                  invalidate()
                  setPaper(event.target.value)
                }}
              >
                {['A4', 'Letter', 'A3', 'A5', 'Legal'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Margin (mm)
              <input
                type="number"
                min="0"
                max="80"
                value={margin}
                onChange={(event) => {
                  invalidate()
                  setMargin(Number(event.target.value))
                }}
              />
            </label>
            <label className={styles.field}>
              Font size (pt)
              <input
                type="number"
                min="6"
                max="72"
                value={fontSize}
                onChange={(event) => {
                  invalidate()
                  setFontSize(Number(event.target.value))
                }}
              />
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={landscape}
              onChange={(event) => {
                invalidate()
                setLandscape(event.target.checked)
              }}
            />{' '}
            Landscape
          </label>
          <p className={styles.note}>
            Preview the document, then choose “Save as PDF” in your browser’s print dialog. Text
            stays selectable. Installed fonts are used; Word page layout may vary with font
            availability. External images and scripts are removed.
          </p>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {!!document?.warnings.length && (
            <details className={styles.note}>
              <summary>Conversion notes ({document.warnings.length})</summary>
              <ul>
                {document.warnings.map((value, index) => (
                  <li key={index}>{value}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <div className={styles.preview}>
          {document ? (
            <iframe
              ref={frame}
              title="Printable document preview"
              sandbox="allow-same-origin allow-modals"
              srcDoc={document.html}
              onLoad={() => setReady(true)}
            />
          ) : (
            <p>Open a document or enter source, then select Preview.</p>
          )}
        </div>
      </div>
      )}
    </section>
  )
}
