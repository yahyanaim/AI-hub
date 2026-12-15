'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { takeKitFiles } from '@/lib/kits/file-handoff'
import { htmlToDocx, htmlToMarkdown, readDocxToHtml } from '@/lib/kits/office/docx'
import { JellyDropStage, jellyStageStyles } from '../JellyDropStage'
import styles from './office.module.css'

const DOC_TEMPLATES: Record<string, { title: string; rtl?: boolean; html: string }> = {
  report: {
    title: 'Project-Brief',
    html:
      '<h1>Project Proposal &amp; Summary</h1>' +
      '<p>Write naturally, open any existing <strong>.docx</strong> file, or format headings, bullet lists, and tables directly in your browser. Everything stays 100% private on your device.</p>' +
      '<h2>Key Objectives</h2>' +
      '<ul><li>Deliver a clear, well-structured document ready for clients or teachers.</li><li>Support Arabic (RTL), French, and English seamlessly.</li><li>Export directly to <strong>Word (.docx)</strong>, <strong>PDF</strong>, or <strong>Markdown</strong>.</li></ul>' +
      '<h2>Milestones</h2>' +
      '<table><thead><tr><th>Phase</th><th>Deliverable</th><th>Target Date</th></tr></thead><tbody><tr><td>Phase 1</td><td>Draft &amp; Review</td><td>Week 1</td></tr><tr><td>Phase 2</td><td>Final Approval</td><td>Week 2</td></tr></tbody></table>',
  },
  letter: {
    title: 'Cover-Letter',
    html:
      '<h1>Cover Letter</h1>' +
      '<p><strong>Date:</strong> ' + new Date().toISOString().slice(0, 10) + '</p>' +
      '<p>Dear Hiring Team,</p>' +
      '<p>I am writing to express my strong interest in joining your organization. With hands-on experience building practical digital products and collaborating across technical teams, I am excited about the opportunity to contribute immediately.</p>' +
      '<p>Thank you for your time and consideration.</p>' +
      '<p>Best regards,<br><strong>Your Name</strong></p>',
  },
  arabic: {
    title: 'وثيقة-عربية',
    rtl: true,
    html:
      '<h1>عنوان الوثيقة</h1>' +
      '<p>يمكنك الكتابة مباشرةً باللغة العربية مع دعم كامل لاتجاه النص من اليمين إلى اليسار (RTL)، وإضافة العناوين والقوائم والجداول ثم حفظ الملف بصيغة <strong>Word (.docx)</strong> أو <strong>PDF</strong>.</p>' +
      '<h2>النقاط الرئيسية</h2>' +
      '<ul><li>تحرير فوري بدون تسجيل حساب أو رفع ملفات للإنترنت.</li><li>فتح ملفات Word الجاهزة وتعديلها مباشرةً.</li></ul>',
  },
  blank: {
    title: 'Untitled-Document',
    html: '<p>Start typing here…</p>',
  },
}

const STORAGE_KEY = 'aihub-word-editor-draft-v1'

interface SavedDraft {
  title?: string
  rtl?: boolean
  html?: string
}

