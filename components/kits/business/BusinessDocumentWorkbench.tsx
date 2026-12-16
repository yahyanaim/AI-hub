'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  CURRENCIES,
  DOC_KINDS,
  LOCALE_PRESETS,
  PAYMENT_TERMS,
  TAX_PRESETS,
  addDaysIso,
  buildDocumentHtml,
  buildPaymentQrPayload,
  computeDocTotals,
  createDefaultDraft,
  exportDraftToPdf,
  formatMoney,
  uid,
  type DocDraft,
  type DocLineItem,
  type DocParty,
  type DocStamp,
  type DocTemplate,
  type PaymentQrMode,
} from '@/lib/kits/business/document-studio'
import styles from './business-studio.module.css'

const DRAFT_KEY = (slug: string) => `aihub-doc-studio-draft:${slug}:v1`
const SAVED_LIST_KEY = (slug: string) => `aihub-doc-studio-saved:${slug}:v1`
const CLIENTS_KEY = 'aihub-doc-studio-clients:v1'
const SAVED_ITEMS_KEY = 'aihub-doc-studio-items:v1'

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BusinessDocumentWorkbench({
  slug,
  toolbarTarget,
  onStatusChange,
}: {
  slug: string
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const cfg = DOC_KINDS[slug] ?? DOC_KINDS['invoice-generator']!

  const [draft, setDraft] = useState<DocDraft>(() => createDefaultDraft(slug, 1))
  const [savedDocs, setSavedDocs] = useState<DocDraft[]>([])
  const [savedClients, setSavedClients] = useState<DocParty[]>([])
  const [savedItems, setSavedItems] = useState<Omit<DocLineItem, 'id'>[]>([])
  const [qrSvg, setQrSvg] = useState('')
  const [exportingPdf, setExportingPdf] = useState(false)
  const [previewZoom, setPreviewZoom] = useState(0.66)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    document: true,
    look: true,
    parties: true,
    tax: true,
    payment: false,
    more: false,
    signature: false,
    notes: false,
    saved: false,
  })
  const [sigModalOpen, setSigModalOpen] = useState(false)
  const [sigMode, setSigMode] = useState<'draw' | 'type'>('draw')
  const [sigInk, setSigInk] = useState('#1e293b')
  const [sigTypeText, setSigTypeText] = useState('')

  const previewWrapRef = useRef<HTMLDivElement>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const sigUploadRef = useRef<HTMLInputElement>(null)
  const restoreInputRef = useRef<HTMLInputElement>(null)
  const sigCanvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)
  const hydratedRef = useRef(false)

  // Hydrate drafts & saved entities from localStorage on mount / slug change
  useEffect(() => {
    hydratedRef.current = false
    const storedDraft = safeJsonParse<DocDraft | null>(localStorage.getItem(DRAFT_KEY(slug)), null)
    const storedSaved = safeJsonParse<DocDraft[]>(localStorage.getItem(SAVED_LIST_KEY(slug)), [])
    const storedClients = safeJsonParse<DocParty[]>(localStorage.getItem(CLIENTS_KEY), [])
    const storedItems = safeJsonParse<Omit<DocLineItem, 'id'>[]>(localStorage.getItem(SAVED_ITEMS_KEY), [])

    setDraft(storedDraft && storedDraft.slug === slug ? storedDraft : createDefaultDraft(slug, storedSaved.length + 1))
    setSavedDocs(storedSaved)
    setSavedClients(storedClients)
    setSavedItems(storedItems)
    hydratedRef.current = true
  }, [slug])

  // Autosave current draft to localStorage
  useEffect(() => {
    if (!hydratedRef.current) return
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY(slug), JSON.stringify({ ...draft, updatedAt: Date.now() }))
      } catch {}
    }, 250)
    return () => clearTimeout(timer)
  }, [draft, slug])

  // Auto-scale preview paper to fit center column cleanly with zero horizontal clipping
  useEffect(() => {
    const el = previewWrapRef.current
    if (!el) return
    const updateZoom = () => {
      const targetPaperPx = draft.paper === 'Letter' ? 816 : 794
      const avail = Math.max(260, el.clientWidth - 36)
      setPreviewZoom(Math.min(0.95, Math.max(0.38, avail / targetPaperPx)))
    }
    updateZoom()
    const ro = new ResizeObserver(updateZoom)
    ro.observe(el)
    return () => ro.disconnect()
  }, [draft.paper])

  const totals = useMemo(() => computeDocTotals(draft), [draft])
  const fmt = useCallback(
    (n: number) => formatMoney(n, draft.currency, draft.locale),
    [draft.currency, draft.locale],
  )

  // Generate QR code locally when payment QR is enabled
  useEffect(() => {
    const payload = buildPaymentQrPayload(draft, totals.total)
    if (!payload) {
      setQrSvg('')
      return
    }
    let alive = true
    import('qrcode')
      .then((qr) =>
        qr.toString(payload, {
          type: 'svg',
          margin: 1,
          color: { dark: '#18181b', light: '#ffffff' },
        }),
      )
      .then((svg) => {
        if (alive) setQrSvg(svg)
      })
      .catch(() => {
        if (alive) setQrSvg('')
      })
    return () => {
      alive = false
    }
  }, [draft, totals.total])

  // Keep status bar synced
  useEffect(() => {
    const summary = cfg.showPrices
      ? `${draft.items.length} item${draft.items.length === 1 ? '' : 's'} · Total ${fmt(totals.total)} · Saved in browser`
      : `${draft.items.length} item${draft.items.length === 1 ? '' : 's'} · ${totals.totalUnits} units · Saved in browser`
    onStatusChange?.(summary)
  }, [cfg.showPrices, draft.items.length, fmt, onStatusChange, totals.total, totals.totalUnits])

  const previewHtml = useMemo(() => buildDocumentHtml(draft, qrSvg), [draft, qrSvg])

  const patch = useCallback(<K extends keyof DocDraft>(key: K, value: DocDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
  }, [])

  const updateItem = (id: string, changes: Partial<DocLineItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    }))
  }

  const moveItem = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const next = [...prev.items]
      const target = idx + dir
      if (target < 0 || target >= next.length) return prev
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved!)
      return { ...prev, items: next }
    })
  }

  const duplicateItem = (idx: number) => {
    setDraft((prev) => {
      const next = [...prev.items]
      const src = next[idx]
      if (!src) return prev
      next.splice(idx + 1, 0, { ...src, id: uid() })
      return { ...prev, items: next }
    })
  }

  const removeItem = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((i) => i.id !== id) : prev.items,
    }))
  }

  const addItem = (template?: Omit<DocLineItem, 'id'>) => {
    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        template
          ? { ...template, id: uid() }
          : { id: uid(), description: '', qty: 1, price: 0, unit: 'pcs' },
      ],
    }))
  }

  const saveItemForReuse = (item: DocLineItem) => {
    if (!item.description.trim()) return
    const next = [
      { description: item.description, qty: item.qty, price: item.price, unit: item.unit },
      ...savedItems.filter((s) => s.description !== item.description),
    ].slice(0, 20)
    setSavedItems(next)
    try {
      localStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(next))
    } catch {}
    onStatusChange?.(`Saved "${item.description.slice(0, 28)}" for reuse`)
  }

  const saveClientForReuse = () => {
    if (!draft.to.name.trim()) return
    const next = [
      { ...draft.to },
      ...savedClients.filter((c) => c.name.toLowerCase() !== draft.to.name.toLowerCase()),
    ].slice(0, 20)
    setSavedClients(next)
    try {
      localStorage.setItem(CLIENTS_KEY, JSON.stringify(next))
    } catch {}
    onStatusChange?.(`Saved client "${draft.to.name}" locally`)
  }

  const handleNew = useCallback(() => {
    const next = createDefaultDraft(slug, savedDocs.length + 1)
    setDraft((prev) => ({
      ...next,
      from: prev.from,
      currency: prev.currency,
      locale: prev.locale,
      logoDataUrl: prev.logoDataUrl,
      accent: prev.accent,
      template: prev.template,
      paymentDetails: prev.paymentDetails,
    }))
    onStatusChange?.(`Started new ${cfg.docTitle.toLowerCase()} draft`)
  }, [cfg.docTitle, onStatusChange, savedDocs.length, slug])

  const handleSave = useCallback(() => {
    const entry: DocDraft = { ...draft, updatedAt: Date.now() }
    const next = [entry, ...savedDocs.filter((d) => d.id !== entry.id)].slice(0, 40)
    setSavedDocs(next)
    try {
      localStorage.setItem(SAVED_LIST_KEY(slug), JSON.stringify(next))
    } catch {}
    onStatusChange?.(`Saved ${draft.docNumber} in browser`)
  }, [draft, onStatusChange, savedDocs, slug])

  const handlePrint = useCallback(() => {
    const frame = document.createElement('iframe')
    frame.style.position = 'fixed'
    frame.style.right = '0'
    frame.style.bottom = '0'
    frame.style.width = '0'
    frame.style.height = '0'
    frame.style.border = '0'
    document.body.appendChild(frame)
    const doc = frame.contentDocument
    if (!doc) {
      frame.remove()
      return
    }
    doc.open()
    doc.write(previewHtml)
    doc.close()
    setTimeout(() => {
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
      setTimeout(() => frame.remove(), 1200)
    }, 180)
  }, [previewHtml])

  const handleDownloadPdf = useCallback(async () => {
    setExportingPdf(true)
    try {
      const blob = await exportDraftToPdf(draft)
      const safeName = (draft.docNumber || slug).replace(/[^a-z0-9-_]+/gi, '-')
      downloadBlob(blob, `${safeName}.pdf`)
      onStatusChange?.(`Downloaded ${safeName}.pdf locally`)
    } catch (err) {
      onStatusChange?.((err as Error).message || 'PDF export failed.')
    } finally {
      setExportingPdf(false)
    }
  }, [draft, onStatusChange, slug])

  const handleExportCsv = () => {
    const header = ['Doc No.', 'Date', 'Due Date', 'Recipient', 'Currency', 'Total', 'Status']
    const rows = (savedDocs.length ? savedDocs : [draft]).map((d) => {
      const t = computeDocTotals(d)
      return [d.docNumber, d.date, d.dueDate, d.to.name, d.currency, t.total.toFixed(2), d.stamp]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',')
    })
    const csv = [header.join(','), ...rows].join('\n')
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `aihubtools-${slug}.csv`)
  }

  const handleBackupJson = () => {
    const payload = { version: 1, slug, current: draft, saved: savedDocs, clients: savedClients, items: savedItems }
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `aihubtools-${slug}-backup.json`,
    )
  }

  const handleRestoreJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as {
        current?: DocDraft
        saved?: DocDraft[]
        clients?: DocParty[]
        items?: Omit<DocLineItem, 'id'>[]
      }
      if (parsed.current) setDraft({ ...parsed.current, slug })
      if (Array.isArray(parsed.saved)) {
        setSavedDocs(parsed.saved)
        localStorage.setItem(SAVED_LIST_KEY(slug), JSON.stringify(parsed.saved))
      }
      if (Array.isArray(parsed.clients)) {
        setSavedClients(parsed.clients)
        localStorage.setItem(CLIENTS_KEY, JSON.stringify(parsed.clients))
      }
      if (Array.isArray(parsed.items)) {
        setSavedItems(parsed.items)
        localStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(parsed.items))
      }
      onStatusChange?.(`Restored backup from ${file.name}`)
    } catch {
      onStatusChange?.('Invalid backup JSON file.')
    }
  }

  const readImageDataUrl = (file: File, cb: (url: string) => void) => {
    if (file.size > 4 * 1024 * 1024) {
      onStatusChange?.('Choose an image under 4 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') cb(reader.result)
    }
    reader.readAsDataURL(file)
  }

  // Signature drawing handlers
  const startStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawingRef.current = true
    canvas.setPointerCapture(e.pointerId)
    ctx.strokeStyle = sigInk
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height)
  }

  const moveStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const canvas = sigCanvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.lineTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height)
    ctx.stroke()
  }

  const endStroke = () => {
    drawingRef.current = false
  }

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx?.clearRect(0, 0, canvas.width, canvas.height)
  }

  const placeSignature = () => {
    if (sigMode === 'draw') {
      const canvas = sigCanvasRef.current
      if (canvas) patch('signatureDataUrl', canvas.toDataURL('image/png'))
    } else if (sigTypeText.trim()) {
      const c = document.createElement('canvas')
      c.width = 420
      c.height = 120
      const ctx = c.getContext('2d')
      if (ctx) {
        ctx.fillStyle = sigInk
        ctx.font = 'italic 44px Georgia, "Times New Roman", serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(sigTypeText.trim(), 210, 62)
        patch('signatureDataUrl', c.toDataURL('image/png'))
        if (!draft.signerName.trim()) patch('signerName', sigTypeText.trim())
      }
    }
    setSigModalOpen(false)
  }

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))

  const headerControls = (
    <div className={styles.headerActions}>
      <button type="button" className={styles.btn} onClick={handleNew} title="New blank draft">
        <FacetedGlyph kind="plus" size={12} />
        New
      </button>
      <button type="button" className={styles.btn} onClick={handleSave} title="Save draft in browser">
        <FacetedGlyph kind="check" size={12} />
        Save
      </button>
      <button type="button" className={styles.btn} onClick={handlePrint} title="Print or Save as PDF">
        <FacetedGlyph kind="file" size={12} />
        Print
      </button>
      <button
        type="button"
        className={styles.btnPrimary}
        onClick={() => void handleDownloadPdf()}
        disabled={exportingPdf}
      >
        <FacetedGlyph kind="download" size={12} onAccent />
        {exportingPdf ? 'Exporting…' : 'PDF'}
      </button>
    </div>
  )

  const paperWidth = draft.paper === 'Letter' ? 816 : 794
  const paperHeight = draft.paper === 'Letter' ? 1056 : 1123

  return (
    <>
      {toolbarTarget ? createPortal(headerControls, toolbarTarget) : null}

      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) readImageDataUrl(f, (url) => patch('logoDataUrl', url))
          e.target.value = ''
        }}
      />
      <input
        ref={sigUploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) readImageDataUrl(f, (url) => patch('signatureDataUrl', url))
          e.target.value = ''
        }}
      />
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleRestoreJson(f)
          e.target.value = ''
        }}
      />

      <div className={styles.studio}>
        {/* COLUMN 1: LINE ITEMS */}
        <section className={styles.col} aria-label="Line items">
          <div className={styles.colHeader}>
            <span>Line items ({draft.items.length})</span>
            <input
              type="text"
              value={draft.qtyLabel}
              onChange={(e) => patch('qtyLabel', e.target.value)}
              aria-label="Quantity column label"
              placeholder="Qty"
              className={styles.input}
              style={{ width: 82, padding: '4px 7px', fontSize: 11 }}
            />
          </div>
          <div className={styles.colBody}>
            {draft.items.map((item, idx) => {
              const line = totals.lines[idx]!
              return (
                <div key={item.id} className={styles.itemCard}>
                  <div className={styles.itemTop}>
                    <textarea
                      value={item.description}
                      onChange={(e) => updateItem(item.id, { description: e.target.value })}
                      placeholder="Item or service description"
                      className={styles.textarea}
                      rows={2}
                    />
                    <div className={styles.itemTools}>
                      <button type="button" className={styles.iconBtn} onClick={() => moveItem(idx, -1)} title="Move up" aria-label="Move up">
                        ↑
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => moveItem(idx, 1)} title="Move down" aria-label="Move down">
                        ↓
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => duplicateItem(idx)} title="Duplicate item" aria-label="Duplicate item">
                        ⧉
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => saveItemForReuse(item)} title="Save item for reuse" aria-label="Save item">
                        ★
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => removeItem(item.id)} title="Remove item" aria-label="Remove item">
                        ×
                      </button>
                    </div>
                  </div>

                  <div className={styles.itemMetrics}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{draft.qtyLabel || 'Qty'}</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={item.qty}
                        onChange={(e) => updateItem(item.id, { qty: Number(e.target.value) })}
                        className={styles.input}
                      />
                    </label>
                    {cfg.showPrices ? (
                      <>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>Price ({draft.currency})</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.price}
                            onChange={(e) => updateItem(item.id, { price: Number(e.target.value) })}
                            className={styles.input}
                          />
                        </label>
                        <div className={styles.lineAmount}>{fmt(line.net)}</div>
                      </>
                    ) : (
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Unit</span>
                        <input
                          type="text"
                          value={item.unit ?? ''}
                          onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                          placeholder="pcs"
                          className={styles.input}
                        />
                      </label>
                    )}
                  </div>

                  {draft.perLineExtras && (
                    <div className={styles.row3}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Unit</span>
                        <input
                          type="text"
                          value={item.unit ?? ''}
                          onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                          placeholder="pcs"
                          className={styles.input}
                        />
                      </label>
                      {cfg.showPrices && (
                        <>
                          <label className={styles.field}>
                            <span className={styles.fieldLabel}>Disc %</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="any"
                              value={item.discount ?? 0}
                              onChange={(e) => updateItem(item.id, { discount: Number(e.target.value) })}
                              className={styles.input}
                            />
                          </label>
                          {cfg.showTaxSection && (
                            <label className={styles.field}>
                              <span className={styles.fieldLabel}>Tax %</span>
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="any"
                                value={item.taxRate ?? ''}
                                placeholder="Doc"
                                onChange={(e) =>
                                  updateItem(item.id, {
                                    taxRate: e.target.value === '' ? undefined : Number(e.target.value),
                                  })
                                }
                                className={styles.input}
                              />
                            </label>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            <button type="button" className={styles.addBtn} onClick={() => addItem()}>
              + Add item
            </button>

            {savedItems.length > 0 && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Quick insert saved item</span>
                <div className={styles.chipRow}>
                  {savedItems.slice(0, 6).map((s, idx) => (
                    <button key={idx} type="button" className={styles.chip} onClick={() => addItem(s)}>
                      + {s.description.slice(0, 22)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.totalsCard}>
              {cfg.showPrices ? (
                <>
                  <div className={styles.totRow}>
                    <span>Subtotal</span>
                    <span>{fmt(totals.subtotal)}</span>
                  </div>
                  {totals.docDiscount > 0 && (
                    <div className={styles.totRow}>
                      <span>Discount</span>
                      <span>−{fmt(totals.docDiscount)}</span>
                    </div>
                  )}
                  {totals.taxBreakdown.map((t, i) => (
                    <div key={i} className={styles.totRow}>
                      <span>
                        {t.name}
                        {t.rate ? ` (${t.rate}%)` : ''}
                      </span>
                      <span>{fmt(t.amount)}</span>
                    </div>
                  ))}
                  {totals.shipping > 0 && (
                    <div className={styles.totRow}>
                      <span>Shipping</span>
                      <span>{fmt(totals.shipping)}</span>
                    </div>
                  )}
                  <div className={styles.totGrand}>
                    <span>Total</span>
                    <span>{fmt(totals.total)}</span>
                  </div>
                  {totals.paid > 0 && (
                    <div className={styles.totRow}>
                      <span>Balance due</span>
                      <strong>{fmt(totals.balance)}</strong>
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.totGrand}>
                  <span>Total units</span>
                  <span>{totals.totalUnits}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* COLUMN 2: LIVE PREVIEW */}
        <section className={styles.previewCol} aria-label="Live document preview">
          <div className={styles.colHeader}>
            <span>Live {cfg.docTitle.toLowerCase()} preview</span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {draft.paper} · {Math.round(previewZoom * 100)}%
            </span>
          </div>
          <div ref={previewWrapRef} className={styles.previewViewport}>
            <div
              style={{
                width: Math.round(paperWidth * previewZoom),
                height: Math.round(paperHeight * previewZoom),
                position: 'relative',
                flexShrink: 0,
              }}
            >
              <div
                className={styles.paperFrame}
                style={{
                  width: paperWidth,
                  height: paperHeight,
                  transform: `scale(${previewZoom})`,
                  transformOrigin: 'top left',
                }}
              >
                <iframe
                  title={`${cfg.docTitle} preview`}
                  srcDoc={previewHtml}
                  sandbox="allow-same-origin"
                  style={{ width: '100%', height: '100%', border: 0, display: 'block', background: '#fff' }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* COLUMN 3: INSPECTOR */}
        <aside className={styles.col} aria-label={`${cfg.proTitle} settings`}>
          <div className={styles.colHeader}>
            <span>{cfg.proTitle}</span>
            <span className="rounded-full bg-brand-orange/15 px-2 py-0.5 text-[10px] font-bold text-brand-orange">
              Local
            </span>
          </div>
          <div className={styles.colBody}>
            {/* Document */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('document')}>
                <span>Document</span>
                <span>{openSections.document ? '−' : '+'}</span>
              </button>
              {openSections.document && (
                <div className={styles.sectionBody}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Document no.</span>
                    <input
                      type="text"
                      value={draft.docNumber}
                      onChange={(e) => patch('docNumber', e.target.value)}
                      className={styles.input}
                    />
                  </label>
                  <div className={styles.row2}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{cfg.dateLabel}</span>
                      <input
                        type="date"
                        value={draft.date}
                        onChange={(e) => {
                          const nextDate = e.target.value
                          const term = PAYMENT_TERMS.find((t) => t.id === draft.paymentTerms)
                          setDraft((prev) => ({
                            ...prev,
                            date: nextDate,
                            dueDate: term && term.days !== null ? addDaysIso(nextDate, term.days) : prev.dueDate,
                          }))
                        }}
                        className={styles.input}
                      />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{cfg.dueLabel}</span>
                      <input
                        type="date"
                        value={draft.dueDate}
                        onChange={(e) => setDraft((prev) => ({ ...prev, dueDate: e.target.value, paymentTerms: 'custom' }))}
                        className={styles.input}
                      />
                    </label>
                  </div>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Payment terms</span>
                    <select
                      value={draft.paymentTerms}
                      onChange={(e) => {
                        const term = PAYMENT_TERMS.find((t) => t.id === e.target.value)
                        setDraft((prev) => ({
                          ...prev,
                          paymentTerms: e.target.value,
                          dueDate: term && term.days !== null ? addDaysIso(prev.date, term.days) : prev.dueDate,
                        }))
                      }}
                      className={styles.select}
                    >
                      {PAYMENT_TERMS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Reference / PO no.</span>
                    <input
                      type="text"
                      value={draft.reference}
                      onChange={(e) => patch('reference', e.target.value)}
                      placeholder="Optional"
                      className={styles.input}
                    />
                  </label>
                  {cfg.showPrices && (
                    <>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Currency</span>
                        <select
                          value={draft.currency}
                          onChange={(e) => patch('currency', e.target.value)}
                          className={styles.select}
                        >
                          {CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code} · {c.name} ({c.symbol})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Number &amp; date format</span>
                        <select
                          value={draft.locale}
                          onChange={(e) => patch('locale', e.target.value)}
                          className={styles.select}
                        >
                          {LOCALE_PRESETS.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Status stamp</span>
                    <select
                      value={draft.stamp}
                      onChange={(e) => patch('stamp', e.target.value as DocStamp)}
                      className={styles.select}
                    >
                      <option value="none">None</option>
                      <option value="paid">Paid</option>
                      <option value="unpaid">Unpaid</option>
                      <option value="partial">Partially paid</option>
                      <option value="overdue">Overdue</option>
                    </select>
                  </label>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>Paper</span>
                    <div className={styles.seg}>
                      {(['A4', 'Letter'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={styles.segBtn}
                          data-active={draft.paper === p}
                          onClick={() => patch('paper', p)}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Look */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('look')}>
                <span>Look &amp; Logo</span>
                <span>{openSections.look ? '−' : '+'}</span>
              </button>
              {openSections.look && (
                <div className={styles.sectionBody}>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>Template</span>
                    <div className={styles.seg}>
                      {(['classic', 'modern', 'minimal'] as DocTemplate[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={styles.segBtn}
                          data-active={draft.template === t}
                          onClick={() => patch('template', t)}
                        >
                          {t[0]!.toUpperCase() + t.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>Accent colour</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(draft.accent) ? draft.accent : '#ff6b00'}
                        onChange={(e) => patch('accent', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={draft.accent}
                        onChange={(e) => patch('accent', e.target.value)}
                        className={styles.input}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className={styles.btn} onClick={() => logoInputRef.current?.click()}>
                      <FacetedGlyph kind="upload" size={12} />
                      {draft.logoDataUrl ? 'Change logo' : 'Add logo'}
                    </button>
                    {draft.logoDataUrl && (
                      <button type="button" className={styles.btn} onClick={() => patch('logoDataUrl', '')}>
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Parties */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('parties')}>
                <span>
                  {cfg.fromLabel} &amp; {cfg.toLabel}
                </span>
                <span>{openSections.parties ? '−' : '+'}</span>
              </button>
              {openSections.parties && (
                <div className={styles.sectionBody}>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-orange">{cfg.fromLabel}</span>
                  <input
                    type="text"
                    value={draft.from.name}
                    onChange={(e) => patch('from', { ...draft.from, name: e.target.value })}
                    placeholder="Business or your name"
                    className={styles.input}
                  />
                  <textarea
                    value={draft.from.address}
                    onChange={(e) => patch('from', { ...draft.from, address: e.target.value })}
                    placeholder="Address, phone, email"
                    className={styles.textarea}
                    rows={3}
                  />
                  <input
                    type="text"
                    value={draft.from.taxId}
                    onChange={(e) => patch('from', { ...draft.from, taxId: e.target.value })}
                    placeholder="Tax ID (ICE, VAT, EIN, GSTIN…)"
                    className={styles.input}
                  />

                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-orange">{cfg.toLabel}</span>
                    <button type="button" className={styles.chip} onClick={saveClientForReuse}>
                      + Save client
                    </button>
                  </div>
                  {savedClients.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        const found = savedClients[Number(e.target.value)]
                        if (found) patch('to', { ...found })
                      }}
                      className={styles.select}
                    >
                      <option value="">Insert saved client…</option>
                      {savedClients.map((c, idx) => (
                        <option key={idx} value={idx}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={draft.to.name}
                    onChange={(e) => patch('to', { ...draft.to, name: e.target.value })}
                    placeholder="Client name"
                    className={styles.input}
                  />
                  <textarea
                    value={draft.to.address}
                    onChange={(e) => patch('to', { ...draft.to, address: e.target.value })}
                    placeholder="Client address & email"
                    className={styles.textarea}
                    rows={3}
                  />
                  <input
                    type="text"
                    value={draft.to.taxId}
                    onChange={(e) => patch('to', { ...draft.to, taxId: e.target.value })}
                    placeholder="Client Tax ID (optional)"
                    className={styles.input}
                  />
                </div>
              )}
            </div>

            {/* Tax & Discount */}
            {cfg.showTaxSection && (
              <div className={styles.section}>
                <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('tax')}>
                  <span>Tax &amp; discount</span>
                  <span>{openSections.tax ? '−' : '+'}</span>
                </button>
                {openSections.tax && (
                  <div className={styles.sectionBody}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Tax preset</span>
                      <select
                        value=""
                        onChange={(e) => {
                          const preset = TAX_PRESETS.find((p) => p.id === e.target.value)
                          if (preset) patch('taxes', preset.rows.map((r) => ({ id: uid(), ...r })))
                        }}
                        className={styles.select}
                      >
                        <option value="">Apply tax preset…</option>
                        {TAX_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {draft.taxes.map((tax) => (
                      <div key={tax.id} className="grid grid-cols-[1fr_72px_26px] items-center gap-1.5">
                        <input
                          type="text"
                          value={tax.name}
                          onChange={(e) =>
                            patch(
                              'taxes',
                              draft.taxes.map((t) => (t.id === tax.id ? { ...t, name: e.target.value } : t)),
                            )
                          }
                          placeholder="Tax name"
                          className={styles.input}
                        />
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max="100"
                          value={tax.rate}
                          onChange={(e) =>
                            patch(
                              'taxes',
                              draft.taxes.map((t) => (t.id === tax.id ? { ...t, rate: Number(e.target.value) } : t)),
                            )
                          }
                          className={styles.input}
                        />
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => patch('taxes', draft.taxes.filter((t) => t.id !== tax.id))}
                          aria-label="Remove tax"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className={styles.chip}
                      onClick={() => patch('taxes', [...draft.taxes, { id: uid(), name: 'Tax', rate: 10 }])}
                    >
                      + Add tax
                    </button>
                    <label className="flex items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={draft.pricesIncludeTax}
                        onChange={(e) => patch('pricesIncludeTax', e.target.checked)}
                      />
                      Prices include tax
                    </label>
                    <div className={styles.row2}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Discount</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={draft.discount}
                          onChange={(e) => patch('discount', Number(e.target.value))}
                          className={styles.input}
                        />
                      </label>
                      <div className={styles.field}>
                        <span className={styles.fieldLabel}>Type</span>
                        <div className={styles.seg}>
                          <button
                            type="button"
                            className={styles.segBtn}
                            data-active={draft.discountType === 'percent'}
                            onClick={() => patch('discountType', 'percent')}
                          >
                            %
                          </button>
                          <button
                            type="button"
                            className={styles.segBtn}
                            data-active={draft.discountType === 'amount'}
                            onClick={() => patch('discountType', 'amount')}
                          >
                            {draft.currency}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className={styles.row2}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Shipping</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={draft.shipping}
                          onChange={(e) => patch('shipping', Number(e.target.value))}
                          className={styles.input}
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Amount paid</span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={draft.amountPaid}
                          onChange={(e) => patch('amountPaid', Number(e.target.value))}
                          className={styles.input}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Payment & QR */}
            {cfg.showPaymentSection && (
              <div className={styles.section}>
                <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('payment')}>
                  <span>Payment &amp; QR code</span>
                  <span>{openSections.payment ? '−' : '+'}</span>
                </button>
                {openSections.payment && (
                  <div className={styles.sectionBody}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Bank / RIB / IBAN / SWIFT</span>
                      <textarea
                        value={draft.paymentDetails}
                        onChange={(e) => patch('paymentDetails', e.target.value)}
                        className={styles.textarea}
                        rows={3}
                      />
                    </label>
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>Payment QR code</span>
                      <div className={styles.seg}>
                        {(['none', 'link', 'upi'] as PaymentQrMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            className={styles.segBtn}
                            data-active={draft.qrMode === m}
                            onClick={() => patch('qrMode', m)}
                          >
                            {m === 'none' ? 'None' : m === 'link' ? 'Pay link' : 'UPI'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {draft.qrMode === 'link' && (
                      <input
                        type="url"
                        value={draft.qrLink}
                        onChange={(e) => patch('qrLink', e.target.value)}
                        placeholder="https://pay.yourstudio.com/inv"
                        className={styles.input}
                      />
                    )}
                    {draft.qrMode === 'upi' && (
                      <input
                        type="text"
                        value={draft.upiId}
                        onChange={(e) => patch('upiId', e.target.value)}
                        placeholder="name@bank"
                        className={styles.input}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* More fields */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('more')}>
                <span>More fields</span>
                <span>{openSections.more ? '−' : '+'}</span>
              </button>
              {openSections.more && (
                <div className={styles.sectionBody}>
                  {draft.customFields.map((f) => (
                    <div key={f.id} className="grid grid-cols-[1fr_1fr_26px] items-center gap-1.5">
                      <input
                        type="text"
                        value={f.label}
                        onChange={(e) =>
                          patch(
                            'customFields',
                            draft.customFields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)),
                          )
                        }
                        placeholder="Label"
                        className={styles.input}
                      />
                      <input
                        type="text"
                        value={f.value}
                        onChange={(e) =>
                          patch(
                            'customFields',
                            draft.customFields.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)),
                          )
                        }
                        placeholder="Value"
                        className={styles.input}
                      />
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => patch('customFields', draft.customFields.filter((x) => x.id !== f.id))}
                        aria-label="Remove field"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => patch('customFields', [...draft.customFields, { id: uid(), label: 'Project', value: '' }])}
                  >
                    + Add custom field
                  </button>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={draft.perLineExtras}
                      onChange={(e) => patch('perLineExtras', e.target.checked)}
                    />
                    Per-line unit, discount &amp; tax
                  </label>
                  {cfg.showPrices && (
                    <label className="flex items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={draft.showTotalInWords}
                        onChange={(e) => patch('showTotalInWords', e.target.checked)}
                      />
                      Show total in words
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Signature */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('signature')}>
                <span>Signature</span>
                <span>{openSections.signature ? '−' : '+'}</span>
              </button>
              {openSections.signature && (
                <div className={styles.sectionBody}>
                  <input
                    type="text"
                    value={draft.signerName}
                    onChange={(e) => patch('signerName', e.target.value)}
                    placeholder="Signer name"
                    className={styles.input}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={() => {
                        setSigTypeText(draft.signerName)
                        setSigModalOpen(true)
                      }}
                    >
                      <FacetedGlyph kind="signature" size={12} />
                      Draw / Type
                    </button>
                    <button type="button" className={styles.btn} onClick={() => sigUploadRef.current?.click()}>
                      Upload
                    </button>
                    {draft.signatureDataUrl && (
                      <button type="button" className={styles.btn} onClick={() => patch('signatureDataUrl', '')}>
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Notes & Terms */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('notes')}>
                <span>Notes &amp; terms</span>
                <span>{openSections.notes ? '−' : '+'}</span>
              </button>
              {openSections.notes && (
                <div className={styles.sectionBody}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Notes</span>
                    <textarea
                      value={draft.notes}
                      onChange={(e) => patch('notes', e.target.value)}
                      className={styles.textarea}
                      rows={2}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Terms &amp; conditions</span>
                    <textarea
                      value={draft.terms}
                      onChange={(e) => patch('terms', e.target.value)}
                      className={styles.textarea}
                      rows={2}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Saved drafts & Backup */}
            <div className={styles.section}>
              <button type="button" className={styles.sectionBtn} onClick={() => toggleSection('saved')}>
                <span>Saved ({savedDocs.length})</span>
                <span>{openSections.saved ? '−' : '+'}</span>
              </button>
              {openSections.saved && (
                <div className={styles.sectionBody}>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className={styles.chip} onClick={handleSave}>
                      Save current
                    </button>
                    <button type="button" className={styles.chip} onClick={handleExportCsv}>
                      CSV
                    </button>
                    <button type="button" className={styles.chip} onClick={handleBackupJson}>
                      Backup JSON
                    </button>
                    <button type="button" className={styles.chip} onClick={() => restoreInputRef.current?.click()}>
                      Restore
                    </button>
                  </div>
                  {savedDocs.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No saved drafts yet. Click Save to store one locally.</p>
                  ) : (
                    savedDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 truncate text-left font-semibold hover:text-brand-orange"
                          onClick={() => setDraft({ ...doc })}
                        >
                          {doc.docNumber} · {doc.to.name || 'Untitled'}
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          onClick={() => {
                            const next = savedDocs.filter((d) => d.id !== doc.id)
                            setSavedDocs(next)
                            try {
                              localStorage.setItem(SAVED_LIST_KEY(slug), JSON.stringify(next))
                            } catch {}
                          }}
                          aria-label="Delete saved draft"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Draw / Type Signature Modal */}
      {sigModalOpen && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-label="Add signature">
          <div className={styles.modalCard}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">Add signature</h3>
              <button type="button" className={styles.iconBtn} onClick={() => setSigModalOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <div className={styles.seg}>
              <button
                type="button"
                className={styles.segBtn}
                data-active={sigMode === 'draw'}
                onClick={() => setSigMode('draw')}
              >
                Draw
              </button>
              <button
                type="button"
                className={styles.segBtn}
                data-active={sigMode === 'type'}
                onClick={() => setSigMode('type')}
              >
                Type
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className={styles.fieldLabel}>Ink colour</span>
              <input
                type="color"
                value={sigInk}
                onChange={(e) => setSigInk(e.target.value)}
                className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent"
              />
              <span className="text-[11px] font-mono text-muted-foreground">{sigInk}</span>
            </div>
            {sigMode === 'draw' ? (
              <canvas
                ref={sigCanvasRef}
                width={420}
                height={150}
                className={styles.sigCanvas}
                onPointerDown={startStroke}
                onPointerMove={moveStroke}
                onPointerUp={endStroke}
                onPointerCancel={endStroke}
              />
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={sigTypeText}
                  onChange={(e) => setSigTypeText(e.target.value)}
                  placeholder="Type your signature name"
                  className={styles.input}
                />
                <div
                  className="flex h-24 items-center justify-center rounded-xl border border-dashed border-border bg-white text-3xl italic"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif', color: sigInk }}
                >
                  {sigTypeText || 'Your Name'}
                </div>
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              {sigMode === 'draw' && (
                <button type="button" className={styles.btn} onClick={clearSigCanvas}>
                  Clear
                </button>
              )}
              <button type="button" className={styles.btn} onClick={() => setSigModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className={styles.btnPrimary} onClick={placeSignature}>
                Place signature
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