export function WordEditorWorkbench({
  toolbarTarget,
  onStatusChange,
  onSwitchCraft,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
  onSwitchCraft?: () => void
}) {
  const [opened, setOpened] = useState(false)
  const [savedDraft, setSavedDraft] = useState<SavedDraft | null>(null)
  const [title, setTitle] = useState(DOC_TEMPLATES.report!.title)
  const [rtl, setRtl] = useState(false)
  const [fontFamily, setFontFamily] = useState('Inter, system-ui, sans-serif')
  const [zoom, setZoom] = useState(100)
  const [plainText, setPlainText] = useState('')
  const [error, setError] = useState('')
  const editorRef = useRef<HTMLDivElement>(null)
  const pendingHtmlRef = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const syncMetrics = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    setPlainText(el.innerText || '')
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, rtl, html: el.innerHTML }))
    } catch {
      // Ignore storage quota errors
    }
  }, [title, rtl])

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as SavedDraft
        if (parsed.html && parsed.html.trim()) setSavedDraft(parsed)
      }
    } catch {
      // Ignore malformed draft
    }
  }, [])

  const applyHtml = useCallback((html: string) => {
    if (editorRef.current) {
      editorRef.current.innerHTML = html
      setPlainText(editorRef.current.innerText || '')
      pendingHtmlRef.current = null
    } else {
      pendingHtmlRef.current = html
      setOpened(true)
    }
  }, [])

  useEffect(() => {
    if (!opened || !editorRef.current) return
    if (pendingHtmlRef.current !== null) {
      editorRef.current.innerHTML = pendingHtmlRef.current
      pendingHtmlRef.current = null
      setPlainText(editorRef.current.innerText || '')
    }
  }, [opened])

  const openDocumentFile = useCallback(async (file: File) => {
    setError('')
    try {
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Document'
      let nextHtml = '<p></p>'
      if (/\.docx$/i.test(file.name)) {
        const { html } = await readDocxToHtml(file)
        nextHtml = html
      } else if (/\.(md|markdown)$/i.test(file.name)) {
        const { marked } = await import('marked')
        nextHtml = await marked.parse(await file.text(), { async: false, gfm: true })
      } else if (/\.html?$/i.test(file.name)) {
        const parsed = new DOMParser().parseFromString(await file.text(), 'text/html')
        parsed.querySelectorAll('script,iframe,style,object,embed').forEach((n) => n.remove())
        nextHtml = parsed.body.innerHTML || '<p></p>'
      } else {
        const text = await file.text()
        nextHtml = text
          .split(/\n{2,}/)
          .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`)
          .join('')
      }
      setTitle(cleanName)
      setOpened(true)
      applyHtml(nextHtml)
      onStatusChange?.(`Opened ${file.name} locally`)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [applyHtml, onStatusChange])

  useEffect(() => {
    const incoming = takeKitFiles('word-editor')
    if (incoming.length) void openDocumentFile(incoming[0]!)
  }, [openDocumentFile])

  function exec(command: string, value?: string) {
    editorRef.current?.focus()
    document.execCommand(command, false, value)
    syncMetrics()
  }

  function insertTable() {
    exec(
      'insertHTML',
      '<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead>' +
        '<tbody><tr><td>Cell 1</td><td>Cell 2</td><td>Cell 3</td></tr>' +
        '<tr><td>Cell 4</td><td>Cell 5</td><td>Cell 6</td></tr></tbody></table><p></p>',
    )
  }

  function loadTemplate(key: string) {
    const tpl = DOC_TEMPLATES[key]
    if (!tpl) return
    setTitle(tpl.title)
    setRtl(!!tpl.rtl)
    setOpened(true)
    applyHtml(tpl.html)
    onStatusChange?.(`Loaded ${tpl.title} template`)
  }

  function resumeDraft() {
    if (!savedDraft?.html) return
    if (savedDraft.title) setTitle(savedDraft.title)
    if (typeof savedDraft.rtl === 'boolean') setRtl(savedDraft.rtl)
    setOpened(true)
    applyHtml(savedDraft.html)
    onStatusChange?.(`Resumed ${savedDraft.title || 'saved draft'}`)
  }

  function exportDocx() {
    const html = editorRef.current?.innerHTML || ''
    const bytes = htmlToDocx(html, { title, rtl })
    const blob = new Blob([bytes.slice().buffer], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title || 'document'}.docx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    onStatusChange?.('Exported Word (.docx) locally')
  }

  function exportMarkdown() {
    const md = htmlToMarkdown(editorRef.current?.innerHTML || '')
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title || 'document'}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    onStatusChange?.('Exported Markdown (.md) locally')
  }

  function printPdf() {
    const html = editorRef.current?.innerHTML || ''
    const win = window.open('', '_blank', 'width=900,height=780')
    if (!win) {
      setError('Allow pop-ups to print or save as PDF, or download Word (.docx) directly.')
      return
    }
    const safeTitle = title.replace(/[<>&"]/g, '')
    win.document.open()
    win.document.write(
      `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${safeTitle}</title>` +
        `<style>body{font-family:${fontFamily};color:#18181b;max-width:740px;margin:28px auto;padding:0 20px;line-height:1.7}` +
        `h1{font-size:24pt}h2{font-size:17pt}h3{font-size:13.5pt}table{width:100%;border-collapse:collapse;margin:14px 0}` +
        `th,td{border:1px solid #d4d4d8;padding:6px 8px}th{background:#f4f4f5}blockquote{border-inline-start:3px solid #ff6b00;padding-inline-start:12px;color:#52525b}` +
        `@media print{body{margin:0;max-width:none}}</style></head><body>${html}</body></html>`,
    )
    win.document.close()
    win.focus()
    setTimeout(() => win.print(), 250)
  }

  const stats = useMemo(() => {
    const trimmed = plainText.trim()
    const words = trimmed ? trimmed.split(/\s+/).length : 0
    return { words, chars: trimmed.length }
  }, [plainText])

  const headerBar = (
    <div className={styles.headerActions}>
      {onSwitchCraft && (
        <button
          type="button"
          className={styles.btn}
          onClick={onSwitchCraft}
          title="Switch to full WordCraft WASM engine"
        >
          <FacetedGlyph kind="cpu" size={13} />
          Pro WASM
        </button>
      )}
      <button type="button" className={styles.btn} onClick={() => fileInput.current?.click()}>
        <FacetedGlyph kind="folder" size={13} />
        Open .docx / .md
      </button>
      <button type="button" className={styles.btnAccent} disabled={!opened} onClick={exportDocx}>
        <FacetedGlyph kind="download" size={13} onAccent />
        Export Word (.docx)
      </button>
    </div>
  )

  return (
    <div className={styles.root} data-empty={!opened ? 'true' : undefined}>
      {toolbarTarget ? createPortal(headerBar, toolbarTarget) : null}
      <input
        ref={fileInput}
        type="file"
        accept=".docx,.md,.markdown,.html,.htm,.txt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void openDocumentFile(f)
          e.target.value = ''
        }}
      />

      {error && <p role="alert" className={styles.error}>{error}</p>}

      {!opened ? (
        <JellyDropStage
          tone="text"
          icon="edit"
          title="Write & edit Word documents locally"
          subtitle="Open an existing .docx, Markdown, or text file, or start a blank page with headings, tables, Arabic RTL support, and instant Word or PDF export."
          buttonLabel="Choose document"
          onPick={() => fileInput.current?.click()}
          onDropFiles={(dropped) => {
            if (dropped[0]) void openDocumentFile(dropped[0])
          }}
          belowActions={
            <>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => loadTemplate('blank')}
              >
                Create blank document
              </button>
              <button
                type="button"
                className={jellyStageStyles.subtleBtn}
                onClick={() => loadTemplate('report')}
              >
                Try sample template
              </button>
              {savedDraft?.html && (
                <button
                  type="button"
                  className={jellyStageStyles.subtleBtn}
                  onClick={resumeDraft}
                >
                  Resume draft
                </button>
              )}
              {onSwitchCraft && (
                <button
                  type="button"
                  className={jellyStageStyles.subtleBtn}
                  onClick={onSwitchCraft}
                >
                  WordCraft WASM
                </button>
              )}
            </>
          }
          belowNote="Drop .docx, .md, .html, or .txt files here · No upload · Auto-saved privately on this device"
        />
      ) : (
        <>
          {/* Liquid Glass Formatting Ribbon */}
          <div className={`${styles.surface} ${styles.toolbar}`}>
            <div className={styles.toolbarGroup}>
              <input
                className={styles.input}
                value={title}
                aria-label="Document title"
                style={{ width: '9.5rem', fontWeight: 700 }}
                onChange={(e) => setTitle(e.target.value)}
              />
              <select
                className={styles.select}
                aria-label="Load document template"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) loadTemplate(e.target.value)
                  e.target.value = ''
                }}
              >
                <option value="" disabled>Templates…</option>
                <option value="report">Project Proposal</option>
                <option value="letter">Cover Letter</option>
                <option value="arabic">وثيقة عربية (RTL)</option>
                <option value="blank">Blank Page</option>
              </select>
            </div>

            <span className={styles.divider} />

            <div className={styles.toolbarGroup}>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('undo')} title="Undo" aria-label="Undo">
                <FacetedGlyph kind="undo" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('redo')} title="Redo" aria-label="Redo">
                <FacetedGlyph kind="redo" size={13} />
              </button>
              <select
                className={styles.select}
                aria-label="Paragraph style"
                defaultValue="P"
                onChange={(e) => exec('formatBlock', e.target.value)}
              >
                <option value="P">Normal text</option>
                <option value="H1">Heading 1</option>
                <option value="H2">Heading 2</option>
                <option value="H3">Heading 3</option>
                <option value="BLOCKQUOTE">Quote</option>
              </select>
              <select
                className={styles.select}
                aria-label="Font family"
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
              >
                <option value="Inter, system-ui, sans-serif">Modern Sans</option>
                <option value="Georgia, Cambria, serif">Classic Serif</option>
                <option value="'Noto Naskh Arabic', 'Geeza Pro', Tahoma, sans-serif">Arabic Clean</option>
                <option value="ui-monospace, SFMono-Regular, Menlo, monospace">Monospace</option>
              </select>
            </div>

            <span className={styles.divider} />

            <div className={styles.toolbarGroup}>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('bold')} title="Bold" aria-label="Bold">
                <FacetedGlyph kind="bold" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('italic')} title="Italic" aria-label="Italic">
                <FacetedGlyph kind="italic" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('underline')} title="Underline" aria-label="Underline">
                <FacetedGlyph kind="underline" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('strikeThrough')} title="Strikethrough" aria-label="Strikethrough">
                <FacetedGlyph kind="strike" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('insertUnorderedList')} title="Bullet list" aria-label="Bullet list">
                <FacetedGlyph kind="list" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('insertOrderedList')} title="Numbered list" aria-label="Numbered list">
                <FacetedGlyph kind="list-ordered" size={13} />
              </button>
              <button type="button" className={styles.btn} onClick={insertTable} title="Insert table">
                <FacetedGlyph kind="table" size={13} />
                Table
              </button>
            </div>

            <span className={styles.divider} />

            <div className={styles.toolbarGroup}>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('justifyLeft')} title="Align left" aria-label="Align left">
                <FacetedGlyph kind="align-left" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('justifyCenter')} title="Center" aria-label="Center">
                <FacetedGlyph kind="align-center" size={13} />
              </button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} onClick={() => exec('justifyRight')} title="Align right" aria-label="Align right">
                <FacetedGlyph kind="align-right" size={13} />
              </button>
              <button
                type="button"
                className={styles.btn}
                data-active={rtl}
                onClick={() => setRtl((v) => !v)}
                title="Switch between Left-to-Right and Right-to-Left (Arabic)"
              >
                <FacetedGlyph kind="rtl" size={13} />
                {rtl ? 'RTL (عربي)' : 'LTR'}
              </button>
            </div>

            <span className={styles.spacer} />

            <div className={styles.toolbarGroup}>
              <button type="button" className={styles.btn} onClick={exportMarkdown}>
                <FacetedGlyph kind="file" size={12} />
                MD
              </button>
              <button type="button" className={styles.btn} onClick={printPdf}>
                <FacetedGlyph kind="file" size={12} />
                PDF
              </button>
              <button type="button" className={styles.btnAccent} onClick={exportDocx}>
                <FacetedGlyph kind="download" size={12} onAccent />
                Word (.docx)
              </button>
            </div>
          </div>

          {/* Document Page Canvas */}
          <div className={styles.paperViewport}>
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              dir={rtl ? 'rtl' : 'ltr'}
              className={styles.paperPage}
              style={{
                fontFamily,
                transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
                transformOrigin: 'top center',
              }}
              aria-label="Word document editor"
              onInput={syncMetrics}
            />
          </div>

          {/* Status & Zoom Bar */}
          <div className={`${styles.surface} ${styles.sheetTabs}`}>
            <span className="text-xs font-semibold text-muted-foreground">
              {stats.words} words · {stats.chars} characters · Auto-saved locally
            </span>
            <span className={styles.spacer} />
            <div className={styles.toolbarGroup}>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(70, z - 10))}>
                <FacetedGlyph kind="minus" size={11} />
              </button>
              <button type="button" className={styles.btn} onClick={() => setZoom(100)}>{zoom}%</button>
              <button type="button" className={`${styles.btn} ${styles.iconBtn}`} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(140, z + 10))}>
                <FacetedGlyph kind="plus" size={11} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
